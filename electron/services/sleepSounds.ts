import * as fs from 'fs'
import * as path from 'path'
import type { Track } from './audio'
import { encodeWav, mix, NoteEvent, RATE, seconds, writeSound } from './alarmSounds'

// Sounds to fall asleep to, generated like the alarm tones: nothing to download
// and no rights to clear. Every one is a loop that plays on until the sleep
// timer or somebody stops it.

const NOISE_SECONDS = 30
const BLEND_SECONDS = 2
const NOISE_RMS = 0.13    // same loudness for each, however peaky
const LULLABY_PEAK = 0.45

// ---- Noise ----

type Filter = (x: number) => number

const lowPass = (hz: number): Filter => {
  const k = 1 - Math.exp(-2 * Math.PI * hz / RATE)
  let y = 0
  return x => (y += k * (x - y))
}
const highPass = (hz: number): Filter => {
  const low = lowPass(hz)
  return x => x - low(x)
}

const random = () => Math.random() * 2 - 1
/** Slow wave that fits the loop a whole number of times. */
const swell = (i: number, times: number) => Math.sin(2 * Math.PI * times * i / (NOISE_SECONDS * RATE))

/** Makes `next` into a loop by blending what follows the end into the start. */
function loopOf(next: (i: number) => number): Float32Array {
  const length = NOISE_SECONDS * RATE
  const blend = BLEND_SECONDS * RATE
  for (let i = -RATE; i < 0; i++) next(i)   // let the filters settle
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) out[i] = next(i)
  for (let i = 0; i < blend; i++) {
    const angle = (i / blend) * Math.PI / 2
    out[i] = out[i] * Math.sin(angle) + next(length + i) * Math.cos(angle)
  }
  return out
}

function encodeNoise(samples: Float32Array): Buffer {
  let sum = 0
  let peak = 0
  for (const s of samples) { sum += s * s; peak = Math.max(peak, Math.abs(s)) }
  return encodeWav(samples, Math.min(0.9, peak * NOISE_RMS / Math.sqrt(sum / samples.length)))
}

const NOISES: Record<string, () => Float32Array> = {
  white: () => {
    const soften = lowPass(9000)
    return loopOf(() => soften(random()))
  },
  brown: () => {
    const rumble = lowPass(120)
    const audible = highPass(50)    // the small speaker can't play lower anyway
    return loopOf(() => audible(rumble(random())))
  },
  rain: () => {
    const soft = lowPass(2500)
    const thin = highPass(400)
    let drop = 0
    let freq = 0
    let age = 0
    return loopOf(i => {
      if (Math.random() < 14 / RATE) { drop = 0.1 + Math.random() * 0.25; freq = 1500 + Math.random() * 2500; age = 0 }
      drop *= 1 - 220 / RATE
      age++
      return thin(soft(random())) * (1 + 0.15 * swell(i, 3) + 0.1 * swell(i, 7)) + drop * Math.sin(2 * Math.PI * freq * age / RATE)
    })
  },
  fan: () => {
    const air = lowPass(500)
    const audible = highPass(60)
    return loopOf(i => audible(air(random())) * (1 + 0.12 * swell(i, 12 * NOISE_SECONDS))
      + 0.012 * swell(i, 120 * NOISE_SECONDS) + 0.006 * swell(i, 240 * NOISE_SECONDS))
  },
}

// ---- Music box ----

const C = 523.25, D = 587.33, E = 659.25, F = 698.46, G = 783.99, A = 880, B = 987.77, HIGH_C = 1046.5
const LOW_G = G / 2, LOW_A = A / 2, LOW_B = B / 2

interface Tune { beat: number; perBar: number; pickup: number; bass: number[]; notes: [freq: number, beats: number][] }

const CLAIR_A: Tune['notes'] = [[C, 1], [C, 1], [C, 1], [D, 1], [E, 2], [D, 2], [C, 1], [E, 1], [D, 1], [D, 1], [C, 4]]
const TWINKLE_A: Tune['notes'] = [[C, 1], [C, 1], [G, 1], [G, 1], [A, 1], [A, 1], [G, 2], [F, 1], [F, 1], [E, 1], [E, 1], [D, 1], [D, 1], [C, 2]]
const TWINKLE_B: Tune['notes'] = [[G, 1], [G, 1], [F, 1], [F, 1], [E, 1], [E, 1], [D, 2]]

