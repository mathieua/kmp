import { useEffect, useState } from 'react'
import { Mood, Theme } from '../../types'
import { usePlayback } from '../../hooks/useAudio'
import { skinFor } from '../../themes'
import { useDrag } from '../../themes/useDrag'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

const AUTO_CLOSE_MS = 2500

interface Props {
  theme: Theme
  mood: Mood
  /** Goes up with every knob turn, so the screen stays while it is used. */
  activity: number
  onClose: () => void
}

/** Full-screen volume: shown by the knob or a speaker button, closes itself. */
export function ThemedVolume({ theme, mood, activity, onClose }: Props) {
  const { say } = useLang()
  const { volume, isMuted, setVolume } = usePlayback()
  const [touches, setTouches] = useState(0)
  const set = (v: number) => {
    setTouches(n => n + 1)
    void setVolume(Math.round(v * 100))
  }
  const drag = useDrag({ value: isMuted ? 0 : volume / 100, onChange: set, onCommit: set, holdMs: 300 })

  useEffect(() => {
    const id = setTimeout(onClose, AUTO_CLOSE_MS)
    return () => clearTimeout(id)
  }, [activity, touches, drag.shown])   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="ts-layer" onClick={onClose}>
      <MoodFade theme={theme} mood={mood} render={look => {
        const skin = skinFor(look.theme.id)
        return (
          <Screen {...look}>
            <skin.Decoration {...look} screen="panel" dim={1} />
            <div className="ts-vol-label">{skin.volumeIcon}{isMuted ? say('Son coupé', 'Muted') : 'Volume'}</div>
            <div className="ts-vol-value">{Math.round(drag.shown * 100)}</div>
            <div className="ts-vol-meter ts-drag" role="slider" aria-label="Volume" aria-valuenow={Math.round(drag.shown * 100)}
              onClick={e => e.stopPropagation()} {...drag.handlers}>
              <skin.BigVolume value={drag.shown} />
            </div>
          </Screen>
        )
      }} />
    </div>
  )
}
