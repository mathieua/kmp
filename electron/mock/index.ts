/**
 * KMP emulator: the real backend and UI on a laptop, with every device
 * replaced by something you can poke from a control panel or the keyboard.
 *
 *   npm run emulator              device window + control panel
 *   npm run emulator:compare      headless screenshots vs specs/kmp-themes/design
 *
 * State lives in .emulator/ (gitignored). KMP_MEDIA_DIR plays another folder.
 */
import { app, BrowserWindow, ipcMain, Input } from 'electron'
import * as path from 'path'
import type { Platform, RunningApp } from '../platform'
import type { ButtonEvent, EncoderEvent } from '../services/hardware'
import { getIdleSeconds } from '../services/database'
import { AudioEvent, MockAudioService } from './audio'
import { MockClock } from './clock'
import { MockHardwareDriver } from './driver'
import { registerSamples, writeSamples } from './samples'
import { HIDDEN_WINDOW, runComparison } from './shots'
import { FakeBattery, MockDeviceService, MockWifiService } from './system'

const ROOT = path.resolve(__dirname, '../../..')
const COMPARE_DIR = process.env.KMP_EMULATOR_COMPARE

const KEYS: Record<string, { button?: ButtonEvent; knob?: EncoderEvent }> = {
  ArrowLeft: { button: 'previous' },
  ArrowRight: { button: 'skip' },
  ' ': { button: 'play_pause' },
  ArrowUp: { knob: 'volume_up' },
  ArrowDown: { knob: 'volume_down' },
  m: { knob: 'mute_toggle' },
  M: { knob: 'mute_toggle' },
}

export function createMockPlatform(): Platform {
  const stateDir = path.join(ROOT, '.emulator', COMPARE_DIR ? `compare-${process.env.KMP_EMULATOR_THEME ?? 'all'}` : 'run')
  const samplesDir = path.join(ROOT, '.emulator/media')
  process.env.KMP_DATA_DIR ??= path.join(stateDir, 'data')
  process.env.KMP_MEDIA_DIR ??= samplesDir
  app.setPath('userData', path.join(process.env.KMP_DATA_DIR, '../browser'))
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
  // Screenshots must be 800x480 pixels, also on a Retina screen.
  if (COMPARE_DIR) {
    app.commandLine.appendSwitch('force-device-scale-factor', '1')
    app.dock?.hide()
  }

  const clock = new MockClock()
  const driver = new MockHardwareDriver()
  const wifi = new MockWifiService()
  let running: RunningApp | null = null
  let device: MockDeviceService | null = null
  let battery: FakeBattery = { present: true, level: 76, charging: false }

  const key = (name: string, repeat: boolean): boolean => {
    const action = KEYS[name]
    if (!action) return false
    if (action.knob && (!repeat || action.knob !== 'mute_toggle')) driver.turn(action.knob)
    if (action.button && !repeat) driver.press(action.button)
    return true
  }

  return {
    clock,
    driver,
    wifi,
    createAudio: mediaDir => {
      writeSamples(samplesDir)
      return new MockAudioService(mediaDir)
    },
    createDevice: () => device = new MockDeviceService(action => {
      // Stand-in for the real thing: "off" closes the emulator, a restart
      // reloads the screen, after the UI had time to show its message.
      setTimeout(() => {
        if (action === 'shutdown') app.quit()
        else running?.window.webContents.reload()
      }, 2500)
    }),
    // Comparisons run side by side, and next to an open emulator.
    port: COMPARE_DIR ? 0 : Number(process.env.KMP_PORT ?? 3000),
    usbSync: false,
    windowOptions: COMPARE_DIR
      ? HIDDEN_WINDOW
      : { useContentSize: true, resizable: false, title: 'KMP 5" (800×480)' },
    onReady: ctx => {
      running = ctx
      registerSamples(samplesDir)
      const audio = ctx.audio as MockAudioService
      if (COMPARE_DIR) {
        void runComparison({ ...ctx, audio, clock, driver, root: ROOT, outDir: path.resolve(ROOT, COMPARE_DIR) })
        return
      }
      ctx.window.webContents.on('before-input-event', (e, input: Input) => {
        if (input.type === 'keyDown' && !input.meta && !input.control && key(input.key, input.isAutoRepeat)) e.preventDefault()
      })
      device?.setBattery(battery)
      openPanel(ctx, audio)
    },
  }

  function openPanel(ctx: RunningApp, audio: MockAudioService): void {
    const [x, y] = ctx.window.getPosition()
    const panel = new BrowserWindow({
      width: 380, height: 760, x: x + 820, y: Math.max(0, y - 120), title: 'KMP control panel',
      webPreferences: { preload: path.join(__dirname, 'panelPreload.js'), contextIsolation: true, backgroundThrottling: false },
    })
    void panel.loadFile(path.join(ROOT, 'emulator/panel.html'))
    // One without the other makes no sense, so closing either quits.
    panel.on('closed', () => app.quit())
    ctx.window.on('closed', () => app.quit())
    // Clicking one brings both in front of other apps, the clicked one on top.
    ctx.window.on('focus', () => { panel.moveTop(); ctx.window.moveTop() })
    panel.on('focus', () => { ctx.window.moveTop(); panel.moveTop() })

    const push = () => {
      if (panel.isDestroyed()) return
      panel.webContents.send('emu:state', {
        clock: clock.getState(),
        lux: driver.lux, backlight: driver.backlight, led: driver.led, dim: ctx.hardware.getDim(),
        offline: wifi.offline, battery, idleSeconds: getIdleSeconds(),
        theme: ctx.theme.getState(),
      })
    }
    driver.onOutput = push
    clock.on('change', push)
    ctx.theme.on('change', push)
    audio.output = command => { if (!panel.isDestroyed()) panel.webContents.send('emu:audio', command) }

    ipcMain.on('emu:audio-event', (_, event: AudioEvent) => audio.onOutputEvent(event))
    ipcMain.on('emu:ready', push)
    ipcMain.on('emu:key', (_, name: string, repeat: boolean) => key(name, repeat))
    ipcMain.on('emu:do', (_, action: string, value: unknown) => {
      switch (action) {
        case 'lux': driver.setLux(Number(value)); break
        case 'time': clock.setTimeOfDay(String(value)); break
        case 'nextDay': {
          const d = clock.now()
          d.setDate(d.getDate() + 1)
          clock.set(d)
          break
        }
        case 'beforeAlarm': {
          const minutes = ctx.alarm.minutesUntilNext()
          if (minutes !== null) clock.set(new Date(clock.now().getTime() + minutes * 60_000 - 10_000))
          break
        }
        case 'sleepTimerEnd':
          if (audio.getState().sleepSeconds !== null) audio.setSleepTimer(70)
          break
        case 'rate': clock.setRate(Number(value)); break
        case 'resetClock': clock.reset(); break
        case 'offline': wifi.offline = !!value; break
        case 'battery':
          battery = { ...battery, ...(value as Partial<FakeBattery>) }
          device?.setBattery(battery)
          break
        case 'sleep': ctx.window.webContents.send('display:sleep'); break
        case 'idle': ctx.setIdleSeconds(Number(value)); break
        case 'theme':
          try { ctx.theme.update(value as Record<string, unknown>) } catch (err) { console.error('[emulator]', (err as Error).message) }
          break
      }
      push()
    })
  }
}
