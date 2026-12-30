import { useEffect, useState } from 'react'
import { LyricLine, Track } from '../types'
import { lineAt } from '../../electron/services/lrc'

/** Synced lyrics of a song; null when it has none, undefined while that isn't known. */
export function useLyrics(track: Track | null): LyricLine[] | null | undefined {
  const path = track?.filepath
  const [found, setFound] = useState<{ path?: string; lines: LyricLine[] | null }>()

  useEffect(() => {
    if (!path) return
    let current = true
    const load = () => window.electronAPI.lyrics.get(path)
      .catch(() => null)
      .then(lines => { if (current) setFound({ path, lines }) })
    void load()
    const off = window.electronAPI.lyrics.onChanged(changed => { if (changed === path) void load() })
    return () => { current = false; off() }
  }, [path])

  if (!path) return null
  return found?.path === path ? found.lines : undefined
}

/** Shows a line slightly early, so there is time to read its first word. */
const LEAD_S = 0.25

/** The line being sung. Wakes up once per line rather than on every frame. */
export function useCurrentLine(lines: LyricLine[], position: number, advancing: boolean): number {
  const [index, setIndex] = useState(-1)
  useEffect(() => {
    const since = performance.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      const now = position + LEAD_S + (advancing ? (performance.now() - since) / 1000 : 0)
      const i = lineAt(lines, now)
      setIndex(i)
      const next = lines[i + 1]
      if (advancing && next) timer = setTimeout(update, Math.max(10, (next.time - now) * 1000))
    }
    update()
    return () => clearTimeout(timer)
  }, [lines, position, advancing])
  return index
}
