import { Lang, t } from '../App'
import type { usePhoneSetup } from '../hooks/usePhoneSetup'

/** The two codes to scan, inside either style of WiFi screen. */
export function PhoneSetup({ phone, lang }: { phone: ReturnType<typeof usePhoneSetup>; lang: Lang }) {
  const { view, info, qr, open, close } = phone
  const cancel = <button className="phone-setup__cancel" onClick={close}>{t(lang, 'cancel')}</button>

  if (view === 'opening') return <div className="phone-setup"><strong>{t(lang, 'openingHotspot')}</strong></div>
  if (view === 'error') {
    return (
      <div className="phone-setup">
        <strong>{t(lang, 'hotspotFailed')}</strong>
        <div className="phone-setup__actions">
          <button className="phone-setup__cancel" onClick={open}>{t(lang, 'tryAgain')}</button>
          {cancel}
        </div>
      </div>
    )
  }
  if (view === 'connecting') return <div className="phone-setup"><strong>{t(lang, 'connecting')}</strong></div>

  const code = (step: number, image: string | undefined, label: string, detail: string | undefined) => (
    <div className="phone-setup__code">
      {image && <img src={image} alt="" />}
      <div><b>{step}.</b> {label}<strong>{detail}</strong></div>
    </div>
  )
  return (
    <div className="phone-setup">
      {view === 'failed' && <strong role="alert">{t(lang, 'connectFailed')}</strong>}
      <div className="phone-setup__codes">
        {code(1, qr?.join, t(lang, 'scanToJoin'), info?.ssid)}
        {code(2, qr?.page, t(lang, 'thenOpen'), info?.url.replace('http://', ''))}
      </div>
      {cancel}
    </div>
  )
}
