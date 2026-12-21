import type { ButtonEvent, EncoderEvent, HardwareDriver, HardwareHandlers } from '../services/hardware'

/** Buttons, knob, light sensor, backlight and LED as plain values. */
export class MockHardwareDriver implements HardwareDriver {
  private handlers: HardwareHandlers | null = null
  lux = 200
  backlight = 0
  led = false
  onOutput: () => void = () => {}

  start(handlers: HardwareHandlers): void {
    this.handlers = handlers
    handlers.lux(this.lux)
  }

  stop(): void {
    this.handlers = null
  }

  setBacklight(pct: number): boolean {
    this.backlight = pct
    this.onOutput()
    return true
  }

  setLed(on: boolean): void {
    if (this.led === on) return
    this.led = on
    this.onOutput()
  }

  press(event: ButtonEvent): void {
    this.handlers?.button(event)
  }

  turn(event: EncoderEvent): void {
    this.handlers?.encoder(event)
  }

  setLux(lux: number): void {
    this.lux = lux
    this.handlers?.lux(lux)
  }
}
