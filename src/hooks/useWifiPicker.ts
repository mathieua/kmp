import { useState, useEffect, useCallback } from 'react'
import { WifiNetwork } from '../types'
import { useWifiConnection } from './useStatus'

type Step = 'list' | 'password' | 'connecting' | 'error'

/** 0-100 -> how many bars to draw */
export const bars = (signal: number) => (signal >= 75 ? 4 : signal >= 50 ? 3 : signal >= 25 ? 2 : 1)

/** Scanning, choosing and joining a network from Settings. */
export function useWifiPicker() {
  const current = useWifiConnection()
  const [step, setStep] = useState<Step>('list')
  const [networks, setNetworks] = useState<WifiNetwork[]>([])
  const [scanning, setScanning] = useState(true)
  const [selected, setSelected] = useState<WifiNetwork | null>(null)
  const [password, setPassword] = useState('')

  const scan = useCallback(async () => {
    setScanning(true)
    try { setNetworks(await window.electronAPI.wifi.scanNetworks()) }
    catch { setNetworks([]) }
    finally { setScanning(false) }
  }, [])

  useEffect(() => { scan() }, [scan])

  const connect = async (net: WifiNetwork, pwd: string) => {
    setStep('connecting')
    try {
      await window.electronAPI.wifi.switchNetwork(net.ssid, pwd)
      setStep('list')
      scan()
    } catch {
      setStep('error')
    }
  }

  const pick = (net: WifiNetwork) => {
    setSelected(net)
    setPassword('')
    if (net.security === 'Open') connect(net, '')
    else setStep('password')
  }

  const retry = () => setStep(selected && selected.security !== 'Open' ? 'password' : 'list')

  return { current, step, setStep, networks, scanning, scan, selected, password, setPassword, connect, pick, retry }
}
