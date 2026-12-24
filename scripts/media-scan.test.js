// Run after a build, with Electron's Node (better-sqlite3 is built for it):
// ELECTRON_RUN_AS_NODE=1 npx electron --test scripts/media-scan.test.js
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const db = require('../dist/electron/services/database')
const { AudioService } = require('../dist/electron/services/audio')
const { LibraryService } = require('../dist/electron/services/library')
const { createApiService } = require('../dist/electron/services/api')
const { syncMediaItems, UNKNOWN_ARTIST } = require('../dist/electron/services/mediaScan')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kmp-scan-'))
const oldDir = path.join(root, 'old'), mediaDir = path.join(root, 'media'), dataDir = path.join(root, 'data')
fs.mkdirSync(dataDir)
const put = (dir, file) => {
  const p = path.join(dir, file)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, `sound of ${file}`)
  return p
}
const STRUCTURED = ['music/Coldplay/yellow.mp3', 'music/Xavier Rudd/follow-the-sun.mp3']
const LOOSE = ['Last Christmas.mp3', 'Waka Waka (This Time For Africa).mp3', 'lullabies/moon.m4a']
const row = (file_path, extra = {}) => db.insertMediaItem({
  title: 'yellow', artist: 'Coldplay', category: 'music', duration_seconds: 0, file_path, thumbnail_url: null, source_url: null, ...extra })

class SilentAudio extends AudioService { spawnAmpControl() {} }

test.after(() => fs.rmSync(root, { recursive: true, force: true }))

test('the portal lists the same songs as the clock', async () => {
  for (const f of [...STRUCTURED, ...LOOSE, 'Waka waka.jpeg']) put(mediaDir, f)
  const oldFiles = STRUCTURED.map(f => put(oldDir, f))
  db.initDatabase(dataDir)
  const stale = oldFiles.map(f => row(f))
  db.updateImportJob(db.createImportJob('https://example.com').id, { media_item_id: stale[0].id })
  row(path.join(mediaDir, STRUCTURED[0]), { title: 'Renamed by a parent' })

  await syncMediaItems(mediaDir)
  await syncMediaItems(mediaDir)

  const items = db.getMediaItems()
  const tracks = await new LibraryService(new SilentAudio(mediaDir), mediaDir).getTracks()
  assert.deepEqual(items.map(i => i.file_path).sort(), tracks.map(t => t.filepath).sort())
  assert.deepEqual(items.map(i => i.title).sort(), tracks.map(t => t.title).sort())
  assert.equal(items.length, 5)
  assert.ok(items.some(i => i.title === 'Renamed by a parent'))
  assert.equal(items.find(i => i.title === 'moon').category, 'lullabies')
  assert.equal(items.find(i => i.title === 'Last Christmas').artist, UNKNOWN_ARTIST)
  assert.equal(tracks.find(t => t.title === 'Last Christmas').artist, undefined)
  assert.ok(oldFiles.every(f => fs.existsSync(f)), 'no music file is deleted')
})

test('a song outside the category folders plays in the portal', async t => {
  const api = createApiService(mediaDir, dataDir, undefined, undefined, undefined, false)
  const port = 39471
  api.start(port)
  t.after(() => api.stop())
  await new Promise(r => setTimeout(r, 300))
  const url = `http://127.0.0.1:${port}/api/portal/media`
  const song = (await (await fetch(url)).json()).find(i => i.title === 'Last Christmas')
  const res = await fetch(`${url}/${song.id}/file`, { headers: { Range: 'bytes=0-4' } })
  assert.equal(res.status, 206)
  assert.equal(await res.text(), 'sound')
  assert.equal((await fetch(`${url}/9999/file`)).status, 404)
  fs.rmSync(song.file_path)
  assert.equal((await fetch(`${url}/${song.id}/file`)).status, 404)
})
