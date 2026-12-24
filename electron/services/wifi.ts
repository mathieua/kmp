import { exec, execFile } from 'child_process'
import { promisify } from 'util'
import * as fs from 'fs'
import * as os from 'os'

const execAsync = promisify(exec)
const execFileAsync = promisify(execFile)

export interface WifiNetwork {
  ssid: string
  security: string
  signal: number
  inUse: boolean
}

export interface WifiStatus {
  apMode: boolean
  hotspotIp: string | null
  hotspotSsid: string | null
  hostname: string | null
  /** Set while the hotspot opened from the WiFi menu is up. */
  phoneSetup: PhoneSetup | null
}

export interface PhoneSetup {
  /** 'failed': the last network chosen on the phone could not be joined. */
  state: 'waiting' | 'connecting' | 'failed'
}

export interface WifiConnection {
  connected: boolean
  ssid: string | null
  /** 0-100 */
  signal: number
}

const AP_MODE_FLAG = '/tmp/wifi-ap-mode'
const HOTSPOT_DEFAULT_IP = '10.42.0.1'
/** Name of the profile being tried; it takes the network's name once it works. */
const JOINING = 'kmp-joining'
/** The hotspot has no password, so it doesn't stay open when nobody uses it. */
const PHONE_SETUP_MS = 10 * 60_000
const CHECK_MS = 30_000
/** Checks between two attempts to get back on the WiFi. */
const RETRY_CHECKS = 4
const LOG_MAX_BYTES = 256 * 1024

// Matches scripts/wifi-check.sh: SSID/connection name is always
// "<hostname>-setup", so both sides stay in sync with zero shared config —
// no per-device string to hardcode or forget to update after a rename.
function getHotspotConName(): string {
  return `${os.hostname()}-setup`
}

// ── nmcli terse output parser ─────────────────────────────────────────────────
// nmcli -t escapes colons inside values as \: so we must parse carefully.
function parseTerseLine(line: string): string[] {
  const parts: string[] = []
  let current = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length && line[i + 1] === ':') {
      current += ':'
      i++ // skip escaped colon
    } else if (line[i] === ':') {
      parts.push(current)
      current = ''
    } else {
      current += line[i]
    }
  }
  parts.push(current)
  return parts
}

/** nmcli's own message, not the command line (which can hold a password). */
function reason(err: unknown): string {
  const lines = ((err as { stderr?: string }).stderr ?? '').trim().split('\n')
  return lines.find(line => line.startsWith('Error')) || lines[0] || 'failed'
}

// ── WifiService ───────────────────────────────────────────────────────────────

export class WifiService {
  private phone: PhoneSetup | null = null
  private phoneTimer: NodeJS.Timeout | null = null
  /** What was in range before the hotspot took over the radio. */
  private seenNetworks: WifiNetwork[] = []
  /** Changes to the connection run one at a time. */
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0

  private monitor: NodeJS.Timeout | null = null
  private logFile: string | null = null
  private wasConnected: boolean | null = null
  private lastSeen = ''
  private checksDown = 0

  constructor(private phoneSetupMs = PHONE_SETUP_MS) {}

  /** The hotspot opened at boot because there was no WiFi (wifi-check.sh). */
  isApMode(): boolean {
    return fs.existsSync(AP_MODE_FLAG)
  }

  isHotspotOpen(): boolean {
    return this.phone !== null || this.isApMode()
  }

  async getStatus(): Promise<WifiStatus> {
    const apMode = this.isApMode()
    const phoneSetup = this.phone && { ...this.phone }
    if (!apMode && !phoneSetup) {
      return { apMode, hotspotIp: null, hotspotSsid: null, hostname: null, phoneSetup }
    }
    const hotspotIp = await this.getHotspotIp()
    return { apMode, hotspotIp, hotspotSsid: getHotspotConName(), hostname: os.hostname(), phoneSetup }
  }

