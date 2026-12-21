// Icons shared by the themed screens, paths taken from the design files.

export const Bell = ({ size = 18, stroke = 2.2 }: { size?: number; stroke?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
)

export const Previous = () => (
  <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="11,6 3,12 11,18" /><polygon points="20,6 12,12 20,18" /></svg>
)

export const Next = () => (
  <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="4,6 12,12 4,18" /><polygon points="13,6 21,12 13,18" /></svg>
)

export const Pause = ({ radius = 1 }: { radius?: number }) => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx={radius} /><rect x="14" y="5" width="4" height="14" rx={radius} /></svg>
)

export const Play = () => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="8,5 19,12 8,19" /></svg>
)

export const Speaker = ({ stroke = 2, waves = 2 }: { stroke?: number; waves?: number }) => (
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11,5 6,9 2,9 2,15 6,15 11,19" fill="currentColor" />
    {waves > 0 && <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
    {waves > 1 && <path d="M19 5a10 10 0 0 1 0 14" />}
  </svg>
)

export const Note = ({ size = 28 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
  </svg>
)

export const BOLT = '26,0 4,36 20,36 14,64 40,24 24,24 32,0'

export const Bolt = ({ width, height, fill = 'currentColor' }: { width: number; height: number; fill?: string }) => (
  <svg aria-hidden="true" width={width} height={height} viewBox="0 0 44 64"><polygon points={BOLT} fill={fill} /></svg>
)
