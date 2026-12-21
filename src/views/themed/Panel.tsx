import { ReactNode } from 'react'
import { Mood, Theme } from '../../types'
import { IconBack } from '../../components/Icons'
import { skinFor } from '../../themes'
import { useLang } from '../../themes/lang'
import { MoodFade, Screen } from './Stage'

interface Props {
  theme: Theme
  mood: Mood
  onBack: () => void
  /** Next to the back button: a title, or tabs. */
  head: ReactNode
  children: ReactNode
  /** Bottom of the screen, over the content. */
  footer?: ReactNode
}

/** A themed screen with a back button, for everything that is a list or a form. */
export function Panel({ theme, mood, onBack, head, children, footer }: Props) {
  const { say } = useLang()
  return (
    <MoodFade theme={theme} mood={mood} render={look => {
      const { Decoration } = skinFor(look.theme.id)
      return (
        <Screen {...look}>
          <Decoration {...look} screen="panel" dim={1} />
          <div className="ts-panel-head">
            <button className="ts-btn" aria-label={say('Retour', 'Back')} onClick={onBack}><IconBack size={28} /></button>
            {typeof head === 'string' ? <div className="ts-panel-title ts-ellipsis">{head}</div> : head}
          </div>
          <div className={`ts-panel-body${footer ? ' ts-panel-body--footer' : ''}`}>{children}</div>
          {footer}
        </Screen>
      )
    }} />
  )
}
