import { ReactNode, useState } from 'react'
import type { Route, AppSettings } from '../../App'
import { Mood, Theme } from '../../types'
import { useBattery, useWifiConnection } from '../../hooks/useStatus'
import { bars, useWifiPicker } from '../../hooks/useWifiPicker'
import { usePhoneSetup } from '../../hooks/usePhoneSetup'
import { PhoneSetup } from '../../components/PhoneSetup'
import { dimOptions, useDefaultVolume, type ThemePicker } from '../Settings'
import { useRename } from '../Onboarding'
import { formatDuration } from '../BatterySettings'
import { Slider } from '../../components/Slider'
import { OnScreenKeyboard } from '../../components/OnScreenKeyboard'
import { batteryColor } from '../../components/StatusIcons'
import type { PowerAction } from '../../components/PowerOverlay'
import { IconBattery, IconCheck, IconChevronRight, IconClose, IconPower, IconRestart, IconWifi, IconWifiOff } from '../../components/Icons'
import { useLang } from '../../themes/lang'
import { Panel } from './Panel'

const NAME_MAX = 24   // as in electron/services/theme.ts

interface Look { theme: Theme; mood: Mood }

const Card = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <div className="ts-card">
    <div className="ts-card-title">{title}</div>
    {children}
    {hint && <div className="ts-row-sub">{hint}</div>}
  </div>
)

const LinkRow = ({ icon, title, sub, onClick }: { icon?: ReactNode; title: string; sub?: string; onClick: () => void }) => (
  <button className="ts-row" onClick={onClick}>
    {icon}
    <span className="ts-row-text">
      <span className="ts-row-title ts-ellipsis">{title}</span>
      {sub && <span className="ts-row-sub ts-ellipsis">{sub}</span>}
    </span>
    <IconChevronRight size={26} />
  </button>
)

interface SettingsProps extends Look {
  childName: string
  themePicker: ThemePicker
  settings: AppSettings
  onSettings: (s: AppSettings) => void
  onNavigate: (r: Route) => void
  onBack: () => void
  onRenameDevice: () => void
  onPower: (action: PowerAction) => void
}

export function ThemedSettings({ theme, mood, childName, themePicker, settings, onSettings, onNavigate, onBack, onRenameDevice, onPower }: SettingsProps) {
  const { lang, tr, say } = useLang()
  const wifi = useWifiConnection()
  const battery = useBattery()
  const volume = useDefaultVolume()

  return (
    <Panel theme={theme} mood={mood} onBack={onBack} head={tr('settings')}>
      <div className="ts-scroll">
        <Card title={tr('defaultVolume')} hint={tr('defaultVolumeHint')}>
          {volume.value !== null && (
            <div className="ts-card-line">
              <Slider value={volume.value} onChange={volume.set} onCommit={volume.save} label={tr('defaultVolume')}
                fill="var(--slider)" track="var(--slider-track)" />
              <div className="ts-card-value">{Math.round(volume.value)}</div>
            </div>
          )}
        </Card>

        <Card title={tr('theme')}>
          <div className="ts-card-line ts-card-line--wrap">
            {themePicker.themes.map(th => (
              <button key={th.id} className="ts-day ts-theme" aria-pressed={themePicker.chosen === th.id} onClick={() => themePicker.onPick(th.id)}>
                <span className="ts-swatch">{th.colors.map(c => <span key={c} style={{ background: c }} />)}</span>
                {th.name}
              </button>
            ))}
          </div>
        </Card>

        <LinkRow title={tr('childName')} sub={childName || say('Pas encore choisi', 'Not set yet')} onClick={() => onNavigate('name')} />

        <Card title={tr('autoDim')}>
          <div className="ts-card-line">
            {dimOptions(lang).map(o => (
              <button key={o.v} className="ts-day" aria-pressed={settings.dimSeconds === o.v} onClick={() => onSettings({ ...settings, dimSeconds: o.v })}>{o.label}</button>
            ))}
          </div>
        </Card>

        <Card title={tr('language')}>
          <div className="ts-card-line">
            {([['en', 'English'], ['fr', 'Français']] as const).map(([id, name]) => (
              <button key={id} className="ts-day" aria-pressed={settings.lang === id} onClick={() => onSettings({ ...settings, lang: id })}>{name}</button>
            ))}
          </div>
        </Card>

        <LinkRow icon={wifi.connected ? <IconWifi size={28} bars={bars(wifi.signal)} /> : <IconWifiOff size={28} />}
          title={tr('wifi')} sub={wifi.connected ? `${tr('connectedTo')} ${wifi.ssid}` : tr('notConnected')}
          onClick={() => onNavigate('wifi')} />
        {battery && (
          <LinkRow icon={<IconBattery size={28} level={battery.level} charging={battery.charging} />}
            title={tr('battery')} sub={`${Math.round(battery.level)}% · ${tr(battery.state)}`} onClick={() => onNavigate('battery')} />
        )}
        <LinkRow title={tr('renameDevice')} onClick={onRenameDevice} />

        <div className="ts-grid">
          <button className="ts-row ts-row--center" onClick={() => onPower('restart')}><IconRestart size={24} />{tr('restart')}</button>
          <button className="ts-row ts-row--center" onClick={() => onPower('shutdown')}><IconPower size={24} />{tr('turnOff')}</button>
        </div>
      </div>
    </Panel>
  )
}

