import { Skin, DecorationProps } from './skin'
import { longDate, lerp, mix } from './tokens'
import { Bell, Bolt, BOLT, Pause, Speaker } from './icons'

const STARS: [x: number, y: number, r: number, opacity: number][] = [
  [40, 30, 2.2, 0.9], [180, 40, 1.4, 0.55], [250, 90, 1.4, 0.9], [330, 26, 2.2, 0.55],
  [420, 60, 1.4, 0.9], [500, 34, 1.4, 0.55], [560, 92, 2.2, 0.9], [720, 40, 1.4, 0.55],
  [760, 120, 1.4, 0.9], [690, 200, 2.2, 0.55], [210, 170, 1.4, 0.9], [60, 210, 1.4, 0.55],
  [150, 250, 2.2, 0.9], [740, 270, 1.4, 0.55], [30, 320, 1.4, 0.9], [300, 300, 2.2, 0.55],
  [520, 320, 1.4, 0.9], [680, 330, 1.4, 0.55], [460, 20, 2.2, 0.9], [380, 140, 1.4, 0.55],
  [90, 160, 1.4, 0.9], [770, 210, 2.2, 0.55], [240, 330, 1.4, 0.9], [600, 250, 1.4, 0.55],
]

// Every other star is fainter.
const SLEEP_STARS: [x: number, y: number][] = [
  [60, 40], [180, 90], [300, 30], [430, 50], [560, 30], [640, 150],
  [760, 200], [90, 200], [30, 300], [740, 300], [250, 340], [540, 330],
]

interface CardBoltProps {
  style: React.CSSProperties
  width: number
  height: number
  fill: string
  outline: string
}

const CardBolt = ({ style, width, height, fill, outline }: CardBoltProps) => (
  <svg aria-hidden="true" style={{ position: 'absolute', ...style }} width={width} height={height} viewBox="0 0 44 64">
    <polygon points={BOLT} fill={fill} stroke={outline} strokeWidth="3" strokeLinejoin="round" />
  </svg>
)

function Decoration({ theme, mood, screen, dim }: DecorationProps) {
  const outline = theme.decor.outline
  const bolt = String(theme.moods.day.decor?.bolt)
  const m = theme.moods[mood]
  const color = (key: string) => String(m.decor?.[key])

  if (screen === 'sleep') {
    const [min, max] = theme.sleep.decorOpacity
    const bright = lerp(min, max, dim)
    return (
      <svg aria-hidden="true" style={{ position: 'absolute', inset: 0 }} width="800" height="480" viewBox="0 0 800 480">
        {SLEEP_STARS.map(([cx, cy], i) => (
          <circle key={i} className="ts-dimmable" cx={cx} cy={cy} r="1.6" fill="#FFFFFF" opacity={i % 2 ? lerp(min, max - 0.25, dim) : bright} />
        ))}
        <circle className="ts-dimmable" cx="704" cy="96" r="28" fill={mix(theme.sleep.inkMin, theme.sleep.inkMax, dim)} opacity="0.8" />
        <circle cx="718" cy="87" r="25" fill={theme.sleep.ground} />
        <path d="M0 410 C130 370 250 380 380 400 C500 420 620 375 800 390 L800 480 L0 480 Z" fill="#141F24" />
      </svg>
    )
  }

  if (screen === 'panel') {
    return <CardBolt style={{ right: 40, top: 24, transform: 'rotate(12deg)' }} width={44} height={64} fill={bolt} outline={outline} />
  }

  if (screen === 'nowplaying') {
    return <CardBolt style={{ right: 36, top: 300, transform: 'rotate(12deg)' }} width={40} height={58} fill={bolt} outline={outline} />
  }

  if (mood === 'evening') {
    return (
      <svg aria-hidden="true" style={{ position: 'absolute', inset: 0 }} width="800" height="480" viewBox="0 0 800 480">
        {STARS.map(([cx, cy, r, opacity], i) => <circle key={i} cx={cx} cy={cy} r={r} fill="#FFFFFF" opacity={opacity} />)}
        {/* Constellation in the shape of a bolt */}
        <polyline points="742,96 714,150 748,150 722,212" fill="none" stroke={m.ink} strokeWidth="2" strokeDasharray="4 6" opacity="0.8" />
        <circle cx="742" cy="96" r="5" fill={m.ink} />
        <circle cx="714" cy="150" r="5" fill={m.ink} />
        <circle cx="748" cy="150" r="5" fill={m.ink} />
        <circle cx="722" cy="212" r="6" fill={m.ink} />
        <circle cx="68" cy="150" r="32" fill={m.surface} />
        <circle cx="84" cy="140" r="28" fill={m.ground} />
        <path d="M0 400 C130 350 250 360 380 390 C500 418 620 360 800 380 L800 480 L0 480 Z" fill={color('hillBack')} />
        <path d="M0 440 C160 410 300 420 440 438 C580 456 680 420 800 430 L800 480 L0 480 Z" fill={color('hillFront')} />
      </svg>
    )
  }

  return (
    <>
      <svg aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0 }} width="800" height="150" viewBox="0 0 800 150">
        <path d="M0 70 C120 20 240 20 360 60 C470 95 560 30 680 40 C740 45 780 60 800 70 L800 150 L0 150 Z" fill={color('hillBack')} />
        <path d="M0 110 C140 70 260 80 400 105 C540 130 650 80 800 95 L800 150 L0 150 Z" fill={color('hillFront')} />
      </svg>
      <CardBolt style={{ left: 60, top: 110, transform: 'rotate(-12deg)' }} width={44} height={64} fill={bolt} outline={outline} />
      <CardBolt style={{ right: 70, top: 86, transform: 'rotate(14deg)' }} width={34} height={50} fill="#FFFFFF" outline={outline} />
      <CardBolt style={{ right: 96, top: 300, transform: 'rotate(-6deg)' }} width={26} height={38} fill={bolt} outline={outline} />
    </>
  )
}

const CELLS = 12

/** "Energy" meter */
function Progress({ value }: { value: number }) {
  const lit = Math.round(value * CELLS)
  return (
    <div style={{ display: 'flex', gap: 5 }}>
      {Array.from({ length: CELLS }, (_, i) => (
        <div key={i} style={{ flex: 1, height: 22, border: '3px solid var(--outline)', borderRadius: 6, background: i < lit ? 'var(--accent)' : 'var(--surface)' }} />
      ))}
    </div>
  )
}

function Volume({ value }: { value: number }) {
  return (
    <div style={{ width: 160, height: 10, borderRadius: 5, background: '#FFE680', overflow: 'hidden' }}>
      <div style={{ width: `${value * 100}%`, height: 10, background: 'var(--outline)' }} />
    </div>
  )
}

function BigVolume({ value }: { value: number }) {
  const lit = Math.round(value * CELLS)
  return (
    <div style={{ display: 'flex', gap: 8, height: 130, alignItems: 'center' }}>
      {Array.from({ length: CELLS }, (_, i) => (
        <div key={i} style={{ flex: 1, height: 88, border: '4px solid var(--outline)', borderRadius: 14, background: i < lit ? 'var(--accent)' : 'var(--surface)' }} />
      ))}
    </div>
  )
}

export const eclair: Skin = {
  Decoration, Progress, Volume, BigVolume,
  date: longDate,
  labelIcon: <Bolt width={18} height={26} fill="var(--accent)" />,
  alarmIcon: <Bell stroke={2.4} />,
  sleepAlarmIcon: <Bolt width={14} height={20} />,
  pauseIcon: <Pause radius={1.5} />,
  volumeIcon: <Speaker stroke={2.2} waves={1} />,
}
