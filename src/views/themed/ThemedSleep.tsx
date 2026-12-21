import { useEffect, useRef } from 'react'
import { Alarm, Mood, Theme } from '../../types'
import { useDim } from '../../hooks/useTheme'
import { artworkUrl } from '../../lib/media'
import { nextAlarmLabel, hhmm, useNow } from '../../lib/clock'
import { skinFor } from '../../themes'
import { mix, moodVars } from '../../themes/tokens'
import { useLang } from '../../themes/lang'

interface Props {
  theme: Theme
  mood: Mood
  alarms: Alarm[]
  onWake: () => void
}

/**
 * Nothing on this screen is a control: it stays mounted until the touch has
 * fully ended, so the tap that wakes the clock can't land on what appears.
 */
export function ThemedSleep({ theme, mood, alarms, onWake }: Props) {
  const { lang, say } = useLang()
  const now = useNow()
  const nextAlarm = nextAlarmLabel(alarms, now, lang)
  const dim = useDim()
  const skin = skinFor(theme.id)
  const ink = mix(theme.sleep.inkMin, theme.sleep.inkMax, dim)
  const image = theme.images.sleepBackground
  const wakeTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(wakeTimer.current), [])

  return (
    <div
      className="ts ts-sleep"
      data-theme={theme.id}
      onClick={onWake}
      // A swipe or long press never becomes a click, so wake from those too.
      onPointerUp={() => { wakeTimer.current = setTimeout(onWake, 400) }}
      onPointerCancel={onWake}
      style={{
        ...moodVars(theme, mood),
        '--sleep-ground': theme.sleep.ground, '--sleep-ink': ink, '--sleep-hint': theme.sleep.hint ?? 'inherit',
      } as React.CSSProperties}
    >
      {image && <img className="ts-image ts-dimmable" style={{ opacity: dim }} src={artworkUrl(image)} alt="" />}
      <skin.Decoration theme={theme} mood={mood} screen="sleep" dim={dim} />
      <div className="ts-center">
        <div className="ts-date">{skin.date(now, lang)}</div>
        <div className="ts-time">{hhmm(now)}</div>
        {nextAlarm && (
          <div className="ts-sleep-alarm">
            {skin.sleepAlarmIcon}
            <span><span className="ts-sleep-alarm-word">{say('Réveil', 'Alarm')} </span>{nextAlarm}</span>
          </div>
        )}
      </div>
      <div className="ts-sleep-hint">{theme.copy.sleepHint}</div>
    </div>
  )
}