export function ThemedWifi({ theme, mood, onBack, onKeepAwake }: Look & { onBack: () => void; onKeepAwake: (awake: boolean) => void }) {
  const { lang, tr, say } = useLang()
  const wifi = useWifiPicker()
  const { selected, step } = wifi
  const phone = usePhoneSetup(onKeepAwake)

  if (phone.view !== 'off') {
    return (
      <Panel theme={theme} mood={mood} onBack={phone.close} head={tr('phoneSetup')}>
        <PhoneSetup phone={phone} lang={lang} />
      </Panel>
    )
  }

  if (step === 'password' && selected) {
    return (
      <Panel theme={theme} mood={mood} onBack={() => wifi.setStep('list')} head={selected.ssid}>
        <div className="ts-field">
          <span className={`ts-row-text ts-ellipsis${wifi.password ? '' : ' ts-placeholder'}`}>{'•'.repeat(wifi.password.length) || tr('wifiPassword')}</span>
        </div>
        <div className="ts-scroll" />
        <OnScreenKeyboard mode="text" compact lang={lang} value={wifi.password} onChange={wifi.setPassword} onDone={() => wifi.connect(selected, wifi.password)} />
      </Panel>
    )
  }

  if (step === 'connecting' || step === 'error') {
    return (
      <Panel theme={theme} mood={mood} onBack={() => wifi.setStep('list')} head={tr('wifi')}>
        <div className="ts-empty">
          <strong>{tr(step === 'error' ? 'connectFailed' : 'connecting')}</strong>
          {step === 'error' ? <button className="ts-tab" aria-pressed="true" onClick={wifi.retry}>{tr('tryAgain')}</button> : selected?.ssid}
        </div>
      </Panel>
    )
  }

  return (
    <Panel theme={theme} mood={mood} onBack={onBack} head={
      <>
        <div className="ts-panel-title">{tr('wifi')}</div>
        <div className="ts-tabs">
          <button className="ts-tab" onClick={phone.open}>{tr('phoneSetup')}</button>
          <button className="ts-tab" onClick={wifi.scan}>{tr(wifi.scanning ? 'scanning' : 'rescan')}</button>
        </div>
      </>
    }>
      <div className="ts-scroll">
        {wifi.networks.length === 0 && <div className="ts-empty">{tr(wifi.scanning ? 'scanning' : 'noNetworks')}</div>}
        {wifi.networks.map(net => (
          <button key={net.ssid} className="ts-row" aria-pressed={net.inUse} onClick={() => wifi.pick(net)}>
            <IconWifi size={28} bars={bars(net.signal)} />
            <span className="ts-row-text">
              <span className="ts-row-title ts-ellipsis">{net.ssid}</span>
              {net.security === 'Open' && <span className="ts-row-sub">{say('Sans mot de passe', 'No password')}</span>}
            </span>
            {net.inUse && <IconCheck size={26} />}
          </button>
        ))}
      </div>
    </Panel>
  )
}

