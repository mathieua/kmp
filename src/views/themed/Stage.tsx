import { ReactNode, useEffect, useRef, useState } from 'react'
import { Mood, Theme } from '../../types'
import { artworkUrl } from '../../lib/media'
import { moodVars } from '../../themes/tokens'

const fit = () => Math.min(window.innerWidth / 800, window.innerHeight / 480)

/** An 800x480 canvas, scaled to fill the panel. */
export function ThemedStage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(fit)
  useEffect(() => {
    const onResize = () => setScale(fit())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return (
    <div className="ts-stage">
      <div className="ts-canvas" style={{ transform: `scale(${scale}) translate(-50%, -50%)` }}>{children}</div>
    </div>
  )
}

interface Look { theme: Theme; mood: Mood }

/**
 * Renders a screen for the current look. When the mood (or theme) changes, the
 * previous version stays on top and fades out, so every colour, shape and
 * position cross-fades together.
 */
export function MoodFade({ theme, mood, render }: Look & { render: (look: Look) => ReactNode }) {
  const last = useRef<Look>({ theme, mood })
  const [leaving, setLeaving] = useState<Look | null>(null)

  useEffect(() => {
    const prev = last.current
    last.current = { theme, mood }
    if (prev.theme.id === theme.id && prev.mood === mood) return
    setLeaving(prev)
    const id = setTimeout(() => setLeaving(null), 1500)
    return () => { clearTimeout(id); setLeaving(null) }
  }, [theme.id, mood])   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {render({ theme, mood })}
      {leaving && <div className="ts-leaving" aria-hidden="true">{render(leaving)}</div>}
    </>
  )
}

/** Root element of a themed screen: tokens, theme/mood hooks, optional picture. */
export function Screen({ theme, mood, image, children }: Look & { image?: string; children: ReactNode }) {
  const src = image ? theme.images[image] : null
  return (
    <div className="ts" data-theme={theme.id} data-mood={mood} style={moodVars(theme, mood)}>
      {src && <img className="ts-image" src={artworkUrl(src)} alt="" />}
      {children}
    </div>
  )
}
