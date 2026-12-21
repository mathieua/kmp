import { Skin, DecorationProps } from './skin'
import { shortDate, lerp } from './tokens'
import { Bell, Pause, Speaker } from './icons'

const Stripe = ({ height, color }: { height: number; color: string }) => <div style={{ height, background: color }} />

function Decoration({ theme, mood, screen, dim }: DecorationProps) {
  if (screen === 'nowplaying' || screen === 'panel') {
    return (
      <div aria-hidden="true" className="ts-sash" style={{ left: 540, top: -20, width: 440, transform: 'rotate(45deg)' }}>
        <Stripe height={10} color="#FFFFFF" />
        <Stripe height={52} color={theme.moods[mood].accent} />
      </div>
    )
  }
  const [min, max] = theme.sleep.decorOpacity
  return (
    <>
      {screen === 'clock' && (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, opacity: 0.12 }}>
          <div style={{ position: 'absolute', left: 399, top: 0, width: 2, height: 480, background: '#FFFFFF' }} />
          <div style={{ position: 'absolute', left: 290, top: 130, width: 216, height: 216, border: '2px solid #FFFFFF', borderRadius: '50%' }} />
        </div>
      )}
      <div
        aria-hidden="true"
        className="ts-sash ts-dimmable"
        style={{ left: 330, top: 300, width: 700, transform: 'rotate(-45deg)', opacity: screen === 'sleep' ? lerp(min, max, dim) : 1 }}
      >
        {/* The clock's sash keeps the bright day red in every mood. */}
        <Stripe height={52} color={theme.moods.day.accent} />
        <Stripe height={10} color="#FFFFFF" />
      </div>
    </>
  )
}

function Progress({ value }: { value: number }) {
  const pct = `${value * 100}%`
  return (
    <div style={{ position: 'relative', height: 26 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 11, height: 4, background: 'rgba(255,255,255,0.28)', borderRadius: 2 }} />
      <div style={{ position: 'absolute', left: 0, width: pct, top: 11, height: 4, background: 'var(--ink)', borderRadius: 2 }} />
      <svg aria-hidden="true" style={{ position: 'absolute', left: `calc(${pct} - 13px)`, top: 0 }} width="26" height="26" viewBox="0 0 26 26">
        <circle cx="13" cy="13" r="12" fill="var(--ink)" stroke="#0A1733" strokeWidth="1.5" />
        <polygon points="13,8 17.5,11.2 15.8,16.4 10.2,16.4 8.5,11.2" fill="#0A1733" />
      </svg>
    </div>
  )
}

function Volume({ value }: { value: number }) {
  const lit = Math.round(value * 10)
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end' }}>
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} style={{ width: 10, height: 12 + i * 3, borderRadius: 2, background: i < lit ? 'var(--ink)' : 'rgba(255,255,255,0.22)' }} />
      ))}
    </div>
  )
}

function BigVolume({ value }: { value: number }) {
  const lit = Math.round(value * 20)
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', height: 130 }}>
      {Array.from({ length: 20 }, (_, i) => (
        <div key={i} style={{ flex: 1, height: 35 + i * 5, borderRadius: 4, background: i < lit ? 'var(--ink)' : 'rgba(255,255,255,0.22)' }} />
      ))}
    </div>
  )
}

export const stade: Skin = {
  Decoration, Progress, Volume, BigVolume,
  date: shortDate,
  alarmIcon: <Bell />,
  sleepAlarmIcon: <Bell size={20} />,
  pauseIcon: <Pause />,
  volumeIcon: <Speaker />,
}
