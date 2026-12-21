import { useEffect, useState } from 'react'
import { useThemeSettings } from '../hooks/useThemeSettings'

/** Text/time field that saves when you leave it (or press Enter). */
function Field({ label, type, value, onSave }: { label: string; type: 'text' | 'time'; value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <label style={styles.field}>
      <span style={styles.label}>{label}</span>
      <input
        style={styles.input}
        type={type}
        value={draft}
        maxLength={type === 'text' ? 24 : undefined}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => {
          if (type === 'time' && !draft) setDraft(value)
          else if (draft !== value) onSave(draft)
        }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </label>
  )
}

export function ClockPage() {
  const { status, error, save } = useThemeSettings()

  if (!status) return <p style={styles.muted}>{error ?? 'Loading…'}</p>

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>Clock</h1>
      <p style={styles.muted}>Changes show on the clock right away.</p>
      {error && <div style={styles.errorText}>{error}</div>}

      <div style={styles.card}>
        <div style={styles.label}>Theme</div>
        <div style={styles.themes}>
          {status.available.map(t => {
            const active = status.theme === t.id
            return (
              <button key={t.id} aria-pressed={active} onClick={() => save({ theme: t.id })}
                style={{ ...styles.theme, borderColor: active ? '#cba6f7' : '#313244' }}>
                <span style={styles.swatch}>
                  {t.colors.map((c, i) => <span key={i} style={{ flex: i ? 1 : 2, background: c }} />)}
                </span>
                {t.name}
              </button>
            )
          })}
        </div>
      </div>

      <div style={styles.card}>
        <Field label="Child's name" type="text" value={status.childName} onSave={childName => save({ childName })} />
      </div>

      <div style={styles.card}>
        <div style={styles.times}>
          <Field label="Day colours from" type="time" value={status.dayAt} onSave={dayAt => save({ dayAt })} />
          <Field label="Evening colours from" type="time" value={status.eveningAt} onSave={eveningAt => save({ eveningAt })} />
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 600 },
  heading: { fontSize: 24, fontWeight: 700, margin: '0 0 8px', color: '#cdd6f4' },
  card: { background: '#1e1e2e', border: '1px solid #313244', borderRadius: 8, padding: '16px 20px', marginBottom: 20 },
  label: { fontSize: 12, color: '#a6adc8', textTransform: 'uppercase', letterSpacing: '0.05em' },
  muted: { color: '#a6adc8', fontSize: 14, margin: '0 0 20px' },
  errorText: { color: '#f38ba8', fontSize: 13, margin: '0 0 16px' },
  themes: { display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 },
  theme: { background: '#181825', border: '2px solid', borderRadius: 8, padding: 8, width: 130, color: '#cdd6f4', fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  swatch: { display: 'flex', height: 56, borderRadius: 5, overflow: 'hidden', marginBottom: 8 },
  field: { display: 'flex', flexDirection: 'column', gap: 8 },
  input: { background: '#181825', border: '1px solid #45475a', borderRadius: 6, padding: '10px 12px', color: '#cdd6f4', fontSize: 15, colorScheme: 'dark' },
  times: { display: 'flex', flexWrap: 'wrap', gap: 24 },
}
