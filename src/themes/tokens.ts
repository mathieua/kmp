import type { Lang } from '../App'
import { Mood, Theme } from '../types'

const rgb = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

export const lerp = (a: number, b: number, f: number): number => a + (b - a) * f

export function mix(from: string, to: string, f: number): string {
  const b = rgb(to)
  return `rgb(${rgb(from).map((v, i) => Math.round(lerp(v, b[i], f))).join(',')})`
}

/** CSS variables the screens are styled with (see themed.css). */
export function moodVars(theme: Theme, mood: Mood): React.CSSProperties {
  const m = theme.moods[mood]
  return {
    '--ground': m.ground, '--ink': m.ink, '--accent': m.accent, '--surface': m.surface,
    '--outline': theme.decor.outline ?? 'transparent',
    '--display': `'${theme.fonts.display}', system-ui, sans-serif`,
    '--body': `'${theme.fonts.body}', system-ui, sans-serif`,
  } as React.CSSProperties
}

/** "Bonne nuit, {name} !" -> "Bonne nuit, Hugo !", or "Bonne nuit !" with no name set. */
export const withName = (text: string, name: string): string =>
  name ? text.replace('{name}', () => name) : text.replace(/,?\s*\{name\}/, '')

export function greeting(theme: Theme, mood: Mood, name: string): string {
  const text = (mood === 'evening' && theme.copy.greetingEvening) || theme.copy.greeting
  return withName(text, name)
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "Mercredi 16 décembre", "Wednesday 16 December" */
export const longDate = (d: Date, lang: Lang): string => {
  if (lang === 'en') return `${DAYS_EN[d.getDay()]} ${d.getDate()} ${MONTHS_EN[d.getMonth()]}`
  const s = `${DAYS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${MONTHS[d.getMonth()]}`
  return s[0].toUpperCase() + s.slice(1)
}

/** "MER. 16 DÉC.", "WED 16 DEC" */
export const shortDate = (d: Date, lang: Lang): string =>
  (lang === 'en'
    ? `${DAYS_EN[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS_EN[d.getMonth()].slice(0, 3)}`
    : `${DAYS[d.getDay()].slice(0, 3)}. ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`).toUpperCase()