// `bass` is one low note a bar.
const TUNES: Record<string, Tune> = {
  // Brahms, op. 49 no. 4 (1868)
  brahms: {
    beat: 0.72, perBar: 3, pickup: 1,
    bass: [C, C, C, C, D, G, G, C, F, C, G, C, F, C, G, C],
    notes: [
      [E, .5], [E, .5], [G, 1.5], [E, .5], [E, 1], [G, 2], [E, .5], [G, .5], [HIGH_C, 1], [B, 1.5], [A, .5], [A, 1], [G, 1], [D, .5], [E, .5],
      [F, 1], [D, 1], [D, .5], [E, .5], [F, 2], [D, .5], [F, .5], [B, .5], [A, .5], [G, 1], [B, 1], [HIGH_C, 2], [C, .5], [C, .5],
      [HIGH_C, 2], [A, .5], [F, .5], [G, 2], [E, .5], [C, .5], [F, 1], [G, 1], [A, 1], [G, 2], [C, .5], [C, .5],
      [HIGH_C, 2], [A, .5], [F, .5], [G, 2], [E, .5], [C, .5], [F, 1], [E, 1], [D, 1], [C, 2],
    ],
  },
  clair: {
    beat: 0.62, perBar: 4, pickup: 0,
    bass: [C, G, C, C, C, G, C, C, G, D, G, G, C, G, C, C],
    notes: [
      ...CLAIR_A, ...CLAIR_A,
      [D, 1], [D, 1], [D, 1], [D, 1], [LOW_A, 2], [LOW_A, 2], [D, 1], [C, 1], [LOW_B, 1], [LOW_A, 1], [LOW_G, 4],
      ...CLAIR_A,
    ],
  },
  twinkle: {
    beat: 0.66, perBar: 4, pickup: 0,
    bass: [C, F, F, G, C, G, C, G, C, F, F, G],
    notes: [...TWINKLE_A, ...TWINKLE_B, ...TWINKLE_B, ...TWINKLE_A],
  },
}

/** One tooth of the comb: a soft pluck that rings for a while. */
const pluck = (freq: number, level: number) => (t: number) =>
  level * Math.min(1, t / 0.004) * Math.min(1, Math.max(0, (2.4 - t) / 0.2)) * (
    Math.exp(-2.2 * t) * Math.sin(2 * Math.PI * freq * t)
    + 0.22 * Math.exp(-5 * t) * Math.sin(4 * Math.PI * freq * t)
    + 0.06 * Math.exp(-14 * t) * Math.sin(2 * Math.PI * freq * 5.4 * t))

function musicBox({ beat, perBar, pickup, bass, notes }: Tune): Float32Array {
  const events: NoteEvent[] = []
  let at = 0
  for (const [freq, beats] of notes) {
    events.push({ at: at * beat, dur: 2.4, wave: pluck(freq, 1) })
    at += beats
  }
  bass.forEach((freq, bar) => events.push({ at: (pickup + bar * perBar) * beat, dur: 2.4, wave: pluck(freq / 2, 0.45) }))
  // A bar of rest before it comes round again.
  return mix((at + perBar) * beat, events, true)
}

// ---- Files ----

const SOUNDS = [
  { id: 'brahms', title: "Brahms' Lullaby" },
  { id: 'clair', title: 'Au clair de la lune' },
  { id: 'twinkle', title: 'Twinkle, Twinkle' },
  { id: 'rain', title: 'Rain' },
  { id: 'fan', title: 'Fan' },
  { id: 'white', title: 'White noise' },
  { id: 'brown', title: 'Deep noise' },
]

/** Writes any missing files into `dir`, one at a time so a Pi stays responsive meanwhile. */
export async function ensureSleepSounds(dir: string): Promise<Track[]> {
  fs.mkdirSync(dir, { recursive: true })
  const tracks: Track[] = []
  for (const { id, title } of SOUNDS) {
    const filepath = path.join(dir, `${id}.wav`)
    if (!fs.existsSync(filepath)) {
      await new Promise(resolve => setTimeout(resolve, 50))
      const samples = id in NOISES ? NOISES[id]() : musicBox(TUNES[id])
      writeSound(filepath, id in NOISES ? encodeNoise(samples) : encodeWav(samples, LULLABY_PEAK))
      console.log(`[sleep] made ${id}, ${Math.round(seconds(samples))} s`)
    }
    // No duration: it has no end.
    tracks.push({ id: `sleep-sound:${id}`, filename: `${id}.wav`, filepath, title, loop: true, sleep: true })
  }
  return tracks
}