export function ThemedBattery({ theme, mood, onBack }: Look & { onBack: () => void }) {
  const { tr } = useLang()
  const b = useBattery()
  const eta = b?.state === 'discharging' ? 'timeRemaining' : b?.state === 'charging' ? 'timeToFull' : null

  return (
    <Panel theme={theme} mood={mood} onBack={onBack} head={tr('battery')}>
      {!b ? <div className="ts-empty">{tr('noBattery')}</div> : (
        <div className="ts-scroll">
          <div className="ts-battery">
            <IconBattery size={64} level={b.level} charging={b.charging} color={batteryColor(b)} />
            <span className="ts-battery-level">{Math.round(b.level)}%</span>
            <span>{tr(b.state)}</span>
          </div>
          <div className="ts-grid">
            {eta && <Card title={tr(eta)}><div className="ts-card-value">{b.minutesRemaining === null ? tr('calculating') : formatDuration(b.minutesRemaining)}</div></Card>}
            <Card title={tr('externalPower')}><div className="ts-card-value">{tr(b.externalPower ? 'yes' : 'no')}</div></Card>
            <Card title={tr('voltage')}><div className="ts-card-value">{b.voltage.toFixed(2)} V</div></Card>
            <Card title={tr('power')}><div className="ts-card-value">{b.power.toFixed(1)} W</div></Card>
          </div>
        </div>
      )}
    </Panel>
  )
}

export function ThemedRename({ theme, mood, onDone, onBack }: Look & { onDone: () => void; onBack: () => void }) {
  const { lang, tr, say } = useLang()
  const { currentHostname, name, setName, error, saving, save } = useRename(onDone)
  const sameName = name.trim().toLowerCase() === currentHostname.toLowerCase()

  return (
    <Panel theme={theme} mood={mood} onBack={onBack} head={tr('renameDevice')}>
      {saving ? <div className="ts-empty"><strong>{say('Nouveau nom enregistré', 'New name saved')}</strong>{say('L’horloge redémarre…', 'The clock is restarting…')}</div> : (
        <>
          <div className="ts-field">
            <span className={`ts-row-text ts-ellipsis${name ? '' : ' ts-placeholder'}`}>{name || currentHostname}</span>
          </div>
          <div className="ts-note">
            {!error ? say('L’horloge redémarre après le changement.', 'The clock restarts after the change.')
              : sameName ? say('C’est déjà son nom', 'That is already its name')
              : /^-|-$/.test(name) ? say('Un nom ne peut pas commencer ou finir par un tiret', 'A name can’t start or end with a hyphen')
              : say('Ce nom ne convient pas : lettres, chiffres et tirets seulement', 'That name won’t work: letters, numbers and hyphens only')}
          </div>
          <div className="ts-scroll" />
          <OnScreenKeyboard mode="hostname" lang={lang} value={name} onChange={setName} onDone={() => { if (name && !error) void save() }} />
        </>
      )}
    </Panel>
  )
}

export function ThemedName({ theme, mood, childName, onBack }: Look & { childName: string; onBack: () => void }) {
  const { lang, tr, say } = useLang()
  const [name, setName] = useState(childName)
  const save = () => { window.electronAPI.theme.setChildName(name).then(onBack).catch(console.error) }

  return (
    <Panel theme={theme} mood={mood} onBack={onBack} head={tr('childName')}>
      <div className="ts-field">
        <span className={`ts-row-text ts-ellipsis${name ? '' : ' ts-placeholder'}`}>{name || say('Prénom', 'First name')}</span>
        {name && <button aria-label={say('Tout effacer', 'Clear')} onClick={() => setName('')}><IconClose size={26} /></button>}
      </div>
      <div className="ts-note">{say('Pour un accent, garde le doigt sur la lettre.', 'For an accent, hold the letter down.')}</div>
      <div className="ts-scroll" />
      <OnScreenKeyboard mode="text" lang={lang} capitalize maxLength={NAME_MAX} value={name} onChange={setName} onDone={save} />
    </Panel>
  )
}
