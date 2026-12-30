import { useEffect, useMemo, useRef, useState } from 'react'
import type { LyricsCandidate, MediaItem } from '../../types/portal.types'
import { portalApi } from '../../api/portalApi'
import { formatLrc, lineAt, LyricLine, parseLrc, plainLines } from '../../../../electron/services/lrc'

interface Props {
  item: MediaItem
  onClose: () => void
}

/** People tap a little after they hear the line start. */
const TAP_DELAY_S = 0.15

function formatDuration(s: number): string {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

/** Finding, pasting and timing the words shown on the clock's karaoke screen. */
export function LyricsModal({ item, onClose }: Props) {
  const audio = useRef<HTMLAudioElement>(null)
  const [text, setText] = useState('')
  const [offsetMs, setOffsetMs] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [title, setTitle] = useState(item.title)
  const [artist, setArtist] = useState(item.artist === 'Unknown artist' ? '' : item.artist)
  const [found, setFound] = useState<LyricsCandidate[] | null>(null)
  /** While timing by hand: the lines that have a time so far. */
  const [timed, setTimed] = useState<LyricLine[] | null>(null)

  useEffect(() => {
    portalApi.getLyrics(item.id)
      .then(l => { setText(l.text ?? ''); setOffsetMs(l.offsetMs) })
      .then(() => setLoaded(true))
      .catch(() => setError('Could not load the lyrics.'))
  }, [item.id])

  const lines = useMemo(() => parseLrc(text), [text])
  const words = useMemo(() => plainLines(text), [text])
  const current = lines[lineAt(lines, time - offsetMs / 1000)]?.text

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  const search = (e: React.FormEvent) => {
    e.preventDefault()
    void run(async () => setFound(await portalApi.searchLyrics(title, artist)))
  }

  const use = (candidate: LyricsCandidate) => {
    setText(candidate.text)
    setOffsetMs(0)
    setFound(null)
  }

  const save = () => run(async () => {
    await portalApi.saveLyrics(item.id, text.trim() || null, offsetMs)
    onClose()
  })

  const startTiming = () => {
    setTimed([])
    const player = audio.current
    if (!player) return
    player.currentTime = 0
    player.play().catch(() => setError('This song could not be played here.'))
  }

  const tap = () => {
    // Never before the previous line: "Undo last" goes back a little further than that.
    const earliest = timed?.length ? timed[timed.length - 1].time + 0.1 : 0
    const at = Math.max(earliest, (audio.current?.currentTime ?? 0) - TAP_DELAY_S)
    const all = [...(timed ?? []), { time: at, text: words[timed?.length ?? 0] }]
    if (all.length < words.length) return setTimed(all)
    setText(formatLrc(all))
    setOffsetMs(0)
    setTimed(null)
  }

  const undo = () => {
    if (!timed?.length) return
    // Back to a moment before the line that was mistimed.
    if (audio.current) audio.current.currentTime = Math.max(0, timed[timed.length - 1].time - 3)
    setTimed(timed.slice(0, -1))
  }

  return (
    <div style={styles.overlay}>
      <div style={styles.modal} role="dialog" aria-label={`Lyrics of ${item.title}`}>
        <div style={styles.header}>Lyrics · {item.title}</div>

        <audio ref={audio} controls src={`/api/portal/media/${item.id}/file`} style={{ width: '100%' }}
          onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={e => setLength(e.currentTarget.duration)} />

        {timed ? (
          <>
            <div style={styles.hint}>Tap the button each time a new line starts ({timed.length + 1} of {words.length}).</div>
            <button type="button" onClick={tap} style={styles.tap}>{words[timed.length]}</button>
            <div style={styles.hint}>{words[timed.length + 1] ? `Then: ${words[timed.length + 1]}` : 'Last line'}</div>
            <div style={styles.actions}>
              <button type="button" onClick={undo} disabled={timed.length === 0} style={styles.btn}>Undo last</button>
              <button type="button" onClick={() => { audio.current?.pause(); setTimed(null) }} style={styles.btn}>Stop timing</button>
            </div>
          </>
        ) : (
          <>
            {lines.length > 0 ? (
              <>
                <div style={styles.current} aria-live="off">{current || '♪'}</div>
                <div style={styles.row}>
                  <button type="button" onClick={() => setOffsetMs(o => o - 250)} style={styles.btn}>Show earlier</button>
                  <span style={styles.hint}>{offsetMs === 0 ? 'Original timing' : `${Math.abs(offsetMs) / 1000} s ${offsetMs < 0 ? 'earlier' : 'later'}`}</span>
                  <button type="button" onClick={() => setOffsetMs(o => o + 250)} style={styles.btn}>Show later</button>
                </div>
              </>
            ) : words.length > 0 && (
              <div style={styles.hint}>These lyrics have no timing yet, so the clock can't follow them. Time them by tapping along to the song.</div>
            )}

            <label style={styles.label}>Words
              <textarea value={text} onChange={e => setText(e.target.value)} disabled={!loaded} rows={8} maxLength={50000}
                placeholder="Paste the words here, one line per sung line" style={{ ...styles.input, resize: 'vertical' }} />
            </label>
            {words.length > 0 && (
              <button type="button" onClick={startTiming} style={styles.btn}>{lines.length > 0 ? 'Time again by tapping' : 'Time by tapping'}</button>
            )}

            <form onSubmit={search} style={{ ...styles.row, flexWrap: 'wrap' }}>
              <input aria-label="Title to search" value={title} onChange={e => setTitle(e.target.value)} required style={{ ...styles.input, flex: '2 1 140px', minWidth: 0 }} />
              <input aria-label="Artist to search" value={artist} onChange={e => setArtist(e.target.value)} placeholder="Any artist" style={{ ...styles.input, flex: '1 1 100px', minWidth: 0 }} />
              <button type="submit" disabled={busy} style={styles.btn}>Search online</button>
            </form>
            {found && (found.length === 0 ? <div style={styles.hint}>Nothing found. Try a shorter title.</div> : (
              <div style={styles.results}>
                {length > 0 && <div style={styles.hint}>This song lasts {formatDuration(length)}. Choose a version of the same length.</div>}
                {found.map((c, i) => (
                  <button type="button" key={i} onClick={() => use(c)} style={styles.result}>
                    <span>{c.title} · {c.artist}</span>
                    <span style={styles.hint}>{formatDuration(c.duration)} · {c.synced ? 'timed' : 'words only'}</span>
                  </button>
                ))}
              </div>
            ))}

            <div style={styles.actions}>
              <button type="button" onClick={onClose} style={styles.btn}>Cancel</button>
              <button type="button" onClick={save} disabled={busy || !loaded} style={styles.saveBtn}>Save</button>
            </div>
          </>
        )}
        {error && <div style={styles.error} role="alert">{error}</div>}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 },
  modal: { background: '#181825', borderRadius: 12, padding: 20, width: 'min(560px, 94vw)', maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box', border: '1px solid #313244', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 },
  header: { fontSize: 18, fontWeight: 700, color: '#cdd6f4' },
  label: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, color: '#a6adc8' },
  input: { padding: '8px 12px', borderRadius: 6, border: '1px solid #45475a', background: '#1e1e2e', color: '#cdd6f4', fontSize: 14, fontFamily: 'inherit' },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  hint: { fontSize: 13, color: '#a6adc8' },
  current: { fontSize: 20, fontWeight: 700, color: '#cdd6f4', textAlign: 'center', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  tap: { minHeight: 120, padding: 16, borderRadius: 10, border: 'none', background: '#cba6f7', color: '#1e1e2e', fontSize: 22, fontWeight: 700, cursor: 'pointer', touchAction: 'manipulation' },
  results: { display: 'flex', flexDirection: 'column', gap: 6 },
  result: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 12px', borderRadius: 6, border: '1px solid #313244', background: '#1e1e2e', color: '#cdd6f4', fontSize: 14, textAlign: 'left', cursor: 'pointer' },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
  btn: { padding: '8px 14px', borderRadius: 6, border: '1px solid #45475a', background: 'none', color: '#cdd6f4', cursor: 'pointer', fontSize: 14, whiteSpace: 'nowrap' },
  saveBtn: { padding: '8px 20px', borderRadius: 6, border: 'none', background: '#cba6f7', color: '#1e1e2e', cursor: 'pointer', fontSize: 14, fontWeight: 600 },
  error: { fontSize: 14, color: '#f38ba8' },
}
