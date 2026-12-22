import { t, type Lang } from '../App'
import { usePlayback } from '../hooks/useAudio'
import { IconMoon } from './Icons'

const STEPS = [15, 30, 60]   // minutes
const JUST_SET_SECONDS = 120

/** One tap for the next longer time, and after the longest for off. */
function nextStep(left: number | null): number | null {
  const minutes = STEPS.find(m => left === null || m * 60 > left + JUST_SET_SECONDS)
  return minutes === undefined ? null : minutes * 60
}

export function SleepTimerButton({ lang, className, iconSize }: { lang: Lang; className: string; iconSize: number | string }) {
  const { currentTrack, sleepSeconds } = usePlayback()
  const left = sleepSeconds ?? null
  if (!currentTrack && left === null) return null
  return (
    <button className={className} aria-label={t(lang, 'sleepTimer')} aria-pressed={left !== null}
      onClick={() => window.electronAPI.audio.setSleepTimer(nextStep(left))}>
      <IconMoon size={iconSize} />
      {left === null ? t(lang, 'timer') : `${Math.max(1, Math.ceil(left / 60))} min`}
    </button>
  )
}
