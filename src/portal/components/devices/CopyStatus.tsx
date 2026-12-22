import type { CopyTarget } from '../../types/portal.types'
import { useCopyJob } from '../../hooks/useCopyJob'

function describe(t: CopyTarget, total: number): string {
  if (t.status === 'waiting') return 'Waiting…'
  if (t.status === 'copying') return `Copying… ${t.copied + t.skipped + t.failed} of ${total}`
  const parts = []
  if (t.copied > 0) parts.push(total === 1 ? 'Copied' : `${t.copied} copied`)
  if (t.skipped > 0) parts.push(total === 1 ? 'Already there' : `${t.skipped} already there`)
  if (t.failed > 0) parts.push(total === 1 ? 'Could not be copied' : `${t.failed} could not be copied`)
  if (t.error) parts.push(t.error)
  return parts.join(' · ')
}

/** Live progress of a copy to other clocks, one line per clock. */
export function CopyStatus({ jobId }: { jobId: string }) {
  const { job, lost } = useCopyJob(jobId)

  if (lost) return <div style={{ ...styles.text, color: '#f38ba8' }}>Lost track of the copy. Check the other clock's library.</div>
  if (!job) return <div style={styles.text}>Starting…</div>

  return (
    <div role="status">
      {job.targets.map(t => {
        const handled = t.copied + t.skipped + t.failed
        const bad = t.status === 'error' || t.failed > 0
        return (
          <div key={t.deviceId} style={styles.target}>
            <div style={styles.name}>{t.name}</div>
            <div style={{ ...styles.text, color: bad ? '#f38ba8' : t.status === 'done' ? '#a6e3a1' : '#a6adc8' }}>
              {describe(t, job.total)}
            </div>
            {t.status === 'copying' && (
              <div style={styles.track}><div style={{ ...styles.fill, width: `${(handled / job.total) * 100}%` }} /></div>
            )}
          </div>
        )
      })}
      {!job.done && <div style={styles.hint}>You can close this page, the copy will continue.</div>}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  target: { padding: '8px 0' },
  name: { fontWeight: 600, fontSize: 14, color: '#cdd6f4', marginBottom: 2 },
  text: { fontSize: 13, color: '#a6adc8' },
  track: { height: 6, background: '#313244', borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  fill: { height: '100%', background: '#a6e3a1', transition: 'width 0.3s ease' },
  hint: { fontSize: 12, color: '#7f849c', marginTop: 8 },
}
