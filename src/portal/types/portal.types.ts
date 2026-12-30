export type Category = 'lullabies' | 'music' | 'audiobooks'

export interface MediaItem {
  id: number
  title: string
  artist: string
  category: Category
  duration_seconds: number
  file_path: string
  thumbnail_url: string | null
  source_url: string | null
  created_at: string
}

export type { LyricsCandidate } from '../../../electron/services/lrc'

export interface SongLyrics {
  /** LRC when synced, otherwise the words alone. */
  text: string | null
  /** Positive = shown later. */
  offsetMs: number
  source: 'auto' | 'manual' | null
  synced: boolean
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

export interface YoutubePrefetch {
  title: string
  artist: string
  durationSeconds: number
  thumbnailUrl: string | null
}

/** Another clock on the home network. */
export interface PeerDevice {
  id: string
  name: string
  hostname: string
}

export interface CopyTarget {
  deviceId: string
  name: string
  status: 'waiting' | 'copying' | 'done' | 'error'
  copied: number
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

/** A new song, and the job copying it to other clocks if that was asked. */
export type UploadedItem = MediaItem & { copyJobId: string | null }

export interface UsbDevice {
  mountPath: string
  label: string
  totalBytes: number
  freeBytes: number
}

export interface DiffEntry {
  relativePath: string
  sizeBytes: number
}

export interface SyncDiff {
  toCopy: DiffEntry[]
  toSkip: { relativePath: string }[]
  orphans: DiffEntry[]
}

export interface SyncProgress {
  copied: number
  total: number
  currentFile: string
  bytesPerSecond: number
}

export interface SyncSummary {
  copied: number
  skipped: number
  deleted: number
  durationSeconds: number
}

export type SyncStatus = 'idle' | 'reviewing' | 'syncing' | 'complete' | 'error'

export interface UpdateStatus {
  currentVersion: string
  supported: boolean
  state: 'idle' | 'checking' | 'updating'
  lastCheck: string | null
  lastCheckError: string | null
  available: { version: string; changelog: string; publishedAt: string | null } | null
  lastResult: { status: 'success' | 'failed' | 'rolled_back'; version: string; message: string; at: string } | null
}

export interface ThemeSettings {
  /** null = never chosen on this clock */
  theme: string | null
  childName: string
  /** 'HH:MM' */
  dayAt: string
  eveningAt: string
}

export interface ThemeStatus extends ThemeSettings {
  mood: 'day' | 'evening'
  available: { id: string; name: string; colors: string[] }[]
}
