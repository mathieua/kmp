import { randomUUID } from 'crypto'
import type { Express, Request, Response } from 'express'
import express from 'express'
import * as fs from 'fs'
import * as fsPromises from 'fs/promises'
import * as http from 'http'
import * as os from 'os'
import * as path from 'path'
import { pipeline } from 'stream/promises'
import { getDeviceId, getLyrics, getMediaItem, getMediaItems, getThemeSettings, insertMediaItem, mediaItemExistsByPath, MediaItem } from './database'

/**
 * Copying songs between the clocks of one home.
 *
 * Clocks find each other by asking every address of the local network for
 * /api/device (mDNS is unreliable on some units). The clock that has the songs
 * pushes them, one at a time, so a copy carries on with the browser closed.
 */

const APP_ID = 'kmp-clock'
const DEFAULT_PORT = 3000
const SCAN_BATCH = 128
const SCAN_TIMEOUT_MS = 1500
const CACHE_MS = 30_000
const STALL_TIMEOUT_MS = 30_000
/** Space a received song must leave free: a full SD card breaks the clock. */
const KEEP_FREE_BYTES = 300 * 1024 * 1024
const MAX_JOBS = 20
const CATEGORIES = ['lullabies', 'music', 'audiobooks']
const PARTIAL_NAME = /\.mp3\.[0-9a-f-]{36}\.part$/
const THUMBNAIL_NAME = /^[\w-]+\.jpg$/

export interface PeerDevice {
  id: string
  name: string
  hostname: string
}

interface Peer extends PeerDevice {
  /** http://host:port */
  origin: string
}

export interface CopyTarget {
  deviceId: string
  name: string
  status: 'waiting' | 'copying' | 'done' | 'error'
  copied: number
  /** Songs the other clock had already. */
  skipped: number
  failed: number
  error: string | null
}

export interface CopyJob {
  id: string
  total: number
  done: boolean
  targets: CopyTarget[]
}

/** What travels with a song, in the X-Song header. */
type SongInfo = Pick<MediaItem, 'title' | 'artist' | 'category' | 'duration_seconds' | 'thumbnail_url' | 'source_url'> & {
  relativePath: string
}

class RefusedError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export class PeerService {
  private known = new Map<string, Peer>()
  private online: Peer[] = []
  private scannedAt = 0
  private scan: Promise<Peer[]> | null = null
  private jobs = new Map<string, CopyJob>()
  private queue: Promise<void> = Promise.resolve()

  constructor(private mediaDir: string, private onSongReceived: (item: MediaItem) => void) {
    this.removeLeftovers().catch(err => console.error('[Peers] cleanup failed:', err))
  }

  /** Songs half received when the power went. */
  private async removeLeftovers(): Promise<void> {
    for (const file of await fsPromises.readdir(this.mediaDir, { recursive: true })) {
      if (PARTIAL_NAME.test(file)) await fsPromises.rm(path.join(this.mediaDir, file), { force: true })
    }
  }

  // ---- Finding the other clocks ----

  async getDevices(refresh = false): Promise<PeerDevice[]> {
    const peers = !refresh && Date.now() - this.scannedAt < CACHE_MS ? this.online : await this.discover()
    return peers.map(({ id, name, hostname }) => ({ id, name, hostname }))
  }

  private discover(): Promise<Peer[]> {
    this.scan ??= this.scanNetwork().finally(() => { this.scan = null })
    return this.scan
  }

