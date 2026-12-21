import { useEffect, useState } from 'react'
import { Alarm, ClockState } from '../types'

// Device time, as told by the main process (plain system time on a real unit).
let state: ClockState = { base: 0, virtual: 0, rate: 1 }
const listeners = new Set<() => void>()

const apply = (s: ClockState) => {
  state = s
  listeners.forEach(l => l())
}

let connected = false
function connect() {
  if (connected) return
  connected = true
  window.electronAPI.clock.getState().then(apply).catch(() => {})
  window.electronAPI.clock.onState(apply)
}

const deviceNow = (): Date => new Date(state.virtual + (Date.now() - state.base) * state.rate)

/** Current device time, refreshed every second. */
export function useNow(): Date {
  const [now, setNow] = useState(deviceNow)
  useEffect(() => {
    connect()
    const tick = () => setNow(deviceNow())
    tick()
    listeners.add(tick)
    const id = setInterval(tick, 1000)
    return () => { listeners.delete(tick); clearInterval(id) }
  }, [])
  return now
}

export const hhmm = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

const SHORT_DAYS = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  fr: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
}

/** The next alarm: "07:15", or "lun. 07:15" when it is more than 24 hours away. Null if all are off. */
export function nextAlarmLabel(alarms: Alarm[], now: Date, lang: 'en' | 'fr'): string | null {
  const time = hhmm(now)
  for (let i = 0; i <= 7; i++) {
    const day = (now.getDay() + i) % 7
    const next = alarms.find(a => a.enabled && a.days.includes(day) && (i > 0 || a.time > time))
    if (next) return i === 0 || (i === 1 && next.time <= time) ? next.time : `${SHORT_DAYS[lang][day]} ${next.time}`
  }
  return null
}
