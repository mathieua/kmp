import { t, type Lang, type Route } from '../App'
import { usePlayback } from '../hooks/useAudio'
import { useLyrics } from '../hooks/useLyrics'
import { IconMic } from './Icons'

interface Props {
  lang: Lang
  className: string
  iconSize: number | string
  onNavigate: (r: Route) => void
}

/** Only there when the song has lyrics to follow. */
export function KaraokeButton({ lang, className, iconSize, onNavigate }: Props) {
  const { currentTrack } = usePlayback()
  if (!useLyrics(currentTrack)) return null
  return (
    <button className={className} aria-label={t(lang, 'karaoke')} onClick={() => onNavigate('karaoke')}>
      <IconMic size={iconSize} />
    </button>
  )
}
