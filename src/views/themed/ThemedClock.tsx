import type { Route } from '../../App'
import { Alarm, Mood, Theme } from '../../types'
import { nextAlarmLabel, hhmm, useNow } from '../../lib/clock'
import { skinFor } from '../../themes'
import { greetingAt, type Schedule } from '../../themes/greetings'
import { withName } from '../../themes/tokens'
import { StatusIcons } from '../../components/StatusIcons'
import { MusicBar } from './MusicBar'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

interface Props {
  theme: Theme
  mood: Mood
  childName: string
  /** When the day and evening colours start. */
  hours: Omit<Schedule, 'alarms'>
  alarms: Alarm[]
  onNavigate: (r: Route) => void
  onVolume: () => void
}

export function ThemedClock({ theme, mood, childName, hours, alarms, onNavigate, onVolume }: Props) {
  const { lang, say } = useLang()
  const now = useNow()
  const schedule = { dayAt: hours.dayAt, eveningAt: hours.eveningAt, alarms }
  const nextAlarm = nextAlarmLabel(alarms, now, lang)

  return (
    <MoodFade theme={theme} mood={mood} render={look => {
        const skin = skinFor(look.theme.id)
        return (
          <Screen {...look} image="clockBackground">
            <skin.Decoration {...look} screen="clock" dim={1} />
            <div className="ts-head">
              <div className="ts-date">{skin.date(now, lang)}</div>
              <div className="ts-head-right">
                <StatusIcons style={{ color: 'inherit', background: 'none', padding: 0, margin: '-6px 0' }} />
                <button className="ts-alarm" onClick={() => onNavigate('alarms')}>
                  {skin.alarmIcon}{nextAlarm ? `${say('Réveil', 'Alarm')} ${nextAlarm}` : say('Mettre un réveil', 'Set an alarm')}
                </button>
              </div>
            </div>
            <div className="ts-center">
              <div className="ts-time">{hhmm(now)}</div>
              <div className="ts-greeting">{withName(greetingAt(now, lang, schedule, look.theme.copy.greetings), childName)}</div>
            </div>
            <MusicBar theme={look.theme} onNavigate={onNavigate} onVolume={onVolume} />
          </Screen>
        )
      }} />
  )
}
