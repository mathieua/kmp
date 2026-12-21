import { createContext, useContext } from 'react'
import { t, type Lang } from '../App'

export const LangContext = createContext<Lang>('fr')

type Key = Parameters<typeof t>[1]

/** Texts for the themed screens: `tr` for the shared strings, `say` for the ones only used here. */
export function useLang() {
  const lang = useContext(LangContext)
  return {
    lang,
    tr: (key: Key) => t(lang, key),
    say: (fr: string, en: string) => (lang === 'fr' ? fr : en),
  }
}
