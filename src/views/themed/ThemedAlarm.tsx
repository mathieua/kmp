import { Alarm, Mood, Theme } from '../../types'
import { hhmm, useNow } from '../../lib/clock'
import { skinFor } from '../../themes'
import { withName } from '../../themes/tokens'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

interface Props {
  theme: Theme
  mood: Mood
  childName: string
  alarm: Alarm
  onSnooze: () => void
  onDismiss: () => void
}

/** Ringing alarm: the theme's clock face with two big buttons. */
export function ThemedAlarm({ theme, mood, childName, alarm, onSnooze, onDismiss }: Props) {
  const { lang, say } = useLang()
  const now = useNow()
  return (
    <MoodFade theme={theme} mood={mood} render={look => {
      const skin = skinFor(look.theme.id)
      return (
        <Screen {...look} image="clockBackground">
          <skin.Decoration {...look} screen="clock" dim={1} />
          <div className="ts-head">
            <div className="ts-date">{skin.date(now, lang)}</div>
            <div className="ts-alarm ts-alarm--ringing">{skin.alarmIcon}{say('Réveil', 'Alarm')} {alarm.time}</div>
          </div>
          <div className="ts-center">
            <div className="ts-time">{hhmm(now)}</div>
            <div className="ts-greeting">{withName(look.theme.copy.wakeUp ?? say('C’est l’heure, {name} !', 'Time to get up, {name}!'), childName)}</div>
          </div>
          <div className="ts-ring-actions">
            <button className="ts-ring-btn" onClick={onSnooze}>{say('Encore 5 minutes', '5 more minutes')}</button>
            <button className="ts-ring-btn ts-ring-btn--main" onClick={onDismiss}>{say('Je me lève', 'I’m up')}</button>
          </div>
        </Screen>
      )
    }} />
  )
}
