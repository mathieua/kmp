import { useEffect, useState } from 'react'
import { ThemeState } from '../types'

/** Active theme and mood, pushed by the main process. null until first loaded. */
export function useTheme(): ThemeState | null {
  const [state, setState] = useState<ThemeState | null>(null)
  useEffect(() => {
    const off = window.electronAPI.theme.onState(setState)
    window.electronAPI.theme.getState().then(setState).catch(console.error)
    return off
  }, [])
  return state
}

/** Sleep screen content strength (0.2-1), driven by the light sensor. */
export function useDim(): number {
  const [dim, setDim] = useState(0.3)
  useEffect(() => {
    const off = window.electronAPI.display.onDim(setDim)
    window.electronAPI.display.getDim().then(setDim).catch(() => {})
    return off
  }, [])
  return dim
}