  protected async nmcli(...args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('sudo', ['-n', 'nmcli', ...args])
    return stdout
  }

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    this.pending++
    const result = this.queue.then(work).finally(() => { this.pending-- })
    this.queue = result.catch(() => {})
    return result
  }

  // ---- Phone setup, opened from the WiFi menu ----

  openPhoneSetup(): Promise<void> {
    return this.exclusive(async () => {
      if (this.isHotspotOpen()) return
      this.seenNetworks = await this.scanNetworks().catch(() => [])
      this.log('phone setup opened')
      try {
        await this.raiseHotspot()
      } catch (err) {
        this.log(`hotspot failed: ${reason(err)}`)
        await this.lowerHotspot()
        void this.reconnect()
        throw err
      }
      this.phone = { state: 'waiting' }
      this.touchPhoneSetup()
    })
  }

  closePhoneSetup(reason = 'cancelled'): Promise<void> {
    return this.exclusive(async () => {
      if (!this.phone) return
      this.log(`phone setup closed (${reason})`)
      this.endPhoneSetup()
      await this.lowerHotspot()
      void this.reconnect()
    })
  }

  /** Somebody is using the setup page: start the timeout again. */
  touchPhoneSetup(): void {
    if (!this.phone) return
    if (this.phoneTimer) clearTimeout(this.phoneTimer)
    this.phoneTimer = setTimeout(() => { void this.closePhoneSetup('not used') }, this.phoneSetupMs)
  }

  private endPhoneSetup(): void {
    if (this.phoneTimer) clearTimeout(this.phoneTimer)
    this.phoneTimer = null
    this.phone = null
  }

  /** Same open hotspot as wifi-check.sh, which explains the settings. */
  protected async raiseHotspot(): Promise<void> {
    const con = getHotspotConName()
    await this.nmcli('connection', 'delete', con).catch(() => {})
    await this.nmcli('connection', 'add', 'type', 'wifi', 'ifname', 'wlan0', 'con-name', con, 'ssid', con,
      'autoconnect', 'no', 'mode', 'ap', '802-11-wireless.band', 'bg', 'ipv4.method', 'shared')
    await this.nmcli('--wait', '30', 'connection', 'up', con)
  }

  protected async lowerHotspot(): Promise<void> {
    await this.nmcli('connection', 'delete', getHotspotConName()).catch(() => {})
  }

  // ---- Getting back on the WiFi, and a log of when it was lost ----

  start(logFile: string): void {
    this.logFile = logFile
    // Left by a crash while the phone setup was open.
    if (!this.isApMode()) void this.exclusive(() => this.lowerHotspot())
    const check = () => { this.check().catch(err => console.error('[WiFi]', err)) }
    check()
    this.monitor = setInterval(check, CHECK_MS)
  }

  stop(): void {
    if (this.monitor) clearInterval(this.monitor)
    this.monitor = null
    this.endPhoneSetup()
  }

  async check(): Promise<void> {
    if (this.pending > 0 || this.isHotspotOpen()) return
    const devices = await this.nmcli('-t', '-f', 'DEVICE,STATE', 'device', 'status')
    const state = devices.split('\n').map(parseTerseLine).find(d => d[0] === 'wlan0')?.[1] ?? 'missing'

    if (state === 'connected') {
      const { ssid, signal } = await this.getConnection()
      if (ssid) this.lastSeen = `${ssid}, signal ${signal}%`
      if (!this.wasConnected) this.log(`connected: ${this.lastSeen}`)
      this.wasConnected = true
      this.checksDown = 0
      return
    }
    if (state.startsWith('connecting')) return

    if (this.wasConnected !== false) {
      this.wasConnected = false
      this.log(`no WiFi (${state}), last seen: ${this.lastSeen || 'not since the app started'}\n${await this.systemLog()}`)
    }
    // NetworkManager gets the first try; it gives up after a few failures.
    if (++this.checksDown % RETRY_CHECKS === 2) await this.reconnect()
  }

  /** Joins the saved network used last among those in range. */
  protected reconnect(): Promise<boolean> {
    return this.exclusive(async () => {
      if (this.isHotspotOpen()) return false
      try {
        const scan = await this.nmcli('-t', '-f', 'SSID', 'device', 'wifi', 'list', 'ifname', 'wlan0', '--rescan', 'yes')
        const inRange = new Set(scan.split('\n').map(line => parseTerseLine(line)[0]).filter(Boolean))
        const saved = (await this.nmcli('-t', '-f', 'UUID,TYPE,TIMESTAMP', 'connection', 'show'))
          .split('\n').map(parseTerseLine)
          .filter(([, type]) => type === '802-11-wireless')
          .sort((a, b) => Number(b[2]) - Number(a[2]))
        for (const [uuid] of saved) {
          const profile = await this.nmcli('-t', '-f', '802-11-wireless.mode,802-11-wireless.ssid', 'connection', 'show', uuid)
          const fields = new Map(profile.split('\n').map(parseTerseLine).map(([key, ...value]) => [key, value.join(':')]))
          const ssid = fields.get('802-11-wireless.ssid') ?? ''
          if (fields.get('802-11-wireless.mode') === 'ap' || !inRange.has(ssid)) continue
          try {
            await this.nmcli('--wait', '30', 'connection', 'up', uuid)
            this.log(`reconnected to ${ssid}`)
            return true
          } catch (err) {
            this.log(`could not reconnect to ${ssid}: ${reason(err)}`)
          }
        }
        if (inRange.size === 0) this.log('could not reconnect: no network in range')
      } catch (err) {
        this.log(`could not reconnect: ${reason(err)}`)
      }
      return false
    })
  }

  /** The system journal is lost at each restart, so keep the lines that matter. */
  private async systemLog(): Promise<string> {
    try {
      const { stdout } = await execFileAsync('journalctl', ['-b', '-n', '400', '--no-pager', '-o', 'short-iso',
        '-t', 'NetworkManager', '-t', 'wpa_supplicant', '-t', 'kernel', '-t', 'wifi-check'])
      return stdout.split('\n').filter(l => /wlan0|brcm|wifi-check|under-?voltage/i.test(l)).slice(-25).map(l => `    ${l}`).join('\n')
    } catch {
      return '    (system log not readable)'
    }
  }

  private log(message: string): void {
    console.log(`[WiFi] ${message}`)
    if (!this.logFile) return
    try {
      if (fs.existsSync(this.logFile) && fs.statSync(this.logFile).size > LOG_MAX_BYTES) {
        fs.renameSync(this.logFile, `${this.logFile}.old`)
      }
      fs.appendFileSync(this.logFile, `${new Date().toISOString()} ${message}\n`)
    } catch (err) {
      console.error('[WiFi] log:', err)
    }
  }

  // Get the actual IP assigned to wlan0 in AP mode (falls back to default)
  async getHotspotIp(): Promise<string> {
    try {
      const { stdout } = await execAsync(
        "ip -4 addr show wlan0 2>/dev/null | grep -oP '(?<=inet )\\d+\\.\\d+\\.\\d+\\.\\d+' | head -1"
      )
      const ip = stdout.trim()
      return ip || HOTSPOT_DEFAULT_IP
    } catch {
      return HOTSPOT_DEFAULT_IP
    }
  }

  // Current association, from the cached scan list (no rescan — cheap enough to poll).
  async getConnection(): Promise<WifiConnection> {
    try {
      const { stdout } = await execAsync(
        'nmcli -t -f IN-USE,SSID,SIGNAL dev wifi list ifname wlan0 --rescan no 2>/dev/null'
      )
      for (const line of stdout.split('\n')) {
        const parts = parseTerseLine(line)
        if (parts.length < 3 || parts[0].trim() !== '*') continue
        const ssid = parts.slice(1, parts.length - 1).join(':').trim()
        if (ssid === getHotspotConName()) break   // our own setup hotspot isn't "connected"
        return { connected: true, ssid, signal: parseInt(parts[parts.length - 1]) || 0 }
      }
    } catch { /* nmcli missing (dev machine) or no wlan0 */ }
    return { connected: false, ssid: null, signal: 0 }
  }

  // List nearby networks via nmcli, deduped and sorted by signal
  async scanNetworks(): Promise<WifiNetwork[]> {
    // Trigger a rescan (best-effort; may be rate-limited by NM)
    await execAsync('nmcli device wifi rescan ifname wlan0 2>/dev/null').catch(() => {})

    const { stdout } = await execAsync(
      'nmcli -t -f IN-USE,SSID,SECURITY,SIGNAL dev wifi list ifname wlan0 2>/dev/null'
    )

    const networks: WifiNetwork[] = []
    const seen = new Set<string>()

    for (const line of stdout.split('\n')) {
      if (!line.trim()) continue

      // Fields: IN-USE  SSID  SECURITY  SIGNAL
      const parts = parseTerseLine(line)
      if (parts.length < 4) continue

      const inUse = parts[0].trim() === '*'
      // SSID is everything between parts[1] and parts[parts.length-2]
      // (handles SSIDs that still somehow contain unescaped colons)
      const signal = parseInt(parts[parts.length - 1]) || 0
      const security = parts[parts.length - 2].trim() || 'Open'
      const ssid = parts.slice(1, parts.length - 2).join(':').trim()

      if (!ssid || ssid === getHotspotConName() || seen.has(ssid)) continue
      seen.add(ssid)
      networks.push({ ssid, security, signal, inUse })
    }

    // The radio can barely scan while it serves the hotspot.
    if (this.phone) {
      for (const net of this.seenNetworks) {
        if (!seen.has(net.ssid)) networks.push({ ...net, inUse: false })
      }
    }
    return networks.sort((a, b) => b.signal - a.signal)
  }

  // Change network in place, from Settings.
  connect(ssid: string, password: string): Promise<void> {
    return this.exclusive(async () => {
      try {
        await this.join(ssid, password)
      } catch (err) {
        void this.reconnect()
        throw err
      }
    })
  }

  // Connect wlan0 to a given network; uses sudo so it works from the pi user.
  //
  // Deliberately NOT `nmcli dev wifi connect <ssid> password <pwd>` — on
  // current NetworkManager (nmcli 1.52+) that shorthand fails outright with
  // "802-11-wireless-security.key-mgmt: property is missing", before it
  // ever attempts to associate. Building the connection profile explicitly
  // via `connection add` + `connection up` (same pattern as the hotspot
  // creation in wifi-check.sh) sidesteps the broken shorthand entirely.
  //
  // The network is tried under a temporary name, so that a mistyped password
  // doesn't cost the profile that worked.
  protected async join(ssid: string, password: string): Promise<void> {
    await this.nmcli('connection', 'delete', JOINING).catch(() => {})
    try {
      await this.nmcli('connection', 'add', 'type', 'wifi', 'ifname', 'wlan0', 'con-name', JOINING, 'ssid', ssid,
        'autoconnect', 'no', 'ipv4.method', 'auto',
        ...(password ? ['802-11-wireless-security.key-mgmt', 'wpa-psk', '802-11-wireless-security.psk', password] : []))
      await this.nmcli('--wait', '30', 'connection', 'up', JOINING)
    } catch (err) {
      await this.nmcli('connection', 'delete', JOINING).catch(() => {})
      this.log(`could not join ${ssid}: ${reason(err)}`)
      throw new Error('Connection failed. Check the password and try again.')
    }
    await this.nmcli('connection', 'delete', ssid).catch(() => {})
    // Goes before a profile from the SD card's first setup, whose password may be outdated.
    await this.nmcli('connection', 'modify', JOINING, 'connection.id', ssid,
      'connection.autoconnect', 'yes', 'connection.autoconnect-priority', '10')
    this.log(`joined ${ssid}`)
  }

  // Joins the network chosen while a hotspot is up. The hotspot goes away the
  // moment the clock tries (one radio), so it is put back if that fails.
  //
  // Phone setup from the WiFi menu then simply carries on. The hotspot opened
  // at boot ends with a reboot, so everything (NM, avahi, the app itself)
  // comes back up cleanly on the new network. Shared by the phone-facing HTTP
  // route and the on-device IPC path so both behave identically.
  connectAndFinalize(ssid: string, password: string, onConnected?: () => void): Promise<void> {
    return this.exclusive(async () => {
      const phone = this.phone
      const atBoot = this.isApMode()
      if (!phone && !atBoot) throw new Error('Setup was closed on the clock')
      if (phone) {
        phone.state = 'connecting'
        if (this.phoneTimer) clearTimeout(this.phoneTimer)
      }
      try {
        await this.join(ssid, password)
      } catch (err) {
        try {
          await this.raiseHotspot()
          if (phone) phone.state = 'failed'
          this.touchPhoneSetup()
        } catch {
          this.log('could not reopen the hotspot')
          this.endPhoneSetup()
          await this.lowerHotspot()
          void this.reconnect()
        }
        throw err
      }

      if (!atBoot) {
        this.endPhoneSetup()
        await this.lowerHotspot()
        onConnected?.()
        return
      }
      setTimeout(async () => {
        try {
          await this.teardownHotspot()
          onConnected?.()
          await this.reboot()
        } catch (err) {
          console.error('[WiFi] post-connect teardown error:', err)
        }
      }, 1500)
    })
  }

  // Tear down the hotspot connection created by wifi-check.sh
  async teardownHotspot(): Promise<void> {
    const con = getHotspotConName()
    await execAsync(`sudo nmcli connection down   "${con}" 2>/dev/null`).catch(() => {})
    await execAsync(`sudo nmcli connection delete "${con}" 2>/dev/null`).catch(() => {})
    try { fs.unlinkSync(AP_MODE_FLAG) } catch { /* already gone */ }
  }

  async reboot(): Promise<void> {
    await execAsync('sudo reboot')
  }
}

