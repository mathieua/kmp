import { useDevices } from '../../hooks/useDevices'

interface Props {
  label: string
  selected: string[]
  onChange: (deviceIds: string[]) => void
  disabled?: boolean
}

/** Checkboxes for the other clocks on the home network. */
export function DevicePicker({ label, selected, onChange, disabled }: Props) {
  const { devices, isSearching, searchAgain } = useDevices()

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter(s => s !== id) : [...selected, id])
  }

  return (
    <fieldset style={styles.box} disabled={disabled}>
      <legend style={styles.legend}>{label}</legend>
      {devices.map(d => (
        <label key={d.id} style={styles.row}>
          <input type="checkbox" checked={selected.includes(d.id)} onChange={() => toggle(d.id)} style={styles.checkbox} />
          <span>{d.name}</span>
          {d.hostname !== d.name && <span style={styles.host}>{d.hostname}</span>}
        </label>
      ))}
      {isSearching && devices.length === 0 && <div style={styles.note}>Looking for other clocks…</div>}
      {!isSearching && devices.length === 0 && (
        <div style={styles.note}>No other clock found. It must be on, up to date and on the same WiFi.</div>
      )}
      {!(isSearching && devices.length === 0) && (
        <button type="button" onClick={searchAgain} disabled={isSearching} style={styles.again}>
          {isSearching ? 'Searching…' : 'Search again'}
        </button>
      )}
    </fieldset>
  )
}

const styles: Record<string, React.CSSProperties> = {
  box: { border: '1px solid #45475a', borderRadius: 6, padding: '8px 12px 10px', margin: 0, minWidth: 0 },
  legend: { fontSize: 14, color: '#a6adc8', padding: '0 6px' },
  row: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', cursor: 'pointer', color: '#cdd6f4', fontSize: 14 },
  checkbox: { accentColor: '#cba6f7', width: 18, height: 18, flexShrink: 0 },
  host: { color: '#7f849c', fontSize: 12 },
  note: { color: '#a6adc8', fontSize: 13, padding: '4px 0' },
  again: { background: 'none', border: 'none', color: '#89b4fa', cursor: 'pointer', padding: '4px 0', fontSize: 13 },
}