  private async scanNetwork(): Promise<Peer[]> {
    const origins = new Set([...[...this.known.values()].map(p => p.origin), ...candidateOrigins()])
    const found = new Map<string, Peer>()
    const list = [...origins]
    for (let i = 0; i < list.length; i += SCAN_BATCH) {
      const answers = await Promise.all(list.slice(i, i + SCAN_BATCH).map(askWhoIsThere))
      for (const peer of answers) {
        if (peer && peer.id !== getDeviceId()) found.set(peer.id, peer)
      }
    }
    for (const peer of found.values()) this.known.set(peer.id, peer)
    this.online = [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
    this.scannedAt = Date.now()
    return this.online
  }

  /** The clock's current address, looking for it again if it moved. */
  private async locate(id: string): Promise<Peer | undefined> {
    const last = this.known.get(id)
    if (last && (await askWhoIsThere(last.origin))?.id === id) return last
    return (await this.discover()).find(p => p.id === id)
  }

  // ---- Sending ----

  /** Queues a copy; null when there is nothing to do. Unknown songs are dropped. */
  startCopy(mediaIds: number[], deviceIds: string[]): CopyJob | null {
    const items = [...new Set(mediaIds)].map(getMediaItem).filter((i): i is MediaItem => !!i)
    const targets = [...new Set(deviceIds)]
    if (items.length === 0 || targets.length === 0) return null

    const job: CopyJob = {
      id: randomUUID(),
      total: items.length,
      done: false,
      targets: targets.map(deviceId => ({
        deviceId, name: this.known.get(deviceId)?.name ?? 'Other clock',
        status: 'waiting', copied: 0, skipped: 0, failed: 0, error: null,
      })),
    }
    this.jobs.set(job.id, job)
    for (const old of this.jobs.values()) {
      if (this.jobs.size <= MAX_JOBS) break
      if (old.done) this.jobs.delete(old.id)
    }
    this.queue = this.queue.then(async () => {
      for (const target of job.targets) await this.copyTo(target, items)
      job.done = true
    })
    return job
  }

  getJob(id: string): CopyJob | undefined {
    return this.jobs.get(id)
  }

  private async copyTo(target: CopyTarget, items: MediaItem[]): Promise<void> {
    target.status = 'copying'
    try {
      const peer = await this.locate(target.deviceId)
      if (!peer) throw new Error('This clock is not answering. Is it on and connected to the same WiFi?')
      target.name = peer.name

      const res = await fetch(`${peer.origin}/api/portal/media`, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`Could not read its library (HTTP ${res.status})`)
      const theirs = await res.json() as (Song & { id: number })[]

      for (const item of items) {
        const same = theirs.find(song => isSameSong(song, item))
        if (same) {
          await this.sendLyrics(peer, item, same.id)
          target.skipped++
          continue
        }
        try {
          const id = await this.sendSong(peer, item)
          theirs.push({ ...item, id })
          await this.sendLyrics(peer, item, id)
          target.copied++
        } catch (err) {
          // One bad song shouldn't stop the rest; a full or vanished clock should.
          const fileProblem = (err as NodeJS.ErrnoException).code === 'ENOENT'
          const refusedOne = err instanceof RefusedError && err.status !== 507
          if (!fileProblem && !refusedOne) throw err
          console.error(`[Peers] "${item.title}" not copied to ${peer.name}:`, (err as Error).message)
          target.failed++
        }
      }
      target.status = 'done'
    } catch (err) {
      console.error(`[Peers] copy to ${target.name} stopped:`, err)
      target.status = 'error'
      target.error = err instanceof RefusedError || !(err as NodeJS.ErrnoException).code
        ? (err as Error).message
        : 'The connection to this clock was lost'
    }
  }

  /** Returns the song's id on the other clock. */
  private async sendSong(peer: Peer, item: MediaItem): Promise<number> {
    const { size } = await fsPromises.stat(item.file_path)
    const thumbnail = item.thumbnail_url ? path.basename(item.thumbnail_url) : null
    if (thumbnail && THUMBNAIL_NAME.test(thumbnail)) await this.sendThumbnail(peer, thumbnail)

    let relativePath = path.relative(this.mediaDir, item.file_path)
    if (!isSafeSongPath(relativePath)) {
      relativePath = path.join(item.category, item.artist.replace(/[/\\]/g, '-'), path.basename(item.file_path))
    }
    const info: SongInfo = {
      title: item.title, artist: item.artist, category: item.category, duration_seconds: item.duration_seconds,
      thumbnail_url: item.thumbnail_url, source_url: item.source_url, relativePath,
    }
    return postFile(`${peer.origin}/api/portal/devices/receive`, item.file_path, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(size),
      'X-Song': encodeURIComponent(JSON.stringify(info)),
    })
  }

