import { DeviceService } from '../services/device'
import { setHostnameOnboarded } from '../services/database'
import { WifiConnection, WifiNetwork, WifiService, WifiStatus } from '../services/wifi'

export interface FakeBattery { present: boolean; level: number; charging: boolean }

/** Never touches the laptop: no rename, no shutdown, no reboot. */
export class MockDeviceService extends DeviceService {
  private hostname = 'kmp-emulator'

  constructor(private onPower: (action: 'shutdown' | 'restart') => void) {
    super()
    this.battery.stop()
  }

  setBattery({ present, level, charging }: FakeBattery): void {
    const power = 4.7
    const wattHours = 25 * (charging ? 100 - level : level) / 100
    this.battery.report(!present ? null : {
      level, charging, power,
      state: !charging ? 'discharging' : level < 100 ? 'charging' : 'full',
      voltage: 6 + level * 0.024,
      current: (charging ? 1 : -1) * 0.62,
      externalPower: charging,
      minutesRemaining: Math.round(wattHours / power * 60),
    })
  }

  getHostname(): string {
    return this.hostname
  }

  async setHostname(name: string): Promise<void> {
    const error = this.validateHostname(name)
    if (error) throw new Error(error)
    this.hostname = name.trim().toLowerCase()
    setHostnameOnboarded()
    console.log(`[emulator] renamed to ${this.hostname} (a real unit would now reboot)`)
    this.onPower('restart')
  }

  async powerOff(): Promise<void> {
    this.onPower('shutdown')
  }

  async restart(): Promise<void> {
    this.onPower('restart')
  }
}

/** Pretend network. Offline = the RTC-only case: right time, no WiFi. */
export class MockWifiService extends WifiService {
  offline = false
  private ssid = 'Emulator WiFi'

  isApMode(): boolean {
    return false
  }

  async getStatus(): Promise<WifiStatus> {
    return { apMode: false, hotspotIp: null, hotspotSsid: null, hostname: null }
  }

  async getConnection(): Promise<WifiConnection> {
    return this.offline ? { connected: false, ssid: null, signal: 0 } : { connected: true, ssid: this.ssid, signal: 80 }
  }

  async scanNetworks(): Promise<WifiNetwork[]> {
    return [
      { ssid: 'Emulator WiFi', security: 'WPA2', signal: 80, inUse: !this.offline },
      { ssid: 'Neighbour', security: 'WPA2', signal: 40, inUse: false },
    ]
  }

  async connect(ssid: string): Promise<void> {
    this.ssid = ssid
    this.offline = false
  }

  async connectAndFinalize(ssid: string, _password: string, onConnected?: () => void): Promise<void> {
    await this.connect(ssid)
    onConnected?.()
  }

  async teardownHotspot(): Promise<void> {}
  async reboot(): Promise<void> {}
}
