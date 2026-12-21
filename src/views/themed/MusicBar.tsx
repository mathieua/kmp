import type { Route } from '../../App'
import { Theme } from '../../types'
import { usePlayback } from '../../hooks/useAudio'
import { artworkUrl, formatTime } from '../../lib/media'
import { skinFor } from '../../themes'
import { Note, Play } from '../../themes/icons'
import { IconSettings } from '../../components/Icons'
import { useLang } from '../../themes/lang'

interface Props {
  theme: Theme
  onNavigate: (r: Route) => void
  onVolume: () => void
}

/** Bottom of the clock and the library: what is playing, volume, settings. */
export function MusicBar({ theme, onNavigate, onVolume }: Props) {
  const { say } = useLang()
  const { isPlaying, currentTrack, position, duration, togglePlayPause } = usePlayback()
  const art = artworkUrl(currentTrack?.artwork)
  const skin = skinFor(theme.id)

  return (
    <div className="ts-bar">
      <div className="ts-strip">
        <button className="ts-strip-open" onClick={() => onNavigate(currentTrack ? 'player' : 'library')}>
          <div className="ts-cover ts-strip-cover" data-slot="cover">
            {art ? <img src={art} alt="" /> : <Note size={24} />}
          </div>
          <div className="ts-strip-text">
            <div className="ts-strip-label">{isPlaying ? theme.copy.nowPlaying : say('MUSIQUE', 'MUSIC')}</div>
            <div className="ts-strip-line">
              <span className="ts-strip-title">{currentTrack?.title ?? say('Choisir une chanson', 'Choose a song')}</span>
              {currentTrack?.artist && <>
                <span className="ts-strip-sep"> · </span>
                <span className="ts-strip-artist">{currentTrack.artist}</span>
              </>}
            </div>
          </div>
          {currentTrack && (
            <div className="ts-strip-elapsed">
              {formatTime(position)}{duration > 0 && ` / ${formatTime(duration)}`}
            </div>
          )}
        </button>
        {currentTrack && (
          <button className="ts-btn ts-btn--main" aria-label={isPlaying ? 'Pause' : say('Lecture', 'Play')} onClick={togglePlayPause}>
            {isPlaying ? skin.pauseIcon : <Play />}
          </button>
        )}
      </div>
      <div className="ts-corner">
        <button className="ts-btn" aria-label="Volume" onClick={onVolume}>{skin.volumeIcon}</button>
        <button className="ts-btn" aria-label={say('Réglages', 'Settings')} onClick={() => onNavigate('settings')}><IconSettings size={26} /></button>
      </div>
    </div>
  )
}
