import { nativeImage } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import { render, tone, NoteEvent } from '../services/alarmSounds'
import { getLyrics, insertMediaItem, mediaItemExistsByPath, saveLyrics } from '../services/database'
import { formatLrc } from '../services/lrc'

// Three traditional tunes, synthesized so nothing has to be downloaded.
const C = 261.63, D = 293.66, E = 329.63, F = 349.23, G = 392, A = 440, LOW_G = 196

const TUNES: { title: string; color: [number, number, number]; notes: [number, number][] }[] = [
  {
    title: 'Frère Jacques', color: [218, 41, 28],
    notes: [
      [C, 1], [D, 1], [E, 1], [C, 1], [C, 1], [D, 1], [E, 1], [C, 1], [E, 1], [F, 1], [G, 2], [E, 1], [F, 1], [G, 2],
      [G, .5], [A, .5], [G, .5], [F, .5], [E, 1], [C, 1], [G, .5], [A, .5], [G, .5], [F, .5], [E, 1], [C, 1],
      [C, 1], [LOW_G, 1], [C, 2], [C, 1], [LOW_G, 1], [C, 2],
    ],
  },
  {
    title: 'Au clair de la lune', color: [255, 210, 31],
    notes: [
      [C, 1], [C, 1], [C, 1], [D, 1], [E, 2], [D, 2], [C, 1], [E, 1], [D, 1], [D, 1], [C, 4],
      [C, 1], [C, 1], [C, 1], [D, 1], [E, 2], [D, 2], [C, 1], [E, 1], [D, 1], [D, 1], [C, 4],
    ],
  },
  {
    title: 'Ah ! vous dirai-je, maman', color: [79, 168, 69],
    notes: [
      [C, 1], [C, 1], [G, 1], [G, 1], [A, 1], [A, 1], [G, 2], [F, 1], [F, 1], [E, 1], [E, 1], [D, 1], [D, 1], [C, 2],
      [G, 1], [G, 1], [F, 1], [F, 1], [E, 1], [E, 1], [D, 2], [G, 1], [G, 1], [F, 1], [F, 1], [E, 1], [E, 1], [D, 2],
    ],
  },
]

/** For the karaoke screen: one line per 8 beats of Frère Jacques. */
const WORDS = ['Frère Jacques, frère Jacques', 'Dormez-vous ? Dormez-vous ?', 'Sonnez les matines, sonnez les matines', 'Ding, dang, dong. Ding, dang, dong.']

const BEAT = 0.5
const REPEATS = 4

function cover([r, g, b]: [number, number, number]): Buffer {
  const size = 240
  const px = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ring = Math.floor(Math.hypot(x - size / 2, y - size / 2) / 24) % 2 ? 1 : 0.72
      px.set([b * ring, g * ring, r * ring, 255].map(Math.round), (y * size + x) * 4)
    }
  }
  return nativeImage.createFromBitmap(px, { width: size, height: size }).toPNG()
}

/** Writes the sample songs into `dir` the first time. */
export function writeSamples(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
  for (const { title, color, notes } of TUNES) {
    const wav = path.join(dir, `${title}.wav`)
    if (fs.existsSync(wav)) continue
    const events: NoteEvent[] = []
    let at = 0
    for (let i = 0; i < REPEATS; i++) {
      for (const [freq, beats] of notes) {
        const dur = beats * BEAT
        events.push({ at, dur, wave: tone(freq, dur, 2.5) })
        at += dur
      }
    }
    fs.writeFileSync(wav, render(at, events))
    fs.writeFileSync(path.join(dir, `${title}.png`), cover(color))
  }
}

/** Gives the samples an artist, the way a portal upload would. */
export function registerSamples(dir: string): void {
  for (const { title, notes } of TUNES) {
    const file_path = path.join(dir, `${title}.wav`)
    if (!fs.existsSync(file_path) || mediaItemExistsByPath(file_path)) continue
    insertMediaItem({
      title, artist: 'Traditionnel', category: 'lullabies', file_path,
      duration_seconds: Math.round(notes.reduce((n, [, b]) => n + b, 0) * BEAT * REPEATS),
      thumbnail_url: null, source_url: null,
    })
  }
  const sung = path.join(dir, `${TUNES[0].title}.wav`)
  if (getLyrics(sung)) return
  const lines = Array.from({ length: REPEATS * WORDS.length }, (_, i) => ({ time: i * 8 * BEAT, text: WORDS[i % WORDS.length] }))
  saveLyrics({ file_path: sung, text: formatLrc(lines), offset_ms: 0, source: 'manual', checked_at: Date.now() })
}
