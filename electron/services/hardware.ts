/**
 * Hardware integration service.
 *
 * Decides what hardware input does (never through the React renderer layer)
 * and what the hardware should show:
 *  - Dispatches button and encoder events to the audio/alarm services.
 *  - Turns ambient light into a backlight level (with 5% hysteresis) and
 *    into the sleep screen's content dim factor.
 *  - Flashes the snooze LED while an alarm is firing.
 *
 * The devices themselves sit behind HardwareDriver: piHardware.ts on a real
 * unit, electron/mock on a laptop.
 */

import { AudioService } from './audio'
import { AlarmService } from './alarm'
import { getLightSensorGain } from './database'

const HYSTERESIS_PCT = 5  // percent — prevents flicker near thresholds

export type EncoderEvent = 'volume_up' | 'volume_down' | 'mute_toggle'
export type ButtonEvent = 'play_pause' | 'skip' | 'previous' | 'snooze' | 'power_hold' | 'power_hold_cancel' | 'power_off'

export interface HardwareHandlers {
  encoder: (event: EncoderEvent) => void
  button: (event: ButtonEvent) => void
  /** Raw sensor reading, before the per-unit gain. */
  lux: (lux: number) => void
}

export interface HardwareDriver {
  start(handlers: HardwareHandlers): void
  stop(): void
  /** False if it could not be applied (no backlight on this unit). */
  setBacklight(pct: number): boolean
  setLed(on: boolean): void
}

/** Maps a lux reading to a target brightness percentage (0-100). */
function luxToBrightnessPct(lux: number): number {
  if (lux < 10)  return 15   // dark room
  if (lux < 50)  return 30   // dim
  if (lux < 200) return 60   // normal indoor
  if (lux < 500) return 80   // bright indoor
  return 100                  // sunlight / near window
}

const DIM_MIN = 0.2
const DIM_FULL_LUX = 200   // full strength from here up
/** Until the first reading, or on a unit with no sensor: safe in a dark room. */
export const DIM_DEFAULT = 0.3

/**
 * Content dim factor (0.2-1) for the sleep screen. Logarithmic, because that
 * is how eyes judge brightness: 1 lux or less gives 0.2, 200 and up gives 1.
 */
export function luxToDim(lux: number): number {
  const f = Math.log10(Math.max(1, lux)) / Math.log10(DIM_FULL_LUX)
  return Math.round(Math.min(1, DIM_MIN + (1 - DIM_MIN) * f) * 100) / 100
}

/** Skip + previous held together (hw/buttons.py): countdown, cancel, power off. */
export type PowerButtonEvent = 'hold' | 'cancel' | 'off'

export interface HardwareCallbacks {
  onPower: (event: PowerButtonEvent) => void
  /** A physical button was pressed (after its action was dispatched). */
  onButton: () => void
  /** The volume knob was turned or pressed. */
  onKnob: () => void
  onDim: (factor: number) => void
}

export class HardwareService {
  private ledInterval: NodeJS.Timeout | null = null
  private ledState = false
  private currentBrightnessPct = -1
  private dim = DIM_DEFAULT

  constructor(
    private driver: HardwareDriver,
    private audio: AudioService,
    private alarm: AlarmService,
    private callbacks: HardwareCallbacks,
  ) {}

  start(): void {
    this.driver.start({
      encoder: event => this.onEncoderEvent(event),
      button: event => this.onButtonEvent(event),
      lux: lux => this.onLux(lux),
    })

    // Drive snooze LED from alarm lifecycle events
    this.alarm.on('fired',     () => this.startAlarmLED())
    this.alarm.on('dismissed', () => this.stopAlarmLED())
    this.alarm.on('snoozed',   () => this.stopAlarmLED())
  }

  stop(): void {
    this.stopAlarmLED()
    this.driver.stop()
  }

  getDim(): number {
    return this.dim
  }

  private onEncoderEvent(event: EncoderEvent): void {
    // Pressing the knob is the easiest thing to find half asleep.
    if (event === 'mute_toggle' && this.alarm.isRinging()) {
      this.alarm.snooze()
      return
    }
    switch (event) {
      case 'volume_up':   this.audio.setVolume(Math.min(100, this.audio.getState().volume + 2)); break
      case 'volume_down': this.audio.setVolume(Math.max(0, this.audio.getState().volume - 2));   break
      case 'mute_toggle': this.audio.toggleMute(); break
    }
    this.callbacks.onKnob()
  }

  private onButtonEvent(event: ButtonEvent): void {
    switch (event) {
      case 'play_pause': this.audio.togglePlayPause(); break
      case 'skip':       this.audio.playNext();        break
      case 'previous':   this.audio.playPrevious();    break
      case 'snooze':     this.alarm.snooze();          break
      case 'power_hold':        this.callbacks.onPower('hold');   return
      case 'power_hold_cancel': this.callbacks.onPower('cancel'); return
      case 'power_off':         this.callbacks.onPower('off');    return
      default: return
    }
    this.callbacks.onButton()
  }

  private onLux(raw: number): void {
    // Read per sample (cheap) so a changed gain applies without a restart.
    const lux = raw * getLightSensorGain()

    const dim = luxToDim(lux)
    if (dim !== this.dim) {
      this.dim = dim
      this.callbacks.onDim(dim)
    }

    const targetPct = luxToBrightnessPct(lux)
    if (Math.abs(targetPct - this.currentBrightnessPct) <= HYSTERESIS_PCT) return
    if (this.driver.setBacklight(targetPct)) this.currentBrightnessPct = targetPct
  }

  startAlarmLED(): void {
    // Belt-and-suspenders: clear any leftover interval
    this.stopAlarmLED()
    this.ledState = false
    this.ledInterval = setInterval(() => {
      this.ledState = !this.ledState
      this.driver.setLed(this.ledState)
    }, 500)
  }

  stopAlarmLED(): void {
    if (this.ledInterval) {
      clearInterval(this.ledInterval)
      this.ledInterval = null
    }
    this.driver.setLed(false)
  }
}
