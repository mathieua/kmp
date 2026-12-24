import { EventEmitter } from 'events'
import * as fs from 'fs'
import * as path from 'path'
import { Clock } from './clock'
import { getThemeSettings, saveThemeSettings, ThemeSettings } from './database'

// ---- Theme file ----

export type Mood = 'day' | 'evening'

export interface MoodTokens {
  ground: string
  ink: string
  accent: string
  surface: string
  decor?: Record<string, string | boolean>
}

const DAY_PARTS = ['night', 'morning', 'noon', 'afternoon', 'evening', 'bedtime'] as const
export type DayPart = typeof DAY_PARTS[number]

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
  /** Absolute paths once loaded (relative to the theme folder in theme.json). */
  images: Record<string, string | null>
}

export interface ThemeState extends ThemeSettings {
  /** null = one of the colour themes (PALETTES): the clock keeps its original screens. */
  active: Theme | null
  mood: Mood
  available: { id: string; name: string; colors: string[] }[]
}

/** The original screens in different colours, drawn by the renderer (PALETTES in src/App.tsx). */
export const PALETTES = [
  { id: 'Sunset', name: 'Sunset', colors: ['#c084fc', '#f472b6', '#60a5fa'] },
  { id: 'Mint', name: 'Mint', colors: ['#5eead4', '#67e8f9', '#a5b4fc'] },
  { id: 'Candy', name: 'Candy', colors: ['#fb7185', '#f0abfc', '#fde047'] },
  { id: 'Ocean', name: 'Ocean', colors: ['#0ea5e9', '#6366f1', '#1e3a8a'] },
]
const isPalette = (id: string) => PALETTES.some(p => p.id === id)

/** Used when the chosen theme is missing or its file is invalid. */
export const NEUTRAL_THEME: Theme = {
  id: 'neutral',
  name: 'Neutre',
  fonts: { display: 'Inter', body: 'Inter' },
  copy: { nowPlaying: 'En lecture', sleepHint: 'Touchez pour réveiller' },
  copyEn: { nowPlaying: 'Now playing', sleepHint: 'Tap to wake' },
  moods: {
    day: { ground: '#3A4256', ink: '#FFFFFF', accent: '#5B8DEF', surface: '#2C3344' },
    evening: { ground: '#1C2130', ink: '#E6E1D6', accent: '#4A73C4', surface: '#282E40' },
  },
  sleep: { ground: '#08090D', inkMin: '#5A5F6C', inkMax: '#D8DCE6', decorOpacity: [0.2, 0.6] },
  decor: {},
  images: {},
}

const HEX = /^#[0-9a-f]{6}$/i

/** Throws with the offending field's name if `raw` is not a usable theme. */
export function parseTheme(raw: unknown, dir: string): Theme {
  const fail = (field: string, want: string): never => { throw new Error(`"${field}" must be ${want}`) }
  const obj = (v: unknown, field: string): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : fail(field, 'an object')
  const str = (v: unknown, field: string): string =>
    typeof v === 'string' && v.trim() ? v : fail(field, 'a non-empty string')
  const hex = (v: unknown, field: string): string =>
    typeof v === 'string' && HEX.test(v) ? v : fail(field, 'a #RRGGBB colour')

  const t = obj(raw, 'theme')
  const fonts = obj(t.fonts, 'fonts')
  const moods = obj(t.moods, 'moods')
  const sleep = obj(t.sleep, 'sleep')

  const copy = (key: 'copy' | 'copyEn'): ThemeCopy => {
    const c = obj(t[key], key)
    const f = (k: string) => str(c[k], `${key}.${k}`)
    const optional = (k: string) => (c[k] === undefined ? undefined : f(k))
    const greetings: ThemeCopy['greetings'] = {}
    for (const [part, lines] of Object.entries(c.greetings === undefined ? {} : obj(c.greetings, `${key}.greetings`))) {
      const field = `${key}.greetings.${part}`
      if (!DAY_PARTS.includes(part as DayPart)) fail(field, `one of ${DAY_PARTS.join(', ')}`)
      if (!Array.isArray(lines)) fail(field, 'a list of texts')
      greetings[part as DayPart] = (lines as unknown[]).map(line => str(line, field))
    }
    return { greetings, wakeUp: optional('wakeUp'), nowPlaying: f('nowPlaying'), sleepHint: f('sleepHint') }
  }

  const mood = (name: Mood): MoodTokens => {
    const m = obj(moods[name], `moods.${name}`)
    const f = (k: string) => hex(m[k], `moods.${name}.${k}`)
    const decor = m.decor === undefined ? undefined : obj(m.decor, `moods.${name}.decor`)
    for (const [k, v] of Object.entries(decor ?? {})) {
      if (typeof v !== 'boolean') hex(v, `moods.${name}.decor.${k}`)
    }
    return { ground: f('ground'), ink: f('ink'), accent: f('accent'), surface: f('surface'), decor: decor as MoodTokens['decor'] }
  }

  const op = sleep.decorOpacity
  if (!Array.isArray(op) || op.length !== 2 || op.some(n => typeof n !== 'number' || n < 0 || n > 1)) {
    fail('sleep.decorOpacity', 'two numbers between 0 and 1')
  }

  const decor: Record<string, string> = {}
  for (const [k, v] of Object.entries(t.decor === undefined ? {} : obj(t.decor, 'decor'))) decor[k] = str(v, `decor.${k}`)

  const images: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(t.images === undefined ? {} : obj(t.images, 'images'))) {
    images[k] = v === null ? null : path.join(dir, str(v, `images.${k}`))
  }

  return {
    id: str(t.id, 'id'),
    name: str(t.name, 'name'),
    fonts: { display: str(fonts.display, 'fonts.display'), body: str(fonts.body, 'fonts.body') },
    copy: copy('copy'),
    copyEn: t.copyEn === undefined ? undefined : copy('copyEn'),
    moods: { day: mood('day'), evening: mood('evening') },
    sleep: {
      ground: hex(sleep.ground, 'sleep.ground'),
      inkMin: hex(sleep.inkMin, 'sleep.inkMin'),
      inkMax: hex(sleep.inkMax, 'sleep.inkMax'),
      hint: sleep.hint === undefined ? undefined : hex(sleep.hint, 'sleep.hint'),
      decorOpacity: op as [number, number],
    },
    decor,
    images,
  }
}

