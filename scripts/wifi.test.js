// Run after a build: node --test scripts/wifi.test.js
const test = require('node:test')
const assert = require('node:assert')
const os = require('os')
const fs = require('fs')
const path = require('path')
const { WifiService } = require('../dist/electron/services/wifi')

const HOTSPOT = `${os.hostname()}-setup`

/** nmcli with two saved networks, of which only "Home" is in range. */
class FakeWifi extends WifiService {
  profiles = new Map([
    ['u-away', { name: 'Away', ssid: 'Away', time: 200 }],
    ['u-home', { name: 'netplan-Home', ssid: 'Home', time: 100 }],
  ])
  active = 'u-home'
  state = null
  calls = []
  goodPassword = 'right'
  hotspotWorks = true
  reboots = 0
  boot = false

  isApMode() { return this.boot }
  async getHotspotIp() { return '10.42.0.1' }
  async getConnection() { return { connected: true, ssid: 'Home', signal: 60 } }
  async scanNetworks() { return [] }
  async reboot() { this.reboots++ }
  find(id) { return [...this.profiles].find(([uuid, p]) => uuid === id || p.name === id)?.[0] }

  async nmcli(...args) {
    this.calls.push(args.join(' '))
    const a = args[0] === '--wait' ? args.slice(2) : args
    if (a.includes('status')) return `lo:connected\nwlan0:${this.state ?? (this.active ? 'connected' : 'disconnected')}\n`
    if (a.includes('list')) return 'Home\nNeighbour\n'
    if (a[1] === '-f' && a[2].startsWith('UUID')) {
      return [...this.profiles].map(([u, p]) => `${u}:802-11-wireless:${p.time}`).join('\n') + '\nu-eth:802-3-ethernet:999\n'
    }
    if (a[1] === '-f') {
      const p = this.profiles.get(a.at(-1))
      return `802-11-wireless.mode:${p.ap ? 'ap' : 'infrastructure'}\n802-11-wireless.ssid:${p.ssid}\n`
    }
    const [, verb, id] = a
    if (verb === 'add') {
      const get = key => a[a.indexOf(key) + 1]
      this.profiles.set(`u-${get('con-name')}`, {
        name: get('con-name'), ssid: get('ssid'), time: 0, ap: a.includes('ap'),
        password: a.includes('802-11-wireless-security.psk') ? get('802-11-wireless-security.psk') : undefined,
      })
      return ''
    }
    const uuid = this.find(id)
    if (!uuid) throw Object.assign(new Error('nmcli'), { stderr: 'no such connection' })
    const p = this.profiles.get(uuid)
    if (verb === 'delete') { this.profiles.delete(uuid); if (this.active === uuid) this.active = null }
    if (verb === 'modify') p.name = a[a.indexOf('connection.id') + 1]
    if (verb === 'up') {
      this.active = null
      if (p.ap ? !this.hotspotWorks : p.password && p.password !== this.goodPassword) {
        throw Object.assign(new Error(`nmcli ${args.join(' ')}`), { stderr: 'Error: Secrets were required' })
      }
      this.active = uuid
    }
    return ''
  }
  names() { return [...this.profiles.values()].map(p => p.name).sort() }
  /** Lets work queued in the background finish. */
  async settle() { do { await new Promise(r => setTimeout(r, 5)) } while (this.pending) }
}

test('cancel closes the hotspot and returns to the saved WiFi in range', async () => {
  const w = new FakeWifi()
  await w.openPhoneSetup()
  assert.equal(w.active, `u-${HOTSPOT}`)
  assert.equal((await w.getStatus()).phoneSetup.state, 'waiting')
  await w.closePhoneSetup()
  await w.settle()
  assert.equal((await w.getStatus()).phoneSetup, null)
  assert.equal(w.active, 'u-home')
  assert.deepEqual(w.names(), ['Away', 'netplan-Home'])
})

test('an unused hotspot closes by itself; using the page keeps it open', async () => {
  const w = new FakeWifi(80)
  await w.openPhoneSetup()
  for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 40)); w.touchPhoneSetup() }
  assert.ok(w.isHotspotOpen())
  await new Promise(r => setTimeout(r, 130))
  await w.settle()
  assert.ok(!w.isHotspotOpen())
  assert.equal(w.active, 'u-home')
})

test('a wrong password on the phone brings the hotspot back and keeps the saved WiFi', async () => {
  const w = new FakeWifi()
  await w.openPhoneSetup()
  await assert.rejects(w.connectAndFinalize('Home', 'typo'))
  assert.equal((await w.getStatus()).phoneSetup.state, 'failed')
  assert.equal(w.active, `u-${HOTSPOT}`)
  assert.ok(w.names().includes('netplan-Home'))
  let told = 0
  await w.connectAndFinalize('Home', 'right', () => { told++ })
  assert.equal(told, 1)
  assert.equal(w.profiles.get(w.active).name, 'Home')
  assert.ok(!w.names().includes(HOTSPOT))
  assert.equal(w.reboots, 0)
  w.stop()
})

test('a wrong password in Settings keeps the profile of the same name', async () => {
  const w = new FakeWifi()
  w.profiles.get('u-home').name = 'Home'
  await assert.rejects(w.connect('Home', 'typo'), /Check the password/)
  await w.settle()
  assert.equal(w.active, 'u-home')
  assert.deepEqual(w.names(), ['Away', 'Home'])
})

test('a hotspot that fails to start goes back to the WiFi', async () => {
  const w = new FakeWifi()
  w.hotspotWorks = false
  await assert.rejects(w.openPhoneSetup())
  await w.settle()
  assert.ok(!w.isHotspotOpen())
  assert.equal(w.active, 'u-home')
})

test('a phone that connects after the setup was cancelled is refused', async () => {
  const w = new FakeWifi()
  await assert.rejects(w.connectAndFinalize('Home', 'right'), /closed/)
  assert.equal(w.active, 'u-home')
})

test('lost WiFi is logged once, without the password, and joined again', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wifi-')), 'wifi.log')
  const w = new FakeWifi()
  w.start(file)
  await w.settle()
  await w.check()
  w.active = null
  await w.check()
  assert.equal(w.active, null, 'the first try is NetworkManager\'s')
  await w.check()
  assert.equal(w.active, 'u-home')
  await assert.rejects(w.connect('Home', 'secret-typo'))
  await w.settle()
  w.stop()
  const log = fs.readFileSync(file, 'utf8')
  assert.equal(log.match(/no WiFi/g).length, 1)
  assert.match(log, /last seen: Home, signal 60%/)
  assert.match(log, /reconnected to Home/)
  assert.doesNotMatch(log, /secret-typo/)
})

test('nothing reconnects while the setup is open or a connection is starting', async () => {
  const w = new FakeWifi()
  await w.openPhoneSetup()
  const before = w.calls.length
  for (let i = 0; i < 4; i++) await w.check()
  assert.equal(w.calls.length, before)
  await w.closePhoneSetup(); await w.settle()
  w.state = 'connecting (getting IP configuration)'
  const n = w.calls.length
  for (let i = 0; i < 4; i++) await w.check()
  assert.equal(w.calls.length, n + 4)
  w.stop()
})
