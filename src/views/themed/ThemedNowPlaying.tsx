import type { Route } from '../../App'
import { Mood, Theme } from '../../types'
import { usePlayback } from '../../hooks/useAudio'
import { artworkUrl, formatTime } from '../../lib/media'
import { hhmm, useNow } from '../../lib/clock'
import { skinFor } from '../../themes'
import { IconBack, IconMoon } from '../../components/Icons'
import { Next, Note, Play, Previous } from '../../themes/icons'
import { SleepTimerButton } from '../../components/SleepTimerButton'
import { KaraokeButton } from '../../components/KaraokeButton'
import { useDrag } from '../../themes/useDrag'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

interface Props {
  theme: Theme
  mood: Mood
  onNavigate: (r: Route) => void
  onVolume: () => void
}

export function ThemedNowPlaying({ theme, mood, onNavigate, onVolume }: Props) {
  const { lang, say } = useLang()
  const now = useNow()
  const { isPlaying, isMuted, currentTrack, position, duration, volume, togglePlayPause, next, previous, seek } = usePlayback()
  const total = duration || currentTrack?.duration || 0
  const art = artworkUrl(currentTrack?.artwork)

  const progress = useDrag({
    value: total ? Math.min(1, position / total) : 0,
    onCommit: f => { if (total) void seek(f * total) },
    holdMs: 1500,
  })

  return (
    <MoodFade theme={theme} mood={mood} render={look => {
      const skin = skinFor(look.theme.id)
      return (
        <Screen {...look} image="nowPlayingBackground">
          <skin.Decoration {...look} screen="nowplaying" dim={1} />
          <div className="ts-np-body">
            <div className="ts-np-head">
              <button className="ts-btn ts-np-back" aria-label={say('Retour', 'Back')} onClick={() => onNavigate('library')}><IconBack size={26} /></button>
              <div className="ts-np-label">{skin.labelIcon}{look.theme.copy.nowPlaying}</div>
              <div className="ts-np-time ts-drag" role="button" aria-label={say('Horloge', 'Clock')} onClick={() => onNavigate('clock')}>{hhmm(now)}</div>
              <KaraokeButton lang={lang} className="ts-btn ts-np-mic" iconSize={26} onNavigate={onNavigate} />
            </div>
            <div className="ts-np-main">
              <div className="ts-cover ts-np-cover" data-slot="cover" role="button" aria-label={say('Musique', 'Music')} onClick={() => onNavigate('library')}>
                {art ? <img src={art} alt="" /> : currentTrack?.sleep ? <IconMoon size={84} /> : <Note size={84} />}
              </div>
              <div className="ts-np-info">
                <div className="ts-np-title">{currentTrack?.title ?? say('Pas de musique', 'No music')}</div>
                <div className="ts-np-artist ts-ellipsis">{currentTrack?.artist ?? '\u00a0'}</div>
                <div className="ts-np-progress ts-drag" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(total)}
                  aria-valuenow={Math.round(progress.shown * total)} {...progress.handlers}>
                  <skin.Progress value={progress.shown} />
                </div>
                <div className="ts-np-times">
                  <span>{formatTime(progress.shown * total || position)}</span>
                  <span>{total ? formatTime(total) : '--:--'}</span>
                </div>
              </div>
            </div>
            <div className="ts-np-foot">
              <div className="ts-np-buttons">
                <button className="ts-btn" aria-label={say('Précédent', 'Previous')} onClick={previous}><Previous /></button>
                <button className="ts-btn ts-btn--main" aria-label={isPlaying ? 'Pause' : say('Lecture', 'Play')} onClick={togglePlayPause}>
                  {isPlaying ? skin.pauseIcon : <Play />}
                </button>
                <button className="ts-btn" aria-label={say('Suivant', 'Next')} onClick={next}><Next /></button>
              </div>
              <SleepTimerButton lang={lang} className="ts-timer" iconSize={24} />
              <button className="ts-np-volume" aria-label="Volume" onClick={onVolume}>
                {skin.volumeIcon}
                <skin.Volume value={isMuted ? 0 : volume / 100} />
              </button>
            </div>
          </div>
        </Screen>
      )
    }} />
  )
}