  /**
   * What the parent chose or timed by hand, unless they also did so over there.
   * The rest the other clock finds by itself. Best effort: an older clock has no lyrics.
   */
  private async sendLyrics(peer: Peer, item: MediaItem, theirId: number): Promise<void> {
    const ours = getLyrics(item.file_path)
    if (ours?.source !== 'manual') return
    const url = `${peer.origin}/api/portal/media/${theirId}/lyrics`
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok || (await res.json() as { source?: string }).source === 'manual') return
      await fetch(url, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ text: ours.text, offsetMs: ours.offset_ms }),
      })
    } catch (err) {
      console.warn(`[Peers] lyrics of "${item.title}" not sent:`, (err as Error).message)
    }
  }

  /** Best effort: a song without its picture is still a song. */
  private async sendThumbnail(peer: Peer, name: string): Promise<void> {
    try {
      const body = await fsPromises.readFile(path.join(this.mediaDir, '.thumbnails', name))
      await fetch(`${peer.origin}/api/portal/devices/thumbnails/${name}`, {
        method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body, signal: AbortSignal.timeout(10_000),
      })
    } catch (err) {
      console.warn(`[Peers] thumbnail ${name} not sent:`, (err as Error).message)
    }
  }

  // ---- Receiving ----

  private async receive(req: Request, info: SongInfo): Promise<MediaItem> {
    const size = Number(req.headers['content-length'])
    if (!(size > 0)) throw new RefusedError(411, 'Content-Length is required')
    const { bavail, bsize } = await fsPromises.statfs(this.mediaDir)
    if (bavail * bsize - size < KEEP_FREE_BYTES) throw new RefusedError(507, 'Not enough free space on this clock')

    const wanted = path.join(this.mediaDir, info.relativePath)
    await fsPromises.mkdir(path.dirname(wanted), { recursive: true })
    // Not .mp3 until complete, so the library never shows half a song.
    const partial = `${wanted}.${randomUUID()}.part`
    try {
      await pipeline(req, fs.createWriteStream(partial, { flags: 'wx' }))
      if ((await fsPromises.stat(partial)).size !== size) throw new RefusedError(400, 'The song arrived incomplete')
      // Synchronous from here: two songs can't pick the same name.
      const dest = freePath(wanted)
      fs.renameSync(partial, dest)
      const thumbnail = info.thumbnail_url ? path.basename(info.thumbnail_url) : ''
      const hasThumbnail = THUMBNAIL_NAME.test(thumbnail) && fs.existsSync(path.join(this.mediaDir, '.thumbnails', thumbnail))
      return insertMediaItem({
        title: info.title, artist: info.artist, category: info.category, duration_seconds: info.duration_seconds,
        file_path: dest,
        thumbnail_url: hasThumbnail ? `/media/.thumbnails/${thumbnail}` : null,
        source_url: info.source_url,
      })
    } catch (err) {
      await fsPromises.rm(partial, { force: true })
      throw err
    }
  }

  // ---- Routes ----

  registerRoutes(app: Express): void {
    // How clocks recognise each other.
    app.get('/api/device', (_req: Request, res: Response) => {
      const hostname = os.hostname().split('.')[0]
      const child = getThemeSettings().childName.trim()
      res.json({ app: APP_ID, id: getDeviceId(), name: child || hostname, hostname })
    })

    // The other clocks on this network. ?refresh=1 looks again.
    app.get('/api/portal/devices', async (req: Request, res: Response) => {
      res.json(await this.getDevices(req.query.refresh === '1'))
    })

    // Body: { mediaIds: number[], deviceIds: string[] }
    app.post('/api/portal/devices/copy', (req: Request, res: Response) => {
      const mediaIds = Array.isArray(req.body?.mediaIds) ? req.body.mediaIds.filter(Number.isInteger) : []
      const job = this.startCopy(mediaIds, parseDeviceIds(req.body?.deviceIds))
      if (!job) return res.status(400).json({ error: 'Choose at least one song and one clock' })
      res.status(202).json(job)
    })

    app.get('/api/portal/devices/copy/:id', (req: Request, res: Response) => {
      const job = this.getJob(String(req.params.id))
      if (!job) return res.status(404).json({ error: 'Not found' })
      res.json(job)
    })

    // The two below are called by another clock, never by the portal.

    app.put('/api/portal/devices/thumbnails/:name', express.raw({ type: 'image/jpeg', limit: '5mb' }), async (req: Request, res: Response) => {
      const name = String(req.params.name)
      if (!THUMBNAIL_NAME.test(name) || !Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Invalid thumbnail' })
      const dest = path.join(this.mediaDir, '.thumbnails', name)
      if (!fs.existsSync(dest)) await fsPromises.writeFile(dest, req.body)
      res.status(204).send()
    })

    app.post('/api/portal/devices/receive', async (req: Request, res: Response) => {
      try {
        const info = parseSongInfo(req.headers['x-song'])
        if (!info) throw new RefusedError(400, 'Invalid song')
        const item = await this.receive(req, info)
        this.onSongReceived(item)
        res.status(201).json(item)
      } catch (err) {
        if (res.destroyed) return
        req.resume() // let the sender finish, or it never reads this answer
        res.status(err instanceof RefusedError ? err.status : 500).json({ error: (err as Error).message })
      }
    })
  }
}

/** Reads a list of device ids from a JSON body or a form field holding JSON. */
export function parseDeviceIds(value: unknown): string[] {
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return [] }
  }
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

// ---- Helpers ----

