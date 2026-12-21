import { useState, useEffect, useCallback } from 'react'
import { Alarm, AlarmPatch } from '../types'

export function useAlarm() {
  const [alarms, setAlarms] = useState<Alarm[]>([])
  const [ringing, setRinging] = useState<Alarm | null>(null)

  useEffect(() => {
    window.electronAPI.alarm.getAlarms().then(setAlarms).catch(console.error)

    const unsubFired = window.electronAPI.alarm.onFired(setRinging)
    const unsubDismissed = window.electronAPI.alarm.onDismissed(() => setRinging(null))
    const unsubUpdated = window.electronAPI.alarm.onUpdated(setAlarms)

    return () => {
      unsubFired()
      unsubDismissed()
      unsubUpdated()
    }
  }, [])

  const setAlarm = useCallback(async (id: number, patch: AlarmPatch) => {
    setAlarms(await window.electronAPI.alarm.setAlarm(id, patch))
  }, [])

  const snooze = useCallback(async () => {
    await window.electronAPI.alarm.snooze()
    setRinging(null)
  }, [])

  const dismiss = useCallback(async () => {
    await window.electronAPI.alarm.dismiss()
    setRinging(null)
  }, [])

  return { alarms, ringing, setAlarm, snooze, dismiss }
}
