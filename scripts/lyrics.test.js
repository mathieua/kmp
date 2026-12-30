// Run after a build, with Electron's Node (better-sqlite3 is built for it):
// ELECTRON_RUN_AS_NODE=1 npx electron --test scripts/lyrics.test.js
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const { parseLrc, formatLrc, plainLines, lineAt, searchesFor, pickMatch } = require('../dist/electron/services/lrc')
const { createApiService } = require('../dist/electron/services/api')
const { AudioService } = require('../dist/electron/services/audio')
const db = require('../dist/electron/services/database')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kmp-lyrics-'))
const realFetch = globalThis.fetch
const wait = ms => new Promise(r => setTimeout(r, ms))
test.after(() => { globalThis.fetch = realFetch; fs.rmSync(root, { recursive: true, force: true }) })

test('reads LRC: repeated times, word times, tags and gaps', () => {
  assert.deepEqual(parseLrc('[ar:Someone]\n[00:10.50][01:00.00]La la\r\n[00:12]<00:12.10>One <00:12.60>two\n[00:20.00]\nno time'), [
    { time: 10.5, text: 'La la' }, { time: 12, text: 'One two' }, { time: 20, text: '' }, { time: 60, text: 'La la' },
  ])
  assert.equal(parseLrc('[offset:500]\n[00:10.00]x')[0].time, 9.5)
  assert.deepEqual(parseLrc('just words'), [])
})

test('what is timed by hand reads back the same', () => {
  const lines = [{ time: 0, text: 'a' }, { time: 59.999, text: 'b' }, { time: 125.25, text: 'c' }]
  assert.equal(formatLrc(lines), '[00:00.00] a\n[01:00.00] b\n[02:05.25] c')
  assert.deepEqual(plainLines(`[ti:x]\n${formatLrc(lines)}\n\n`), ['a', 'b', 'c'])
})

test('finds the line being sung', () => {
  const lines = parseLrc('[00:01.00]a\n[00:02.00]b')
  assert.deepEqual([0, 1, 1.9, 2, 99].map(s => lineAt(lines, s)), [-1, 0, 0, 1, 1])
})

test('video titles are cleaned up and split', () => {
  assert.deepEqual(searchesFor('Shakira - Waka Waka (Official Video)', 'shakiraVEVO'), [
    { title: 'Shakira - Waka Waka', artist: 'shakira' }, { title: 'Waka Waka', artist: 'Shakira' },
  ])
  assert.deepEqual(searchesFor('Halo'), [{ title: 'Halo' }])
})

test('only takes synced lyrics of the same song at the same length', () => {
  const c = (title, duration, synced = true) => ({ title, artist: 'A', album: '', duration, text: 'x', synced })
  const search = { title: 'Yellow', artist: 'A' }
  assert.equal(pickMatch([c('Yellow', 262), c('Yellow (Remastered)', 266)], search, 266.4).duration, 266)
  assert.equal(pickMatch([c('Yellow', 250), c('Yellow Submarine', 266)], search, 266), null)
  assert.equal(pickMatch([c('Yellow', 250), c('Yellow', 240, false)], search, 266).synced, false)
  assert.equal(pickMatch([c('Yellow', 266, false)], { title: 'Yellow' }, 266), null)
  const other = { ...c('Yellow', 266.4), artist: 'B' }
  assert.equal(pickMatch([other, c('Yellow', 266)], search, 266.4).artist, 'A')
  assert.equal(pickMatch([other, { ...other, synced: false }], search, 266.4), null)
})

test('looks songs up, keeps what the parent saved, and forgets deleted songs', async t => {
  const media = path.join(root, 'media'), data = path.join(root, 'data')
  fs.mkdirSync(media); fs.mkdirSync(data)
  const api = createApiService(media, data, undefined, undefined, undefined, false)
  t.after(() => { api.lyrics.stop(); api.stop() })
  const add = (title, category = 'music') => {
    const file_path = path.join(media, `${title}.mp3`)
    fs.writeFileSync(file_path, 'x')
    db.upsertTrackMeta({ file_path, mtime_ms: 0, size: 1, duration: 100, artist: null, album: null })
    return db.insertMediaItem({ title, artist: 'A', category, duration_seconds: 0, file_path, thumbnail_url: null, source_url: null })
  }
  const song = add('Song'), mine = add('Mine'), book = add('Book', 'audiobooks')
  api.lyrics.setManual(mine.file_path, '[00:05.00]mine', 1500)

  const asked = []
  let online = false
  globalThis.fetch = async (url, options) => {
    asked.push(new URL(url).searchParams.get('track_name'))
    assert.match(options.headers['User-Agent'], /^synced-lyrics-client/)
    if (!online) throw new Error('offline')
    return new Response(JSON.stringify([{ trackName: 'Song', artistName: 'A', duration: 101, syncedLyrics: '[00:01.00]hello', plainLyrics: 'hello' }]))
  }
  api.lyrics.enabled = true
  await api.lyrics.run()
  assert.equal(db.getLyrics(song.file_path), undefined, 'being offline is not "no lyrics"')
  online = true
  await api.lyrics.run()
  await api.lyrics.run()
  assert.deepEqual(asked, ['Song', 'Song'], 'one failed and one good request; none for the book or the manual song')
  assert.deepEqual(api.lyrics.linesFor(song.file_path), [{ time: 1, text: 'hello' }])
  assert.deepEqual(api.lyrics.linesFor(mine.file_path), [{ time: 6.5, text: 'mine' }])
  assert.equal(api.lyrics.linesFor(book.file_path), null)

  api.lyrics.songRenamed(mine.file_path)
  assert.ok(db.getLyrics(mine.file_path), 'renaming keeps the parent\'s lyrics')
  db.deleteMediaItem(song.id)
  assert.equal(db.getLyrics(song.file_path), undefined)

  const renamed = add('Old Title')
  globalThis.fetch = async () => {
    db.updateMediaItem(renamed.id, { title: 'New Title' })
    api.lyrics.songRenamed(renamed.file_path)
    return new Response(JSON.stringify([{ trackName: 'Old Title', artistName: 'A', duration: 100, syncedLyrics: '[00:01.00]old' }]))
  }
  await api.lyrics.run()
  assert.equal(db.getLyrics(renamed.file_path), undefined, 'an older request must not cache lyrics after a rename')
})