/** KMP_PEERS ("host:port,host:port") replaces the network scan, for emulators. */
function candidateOrigins(): string[] {
  if (process.env.KMP_PEERS !== undefined) {
    return process.env.KMP_PEERS.split(',').map(h => h.trim()).filter(Boolean).map(h => `http://${h}`)
  }
  const own = Object.values(os.networkInterfaces()).flat()
    .filter((a): a is os.NetworkInterfaceInfo => !!a && a.family === 'IPv4' && !a.internal && isHomeAddress(a.address))
    .map(a => a.address)
  const origins: string[] = []
  // Home networks are /24; on a larger one only the neighbouring 254 are asked.
  for (const prefix of new Set(own.map(a => a.slice(0, a.lastIndexOf('.'))))) {
    for (let n = 1; n < 255; n++) {
      if (!own.includes(`${prefix}.${n}`)) origins.push(`http://${prefix}.${n}:${DEFAULT_PORT}`)
    }
  }
  return origins
}

function isHomeAddress(ip: string): boolean {
  return /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(ip)
}

async function askWhoIsThere(origin: string): Promise<Peer | null> {
  try {
    const res = await fetch(`${origin}/api/device`, { signal: AbortSignal.timeout(SCAN_TIMEOUT_MS), redirect: 'error' })
    if (!res.ok) return null
    const d = await res.json() as Record<string, unknown>
    if (d?.app !== APP_ID || typeof d.id !== 'string' || typeof d.name !== 'string' || typeof d.hostname !== 'string') return null
    return { id: d.id, name: d.name, hostname: d.hostname, origin }
  } catch {
    return null
  }
}

type Song = Pick<MediaItem, 'title' | 'artist' | 'source_url'>

function isSameSong(a: Song, b: Song): boolean {
  if (a.source_url && a.source_url === b.source_url) return true
  const key = (s: Song) => `${s.artist}\n${s.title}`.normalize('NFC').toLowerCase()
  return key(a) === key(b)
}

/** <category>/<artist>/<song>.mp3, with nothing that climbs out of the media folder. */
function isSafeSongPath(relativePath: string): boolean {
  const parts = relativePath.split('/')
  return parts.length >= 3
    && CATEGORIES.includes(parts[0])
    && parts.every(p => p !== '' && p !== '.' && p !== '..')
    && !/[\\\0]/.test(relativePath)
    && relativePath.endsWith('.mp3')
}

function parseSongInfo(header: unknown): SongInfo | null {
  try {
    const s = JSON.parse(decodeURIComponent(String(header))) as SongInfo
    const text = (v: unknown) => typeof v === 'string' && v.trim() !== ''
    if (!text(s.title) || !text(s.artist) || !CATEGORIES.includes(s.category)) return null
    if (typeof s.relativePath !== 'string' || !isSafeSongPath(s.relativePath)) return null
    return {
      title: s.title, artist: s.artist, category: s.category, relativePath: s.relativePath,
      duration_seconds: Number(s.duration_seconds) || 0,
      thumbnail_url: typeof s.thumbnail_url === 'string' ? s.thumbnail_url : null,
      source_url: typeof s.source_url === 'string' ? s.source_url : null,
    }
  } catch {
    return null
  }
}

/** `song.mp3`, or `song-2.mp3`… when another song has that name. */
function freePath(wanted: string): string {
  const base = wanted.replace(/\.mp3$/, '')
  let candidate = wanted
  for (let n = 2; fs.existsSync(candidate) || mediaItemExistsByPath(candidate); n++) candidate = `${base}-${n}.mp3`
  return candidate
}

/** Streams the file, so an audiobook never sits in the Pi's memory. Returns the new song's id. */
function postFile(url: string, filePath: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const file = fs.createReadStream(filePath)
    const req = http.request(url, { method: 'POST', headers, timeout: STALL_TIMEOUT_MS }, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', d => { body += d })
      res.on('error', reject)
      res.on('end', () => {
        file.destroy()
        if (res.statusCode === 201) {
          try { return resolve(Number((JSON.parse(body) as { id?: number }).id)) } catch { return reject(new Error('Unexpected answer from this clock')) }
        }
        let message = `HTTP ${res.statusCode}`
        try { message = (JSON.parse(body) as { error?: string }).error ?? message } catch { /* not JSON */ }
        reject(new RefusedError(res.statusCode ?? 0, message))
      })
    })
    req.on('timeout', () => req.destroy(new Error('This clock stopped answering')))
    req.on('error', err => { file.destroy(); reject(err) })
    file.on('error', err => req.destroy(err))
    file.pipe(req)
  })
}