// ── Setup page HTML (served at GET /setup) ────────────────────────────────────
// Self-contained; no React bundle required. Works on any phone browser.
// Built per-request (not a static const) so the displayed name always
// matches this device's current hostname — a fresh unit shows its default
// name, a renamed one shows the parent-chosen name, no rebuild needed.

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function buildSetupPageHtml(): string {
  const deviceName = escHtml(os.hostname())
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${deviceName} — WiFi Setup</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #eee;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 2rem 1rem 3rem;
    }
    .hero { font-size: 3.5rem; margin-bottom: .5rem; }
    h1   { font-size: 1.6rem; font-weight: 700; }
    .sub { color: #8899aa; font-size: .9rem; margin-bottom: 2rem; }

    .card {
      background: #0f3460;
      border-radius: 14px;
      padding: 1.4rem 1.4rem 1.6rem;
      width: 100%; max-width: 420px;
      box-shadow: 0 6px 24px rgba(0,0,0,.4);
    }
    .card + .card { margin-top: 1rem; }

    .card-title {
      font-size: .75rem;
      font-weight: 600;
      letter-spacing: .08em;
      text-transform: uppercase;
      color: #8899aa;
      margin-bottom: .9rem;
    }

    /* Network list */
    .net-list { list-style: none; display: flex; flex-direction: column; gap: .35rem; }
    .net-item {
      display: flex; align-items: center; gap: .75rem;
      padding: .65rem .75rem;
      border-radius: 9px;
      cursor: pointer;
      transition: background .15s;
      border: 2px solid transparent;
    }
    .net-item:hover  { background: rgba(255,255,255,.07); }
    .net-item.active { background: rgba(233,69,96,.15); border-color: #e94560; }
    .net-signal { font-size: 1rem; width: 1.4rem; text-align: center; flex-shrink: 0; }
    .net-ssid   { flex: 1; font-size: .95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .net-lock   { font-size: .8rem; color: #8899aa; flex-shrink: 0; }
    .net-badge  {
      font-size: .65rem; font-weight: 700; letter-spacing: .05em;
      background: #e94560; color: #fff; border-radius: 4px;
      padding: 1px 5px; flex-shrink: 0;
    }

    .empty { color: #8899aa; text-align: center; padding: 1.2rem 0; font-size: .9rem; }

    /* Form */
    label { display: block; font-size: .75rem; font-weight: 600;
            letter-spacing: .06em; text-transform: uppercase;
            color: #8899aa; margin-bottom: .5rem; }
    .input-wrap { position: relative; margin-bottom: 1.1rem; }
    input[type=password], input[type=text] {
      width: 100%;
      padding: .75rem 2.8rem .75rem .9rem;
      background: #16213e;
      border: 1.5px solid #1e3a5f;
      border-radius: 9px;
      color: #fff;
      font-size: 1rem;
      outline: none;
      transition: border-color .2s;
    }
    input:focus { border-color: #e94560; }
    .eye {
      position: absolute; right: .75rem; top: 50%; transform: translateY(-50%);
      background: none; border: none; color: #8899aa;
      cursor: pointer; font-size: 1rem; padding: 0;
    }
    .selected-label { font-weight: 600; color: #fff; }

    /* Buttons */
    .btn {
      display: block; width: 100%;
      padding: .85rem;
      border: none; border-radius: 10px;
      font-size: 1rem; font-weight: 700;
      cursor: pointer; transition: opacity .2s, transform .1s;
    }
    .btn:active  { transform: scale(.98); }
    .btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
    .btn-primary { background: #e94560; color: #fff; }
    .btn-ghost   { background: rgba(255,255,255,.08); color: #ccc; margin-top: .6rem; }

    /* Child's name + theme */
    .field { margin-bottom: 1.1rem; }
    .themes { display: flex; gap: .6rem; flex-wrap: wrap; }
    .theme {
      flex: 1; min-width: 6rem; padding: .5rem; border-radius: 9px; cursor: pointer;
      background: #16213e; border: 2px solid #1e3a5f; color: #fff; font-size: .9rem; font-weight: 600;
    }
    .theme.active { border-color: #e94560; }
    .swatch { display: flex; height: 2.4rem; border-radius: 6px; overflow: hidden; margin-bottom: .4rem; }
    .swatch span { flex: 1; } .swatch span:first-child { flex: 2; }

    /* Status banners */
    .status {
      margin-top: 1rem;
      padding: .8rem 1rem;
      border-radius: 9px;
      font-size: .9rem;
      line-height: 1.4;
    }
    .status-info    { background: #122840; color: #7cc8ff; }
    .status-success { background: #0d2e1a; color: #5de080; }
    .status-error   { background: #2d0f14; color: #ff7a8a; }
  </style>
</head>
<body>
  <div class="hero">⏰</div>
  <h1>${deviceName}</h1>
  <p class="sub">WiFi Setup</p>

  <!-- Who the clock is for (saved as you go, before connecting) -->
  <div class="card" id="card-clock">
    <p class="card-title">This clock</p>
    <label for="child-name">Child's name</label>
    <div class="field"><input type="text" id="child-name" maxlength="24" autocomplete="off" onchange="saveClock({ childName: this.value })"></div>
    <label>Theme</label>
    <div class="themes" id="themes"></div>
    <div id="clock-status"></div>
  </div>

  <!-- Step 1: pick a network -->
  <div class="card" id="card-scan">
    <p class="card-title">Select your WiFi network</p>
    <div id="net-container">
      <p class="empty">Scanning…</p>
    </div>
    <button class="btn btn-ghost" onclick="loadNetworks()" style="margin-top:.8rem">↻ Refresh</button>
  </div>

  <!-- Step 2: enter password + connect -->
  <div class="card" id="card-pwd" style="display:none">
    <p class="card-title">Connect to <span class="selected-label" id="sel-ssid"></span></p>
    <label for="pwd-input">Password</label>
    <div class="input-wrap">
      <input type="password" id="pwd-input"
             placeholder="Leave empty for open networks"
             autocomplete="current-password">
      <button class="eye" onclick="togglePwd()" title="Show / hide">👁</button>
    </div>
    <button class="btn btn-primary" id="connect-btn" onclick="doConnect()">Connect</button>
    <div id="status-area"></div>
  </div>

  <script>
    let selectedSsid = null;
    let selectedOpen = false;

    // ── helpers ──────────────────────────────────────────────────────────────
    function esc(s) {
      return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }
    function signal(n) {
      if (n >= 75) return '▂▄▆█';
      if (n >= 50) return '▂▄▆·';
      if (n >= 25) return '▂▄··';
      return '▂···';
    }
    function setStatus(html, cls) {
      document.getElementById('status-area').innerHTML =
        html ? \`<div class="status \${cls}">\${html}</div>\` : '';
    }
    function togglePwd() {
      const el = document.getElementById('pwd-input');
      el.type = el.type === 'password' ? 'text' : 'password';
    }

    // ── name + theme ─────────────────────────────────────────────────────────
    function showClock(s) {
      document.getElementById('child-name').value = s.childName;
      const box = document.getElementById('themes');
      box.innerHTML = '';
      for (const t of s.available) {
        const b = document.createElement('button');
        b.className = 'theme' + (t.id === s.theme ? ' active' : '');
        const swatch = document.createElement('div');
        swatch.className = 'swatch';
        for (const c of t.colors) {
          const el = document.createElement('span');
          el.style.background = c;
          swatch.appendChild(el);
        }
        b.append(swatch, t.name);
        b.onclick = () => saveClock({ theme: t.id });
        box.appendChild(b);
      }
    }
    async function saveClock(patch) {
      const status = document.getElementById('clock-status');
      try {
        const res = await fetch('/api/portal/theme', patch ? {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        } : undefined);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        showClock(data);
        status.innerHTML = '';
      } catch {
        status.innerHTML = '<div class="status status-error">Could not save. Try again.</div>';
      }
    }

    // ── network scan ─────────────────────────────────────────────────────────
    async function loadNetworks() {
      const container = document.getElementById('net-container');
      container.innerHTML = '<p class="empty">Scanning…</p>';
      try {
        const res  = await fetch('/api/wifi/networks');
        const nets = await res.json();
        if (!Array.isArray(nets) || !nets.length) {
          container.innerHTML = '<p class="empty">No networks found — try refreshing.</p>';
          return;
        }
        const ul = document.createElement('ul');
        ul.className = 'net-list';
        for (const net of nets) {
          const li = document.createElement('li');
          li.className = 'net-item' + (net.ssid === selectedSsid ? ' active' : '');
          li.dataset.ssid = net.ssid;
          li.innerHTML = \`
            <span class="net-signal">\${signal(net.signal)}</span>
            <span class="net-ssid">\${esc(net.ssid)}</span>
            \${net.inUse ? '<span class="net-badge">connected</span>' : ''}
            <span class="net-lock">\${net.security !== 'Open' ? '🔒' : ''}</span>
          \`;
          li.onclick = () => pick(net);
          ul.appendChild(li);
          if (net.inUse && !selectedSsid) pick(net, false);
        }
        container.innerHTML = '';
        container.appendChild(ul);
      } catch {
        container.innerHTML = '<p class="empty" style="color:#ff7a8a">Scan failed — try refreshing.</p>';
      }
    }

    function pick(net, scroll = true) {
      selectedSsid = net.ssid;
      selectedOpen = net.security === 'Open';
      document.querySelectorAll('.net-item').forEach(el => {
        el.classList.toggle('active', el.dataset.ssid === net.ssid);
      });
      document.getElementById('sel-ssid').textContent = net.ssid;
      document.getElementById('card-pwd').style.display = 'block';
      setStatus('', '');
      if (scroll) {
        setTimeout(() =>
          document.getElementById('card-pwd').scrollIntoView({ behavior: 'smooth' }), 80);
      }
    }

    // ── connect ───────────────────────────────────────────────────────────────
    async function doConnect() {
      if (!selectedSsid) return;
      const password = document.getElementById('pwd-input').value;
      const btn = document.getElementById('connect-btn');
      btn.disabled = true;
      btn.textContent = 'Connecting…';
      // The phone loses the clock right after connecting, so make sure the name is in.
      const childName = document.getElementById('child-name').value;
      if (childName) await saveClock({ childName });
      setStatus('Connecting to ' + esc(selectedSsid) + ' — this may take 10–20 s…', 'status-info');
      try {
        const res  = await fetch('/api/wifi/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ssid: selectedSsid, password }),
        });
        const data = await res.json();
        if (res.ok) {
          setStatus('✓ Connected! You can close this page.', 'status-success');
          btn.textContent = 'Done ✓';
        } else {
          setStatus('✗ ' + esc(data.error || 'Connection failed. Check the password and try again.'), 'status-error');
          btn.disabled = false;
          btn.textContent = 'Try Again';
        }
      } catch {
        setStatus('The clock left this WiFi to try yours. Look at its screen: if it still shows the setup, join its WiFi again and retry.', 'status-info');
        btn.disabled = false;
        btn.textContent = 'Try Again';
      }
    }

    // ── boot ──────────────────────────────────────────────────────────────────
    saveClock();
    loadNetworks();
  </script>
</body>
</html>
`
}
