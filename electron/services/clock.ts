import { EventEmitter } from 'events'

/** Maps real time to device time: virtual + (Date.now() - base) * rate. */
export interface ClockState {
  base: number
  virtual: number
  rate: number
}

/**
 * The device's clock. On a real unit this is simply system time, which the
 * kernel sets from the DS3231 RTC at boot, so it is right without a network.
 * Everything time-driven (alarm, mood schedule, the UI) reads this instead of
 * `new Date()`, so a different clock can be plugged in (see electron/mock).
 *
 * Emits 'change' when time jumps or starts running at another speed.
 */
export class Clock extends EventEmitter {
  protected state: ClockState = { base: 0, virtual: 0, rate: 1 }

  getState(): ClockState {
    return { ...this.state }
  }

  now(): Date {
    const { base, virtual, rate } = this.state
    return new Date(virtual + (Date.now() - base) * rate)
  }

  /** Runs `cb` every `ms` of device time, and right after any time change. */
  every(ms: number, cb: () => void): () => void {
    let timer: NodeJS.Timeout | null = null
    const arm = () => {
      if (timer) clearInterval(timer)
      const { rate } = this.state
      timer = rate > 0 ? setInterval(cb, Math.max(50, ms / rate)) : null
    }
    const onChange = () => { arm(); cb() }
    arm()
    this.on('change', onChange)
    return () => {
      if (timer) clearInterval(timer)
      this.off('change', onChange)
    }
  }
}
