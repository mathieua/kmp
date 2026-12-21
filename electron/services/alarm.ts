import { EventEmitter } from 'events'
import { getAlarms, updateAlarm, Alarm, AlarmPatch } from './database'
import { Clock } from './clock'

const SNOOZE_MS = 5 * 60_000

export class AlarmService extends EventEmitter {
  private stopChecking: (() => void) | null = null
  private alarmActive = false
  private snoozeUntil: Date | null = null
  /** The alarm that is ringing or snoozed (the last one to ring). */
  private ringingId = 0
  /** When it last rang, so one alarm doesn't ring twice in its minute. */
  private lastFired = 0

  constructor(private clock: Clock) {
    super()
  }

  start(): void {
    this.stopChecking = this.clock.every(30_000, () => this.check())
    // Also check immediately on start (in case app starts right at alarm time)
    this.check()
  }

  stop(): void {
    this.stopChecking?.()
    this.stopChecking = null
  }

  getAlarms(): Alarm[] {
    return getAlarms()
  }

  setAlarm(id: number, patch: AlarmPatch): Alarm[] {
    // If alarm changes while active, dismiss first
    if (this.alarmActive) {
      this.dismiss()
    }
    if (patch.time !== undefined && patch.time !== getAlarms().find(a => a.id === id)?.time) {
      this.lastFired = 0
      if (id === this.ringingId) this.snoozeUntil = null
    }
    return updateAlarm(id, patch)
  }

  snooze(): void {
    if (!this.alarmActive) return
    this.alarmActive = false
    this.snoozeUntil = new Date(this.clock.now().getTime() + SNOOZE_MS)
    this.emit('snoozed')
  }

  dismiss(): void {
    this.alarmActive = false
    this.snoozeUntil = null
    this.emit('dismissed')
  }

  isRinging(): boolean {
    return this.alarmActive
  }

  /** True while an alarm is ringing or snoozed (about to ring again). */
  isBusy(): boolean {
    return this.alarmActive || this.snoozeUntil !== null
  }

  /** Minutes until the next enabled alarm fires, or null if none is set. */
  minutesUntilNext(): number | null {
    const now = this.clock.now()
    const waits = getAlarms().filter(a => a.enabled).map(alarm => {
      const [h, m] = alarm.time.split(':').map(Number)
      const next = new Date(now)
      next.setHours(h, m, 0, 0)
      // At most a week ahead: an alarm always has at least one day.
      for (let i = 0; i < 8 && (next <= now || !alarm.days.includes(next.getDay())); i++) next.setDate(next.getDate() + 1)
      return (next.getTime() - now.getTime()) / 60_000
    })
    return waits.length > 0 ? Math.min(...waits) : null
  }

  private check(): void {
    if (this.alarmActive) return

    const now = this.clock.now()
    const sinceLast = now.getTime() - this.lastFired
    if (sinceLast < 0 || sinceLast >= 60_000) this.lastFired = 0

    const alarms = getAlarms().filter(a => a.enabled)

    if (this.snoozeUntil) {
      const snoozed = alarms.find(a => a.id === this.ringingId)
      const left = this.snoozeUntil.getTime() - now.getTime()
      if (snoozed && left <= 0) return this.fire(snoozed, now)
      if (snoozed && left <= SNOOZE_MS) return
      this.snoozeUntil = null   // switched off, or the clock was set back
    }

    if (this.lastFired) return

    const hhmm = [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')
    const due = alarms.find(a => a.time === hhmm && a.days.includes(now.getDay()))
    if (due) this.fire(due, now)
  }

  private fire(alarm: Alarm, now: Date): void {
    this.ringingId = alarm.id
    this.alarmActive = true
    this.snoozeUntil = null
    this.lastFired = now.getTime()
    this.emit('fired', alarm)
  }
}