// ---- Mood schedule ----

export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))

/** Mood at `now`. Works whichever way round the two times fall in the day. */
export function moodAt(now: Date, dayAt: string, eveningAt: string): Mood {
  const t = now.getHours() * 60 + now.getMinutes()
  const day = minutes(dayAt)
  const evening = minutes(eveningAt)
  if (day === evening) return 'day'
  return day < evening
    ? (t >= day && t < evening ? 'day' : 'evening')
    : (t >= evening && t < day ? 'evening' : 'day')
}

// ---- Service ----

/** Ships in the release, next to dist/ (on a device also linked as /opt/kmp/themes). */
const DEFAULT_THEMES_DIR = path.resolve(__dirname, '../../../themes')

/**
 * Owns which theme this unit wears, the child's name and the mood schedule.
 * Emits 'change' with the full state; main.ts forwards it to the clock UI and
 * the API broadcasts it to the portal.
 */
export class ThemeService extends EventEmitter {
  private themes = new Map<string, Theme>()
  private mood: Mood = 'day'
  private stopTicking: (() => void) | null = null

  constructor(private clock: Clock, private dir = process.env.KMP_THEMES_DIR ?? DEFAULT_THEMES_DIR) {
    super()
  }

  /** Call once the database is open. */
  start(): void {
    this.loadThemes()
    this.mood = this.currentMood()
    this.stopTicking = this.clock.every(1000, () => {
      const mood = this.currentMood()
      if (mood === this.mood) return
      this.mood = mood
      console.log(`[theme] mood is now ${mood}`)
      this.emit('change', this.getState())
    })
  }

  stop(): void {
    this.stopTicking?.()
  }

  getState(): ThemeState {
    const settings = getThemeSettings()
    return {
      ...settings,
      active: this.resolve(settings.theme),
      mood: this.mood,
      available: [...PALETTES, ...[...this.themes.values()].map(t => ({
        id: t.id, name: t.name, colors: [t.moods.day.ground, t.moods.day.accent, t.moods.evening.ground],
      }))],
    }
  }

  /** Applies the renderer's legacy palette only if no theme has been chosen yet. */
  initializeIfUnset(id: string): ThemeState {
    if (getThemeSettings().theme !== null) return this.getState()
    return this.update({ theme: id })
  }

  /** Validates, saves and applies a partial change. Throws on bad input. */
  update(patch: Partial<Record<keyof ThemeSettings, unknown>>): ThemeState {
    const next: Partial<ThemeSettings> = {}
    if (patch.theme !== undefined) {
      if (patch.theme !== null && !(typeof patch.theme === 'string' && (this.themes.has(patch.theme) || isPalette(patch.theme)))) {
        throw new Error('Unknown theme')
      }
      next.theme = patch.theme as string | null
    }
    if (patch.childName !== undefined) {
      if (typeof patch.childName !== 'string') throw new Error('Name must be text')
      next.childName = patch.childName.trim().slice(0, 24)
    }
    for (const key of ['dayAt', 'eveningAt'] as const) {
      if (patch[key] === undefined) continue
      if (!isTime(patch[key])) throw new Error('Times must look like 19:00')
      next[key] = patch[key] as string
    }
    const merged = { ...getThemeSettings(), ...next }
    if (merged.dayAt === merged.eveningAt) throw new Error('Day and evening must start at different times')

    saveThemeSettings(next)
    this.mood = this.currentMood()
    const state = this.getState()
    this.emit('change', state)
    return state
  }

  private currentMood(): Mood {
    const { dayAt, eveningAt } = getThemeSettings()
    return moodAt(this.clock.now(), dayAt, eveningAt)
  }

  private resolve(id: string | null): Theme | null {
    if (id === null || isPalette(id)) return null
    return this.themes.get(id) ?? NEUTRAL_THEME
  }

  private loadThemes(): void {
    this.themes.clear()
    let folders: string[] = []
    try {
      folders = fs.readdirSync(this.dir).filter(f => fs.existsSync(path.join(this.dir, f, 'theme.json'))).sort()
    } catch (err) {
      console.error(`[theme] cannot read ${this.dir}: ${(err as Error).message}`)
    }
    for (const folder of folders) {
      const themeDir = path.join(this.dir, folder)
      try {
        const theme = parseTheme(JSON.parse(fs.readFileSync(path.join(themeDir, 'theme.json'), 'utf8')), themeDir)
        if (theme.id !== folder) throw new Error(`"id" must match its folder name "${folder}"`)
        this.themes.set(theme.id, theme)
      } catch (err) {
        console.error(`[theme] ${folder}/theme.json is invalid, ignoring it: ${(err as Error).message}`)
      }
    }
    const { theme } = getThemeSettings()
    if (theme !== null && !this.themes.has(theme) && !isPalette(theme)) {
      console.error(`[theme] "${theme}" is not available, using the neutral theme`)
    }
  }
}