test('copying a song brings the lyrics the parent made, without replacing theirs', async t => {
  // Two clocks can't share a process (one database each), so the other one is a stand-in.
  const http = require('http')
  const { PeerService } = require('../dist/electron/services/peers')
  globalThis.fetch = realFetch
  const puts = []
  let theirSource = null, songs = []
  const other = http.createServer((req, res) => {
    let body = ''
    req.on('data', d => { body += d }).on('end', () => {
      const answer = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)) }
      if (req.url === '/api/device') return answer(200, { app: 'kmp-clock', id: 'other', name: 'Other', hostname: 'other' })
      if (req.url === '/api/portal/media') return answer(200, songs)
      if (req.url === '/api/portal/devices/receive') return answer(201, { id: 7 })
      if (req.method === 'PUT') { puts.push([req.url, JSON.parse(body)]); return answer(200, {}) }
      answer(200, { source: theirSource })
    })
  })
  await new Promise(r => other.listen(0, '127.0.0.1', r))
  t.after(() => { other.close(); other.closeAllConnections(); delete process.env.KMP_PEERS })
  process.env.KMP_PEERS = `127.0.0.1:${other.address().port}`
  const peers = new PeerService(path.join(root, 'media'), () => {})
  await peers.getDevices(true)
  const mine = db.getMediaItems().find(i => i.title === 'Mine')
  const copy = async () => {
    const job = peers.startCopy([mine.id], ['other'])
    while (!job.done) await wait(10)
    assert.equal(job.targets[0].error, null)
    return job.targets[0]
  }
  assert.equal((await copy()).copied, 1)
  assert.deepEqual(puts, [['/api/portal/media/7/lyrics', { text: '[00:05.00]mine', offsetMs: 1500 }]])
  songs = [{ id: 9, title: 'Mine', artist: 'A', source_url: null }]
  assert.equal((await copy()).skipped, 1)
  assert.equal(puts[1][0], '/api/portal/media/9/lyrics')
  theirSource = 'manual'
  await copy()
  assert.equal(puts.length, 2)
})

const hasFfplay = (() => { try { execFileSync('ffplay', ['-version'], { stdio: 'ignore' }); return true } catch { return false } })()

test('the position follows the sound through start, seek and pause', { skip: !hasFfplay && 'ffplay is not installed', timeout: 15_000 }, async t => {
  // Silent output, and no volume control to call.
  const bin = path.join(root, 'bin')
  fs.mkdirSync(bin)
  fs.writeFileSync(path.join(bin, 'amixer'), '#!/bin/sh\n', { mode: 0o755 })
  process.env.PATH = `${bin}:${process.env.PATH}`
  process.env.SDL_AUDIODRIVER = 'dummy'
  const file = path.join(root, 'tone.mp3')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=20', file])
  const audio = new AudioService(root)
  t.after(async () => { await audio.stop(); audio.destroy() })
  const started = async () => { while (!audio.getState().advancing) await wait(5) }
  const near = (value, wanted, within = 0.15) => assert.ok(Math.abs(value - wanted) < within, `${value} is not near ${wanted}`)

  await audio.play({ id: '1', filename: 'tone.mp3', filepath: file, title: 'Tone', duration: 20 })
  assert.equal(audio.getState().position, 0, 'waits for the silence before the song')
  await started()
  near(audio.getState().position, 0)
  await wait(700)
  near(audio.getState().position, 0.7)

  await audio.seek(10)
  assert.equal(audio.getState().position, 10)
  await started()
  await wait(500)
  near(audio.getState().position, 10.5)

  await audio.pause()
  const { position, advancing } = audio.getState()
  assert.equal(advancing, false)
  await wait(600)
  assert.equal(audio.getState().position, position)
  await audio.resume()
  await wait(500)
  near(audio.getState().position, position + 0.5)

  let finishStartup
  audio.waitForStreamId = () => new Promise(resolve => { finishStartup = resolve })
  const restart = audio.seek(5)
  while (!finishStartup) await wait(5)
  await audio.pause()
  finishStartup(null)
  await restart
  assert.equal(audio.getState().isPlaying, false, 'startup completing must not undo a pause')
  assert.equal(audio.getState().advancing, false)
})
