import type { Lang } from '../App'
import type { Alarm, DayPart, ThemeCopy } from '../types'

type Lines = Record<Lang, string[]>

/** A new message this often, in minutes. */
const ROTATE = 20
/** "Good night" never shows before this, however early the evening colours start. */
const EARLIEST_BEDTIME = 21 * 60

// {name} goes last, after a comma, so the line still reads well without a name.
// Keep lines short (about 30 characters) and free of gendered words about the child.
const LINES: Record<DayPart, Lines> = {
  night: {
    fr: ['Chut, il fait encore nuit', 'Rendors-toi, {name}', 'Tout le monde dort encore', 'Encore un peu de dodo, {name}'],
    en: ['Shh, it’s still night', 'Back to sleep, {name}', 'Everyone is still asleep', 'A little more sleep, {name}'],
  },
  morning: {
    fr: ['Bonjour, {name} !', 'Une belle journée commence !', 'Bien dormi, {name} ?', 'Coucou, {name} !', 'Passe une super matinée, {name} !'],
    en: ['Good morning, {name}!', 'A brand new day!', 'Did you sleep well, {name}?', 'Hi there, {name}!', 'Have a great morning, {name}!'],
  },
  noon: {
    fr: ['Bon appétit, {name} !', 'À table, {name} !', 'C’est l’heure du déjeuner !'],
    en: ['Enjoy your lunch, {name}!', 'Lunch time, {name}!', 'Is anyone hungry?'],
  },
  afternoon: {
    fr: ['Bon après-midi, {name} !', 'Coucou, {name} !', 'On joue à quoi, {name} ?', 'Un peu de musique, {name} ?', 'Amuse-toi bien, {name} !'],
    en: ['Good afternoon, {name}!', 'Hi there, {name}!', 'What shall we play, {name}?', 'How about some music, {name}?', 'Have fun, {name}!'],
  },
  evening: {
    fr: ['Bonsoir, {name} !', 'Bonne soirée, {name} !', 'Alors, cette journée, {name} ?', 'Une petite histoire, {name} ?', 'Un peu de musique, {name} ?'],
    en: ['Good evening, {name}!', 'Have a lovely evening, {name}!', 'How was your day, {name}?', 'Story time, {name}?', 'How about some music, {name}?'],
  },
  bedtime: {
    fr: ['Bonne nuit, {name}', 'Fais de beaux rêves, {name}', 'Dors bien, {name}', 'À demain, {name}', 'Au lit, {name} !'],
    en: ['Good night, {name}', 'Sweet dreams, {name}', 'Sleep well, {name}', 'See you tomorrow, {name}', 'Time for bed, {name}!'],
  },
}

const SNACK: Lines = { fr: ['C’est l’heure du goûter !', 'Bon goûter, {name} !'], en: ['Snack time!', 'Enjoy your snack, {name}!'] }
const WEEKEND: Lines = { fr: ['Bon week-end, {name} !', 'Vive le week-end !'], en: ['Happy weekend, {name}!', 'Hooray, it’s the weekend!'] }

/** Month-day -> lines that alternate with the usual ones from morning to evening. */
const SPECIAL_DAYS: Record<string, Lines> = {
  '01-01': { fr: ['Bonne année, {name} !'], en: ['Happy New Year, {name}!'] },
  '04-01': { fr: ['Poisson d’avril, {name} !'], en: ['April Fools, {name}!'] },
  '06-21': { fr: ['Bonne fête de la musique !', 'C’est l’été, {name} !'], en: ['Happy Music Day!', 'Summer is here, {name}!'] },
  '07-14': { fr: ['Bon 14 juillet, {name} !'], en: ['Happy Bastille Day, {name}!'] },
  '10-31': { fr: ['Joyeux Halloween, {name} !', 'Bouh, {name} !'], en: ['Happy Halloween, {name}!', 'Boo, {name}!'] },
  '12-24': { fr: ['C’est bientôt Noël, {name} !', 'Bon réveillon, {name} !'], en: ['It’s nearly Christmas, {name}!', 'Merry Christmas Eve, {name}!'] },
  '12-25': { fr: ['Joyeux Noël, {name} !'], en: ['Merry Christmas, {name}!'] },
  '12-31': { fr: ['À l’année prochaine, {name} !', 'Bon réveillon, {name} !'], en: ['See you next year, {name}!', 'Happy New Year’s Eve, {name}!'] },
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

export interface Schedule {
  dayAt: string
  eveningAt: string
  alarms: Pick<Alarm, 'time' | 'enabled' | 'days'>[]
}

export function dayPart(now: Date, { dayAt, eveningAt, alarms }: Schedule): DayPart {
  const t = now.getHours() * 60 + now.getMinutes()
  // Morning starts with the day colours, or with today's alarm if that rings earlier.
  const wakeUps = alarms.filter(a => a.enabled && a.days.includes(now.getDay())).map(a => minutes(a.time)).filter(m => m >= 5 * 60)
  const morning = between(Math.min(minutes(dayAt), ...wakeUps), 5 * 60, 9 * 60)
  const bedtime = between(minutes(eveningAt), EARLIEST_BEDTIME, 23 * 60)
  if (t < morning) return 'night'
  if (t < 11 * 60 + 45) return 'morning'
  if (t < 13 * 60 + 30) return 'noon'
  if (t < 17 * 60 + 30) return 'afternoon'
  return t < bedtime ? 'evening' : 'bedtime'
}

/** What the clock says at `now`, with {name} still to fill in. The same moment always gives the same line. */
export function greetingAt(now: Date, lang: Lang, schedule: Schedule, themed: ThemeCopy['greetings'] = {}): string {
  const part = dayPart(now, schedule)
  const t = now.getHours() * 60 + now.getMinutes()
  const weekday = now.getDay()
  const lines = [...LINES[part][lang], ...(themed[part] ?? [])]

  if (part === 'afternoon' && t >= 16 * 60 && t < 17 * 60) lines.push(...SNACK[lang])
  const awake = part !== 'night' && part !== 'bedtime'
  const weekend = weekday === 6 || (weekday === 0 && t < 12 * 60) || (weekday === 5 && part === 'evening')
  if (awake && weekend) lines.push(...WEEKEND[lang])

  // One step per slot, plus one per day so the same hour differs from day to day.
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000)
  const slot = Math.floor(t / ROTATE)
  const pick = (from: string[], step: number) => from[(step + day) % from.length]

  const date = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const special = awake ? SPECIAL_DAYS[date]?.[lang] : undefined
  if (!special) return pick(lines, slot)
  return pick(slot % 2 === 0 ? special : lines, Math.floor(slot / 2))
}
