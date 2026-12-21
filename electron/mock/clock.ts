import { Clock } from '../services/clock'

/** A clock that can be set, frozen and sped up. */
export class MockClock extends Clock {
  set(date: Date, rate = this.state.rate): void {
    this.state = { base: Date.now(), virtual: date.getTime(), rate }
    this.emit('change')
  }

  /** Jumps to a time today (device date). */
  setTimeOfDay(hhmmss: string): void {
    const [h, m, s = 0] = hhmmss.split(':').map(Number)
    const d = this.now()
    d.setHours(h, m, s, 0)
    this.set(d)
  }

  /** 1 = normal, 60 = a minute per second, 0 = frozen. */
  setRate(rate: number): void {
    this.set(this.now(), rate)
  }

  reset(): void {
    this.set(new Date(), 1)
  }
}
