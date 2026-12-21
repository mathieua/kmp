import { useEffect, useRef, useState } from 'react'
import { t, type Lang, type Route } from '../../App'
import { Alarm, AlarmPatch, Mood, Theme, Track } from '../../types'
import { useAlarm } from '../../hooks/useAlarm'
import { useNow } from '../../lib/clock'
import { useLibrary } from '../../hooks/useAudio'
import { IconBack, IconCheck, IconChevronRight } from '../../components/Icons'
import { Note } from '../../themes/icons'
import { skinFor } from '../../themes'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

const SAVE_AFTER_MS = 500
const SOUND_PREFIX = 'alarm-sound:'

const WEEKEND = 2
const TABS = {
  fr: [
    { id: 1, label: 'Semaine', days: [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Jeu'], [5, 'Ven']] },
    { id: WEEKEND, label: 'Week-end', days: [[6, 'Samedi'], [0, 'Dimanche']] },
  ],
  en: [
    { id: 1, label: 'Weekdays', days: [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']] },
    { id: WEEKEND, label: 'Weekend', days: [[6, 'Saturday'], [0, 'Sunday']] },
  ],
} as const

const title = (s: Track, lang: Lang) =>
  s.id.startsWith(SOUND_PREFIX) ? t(lang, `snd_${s.id.slice(SOUND_PREFIX.length)}` as Parameters<typeof t>[1]) : s.title

/** One of the stored alarms plus unsaved edits, saved shortly after the last tap. */
function useAlarmDraft(id: number) {
  const { alarms, setAlarm } = useAlarm()
  const [draft, setDraft] = useState<Alarm | null>(null)
  const pending = useRef<Alarm | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()

  const value = draft?.id === id ? draft : alarms.find(a => a.id === id)

  const flush = () => {
    clearTimeout(timer.current)
    const d = pending.current
    pending.current = null
    if (!d) return
    void setAlarm(d.id, { time: d.time, enabled: d.enabled, sound_path: d.sound_path, days: d.days })
      .then(() => setDraft(cur => (cur === d ? null : cur)))
  }
  const edit = (patch: AlarmPatch) => {
    if (!value) return
    if (pending.current && pending.current.id !== id) flush()
    const next = { ...value, ...patch }
    pending.current = next
    setDraft(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_AFTER_MS)
  }
  // Leaving right after a tap must not lose it.
  useEffect(() => () => flush(), [])   // eslint-disable-line react-hooks/exhaustive-deps

  return { value, edit }
}

const Chevron = ({ down }: { down?: boolean }) => (
  <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d={down ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'} />
  </svg>
)

interface Props {
  theme: Theme
  mood: Mood
  onNavigate: (r: Route) => void
}

export function ThemedAlarms({ theme, mood, onNavigate }: Props) {
  const { lang, tr, say } = useLang()
  const today = useNow().getDay()
  const [picked, setPicked] = useState<number | null>(null)
  const tab = picked ?? (today === 0 || today === 6 ? WEEKEND : 1)
  const { value, edit } = useAlarmDraft(tab)
  const { tracks } = useLibrary()
  const [sounds, setSounds] = useState<Track[]>([])
  const [picking, setPicking] = useState(false)
  // Only stop audio started here, never the child's own music.
  const previewing = useRef(false)

  const stopPreview = () => {
    if (!previewing.current) return
    previewing.current = false
    window.electronAPI.audio.stop().catch(() => {})
  }
  useEffect(() => {
    window.electronAPI.alarm.listSounds().then(setSounds).catch(() => {})
    return stopPreview
  }, [])

  if (!value) return null

  const [h, m] = value.time.split(':').map(Number)
  const step = (minutes: number) => {
    const total = (h * 60 + m + minutes + 1440) % 1440
    edit({ time: [Math.floor(total / 60), total % 60].map(n => String(n).padStart(2, '0')).join(':'), enabled: true })
  }
  // Choosing a day also turns the alarm on; removing the last one turns it off.
  const toggleDay = (day: number) => {
    if (!value.days.includes(day)) edit({ days: [...value.days, day], enabled: true })
    else if (value.days.length > 1) edit({ days: value.days.filter(d => d !== day) })
    else edit({ enabled: !value.enabled })
  }
  const choose = (track: Track | null) => {
    edit({ sound_path: track?.filepath ?? null })
    if (!track) return stopPreview()
    previewing.current = true
    window.electronAPI.audio.play(track).catch(() => {})
  }
  const chosen = [...sounds, ...tracks].find(s => s.filepath === value.sound_path)

  const option = (key: string, name: string, artist: string | undefined, selected: boolean, onClick: () => void) => (
    <button key={key} className="ts-row" aria-pressed={selected} onClick={onClick}>
      <Note size={24} />
      <span className="ts-row-text ts-ellipsis">{name}{artist && <span className="ts-row-sub"> · {artist}</span>}</span>
      {selected && <IconCheck size={26} />}
    </button>
  )

  return (
    <MoodFade theme={theme} mood={mood} render={look => {
      const skin = skinFor(look.theme.id)
      return (
        <Screen {...look}>
          <skin.Decoration {...look} screen="panel" dim={1} />
          <div className="ts-panel-head">
            <button className="ts-btn" aria-label={say('Retour', 'Back')} onClick={() => { if (picking) { stopPreview(); setPicking(false) } else onNavigate('clock') }}>
              <IconBack size={28} />
            </button>
            <div className="ts-panel-title">{picking ? say('Son du réveil', 'Alarm sound') : say('Réveil', 'Alarm')}</div>
            {!picking && (
              <div className="ts-tabs">
                {TABS[lang].map(({ id, label }) => (
                  <button key={id} className="ts-tab" aria-pressed={id === tab} onClick={() => setPicked(id)}>{label}</button>
                ))}
              </div>
            )}
          </div>

          {picking ? (
            <div className="ts-list">
              {option('random', tr('randomSong'), undefined, value.sound_path === null, () => choose(null))}
              <div className="ts-list-label">{tr('alarmSounds')}</div>
              {sounds.map(s => option(s.id, title(s, lang), undefined, value.sound_path === s.filepath, () => choose(s)))}
              {tracks.length > 0 && <div className="ts-list-label">{tr('yourSongs')}</div>}
              {tracks.map(s => option(s.id, s.title, s.artist, value.sound_path === s.filepath, () => choose(s)))}
            </div>
          ) : (
            <>
              <div className="ts-set">
                <div className="ts-set-steps">
                  <button className="ts-step" aria-label={say('Heure plus', 'Hour up')} onClick={() => step(60)}><Chevron /></button>
                  <button className="ts-step" aria-label={say('Heure moins', 'Hour down')} onClick={() => step(-60)}><Chevron down /></button>
                </div>
                <div className={`ts-set-time${value.enabled ? '' : ' ts-off'}`}>{value.time}</div>
                <div className="ts-set-steps">
                  <button className="ts-step" aria-label={say('Minutes plus', 'Minutes up')} onClick={() => step(5)}><Chevron /></button>
                  <button className="ts-step" aria-label={say('Minutes moins', 'Minutes down')} onClick={() => step(-5)}><Chevron down /></button>
                </div>
                <button className="ts-switch" role="switch" aria-checked={value.enabled} aria-label={say('Réveil', 'Alarm')} onClick={() => edit({ enabled: !value.enabled })}>
                  <span className="ts-switch-knob" />
                </button>
              </div>
              <div className={`ts-days${value.enabled ? '' : ' ts-off'}`}>
                {TABS[lang].find(x => x.id === tab)!.days.map(([day, label]) => (
                  <button key={day} className="ts-day" aria-pressed={value.days.includes(day)} onClick={() => toggleDay(day)}>{label}</button>
                ))}
              </div>
              <button className="ts-row ts-set-sound" onClick={() => setPicking(true)}>
                <Note size={26} />
                <span className="ts-row-text ts-ellipsis">{chosen ? title(chosen, lang) : tr('randomSong')}</span>
                <IconChevronRight size={26} />
              </button>
            </>
          )}
        </Screen>
      )
    }} />
  )
}
