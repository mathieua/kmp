import type { LyricLine } from '../../electron/services/lrc'

export interface Track {
  id: string
  filename: string
  filepath: string
  title: string
  artist?: string
  album?: string
  artwork?: string
  duration?: number
  loop?: boolean
  /** From the Sleep list: starting one also starts the sleep timer. */
  sleep?: boolean
}

export type { LyricLine } from '../../electron/services/lrc'

export interface Playlist {
  id: number
  name: string
  /** Song file paths, in play order. */
  paths: string[]
}

export interface PlaybackState {
  isPlaying: boolean
  isMuted?: boolean
  currentTrack: Track | null
  position: number
  /** False while paused, and while the song is still starting up. */
  advancing: boolean
  duration: number
  volume: number
  queue: Track[]
  queueIndex: number
  /** Seconds left on the sleep timer; null = off. */
  sleepSeconds: number | null
}

export interface UsbDevice {
  mountPath: string
  label: string
  totalBytes: number
  freeBytes: number
}

export interface SyncDiff {
  toCopy: { relativePath: string; sizeBytes: number }[]
  toSkip: { relativePath: string }[]
  orphans: { relativePath: string; sizeBytes: number }[]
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

export type SyncStatus = 'idle' | 'syncing' | 'complete' | 'error'

export interface WifiNetwork {
  ssid: string
  security: string
  signal: number
  inUse: boolean
}

export interface WifiStatus {
  apMode: boolean
  hotspotIp: string | null
  hotspotSsid: string | null
  hostname: string | null
  /** Set while the hotspot opened from the WiFi menu is up. */
  phoneSetup: { state: 'waiting' | 'connecting' | 'failed' } | null
}

export interface WifiConnection {
  connected: boolean
  ssid: string | null
  signal: number   // 0-100
}

export interface BatteryStatus {
  level: number    // 0-100
  charging: boolean
  state: 'charging' | 'discharging' | 'full' | 'idle'
  voltage: number  // V
  current: number  // A, positive = charging
  power: number    // W, absolute
  externalPower: boolean
  minutesRemaining: number | null  // to empty (discharging) or full (charging)
}

export interface Alarm {
  /** 1 = Monday to Friday, 2 = weekend. Both always exist. */
  id: number
  time: string      // 'HH:MM'
  enabled: boolean
  /** Weekdays it rings on, 0 = Sunday. Never empty. */
  days: number[]
  sound_path: string | null
  snooze_minutes: number
  auto_dismiss_minutes: number
}

export type AlarmPatch = Partial<Pick<Alarm, 'time' | 'enabled' | 'sound_path' | 'days'>>

// Mirrors electron/services/theme.ts and clock.ts
export type Mood = 'day' | 'evening'

export interface MoodTokens {
  ground: string
  ink: string
  accent: string
  surface: string
  decor?: Record<string, string | boolean>
}

export type DayPart = 'night' | 'morning' | 'noon' | 'afternoon' | 'evening' | 'bedtime'

export interface ThemeCopy {
  /** The theme's own lines, added to the shared ones in src/themes/greetings.ts. */
  greetings?: Partial<Record<DayPart, string[]>>
  wakeUp?: string
  nowPlaying: string
  sleepHint: string
}

export interface Theme {
  id: string
  name: string
  fonts: { display: string; body: string }
  copy: ThemeCopy
  /** English texts; without them the theme stays in French. */
  copyEn?: ThemeCopy
  moods: Record<Mood, MoodTokens>
  sleep: { ground: string; inkMin: string; inkMax: string; hint?: string; decorOpacity: [number, number] }
  decor: Record<string, string>
  images: Record<string, string | null>
}

export interface ThemeState {
  theme: string | null
  childName: string
  dayAt: string
  eveningAt: string
  /** null = one of the colour themes (PALETTES in App.tsx). */
  active: Theme | null
  mood: Mood
  available: { id: string; name: string; colors: string[] }[]
}

export interface ClockState {
  base: number
  virtual: number
  rate: number
}

export type PowerEvent = 'hold' | 'cancel' | 'shutdown' | 'restart'

export interface ElectronAPI {
  platform: string
  wifi: {
    getStatus: () => Promise<WifiStatus>
    scanNetworks: () => Promise<WifiNetwork[]>
    connect: (ssid: string, password: string) => Promise<void>
    getConnection: () => Promise<WifiConnection>
    switchNetwork: (ssid: string, password: string) => Promise<void>
    /** Opens this clock's own hotspot, so a phone can choose the network. */
    openPhoneSetup: () => Promise<void>
    closePhoneSetup: () => Promise<void>
    onConnected: (callback: () => void) => () => void
  }
  device: {
    getBattery: () => Promise<BatteryStatus | null>
    onBattery: (callback: (status: BatteryStatus | null) => void) => () => void
    getHostname: () => Promise<string>
    isOnboarded: () => Promise<boolean>
    validateHostname: (name: string) => Promise<string | null>
    setHostname: (name: string) => Promise<void>
    powerOff: () => Promise<void>
    restart: () => Promise<void>
    /** 'hold' / 'cancel': skip+previous power-off countdown; 'shutdown' / 'restart': going down now. */
    onPower: (callback: (event: PowerEvent) => void) => () => void
  }
  alarm: {
    listSounds: () => Promise<Track[]>
    getAlarms: () => Promise<Alarm[]>
    /** Changes only what the patch holds; returns every alarm. */
    setAlarm: (id: number, patch: AlarmPatch) => Promise<Alarm[]>
    snooze: () => Promise<void>
    dismiss: () => Promise<void>
    onFired: (callback: (alarm: Alarm) => void) => () => void
    onDismissed: (callback: () => void) => () => void
    onUpdated: (callback: (alarms: Alarm[]) => void) => () => void
  }
  audio: {
    getState: () => Promise<PlaybackState>
    getPlaylists: () => Promise<Playlist[]>
    getSleepSounds: () => Promise<Track[]>
    scanMedia: () => Promise<Track[]>
    play: (track?: Track) => Promise<void>
    pause: () => Promise<void>
    resume: () => Promise<void>
    togglePlayPause: () => Promise<void>
    stop: () => Promise<void>
    setVolume: (volume: number) => Promise<void>
    setQueue: (tracks: Track[], startIndex: number) => void
    setSleepTimer: (seconds: number | null) => Promise<void>
    seek: (seconds: number) => Promise<void>
    next: () => Promise<void>
    previous: () => Promise<void>
    onStateChange: (callback: (state: PlaybackState) => void) => () => void
    onTrackEnded: (callback: () => void) => () => void
  }
  lyrics: {
    /** Synced lines, or null when the song has none. */
    get: (filePath: string) => Promise<LyricLine[] | null>
    onChanged: (callback: (filePath: string) => void) => () => void
  }
  settings: {
    getDefaultVolume: () => Promise<number>
    setDefaultVolume: (volume: number) => Promise<number>
    getIdleSeconds: () => Promise<number | null>
    setIdleSeconds: (seconds: number) => Promise<number>
    onIdleSeconds: (callback: (seconds: number) => void) => () => void
  }
  theme: {
    getState: () => Promise<ThemeState>
    set: (id: string) => Promise<ThemeState>
    initialize: (id: string) => Promise<ThemeState>
    setChildName: (name: string) => Promise<ThemeState>
    onState: (callback: (state: ThemeState) => void) => () => void
  }
  clock: {
    getState: () => Promise<ClockState>
    onState: (callback: (state: ClockState) => void) => () => void
  }
  display: {
    /** How strongly the sleep screen shows its content, 0.2-1, from ambient light. */
    getDim: () => Promise<number>
    onDim: (callback: (factor: number) => void) => () => void
    /** A physical button was pressed. */
    onButton: (callback: () => void) => () => void
    /** The volume knob was turned or pressed. */
    onKnob: (callback: () => void) => () => void
    onSleep: (callback: () => void) => () => void
  }
  sync: {
    getDevice: () => Promise<UsbDevice | null>
    getDiff: () => Promise<SyncDiff>
    startSync: (deleteOrphans: string[]) => Promise<void>
    eject: () => Promise<void>
    onEvent: (callback: (event: string, payload: unknown) => void) => () => void
  }
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
