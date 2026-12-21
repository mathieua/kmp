import { useCallback, useEffect, useState } from 'react'
import { portalApi } from '../api/portalApi'
import { useWebSocket } from './useWebSocket'
import type { ThemeSettings, ThemeStatus } from '../types/portal.types'

/** Theme, child's name and schedule. Stays in step with changes made elsewhere. */
export function useThemeSettings() {
  const [status, setStatus] = useState<ThemeStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    portalApi.getTheme().then(setStatus).catch(err => setError((err as Error).message))
  }, [])

  useWebSocket('theme_state', payload => setStatus(payload as unknown as ThemeStatus))

  const save = useCallback(async (patch: Partial<ThemeSettings>) => {
    try {
      setStatus(await portalApi.updateTheme(patch))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [])

  return { status, error, save }
}
