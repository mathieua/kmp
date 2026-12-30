// Lyrics text and matching. No imports: the portal and the tests use it too.

export interface LyricLine {
  /** Seconds into the song. */
  time: number
  /** '' = nobody sings for a while. */
  text: string
}

/** A song as the lyrics database knows it. */
export interface LyricsCandidate {
  title: string
  artist: string
  album: string
  duration: number
  text: string
  synced: boolean
}

const STAMP = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g

/** "[01:02.50] Hello" -> { time: 62.5, text: 'Hello' }. Lines without a time are left out. */
export function parseLrc(text: string): LyricLine[] {
  // Positive = the lyrics come earlier, as the format defines it.
  const shift = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] ?? 0) / 1000
  const lines: LyricLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)]
    if (stamps.length === 0) continue
    const words = raw.replace(STAMP, '').replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim()
    for (const [, min, sec] of stamps) {
      lines.push({ time: Math.max(0, Number(min) * 60 + Number(sec.replace(':', '.')) - shift), text: words })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

export function formatLrc(lines: LyricLine[]): string {
  return lines.map(({ time, text }) => {
    const cs = Math.round(time * 100)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `[${pad(Math.floor(cs / 6000))}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}] ${text}`
  }).join('\n')
}

/** The words alone, without times or empty lines. */
export function plainLines(text: string): string[] {
  return text.split(/\r?\n/)
    .map(l => l.replace(STAMP, '').replace(WORD_STAMP, '').trim())
    .filter(l => l !== '' && !/^\[[a-z]+:.*\]$/i.test(l))
}

/** Index of the line being sung, -1 before the first one. */
export function lineAt(lines: LyricLine[], seconds: number): number {
  let i = lines.length - 1
  while (i >= 0 && lines[i].time > seconds) i--
  return i
}

// ---- Finding the right song ----

const VIDEO_WORDS = /\s*[([][^)\]]*\b(official|officiel(le)?|lyrics?|paroles|video|vidéo|clip|audio|hd|4k|visuali[sz]er)\b[^)\]]*[)\]]/gi

const clean = (s: string) => s.replace(VIDEO_WORDS, '').replace(/\s*[|｜].*$/, '').trim()

const simplify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Without "(Remastered)", "(feat. …)" and the like. */
const baseTitle = (s: string) => simplify(s.replace(/\([^)]*\)|\[[^\]]*\]/g, '')) || simplify(s)

export interface Search { title: string; artist?: string }

/** What to ask for, best guess first. Video titles often read "Artist - Song (Official Video)". */
export function searchesFor(title: string, artist?: string): Search[] {
  const name = clean(title) || title
  const by = artist && clean(artist).replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim()
  const searches: Search[] = [by ? { title: name, artist: by } : { title: name }]
  const parts = name.split(/\s+[-–—]\s+/)
  if (parts.length > 1) searches.push({ title: parts.slice(1).join(' - '), artist: parts[0] })
  return searches
}

/** Another recording has its lines at other times, so the length has to agree. */
const MAX_DIFFERENCE_S = 3

/** The lyrics to use without asking anyone: the same song at the same length, or its words alone. */
export function pickMatch(candidates: LyricsCandidate[], search: Search, duration: number): LyricsCandidate | null {
  const wanted = baseTitle(search.title)
  const artist = search.artist && simplify(search.artist)
  const same = candidates.filter(c => baseTitle(c.title) === wanted && (!artist || simplify(c.artist) === artist))
  const off = (c: LyricsCandidate) => Math.abs(c.duration - duration)
  const synced = same.filter(c => c.synced && off(c) <= MAX_DIFFERENCE_S).sort((a, b) => off(a) - off(b))[0]
  if (synced) return synced
  // Only a title to go by: too many songs share one.
  if (!search.artist) return null
  const plain = same.filter(c => !c.synced).sort((a, b) => off(a) - off(b))[0]
  return plain ?? null
}
