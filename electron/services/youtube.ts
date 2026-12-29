import { spawn } from 'child_process'

// YouTube refuses a download now and then (HTTP 403) and accepts the same one
// moments later, so those are tried again before giving up.
const RETRY_DELAYS_MS = [5_000, 15_000]
const TRANSIENT = /HTTP Error (403|5\d\d)|timed? ?out|connection (reset|refused|aborted)|remote end closed|IncompleteRead|temporary failure in name resolution|network is unreachable/i

// yt-dlp uses Deno by itself when it is installed (setup-pi.sh does that);
// this also allows Node, from version 22.
const RUNTIME_ARGS = ['--js-runtimes', 'node']

export interface DownloadEvents {
  onProgress?: (percent: number) => void
  onConverting?: () => void
}

/** Saves the audio of `url` as MP3; `output` is a yt-dlp template ending in .%(ext)s. */
export async function downloadAudio(
  url: string, output: string, events: DownloadEvents = {}, retryDelays = RETRY_DELAYS_MS
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await downloadOnce(url, output, events)
    } catch (err) {
      const message = (err as Error).message
      console.error(`[yt-dlp] attempt ${attempt + 1} failed: ${message}`)
      if (attempt >= retryDelays.length || !TRANSIENT.test(message)) throw new Error(explain(message))
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]))
    }
  }
}

async function downloadOnce(url: string, output: string, { onProgress, onConverting }: DownloadEvents): Promise<void> {
  await runYtdlp([
    '-x', '--audio-format', 'mp3', '--audio-quality', '128K',
    '--add-metadata',
    '--no-playlist',
    ...RUNTIME_ARGS,
    '--progress', '--newline',
    '-o', output,
    url,
  ], line => {
    const match = /\[download\]\s+([\d.]+)%/.exec(line)
    if (match) onProgress?.(Math.round(parseFloat(match[1])))
    if (line.includes('[ffmpeg]') || line.includes('Destination')) onConverting?.()
    console.log('[yt-dlp stdout]', line)
  })
}

export async function fetchVideoInfo(url: string): Promise<Record<string, unknown>> {
  const lines: string[] = []
  try {
    await runYtdlp(['--dump-json', '--no-playlist', ...RUNTIME_ARGS, url], line => lines.push(line))
  } catch (err) {
    throw new Error(explain((err as Error).message))
  }
  try { return JSON.parse(lines.join('\n')) } catch { throw new Error('Failed to parse yt-dlp output') }
}

/** Rejects with yt-dlp's own ERROR line. */
function runYtdlp(args: string[], onLine: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args)
    proc.stdout.setEncoding('utf8')
    proc.stderr.setEncoding('utf8')
    let rest = ''
    let stderr = ''
    proc.stdout.on('data', (d: string) => {
      const lines = (rest + d).split('\n')
      rest = lines.pop()!
      lines.forEach(onLine)
    })
    proc.stderr.on('data', (d: string) => { stderr += d })
    proc.on('error', reject) // yt-dlp is not installed
    proc.on('close', code => {
      if (rest) onLine(rest)
      if (code === 0) return resolve()
      const errors = stderr.split('\n').filter(l => l.startsWith('ERROR:'))
      reject(new Error(errors.pop() ?? `yt-dlp exited with code ${code}`))
    })
  })
}

function explain(message: string): string {
  if (message.includes('ENOENT')) return 'yt-dlp is not installed on this clock'
  if (/HTTP Error 403/.test(message)) return 'YouTube refused the download. Try again in a few minutes.'
  if (TRANSIENT.test(message)) return 'Could not reach YouTube. Check the WiFi and try again.'
  return message.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '')
}
