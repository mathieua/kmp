import { useState, useEffect, useCallback } from 'react'
import type { PeerDevice } from '../types/portal.types'
import { portalApi } from '../api/portalApi'

/** The other clocks on the home network. */
export function useDevices() {
  const [devices, setDevices] = useState<PeerDevice[]>([])
  const [isSearching, setIsSearching] = useState(true)

  const search = useCallback(async (refresh: boolean) => {
    setIsSearching(true)
    try {
      setDevices(await portalApi.getDevices(refresh))
    } catch {
      setDevices([])
    } finally {
      setIsSearching(false)
    }
  }, [])

  useEffect(() => { search(false) }, [search])

  return { devices, isSearching, searchAgain: () => search(true) }
}
