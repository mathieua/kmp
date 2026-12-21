import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron'
import { Clock } from './services/clock'
import { AudioService } from './services/audio'
import { AlarmService } from './services/alarm'
import { DeviceService } from './services/device'
import { HardwareDriver, HardwareService } from './services/hardware'
import { PiHardwareDriver } from './services/piHardware'
import { ThemeService } from './services/theme'
import { WifiService } from './services/wifi'

/** Everything the app takes from the machine it runs on. */
export interface Platform {
  clock: Clock
  driver: HardwareDriver
  wifi: WifiService
  createAudio(mediaDir: string): AudioService
  createDevice(dataDir: string): DeviceService
  /** Portal port; 0 picks a free one. */
  port: number
  /** Watch for USB sticks to sync music with. */
  usbSync: boolean
  windowOptions?: BrowserWindowConstructorOptions
  /** Called once the services run and the clock window exists. */
  onReady?(app: RunningApp): void
}

export interface RunningApp {
  window: BrowserWindow
  audio: AudioService
  alarm: AlarmService
  theme: ThemeService
  hardware: HardwareService
  setIdleSeconds(seconds: number): number
}

/** KMP_HARDWARE=mock swaps every device for a laptop stand-in (npm run emulator). */
export function createPlatform(): Platform {
  if (process.env.KMP_HARDWARE === 'mock') {
    // Loaded on demand so a real unit never runs any of it.
    return (require('./mock') as typeof import('./mock')).createMockPlatform()
  }
  return {
    clock: new Clock(),
    driver: new PiHardwareDriver(),
    wifi: new WifiService(),
    createAudio: mediaDir => new AudioService(mediaDir),
    createDevice: dataDir => new DeviceService(dataDir),
    port: 3000,
    usbSync: true,
  }
}
