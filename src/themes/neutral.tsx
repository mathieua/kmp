import { Skin } from './skin'
import { longDate } from './tokens'
import { Bell, Pause, Speaker } from './icons'

const Bar = ({ value }: { value: number }) => (
  <div style={{ width: '100%', minWidth: 160, height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
    <div style={{ width: `${value * 100}%`, height: 10, background: 'var(--ink)' }} />
  </div>
)

const BigVolume = ({ value }: { value: number }) => (
  <div style={{ width: '100%', height: 48, borderRadius: 24, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
    <div style={{ width: `${value * 100}%`, height: 48, background: 'var(--ink)' }} />
  </div>
)

export const neutral: Skin = {
  Decoration: () => null,
  Progress: Bar,
  Volume: Bar,
  BigVolume,
  date: longDate,
  alarmIcon: <Bell />,
  sleepAlarmIcon: <Bell size={20} />,
  pauseIcon: <Pause />,
  volumeIcon: <Speaker />,
}
