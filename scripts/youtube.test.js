// Run after a build, with Electron's Node (better-sqlite3 is built for it):
// ELECTRON_RUN_AS_NODE=1 npx electron --test scripts/youtube.test.js
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { downloadAudio, fetchVideoInfo } = require('../dist/electron/services/youtube')
const { createApiService } = require('../dist/electron/services/api')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kmp-youtube-'))
const realPath = process.env.PATH
test.after(() => { process.env.PATH = realPath; fs.rmSync(root, { recursive: true, force: true }) })

// A stand-in for yt-dlp: fails `failures` times per video with `error`, then writes the MP3.
function fakeYtdlp(failures, error) {
  const bin = fs.mkdtempSync(path.join(root, 'bin-'))
  fs.writeFileSync(path.join(bin, 'yt-dlp'), `#!/bin/sh
prev=; for a in "$@"; do [ "$prev" = -o ] && out="$a"; prev="$a"; done
log="${bin}/$(echo "$prev" | tr -c 'A-Za-z0-9' _)"; echo x >> "$log"
echo "WARNING: something harmless" >&2
if [ $(wc -l < "$log") -le ${failures} ]; then echo "${error}" >&2; exit 1; fi
echo "[download]  50.0% of 3MiB"
[ -n "$out" ] && echo sound > "$(echo "$out" | sed 's/%(ext)s/mp3/')"
exit 0
`, { mode: 0o755 })
  process.env.PATH = `${bin}:${realPath}`
  return url => fs.readFileSync(path.join(bin, `${url}\n`.replace(/[^A-Za-z0-9]/g, '_')), 'utf8').split('\n').length - 1
}
const FORBIDDEN = 'ERROR: unable to download video data: HTTP Error 403: Forbidden'
const URL1 = 'https://www.youtube.com/watch?v=aaaaaaaaaaa'
const out = name => path.join(root, `${name}.%(ext)s`)

test('a refused download is tried again', async () => {
  const attempts = fakeYtdlp(2, FORBIDDEN)
  const percents = []
  await downloadAudio(URL1, out('retry'), { onProgress: p => percents.push(p) }, [1, 1])
  assert.equal(attempts(URL1), 3)
  assert.deepEqual(percents, [50])
  assert.ok(fs.existsSync(path.join(root, 'retry.mp3')))
})

test('it gives up after the last try, with a readable reason', async () => {
  const attempts = fakeYtdlp(99, FORBIDDEN)
  await assert.rejects(downloadAudio(URL1, out('no'), {}, [1, 1]), /YouTube refused the download/)
  assert.equal(attempts(URL1), 3)
})

test('a video that does not exist is not tried again', async () => {
  const attempts = fakeYtdlp(99, 'ERROR: [youtube] aaaaaaaaaaa: Video unavailable')
  await assert.rejects(downloadAudio(URL1, out('no'), {}, [1, 1]), { message: 'aaaaaaaaaaa: Video unavailable' })
  assert.equal(attempts(URL1), 1)
})

test('a missing yt-dlp is reported, not a crash', async () => {
  process.env.PATH = root
  await assert.rejects(downloadAudio(URL1, out('no'), {}, [1]), /not installed/)
  await assert.rejects(fetchVideoInfo(URL1), /not installed/)
})

test('songs queued together all arrive when each is refused once', async t => {
  fakeYtdlp(1, FORBIDDEN)
  const mediaDir = path.join(root, 'media'), dataDir = path.join(root, 'data')
  fs.mkdirSync(mediaDir); fs.mkdirSync(dataDir)
  const api = createApiService(mediaDir, dataDir, undefined, undefined, undefined, false)
  const port = 39472
  api.start(port)
  t.after(() => api.stop())
  const base = `http://127.0.0.1:${port}/api/portal`
  const start = async (v, title) => (await (await fetch(`${base}/youtube/import`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${v}`, title, artist: 'A', category: 'music' }),
  })).json()).jobId
  const ids = [await start('bbbbbbbbbbb', 'One'), await start('ccccccccccc', 'Two')]
  let jobs
  for (const end = Date.now() + 30000; Date.now() < end; await new Promise(r => setTimeout(r, 200))) {
    jobs = await Promise.all(ids.map(async id => (await fetch(`${base}/youtube/jobs/${id}`)).json()))
    if (jobs.every(j => ['complete', 'error'].includes(j.status))) break
  }
  assert.deepEqual(jobs.map(j => j.status), ['complete', 'complete'])
  assert.deepEqual(fs.readdirSync(path.join(mediaDir, 'music/A')).sort(), ['one.mp3', 'two.mp3'])
})
