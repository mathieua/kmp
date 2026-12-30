import { useEffect } from 'react'
import { t, type Lang, type Route } from '../App'
import { usePlayback } from '../hooks/useAudio'
import { useCurrentLine, useLyrics } from '../hooks/useLyrics'
import type { LyricLine } from '../types'
import { IconBack, IconPause, IconPlay, IconSkipBack, IconSkipFwd } from '../components/Icons'

interface Props {
  lang: Lang
  /** Background of the colour themes; the others bring their own variables. */
  background?: string
  onNavigate: (r: Route) => void
  onKeepAwake: (on: boolean) => void
}

const NO_LINES: LyricLine[] = []

/** Full-screen lyrics that follow the song. */
export function Karaoke({ lang, background, onNavigate, onKeepAwake }: Props) {
  const { currentTrack, isPlaying, position, advancing, togglePlayPause, next, previous } = usePlayback()
  const lyrics = useLyrics(currentTrack)
  const lines = lyrics ?? NO_LINES
  const current = useCurrentLine(lines, position, advancing)

  // Nobody touches the screen while singing.
  useEffect(() => {
    onKeepAwake(isPlaying)
    return () => onKeepAwake(false)
  }, [isPlaying, onKeepAwake])

  const text = lines[current]?.text ?? ''
  const previousText = lines[current - 1]?.text ?? ''
  const nextText = lines.slice(current + 1).find(l => l.text)?.text ?? ''

  return (
    <div className="karaoke" style={{ background }}>
      <div className="karaoke__head">
        <button aria-label={t(lang, 'back')} onClick={() => onNavigate('player')}><IconBack size="var(--icon)" /></button>
        <div className="karaoke__song">
          {currentTrack?.title ?? t(lang, 'noMusic')}
          {currentTrack?.artist && <span> · {currentTrack.artist}</span>}
        </div>
        <button aria-label={t(lang, 'previousSong')} onClick={previous}><IconSkipBack size="var(--icon)" /></button>
        <button aria-label={t(lang, isPlaying ? 'pause' : 'play')} onClick={togglePlayPause}>
          {isPlaying ? <IconPause size="var(--icon)" /> : <IconPlay size="var(--icon)" />}
        </button>
        <button aria-label={t(lang, 'nextSong')} onClick={next}><IconSkipFwd size="var(--icon)" /></button>
      </div>

      {lyrics === null ? (
        <div className="karaoke__lines"><div className="karaoke__near">{t(lang, 'noLyrics')}</div></div>
      ) : lyrics && (
        <div className="karaoke__lines">
          <div className="karaoke__near karaoke__near--past">{previousText}</div>
          <div key={`${currentTrack?.id}-${current}`} className={`karaoke__now${text.length > 45 ? ' karaoke__now--long' : ''}`}>{text || '♪'}</div>
          <div className="karaoke__near">{nextText}</div>
        </div>
      )}
    </div>
  )
}
