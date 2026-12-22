import { useState } from 'react'
import type { MediaItem } from '../../types/portal.types'
import { portalApi } from '../../api/portalApi'
import { DevicePicker } from './DevicePicker'
import { CopyStatus } from './CopyStatus'

interface Props {
  items: MediaItem[]
  /** `started` tells whether a copy was launched before closing. */
  onClose: (started: boolean) => void
}

export function CopyModal({ items, onClose }: Props) {
  const [deviceIds, setDeviceIds] = useState<string[]>([])
  const [jobId, setJobId] = useState<string | null>(null)
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setIsStarting(true)
    setError(null)
    try {
      setJobId((await portalApi.startCopy(items.map(i => i.id), deviceIds)).id)
    } catch {
      setError('The copy could not start. Try again.')
    } finally {
      setIsStarting(false)
    }
  }

  const close = () => onClose(jobId !== null)

  return (
    <div style={styles.overlay} onClick={close}>
      <div style={styles.modal} role="dialog" aria-label="Copy to another clock" onClick={e => e.stopPropagation()}>
        <div style={styles.header}>
          Copy {items.length === 1 ? `“${items[0].title}”` : `${items.length} songs`}
        </div>
        {jobId
          ? <CopyStatus jobId={jobId} />
          : <DevicePicker label="Copy to" selected={deviceIds} onChange={setDeviceIds} disabled={isStarting} />}
        {error && <div style={styles.error}>{error}</div>}
        <div style={styles.actions}>
          <button type="button" onClick={close} style={styles.cancelBtn}>{jobId ? 'Close' : 'Cancel'}</button>
          {!jobId && (
            <button
              type="button"
              onClick={start}
              disabled={deviceIds.length === 0 || isStarting}
              style={{ ...styles.copyBtn, opacity: deviceIds.length === 0 || isStarting ? 0.5 : 1 }}
            >
              Copy
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200, padding: 16 },
  modal: { background: '#181825', borderRadius: 12, padding: 24, width: 400, maxWidth: '100%', boxSizing: 'border-box', border: '1px solid #313244' },
  header: { fontSize: 18, fontWeight: 700, marginBottom: 20, color: '#cdd6f4', overflowWrap: 'anywhere' },
  error: { color: '#f38ba8', fontSize: 13, marginTop: 12 },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 },
  cancelBtn: { padding: '8px 16px', borderRadius: 6, border: '1px solid #45475a', background: 'none', color: '#a6adc8', cursor: 'pointer', fontSize: 14 },
  copyBtn: { padding: '8px 20px', borderRadius: 6, border: 'none', background: '#cba6f7', color: '#1e1e2e', cursor: 'pointer', fontSize: 14, fontWeight: 600 },
}
