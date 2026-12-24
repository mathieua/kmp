import { app, BrowserWindow, BrowserWindowConstructorOptions, nativeImage, NativeImage } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import type { RunningApp } from '../platform'
import type { Track } from '../services/audio'
import { MockAudioService } from './audio'
import { MockClock } from './clock'
import { MockHardwareDriver } from './driver'

const W = 800, H = 480
/** A pixel counts as different when any channel is off by more than this (0-255). */
const TOLERANCE = 32
/** Fails above this share of differing pixels. */
const MAX_DIFF = 0.005

const SAMPLE: Track = {
  id: 'sample', filename: 'sample.mp3', filepath: '/sample.mp3',
  title: '[Titre du morceau]', artist: '[Artiste]', duration: 210,
}

interface Shot {
  theme: 'stade' | 'eclair'
  screen: 'clock' | 'nowplaying' | 'sleep'
  variant: string
  time: string
  mood: 'day' | 'evening'
  playing: boolean
  lux?: number
}

const shot = (theme: Shot['theme'], screen: Shot['screen'], variant: string, time: string, mood: Shot['mood'], playing: boolean, lux?: number): Shot =>
  ({ theme, screen, variant, time, mood, playing, lux })

const SHOTS: Shot[] = [
  shot('stade', 'clock', 'day', '07:42', 'day', true),
  shot('stade', 'clock', 'evening', '07:42', 'evening', true),
  shot('eclair', 'clock', 'day', '07:42', 'day', true),
  shot('eclair', 'clock', 'evening', '21:08', 'evening', false),
  shot('stade', 'nowplaying', 'day', '07:42', 'day', true),
  shot('stade', 'nowplaying', 'evening', '07:42', 'evening', true),
  shot('eclair', 'nowplaying', 'day', '07:42', 'day', true),
  shot('eclair', 'nowplaying', 'evening', '21:08', 'evening', true),   // no mockup
  shot('stade', 'sleep', 'bright', '07:42', 'evening', false, 500),
  shot('stade', 'sleep', 'dark', '07:42', 'evening', false, 1.94),
  shot('eclair', 'sleep', 'bright', '21:08', 'evening', false, 500),
  shot('eclair', 'sleep', 'dark', '21:08', 'evening', false, 1.94),
]

/**
 * [x, y, width, height] areas where the screens leave the mockups on purpose:
 * alarm, music, volume, settings, status, back and the sleep timer are always one visible tap away,
 * and the greeting under the time changes through the day.
 */
const DEPARTURES: Record<string, number[][]> = {
  'stade-clock': [[440, 385, 360, 95], [470, 15, 142, 65], [0, 305, 800, 40]],
  'eclair-clock': [[0, 385, 800, 95], [440, 15, 160, 65], [0, 276, 800, 44]],
  'stade-nowplaying': [[40, 10, 400, 70], [290, 385, 170, 80]],
  'eclair-nowplaying': [[20, 10, 400, 70], [290, 385, 170, 80]],
}

interface Context extends RunningApp {
  audio: MockAudioService
  clock: MockClock
  driver: MockHardwareDriver
  root: string
  outDir: string
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// The two sides must rasterize text alike, and the empty cover's placeholder
// is sample content, not design.
const NORMALIZE_CSS = `
  * { -webkit-font-smoothing: antialiased; transition: none !important; }
  [data-slot="cover"] { font-size: 0 !important; } [data-slot="cover"] > * { display: none !important; }`

async function grab(win: BrowserWindow): Promise<NativeImage> {
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))')
  win.webContents.invalidate()
  await wait(150)
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: W, height: H })
  // Retina screens capture at double size whatever the scale-factor switch says.
  return image.getSize().width === W ? image : image.resize({ width: W, height: H, quality: 'best' })
}

function compare(ref: Buffer, got: Buffer, skip: number[][] = []): { share: number; map: Buffer } {
  const map = Buffer.alloc(ref.length)
  let bad = 0
  for (let i = 0; i < ref.length; i += 4) {
    const delta = Math.max(Math.abs(ref[i] - got[i]), Math.abs(ref[i + 1] - got[i + 1]), Math.abs(ref[i + 2] - got[i + 2]))
    const x = (i / 4) % W, y = Math.floor(i / 4 / W)
    if (skip.some(([l, t, w, h]) => x >= l && x < l + w && y >= t && y < t + h)) {
      map.set([90, 60, 0, 255], i)
    } else if (delta > TOLERANCE) {
      bad++
      map.set([60, 60, 255, 255], i)
    } else {
      const grey = (got[i] + got[i + 1] + got[i + 2]) / 12
      map.set([grey, grey, grey, 255], i)
    }
  }
  return { share: bad / (W * H), map }
}

