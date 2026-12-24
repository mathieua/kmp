import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'

type View = 'off' | 'opening' | 'waiting' | 'connecting' | 'failed' | 'error'

/** Choosing the network from a phone, over this clock's own hotspot. */
export function usePhoneSetup(onKeepAwake: (awake: boolean) => void) {
  const [view, setView] = useState<View>('off')
  const [info, setInfo] = useState<{ ssid: string; url: string } | null>(null)
  const [qr, setQr] = useState<{ join: string; page: string } | null>(null)

  const refresh = useCallback(async () => {
    const s = await window.electronAPI.wifi.getStatus()
    if (s.phoneSetup) {
      setInfo({ ssid: s.hotspotSsid ?? '', url: `http://${s.hotspotIp}:3000/setup` })
      setView(s.phoneSetup.state)
    } else {
      // Connected, or closed because nobody used it.
      setView(v => (v === 'opening' || v === 'error' ? v : 'off'))
    }
  }, [])

  // Also finds a setup left open when the screen was left some other way.
  useEffect(() => {
    const poll = () => { refresh().catch(() => {}) }
    poll()
    const id = setInterval(poll, 1000)
    return () => clearInterval(id)
  }, [refresh])

  // The codes have to stay readable while the phone is being used.
  const awake = view !== 'off'
  useEffect(() => {
    onKeepAwake(awake)
    return () => onKeepAwake(false)
  }, [awake, onKeepAwake])

  const ssid = info?.ssid
  const url = info?.url
  useEffect(() => {
    if (!ssid || !url) return
    const image = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 240 })
    Promise.all([image(`WIFI:T:nopass;S:${ssid};;`), image(url)])
      .then(([join, page]) => setQr({ join, page })).catch(() => setQr(null))
  }, [ssid, url])

  const open = async () => {
    setView('opening')
    try {
      await window.electronAPI.wifi.openPhoneSetup()
      await refresh()
    } catch {
      setView('error')
    }
  }

  const close = () => {
    setView('off')
    window.electronAPI.wifi.closePhoneSetup().catch(console.error)
  }

  return { view, info, qr, open, close }
}
