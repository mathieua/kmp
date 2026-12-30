import Database from 'better-sqlite3'
import * as path from 'path'
import * as fs from 'fs'
import * as os from 'os'
import { randomUUID } from 'crypto'

export interface Alarm {
  /** 1 = Monday to Friday, 2 = weekend. Both always exist. */
  id: number
  time: string
  enabled: boolean
  /** Weekdays it rings on, 0 = Sunday. Never empty. */
  days: number[]
  sound_path: string | null
  snooze_minutes: number
  auto_dismiss_minutes: number
  created_at: string
}

export interface MediaItem {
  id: number
  title: string
  artist: string
  category: 'lullabies' | 'music' | 'audiobooks'
  duration_seconds: number
  file_path: string
  thumbnail_url: string | null
  source_url: string | null
  created_at: string
}

export interface ImportJob {
  id: number
  youtube_url: string
  status: 'pending' | 'downloading' | 'converting' | 'complete' | 'error'
  progress_percent: number
  error_message: string | null
  media_item_id: number | null
  created_at: string
}

let db: Database.Database

export function initDatabase(dataDir: string, migrationsDir?: string): void {
  const dbPath = path.join(dataDir, 'portal.db')
  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS media_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('lullabies', 'music', 'audiobooks')),
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      file_path TEXT NOT NULL UNIQUE,
      thumbnail_url TEXT,
      source_url TEXT,
      created_at DATETIME NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS alarms (
      id INTEGER PRIMARY KEY,
      time TEXT NOT NULL DEFAULT '07:00',
      enabled INTEGER NOT NULL DEFAULT 0,
      sound_path TEXT,
      snooze_minutes INTEGER NOT NULL DEFAULT 5,
      auto_dismiss_minutes INTEGER NOT NULL DEFAULT 5,
      created_at DATETIME NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS import_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      youtube_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'downloading', 'converting', 'complete', 'error')),
      progress_percent INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      media_item_id INTEGER REFERENCES media_items(id),
      created_at DATETIME NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS device (
      id INTEGER PRIMARY KEY,
      hostname_onboarded INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Playlists are created in the parent portal; the clock only browses them.
    -- Items reference songs by file path (the id the clock's library uses).
    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS playlist_items (
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, file_path)
    );

    -- ffprobe results, keyed by file and invalidated by mtime/size so a
    -- Pi doesn't re-probe every song on every boot.
    CREATE TABLE IF NOT EXISTS track_meta (
      file_path TEXT PRIMARY KEY,
      mtime_ms INTEGER NOT NULL,
      size INTEGER NOT NULL,
      duration REAL NOT NULL DEFAULT 0,
      artist TEXT,
      album TEXT
    );

    -- One row per song that was looked up. No text = nothing was found, or the
    -- parent removed it. A lookup never replaces "manual" rows.
    CREATE TABLE IF NOT EXISTS lyrics (
      file_path TEXT PRIMARY KEY,
      text TEXT,
      offset_ms INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'auto' CHECK(source IN ('auto', 'manual')),
      checked_at INTEGER NOT NULL
    );
  `)

  // Migrate existing alarms table if sound_path column is missing
  try {
    db.exec(`ALTER TABLE alarms ADD COLUMN sound_path TEXT`)
  } catch {
    // Column already exists — no-op
  }

  // Per-release migrations (migrations/NNN-name.sql, shipped inside the
  // release). Each runs once, in order, in a transaction; a failure throws,
  // the backend fails its post-update health check, and the OTA updater
  // rolls back both the code and the pre-update DB snapshot.
  if (migrationsDir) runMigrations(migrationsDir)

  // Seed the device row once. Existing devices (already named before this
  // feature shipped, e.g. leo-clock) are marked onboarded immediately so
  // they're never prompted — only names still matching the factory pattern
  // ("kmp" or "kmp-<anything>", case-insensitive) start unonboarded.
  const existing = db.prepare('SELECT id FROM device WHERE id = 1').get()
  if (!existing) {
    const looksFactory = /^kmp(-.*)?$/i.test(os.hostname())
    db.prepare('INSERT INTO device (id, hostname_onboarded) VALUES (1, ?)').run(looksFactory ? 0 : 1)
  }
}

function runMigrations(dir: string): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT (datetime(\'now\')))')
  if (!fs.existsSync(dir)) return
  const applied = new Set((db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map(r => r.name))
  const pending = fs.readdirSync(dir).filter(f => f.endsWith('.sql') && !applied.has(f)).sort()
  for (const file of pending) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(file)
    })()
    console.log(`[DB] applied migration ${file}`)
  }
}

// ---- Media Items ----

export function getMediaItems(filters: { category?: string; artist?: string } = {}): MediaItem[] {
  let query = 'SELECT * FROM media_items WHERE 1=1'
  const params: string[] = []
  if (filters.category) {
    query += ' AND category = ?'
    params.push(filters.category)
  }
  if (filters.artist) {
    query += ' AND artist = ?'
    params.push(filters.artist)
  }
  query += ' ORDER BY artist, title'
  return db.prepare(query).all(...params) as MediaItem[]
}

export function getMediaItem(id: number): MediaItem | undefined {
  return db.prepare('SELECT * FROM media_items WHERE id = ?').get(id) as MediaItem | undefined
}

export function insertMediaItem(item: Omit<MediaItem, 'id' | 'created_at'>): MediaItem {
  const stmt = db.prepare(`
    INSERT INTO media_items (title, artist, category, duration_seconds, file_path, thumbnail_url, source_url)
    VALUES (@title, @artist, @category, @duration_seconds, @file_path, @thumbnail_url, @source_url)
  `)
  const result = stmt.run(item)
  return getMediaItem(result.lastInsertRowid as number)!
}

export function updateMediaItem(id: number, patch: Partial<Pick<MediaItem, 'title' | 'artist' | 'category'>>): MediaItem | undefined {
  const fields = Object.keys(patch).map(k => `${k} = @${k}`).join(', ')
  if (!fields) return getMediaItem(id)
  db.prepare(`UPDATE media_items SET ${fields} WHERE id = @id`).run({ ...patch, id })
  return getMediaItem(id)
}

export function deleteMediaItem(id: number): void {
  db.transaction(() => {
    // An import job still pointing at the song would block its deletion.
    db.prepare('UPDATE import_jobs SET media_item_id = NULL WHERE media_item_id = ?').run(id)
    db.prepare('DELETE FROM lyrics WHERE file_path = (SELECT file_path FROM media_items WHERE id = ?)').run(id)
    db.prepare('DELETE FROM media_items WHERE id = ?').run(id)
  })()
}

export function mediaItemExistsByPath(filePath: string): boolean {
  return !!db.prepare('SELECT id FROM media_items WHERE file_path = ?').get(filePath)
}

export function getCategories(): { category: string; count: number }[] {
  return db.prepare(`
    SELECT category, COUNT(*) as count FROM media_items GROUP BY category ORDER BY category
  `).all() as { category: string; count: number }[]
}

export function getArtists(category?: string): { artist: string; count: number }[] {
  if (category) {
    return db.prepare(`
      SELECT artist, COUNT(*) as count FROM media_items WHERE category = ? GROUP BY artist ORDER BY artist
    `).all(category) as { artist: string; count: number }[]
  }
  return db.prepare(`
    SELECT artist, COUNT(*) as count FROM media_items GROUP BY artist ORDER BY artist
  `).all() as { artist: string; count: number }[]
}

// ---- Import Jobs ----

export function createImportJob(youtubeUrl: string): ImportJob {
  const result = db.prepare(`
    INSERT INTO import_jobs (youtube_url) VALUES (?)
  `).run(youtubeUrl)
  return getImportJob(result.lastInsertRowid as number)!
}

export function getImportJob(id: number): ImportJob | undefined {
  return db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(id) as ImportJob | undefined
}

export function getImportJobs(limit = 20): ImportJob[] {
  return db.prepare('SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT ?').all(limit) as ImportJob[]
}

export function updateImportJob(id: number, patch: Partial<Pick<ImportJob, 'status' | 'progress_percent' | 'error_message' | 'media_item_id'>>): void {
  const fields = Object.keys(patch).map(k => `${k} = @${k}`).join(', ')
  if (!fields) return
  db.prepare(`UPDATE import_jobs SET ${fields} WHERE id = @id`).run({ ...patch, id })
}

// ---- Alarms ----

const ALARM_DAYS: Record<number, number[]> = { 1: [1, 2, 3, 4, 5], 2: [0, 6] }

export type AlarmPatch = Partial<Pick<Alarm, 'time' | 'enabled' | 'sound_path' | 'days'>>

export function getAlarms(): Alarm[] {
  const insert = db.prepare('INSERT OR IGNORE INTO alarms (id, time, enabled, days) VALUES (?, ?, 0, ?)')
  insert.run(1, '07:00', ALARM_DAYS[1].join(''))
  insert.run(2, '09:00', ALARM_DAYS[2].join(''))
  const rows = db.prepare('SELECT * FROM alarms WHERE id IN (1, 2) ORDER BY id').all() as (Omit<Alarm, 'enabled' | 'days'> & { enabled: number; days: string })[]
  return rows.map(row => ({ ...row, enabled: row.enabled === 1, days: [...row.days].map(Number) }))
}

/** Changes only what the patch holds. Days outside this alarm's half of the week are dropped. */
export function updateAlarm(id: number, patch: AlarmPatch): Alarm[] {
  const current = getAlarms().find(a => a.id === id)
  if (!current) throw new Error(`No alarm ${id}`)
  const days = ALARM_DAYS[id].filter(d => patch.days?.includes(d))
  const next = { ...current, ...patch, days: days.length > 0 ? days : current.days }
  db.prepare('UPDATE alarms SET time = @time, enabled = @enabled, sound_path = @sound_path, days = @days WHERE id = @id')
    .run({ id, time: next.time, enabled: next.enabled ? 1 : 0, sound_path: next.sound_path, days: next.days.join('') })
  return getAlarms()
}

// ---- Device ----

export function isHostnameOnboarded(): boolean {
  const row = db.prepare('SELECT hostname_onboarded FROM device WHERE id = 1').get() as { hostname_onboarded: number } | undefined
  return row?.hostname_onboarded === 1
}

export function setHostnameOnboarded(): void {
  db.prepare('UPDATE device SET hostname_onboarded = 1 WHERE id = 1').run()
}

// ---- Settings ----

// Fallback when the parent has never touched the setting.
export const FALLBACK_DEFAULT_VOLUME = 50

function getSetting(key: string): string | undefined {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value
}

function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

/** Identifies this clock to the others; made up once, survives a rename. */
export function getDeviceId(): string {
  let id = getSetting('device_id')
  if (!id) setSetting('device_id', id = randomUUID())
  return id
}

/** Volume the clock starts at, and the loudest the alarm fades up to (0-100). */
export function getDefaultVolume(): number {
  const n = Number(getSetting('default_volume'))
  return Number.isFinite(n) && getSetting('default_volume') !== undefined
    ? Math.max(0, Math.min(100, Math.round(n)))
    : FALLBACK_DEFAULT_VOLUME
}

export function setDefaultVolume(volume: number): number {
  const v = Math.max(0, Math.min(100, Math.round(volume)))
  setSetting('default_volume', String(v))
  return v
}

/**
 * Multiplier applied to BH1750 lux readings before they pick a screen
 * brightness. Compensates for an enclosure that shades the sensor: mp5's
 * enclosure passes ~1 % of room light, so it uses ~100. No UI — set per unit
 * in the `settings` table (key `light_sensor_gain`); defaults to 1.
 */
export function getLightSensorGain(): number {
  const n = Number(getSetting('light_sensor_gain'))
  return Number.isFinite(n) && n > 0 ? n : 1
}

/** Seconds without input before the clock sleeps (0 = never), or null if never set. */
export function getIdleSeconds(): number | null {
  const raw = getSetting('idle_seconds')
  const n = Number(raw)
  return raw !== undefined && Number.isFinite(n) && n >= 0 ? n : null
}

export function setIdleSeconds(seconds: number): number {
  const v = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0
  setSetting('idle_seconds', String(v))
  return v
}

export interface ThemeSettings {
  /** Theme folder name or colour theme; null = never chosen on this unit. */
  theme: string | null
  childName: string
  /** 'HH:MM' */
  dayAt: string
  eveningAt: string
}

export function getThemeSettings(): ThemeSettings {
  return {
    theme: getSetting('theme') || null,
    childName: getSetting('child_name') ?? '',
    dayAt: getSetting('day_at') ?? '07:00',
    eveningAt: getSetting('evening_at') ?? '19:00',
  }
}

export function saveThemeSettings(patch: Partial<ThemeSettings>): void {
  db.transaction(() => {
    if (patch.theme !== undefined) setSetting('theme', patch.theme ?? '')
    if (patch.childName !== undefined) setSetting('child_name', patch.childName)
    if (patch.dayAt !== undefined) setSetting('day_at', patch.dayAt)
    if (patch.eveningAt !== undefined) setSetting('evening_at', patch.eveningAt)
  })()
}

// ---- Track metadata cache ----

export interface TrackMeta {
  file_path: string
  mtime_ms: number
  size: number
  duration: number
  artist: string | null
  album: string | null
}

export function getTrackMeta(filePath: string): TrackMeta | undefined {
  return db.prepare('SELECT * FROM track_meta WHERE file_path = ?').get(filePath) as TrackMeta | undefined
}

export function upsertTrackMeta(meta: TrackMeta): void {
  db.prepare(`
    INSERT INTO track_meta (file_path, mtime_ms, size, duration, artist, album)
    VALUES (@file_path, @mtime_ms, @size, @duration, @artist, @album)
    ON CONFLICT(file_path) DO UPDATE SET
      mtime_ms = @mtime_ms, size = @size, duration = @duration, artist = @artist, album = @album
  `).run(meta)
}

// ---- Lyrics ----

export interface LyricsRow {
  file_path: string
  /** LRC, or plain words when nobody timed them yet. Null = none found, or removed by the parent. */
  text: string | null
  /** Added to every line's time; positive = later. */
  offset_ms: number
  source: 'auto' | 'manual'
  checked_at: number
}

export function getLyrics(filePath: string): LyricsRow | undefined {
  return db.prepare('SELECT * FROM lyrics WHERE file_path = ?').get(filePath) as LyricsRow | undefined
}

export function saveLyrics(row: LyricsRow): void {
  db.prepare(`
    INSERT OR REPLACE INTO lyrics (file_path, text, offset_ms, source, checked_at)
    VALUES (@file_path, @text, @offset_ms, @source, @checked_at)
  `).run(row)
}

export function deleteLyrics(filePath: string): void {
  db.prepare('DELETE FROM lyrics WHERE file_path = ?').run(filePath)
}

// ---- Playlists ----

export interface Playlist {
  id: number
  name: string
  /** Song file paths, in play order. */
  paths: string[]
}

export function getPlaylists(): Playlist[] {
  const rows = db.prepare('SELECT id, name FROM playlists ORDER BY name COLLATE NOCASE').all() as { id: number; name: string }[]
  const items = db.prepare('SELECT playlist_id, file_path FROM playlist_items ORDER BY playlist_id, position')
    .all() as { playlist_id: number; file_path: string }[]
  return rows.map(r => ({ ...r, paths: items.filter(i => i.playlist_id === r.id).map(i => i.file_path) }))
}

export function getPlaylist(id: number): Playlist | undefined {
  return getPlaylists().find(p => p.id === id)
}

export function createPlaylist(name: string, paths: string[] = []): Playlist {
  const id = db.prepare('INSERT INTO playlists (name) VALUES (?)').run(name).lastInsertRowid as number
  setPlaylistItems(id, paths)
  return getPlaylist(id)!
}

export function renamePlaylist(id: number, name: string): void {
  db.prepare('UPDATE playlists SET name = ? WHERE id = ?').run(name, id)
}

export function deletePlaylist(id: number): void {
  db.prepare('DELETE FROM playlists WHERE id = ?').run(id)
}

/** Replaces the playlist's songs with `paths` (duplicates dropped, order kept). */
export function setPlaylistItems(id: number, paths: string[]): void {
  const insert = db.prepare('INSERT INTO playlist_items (playlist_id, file_path, position) VALUES (?, ?, ?)')
  db.transaction(() => {
    db.prepare('DELETE FROM playlist_items WHERE playlist_id = ?').run(id)
    ;[...new Set(paths)].forEach((p, i) => insert.run(id, p, i))
  })()
}
