import type { ComponentType, ReactNode } from 'react'
import type { Lang } from '../App'
import { Mood, Theme } from '../types'

export type ScreenName = 'clock' | 'nowplaying' | 'sleep' | 'panel'

export interface DecorationProps {
  theme: Theme
  mood: Mood
  screen: ScreenName
  /** Sleep only: content strength, 0.2-1. */
  dim: number
}

/** The parts of a theme that are more than colours. Layout stays in the shared screens. */
export interface Skin {
  Decoration: ComponentType<DecorationProps>
  date: (d: Date, lang: Lang) => string
  /** 0-1 */
  Progress: ComponentType<{ value: number }>
  /** 0-1 */
  Volume: ComponentType<{ value: number }>
  /** Full-screen version, 640x130. 0-1 */
  BigVolume: ComponentType<{ value: number }>
  labelIcon?: ReactNode
  alarmIcon: ReactNode
  sleepAlarmIcon: ReactNode
  pauseIcon: ReactNode
  volumeIcon: ReactNode
}