/** Mockup | emulator | differences, in one image. */
function sideBySide(parts: Buffer[]): Buffer {
  const gap = 8
  const width = parts.length * W + (parts.length - 1) * gap
  const out = Buffer.alloc(width * H * 4, 255)
  parts.forEach((part, n) => {
    for (let y = 0; y < H; y++) part.copy(out, (y * width + n * (W + gap)) * 4, y * W * 4, (y + 1) * W * 4)
  })
  return nativeImage.createFromBitmap(out, { width, height: H }).toPNG()
}

/**
 * A never-shown 800x480 window. Not `offscreen: true`: Electron 28 on macOS
 * crashes creating one once protocol.handle() has been called (main.ts does).
 */
export const HIDDEN_WINDOW: BrowserWindowConstructorOptions = {
  width: W, height: H, frame: false, show: false, paintWhenInitiallyHidden: true,
  webPreferences: { backgroundThrottling: false },
}

/** Drives the running app through every screen and compares it to the mockups. */
export async function runComparison(ctx: Context): Promise<void> {
  const theme = process.env.KMP_EMULATOR_THEME
  const screens = (process.env.KMP_EMULATOR_SCREENS ?? '').split(',').filter(Boolean)
  const design = path.join(ctx.root, 'specs/kmp-themes/design')
  fs.mkdirSync(ctx.outDir, { recursive: true })
  const ui = ctx.window.webContents
  let failed = 0
  try {
    if (ui.isLoading()) await new Promise<void>(resolve => ui.once('did-finish-load', () => resolve()))
    const ref = new BrowserWindow(HIDDEN_WINDOW)
    // The mockups are in French (read by loadSettings in src/App.tsx at each reload).
    await ui.executeJavaScript(`localStorage.setItem('kmp_settings', JSON.stringify({ lang: 'fr' }))`)
    ctx.setIdleSeconds(0)
    ctx.alarm.setAlarm(1, { time: '07:15', enabled: true })
    ui.send('alarm:updated', ctx.alarm.getAlarms())

    for (const s of SHOTS.filter(s => (!theme || s.theme === theme) && (!screens.length || screens.includes(s.screen)))) {
      const name = `${s.theme}-${s.screen}-${s.variant}`
      const [h, m] = s.time.split(':').map(Number)
      ctx.clock.set(new Date(2026, 11, 16, h, m, 0), 0)
      ctx.driver.setLux(s.lux ?? 500)
      ctx.theme.update({
        theme: s.theme, childName: s.theme === 'stade' ? 'Zoé' : 'Hugo',
        // Stade's evening mockup shows a morning time, so shift the schedule instead.
        dayAt: s.mood === 'evening' && h < 12 ? '12:00' : '07:00', eveningAt: '19:00',
      })
      ctx.audio.freeze(s.screen === 'nowplaying' || s.playing ? SAMPLE : null, 84)
      ui.reload()
      await new Promise<void>(resolve => ui.once('did-finish-load', () => resolve()))
      await ui.insertCSS(NORMALIZE_CSS)
      await wait(600)
      if (s.screen === 'nowplaying') await ui.executeJavaScript(`document.querySelector('.ts-strip-open').click()`)
      if (s.screen === 'sleep') ui.send('display:sleep')
      await wait(500)

      const got = await grab(ctx.window)
      fs.writeFileSync(path.join(ctx.outDir, `${name}.png`), got.toPNG())

      const file = path.join(design, s.theme, `${s.screen}-${s.variant}.html`)
      if (!fs.existsSync(file)) {
        console.log(`[compare] ${name}: no mockup, screenshot only`)
        continue
      }
      await ref.loadFile(file)
      await ref.webContents.insertCSS(NORMALIZE_CSS)
      const want = await grab(ref)
      const { share, map } = compare(want.toBitmap(), got.toBitmap(), DEPARTURES[`${s.theme}-${s.screen}`])
      fs.writeFileSync(path.join(ctx.outDir, `${name}-compare.png`), sideBySide([want.toBitmap(), got.toBitmap(), map]))
      const ok = share <= MAX_DIFF
      if (!ok) failed++
      console.log(`[compare] ${name}: ${ok ? 'ok' : 'DIFFERENT'} (${(share * 100).toFixed(2)}% of pixels differ)`)
    }
  } catch (err) {
    failed++
    console.error('[compare]', err)
  }
  console.log(`[compare] ${failed ? `${failed} failed` : 'all good'}, images in ${ctx.outDir}`)
  app.exit(failed ? 1 : 0)
}
