import { useEffect, useRef, useState } from 'react'

// ── Shared touch keyboard ─────────────────────────────────────────────────
// Two modes:
//   'hostname' — restricted to what a Linux hostname allows (lowercase
//                letters, digits, hyphen). Single page, no shift needed.
//   'text'     — full keyboard for arbitrary input (e.g. WiFi passwords):
//                letters page with shift, and a symbols page for digits/
//                punctuation, toggled like a phone keyboard's ABC/123.
//                Holding a letter offers its accents.
// These kiosks are touchscreen-only with no physical keyboard attached, so
// this is the only way to enter free text anywhere in the app.

export type KeyboardMode = 'hostname' | 'text'

interface OnScreenKeyboardProps {
  mode: KeyboardMode
  value: string
  onChange: (value: string) => void
  onDone?: () => void
  maxLength?: number
  /** Shorter keys, for screens that also need room for results above. */
  compact?: boolean
  lang?: 'en' | 'fr'
  /** Start with a capital, for names. */
  capitalize?: boolean
}

const LONG_PRESS_MS = 400
const ACCENTS: Record<string, string> = {
  a: 'àâäáæ', c: 'ç', e: 'éèêë', i: 'îïí', n: 'ñ', o: 'ôöóœ', u: 'ùûüú',
}

const KEYS = {
  en: { shift: '⇧ Shift', space: 'Space', del: '⌫ Delete', done: 'Done' },
  fr: { shift: '⇧ Maj', space: 'Espace', del: '⌫ Effacer', done: 'OK' },
}

const HOSTNAME_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '-'],
]

const LETTER_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

const SYMBOL_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '_', '+', '=', '!', '@', '#', '$', '%', '^'],
  ['&', '*', '(', ')', '[', ']', '{', '}', '<', '>'],
  ['.', ',', '?', '/', ':', ';', "'", '"', '\\', '|'],
]

export function OnScreenKeyboard({ mode, value, onChange, onDone, maxLength, compact, lang = 'en', capitalize = false }: OnScreenKeyboardProps) {
  const [shift, setShift] = useState(false)
  const [page, setPage] = useState<'letters' | 'symbols'>('letters')

  // Held letter whose accents are showing, and where its key is.
  const [held, setHeld] = useState<{ ch: string; center: number; bottom: number } | null>(null)
  const pressTimer = useRef<ReturnType<typeof setTimeout>>()
  const wasHeld = useRef(false)
  useEffect(() => () => clearTimeout(pressTimer.current), [])

  const append = (ch: string) => {
    if (maxLength && value.length >= maxLength) return
    onChange(value + ch)
    if (mode === 'text' && shift) setShift(false)
  }

  const backspace = () => onChange(value.slice(0, -1))
  useEffect(() => { if (capitalize && !value) setShift(true) }, [capitalize, value])

  const rows = mode === 'hostname'
    ? HOSTNAME_ROWS
    : page === 'letters' ? LETTER_ROWS : SYMBOL_ROWS

  const display = (ch: string) => (mode === 'text' && page === 'letters' && shift) ? ch.toUpperCase() : ch
  const emit = (ch: string) => append(display(ch))

  const press = (e: React.PointerEvent<HTMLButtonElement>, ch: string) => {
    clearTimeout(pressTimer.current)
    wasHeld.current = false
    if (mode !== 'text' || !ACCENTS[ch]) return
    const key = e.currentTarget
    key.setPointerCapture(e.pointerId)   // so letting go over an accent still reports here
    pressTimer.current = setTimeout(() => {
      wasHeld.current = true
      const kbd = key.offsetParent as HTMLElement
      setHeld({ ch, center: key.offsetLeft + key.offsetWidth / 2, bottom: kbd.clientHeight - key.offsetTop })
    }, LONG_PRESS_MS)
  }
  // Slide onto an accent and let go, or let go first and then tap one.
  const release = (e: React.PointerEvent) => {
    clearTimeout(pressTimer.current)
    if (!wasHeld.current) return
    const accent = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-accent]')?.dataset.accent
    if (accent) pickAccent(accent)
  }
  const pickAccent = (ch: string) => { append(ch); setHeld(null) }

  return (
    <div className={`kbd ${compact ? 'kbd--compact' : ''}`} onContextMenu={e => e.preventDefault()}>
      {held && (
        <>
          {/* The end of the hold itself can land here as a click; only a new touch closes. */}
          <div className="kbd__shade" onPointerDown={() => { wasHeld.current = false }} onClick={() => { if (!wasHeld.current) setHeld(null) }} />
          <div className="kbd__accents" onPointerDown={() => { wasHeld.current = false }} style={{ left: `clamp(0px, ${held.center}px - ${ACCENTS[held.ch].length} * var(--accent-key) / 2, 100% - ${ACCENTS[held.ch].length} * var(--accent-key))`, bottom: held.bottom }}>
            {[...ACCENTS[held.ch]].map(a => (
              <button key={a} className="kbd__key" data-accent={display(a)} onClick={() => pickAccent(display(a))}>{display(a)}</button>
            ))}
          </div>
        </>
      )}
      {rows.map((row, i) => (
        <div className="kbd__row" key={i}>
          {row.map(ch => (
            <button key={ch} className="kbd__key" onPointerDown={e => press(e, ch)} onPointerUp={release} onPointerCancel={() => clearTimeout(pressTimer.current)}
              // A hold ends in a click on the letter too: that one types nothing.
              onClick={() => { if (wasHeld.current) wasHeld.current = false; else emit(ch) }}>{display(ch)}</button>
          ))}
        </div>
      ))}

      <div className="kbd__row">
        {mode === 'text' && page === 'letters' && (
          <button
            className={`kbd__key kbd__key--wide ${shift ? 'kbd__key--active' : ''}`}
            onClick={() => setShift(s => !s)}
          >
            {KEYS[lang].shift}
          </button>
        )}
        {mode === 'text' && (
          <button
            className="kbd__key kbd__key--wide"
            onClick={() => setPage(p => p === 'letters' ? 'symbols' : 'letters')}
          >
            {page === 'letters' ? '123' : 'ABC'}
          </button>
        )}
        {mode === 'text' && (
          <button className="kbd__key kbd__key--space" onClick={() => append(' ')}>{KEYS[lang].space}</button>
        )}
        <button className="kbd__key kbd__key--wide" onClick={backspace}>{KEYS[lang].del}</button>
        {onDone && (
          <button className="kbd__key kbd__key--wide kbd__key--done" onClick={onDone}>{KEYS[lang].done}</button>
        )}
      </div>
    </div>
  )
}
