/**
 * The real KMP hardware, behind the HardwareDriver interface:
 *  - buttons and encoder daemons (hw/buttons.py, hw/encoder.py), read over
 *    their Unix sockets
 *  - BH1750 light sensor (light_sensor.py, child process)
 *  - snooze LED on GPIO26 (led_control.py, child process)
 *  - panel backlight (sysfs)
 */

import { spawn, ChildProcess } from 'child_process'
import * as fs from 'fs'
import * as os from 'os'
import * as net from 'net'
import * as readline from 'readline'
import type { EncoderEvent, ButtonEvent, HardwareDriver, HardwareHandlers } from './hardware'

const ENCODER_SOCK   = '/tmp/kmp-encoder.sock'
const BUTTONS_SOCK   = '/tmp/kmp-buttons.sock'
const BACKLIGHT_ROOT = '/sys/class/backlight'
const HW_DIR         = '/opt/kmp/hw'
// The encoder daemon reports which way the knob turned assuming its A/B pins
// are wired one particular way; on this build, clockwise arrives as
// 'volume_down'. Flip this to swap the direction without touching the daemon.
const ENCODER_REVERSED = true

/**
 * Finds the backlight sysfs path and its max_brightness. Not hardcoded to a
 * specific device name — the previous hardcoded "10-0045" (a leftover from
 * a different kernel/panel-driver's numbering, coincidentally also the
 * touch controller's I2C address on this one) silently pointed at a
 * nonexistent path, so every brightness write failed and was swallowed by
 * the catch block below. A max_brightness range (31 here) that isn't 255
 * has bitten this exact project before too — scale by whatever the device
 * actually reports rather than assuming a fixed range.
 */
function findBacklight(): { path: string; max: number } | null {
  try {
    const [device] = fs.readdirSync(BACKLIGHT_ROOT)
    if (!device) return null
    const dir = `${BACKLIGHT_ROOT}/${device}`
    const max = parseInt(fs.readFileSync(`${dir}/max_brightness`, 'utf8').trim(), 10)
    return { path: `${dir}/brightness`, max }
  } catch {
    return null
  }
}

export class PiHardwareDriver implements HardwareDriver {
  private handlers: HardwareHandlers = { encoder: () => {}, button: () => {}, lux: () => {} }
  private lightProc: ChildProcess | null = null
  private ledProc: ChildProcess | null = null
  private backlight = findBacklight()

  constructor() {
    if (!this.backlight) {
      console.log('[light_sensor] no backlight device found under ' + BACKLIGHT_ROOT + ', skipping brightness control')
    }
  }

  start(handlers: HardwareHandlers): void {
    this.handlers = handlers
    this.spawnLightSensor()
    this.spawnLedDaemon()

    // Reconnecting socket listeners
    this.connectSocket(ENCODER_SOCK, event => {
      if (ENCODER_REVERSED) {
        if (event === 'volume_up') event = 'volume_down'
        else if (event === 'volume_down') event = 'volume_up'
      }
      handlers.encoder(event as EncoderEvent)
    })
    this.connectSocket(BUTTONS_SOCK, event => handlers.button(event as ButtonEvent))
  }

  stop(): void {
    this.lightProc?.kill()
    this.ledProc?.kill()
  }

  setBacklight(pct: number): boolean {
    if (!this.backlight) return false
    try {
      fs.writeFileSync(this.backlight.path, String(Math.round((pct / 100) * this.backlight.max)))
      return true
    } catch {
      return false   // sysfs path absent in dev
    }
  }

  setLed(on: boolean): void {
    try {
      this.ledProc?.stdin?.write(JSON.stringify({ on }) + '\n')
    } catch {
      // process not yet ready — ignore
    }
  }

  // ---------------------------------------------------------------------------
  // Unix socket — auto-reconnecting reader
  // ---------------------------------------------------------------------------

  private connectSocket(sockPath: string, handler: (event: string) => void): void {
    const attempt = () => {
      const client = net.createConnection(sockPath)

      const rl = readline.createInterface({ input: client })
      rl.on('line', (line) => {
        try {
          const msg = JSON.parse(line) as { event?: string }
          if (typeof msg.event === 'string') {
            handler(msg.event)
          }
        } catch {
          // ignore malformed lines
        }
      })

      rl.on('error', () => {})   // suppress readline re-emit of socket errors

      // 'error' always precedes 'close' on a failed connect — destroy() here
      // ensures the FD is released, and 'close' will fire next to schedule retry.
      client.on('error', () => {
        client.destroy()
      })

      // Single reconnect point: fires after both error-then-close and normal close.
      client.on('close', () => {
        rl.close()
        setTimeout(attempt, 2000)
      })
    }

    attempt()
  }

  private spawnLightSensor(): void {
    const scriptPath = `${HW_DIR}/light_sensor.py`
    if (!fs.existsSync(scriptPath)) {
      console.log('[light_sensor] script not found, skipping')
      return
    }

    // lgpio/smbus helpers may write files in the cwd; the app's cwd
    // (/opt/kmp/current) is root-owned, so run them from a writable dir.
    const proc = spawn('python3', [scriptPath], {
      cwd: os.tmpdir(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.lightProc = proc

    const rl = readline.createInterface({ input: proc.stdout! })
    rl.on('line', (line) => {
      try {
        const { lux } = JSON.parse(line) as { lux: number }
        this.handlers.lux(lux)
      } catch {
        // ignore
      }
    })

    proc.stderr?.on('data', (d) =>
      console.error('[light_sensor]', d.toString().trim())
    )

    proc.on('exit', (code) => {
      console.log(`[light_sensor] exited (${code}), restarting in 5 s`)
      this.lightProc = null
      setTimeout(() => this.spawnLightSensor(), 5000)
    })
  }

  private spawnLedDaemon(): void {
    const scriptPath = `${HW_DIR}/led_control.py`
    if (!fs.existsSync(scriptPath)) {
      console.log('[led_control] script not found, skipping')
      return
    }

    const proc = spawn('python3', [scriptPath], {
      cwd: os.tmpdir(),  // see spawnLightSensor: lgpio needs a writable cwd
      stdio: ['pipe', 'ignore', 'pipe'],
    })
    this.ledProc = proc

    proc.stderr?.on('data', (d) =>
      console.error('[led_control]', d.toString().trim())
    )

    proc.on('exit', (code) => {
      console.log(`[led_control] exited (${code}), restarting in 1 s`)
      this.ledProc = null
      setTimeout(() => this.spawnLedDaemon(), 1000)
    })
  }
}
