import { EventEmitter } from 'events'
import {
  deleteLyrics, getLyrics, getMediaItem, getMediaItems, getTrackMeta, saveLyrics, LyricsRow, MediaItem,
} from './database'
import { probe } from './library'
import { UNKNOWN_ARTIST } from './mediaScan'
import { LyricLine, LyricsCandidate, parseLrc, pickMatch, Search, searchesFor } from './lrc'

const API = 'https://lrclib.net/api'
// They ask clients to name themselves; this says nothing about the family.
const USER_AGENT = 'synced-lyrics-client/1.0'
const REQUEST_GAP_MS = 1500
const REQUEST_TIMEOUT_MS = 15_000
const START_DELAY_MS = 60_000
const RETRY_MS = 15 * 60_000
const NEW_SONG_DELAY_MS = 5000
/** Songs without synced lyrics are asked for again: people keep adding them. */
const RECHECK_MS = 30 * 24 * 3600_000
export const MAX_LYRICS_CHARS = 50_000

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

export async function searchLyrics(search: Search): Promise<LyricsCandidate[]> {
  const params = new URLSearchParams({ track_name: search.title })
  if (search.artist) params.set('artist_name', search.artist)
  const res = await fetch(`${API}/search?${params}`, {
    headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`The lyrics service answered HTTP ${res.status}`)
  const found = await res.json() as Record<string, unknown>[]
  if (!Array.isArray(found)) return []
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  return found.map(f => ({
    title: str(f.trackName), artist: str(f.artistName), album: str(f.albumName), duration: Number(f.duration) || 0,
    text: str(f.syncedLyrics) || str(f.plainLyrics), synced: str(f.syncedLyrics) !== '',
  })).filter(c => c.text !== '' && c.text.length <= MAX_LYRICS_CHARS)
}

/** Finds lyrics for the library in the background and keeps them on the clock. Emits 'change' (filePath). */
export class LyricsService extends EventEmitter {
  private enabled = false
  private running = false
  private again = false
  private timer: NodeJS.Timeout | null = null

  /** Starts looking songs up by itself; without this only the portal's searches go out. */
  start(): void {
    this.enabled = true
    this.schedule(START_DELAY_MS)
  }

  stop(): void {
    this.enabled = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  /** Songs were added or renamed. */
  libraryChanged(): void {
    this.schedule(NEW_SONG_DELAY_MS)
  }

  /** What the clock can sing along to; null without synced lyrics. */
  linesFor(filePath: string): LyricLine[] | null {
    const row = getLyrics(filePath)
    if (!row?.text) return null
    const lines = parseLrc(row.text)
    if (!lines.some(l => l.text)) return null
    return lines.map(l => ({ ...l, time: Math.max(0, l.time + row.offset_ms / 1000) }))
  }

  /** From the portal. No text = no lyrics for this song. */
  setManual(filePath: string, text: string | null, offsetMs: number): LyricsRow {
    const row: LyricsRow = {
      file_path: filePath, text: text?.trim() || null, offset_ms: offsetMs, source: 'manual', checked_at: Date.now(),
    }
    saveLyrics(row)
    this.emit('change', filePath)
    return row
  }

  /** The song got another title or artist, so a lookup may find something else now. */
  songRenamed(filePath: string): void {
    if (getLyrics(filePath)?.source === 'manual') return
    deleteLyrics(filePath)
    this.emit('change', filePath)
    this.libraryChanged()
  }

  private schedule(ms: number): void {
    if (!this.enabled) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { void this.run() }, ms)
  }

  private async run(): Promise<void> {
    if (this.running) { this.again = true; return }
    this.running = true
    let next = RECHECK_MS / 30   // once a day
    try {
      for (const item of getMediaItems().filter(i => i.category !== 'audiobooks')) {
        if (!this.enabled) return
        if (this.isDue(item.file_path)) await this.lookUp(item)
      }
    } catch (err) {
      // Offline, or asked to slow down: nothing was saved for this song, so it comes first next time.
      console.warn('[lyrics] lookup stopped:', (err as Error).message)
      next = RETRY_MS
    } finally {
      this.running = false
      this.schedule(this.again ? NEW_SONG_DELAY_MS : next)
      this.again = false
    }
  }

  private isDue(filePath: string): boolean {
    const row = getLyrics(filePath)
    if (!row) return true
    if (row.source === 'manual' || (row.text && parseLrc(row.text).length > 0)) return false
    return Date.now() - row.checked_at > RECHECK_MS
  }

  private async lookUp(item: MediaItem): Promise<void> {
    const duration = getTrackMeta(item.file_path)?.duration || (await probe(item.file_path))?.duration || 0
    let match: LyricsCandidate | null = null
    if (duration) {
      for (const search of searchesFor(item.title, item.artist === UNKNOWN_ARTIST ? undefined : item.artist)) {
        const found = pickMatch(await searchLyrics(search), search, duration)
        await wait(REQUEST_GAP_MS)
        if (found && (!match || found.synced)) match = found
        if (match?.synced) break
      }
    }
    // Don't save results for a song that changed while the request was in flight.
    const current = getMediaItem(item.id)
    if (!current || current.file_path !== item.file_path || current.title !== item.title || current.artist !== item.artist
      || current.category === 'audiobooks' || getLyrics(item.file_path)?.source === 'manual') return
    saveLyrics({ file_path: item.file_path, text: match?.text ?? null, offset_ms: 0, source: 'auto', checked_at: Date.now() })
    this.emit('change', item.file_path)
  }
}
