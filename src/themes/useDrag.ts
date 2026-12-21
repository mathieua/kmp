import { useEffect, useRef, useState } from 'react'

interface Options {
  /** Current value, 0-1. */
  value: number
  onChange?: (value: number) => void
  onCommit?: (value: number) => void
  /** Keep showing the released value this long while a slow action catches up. */
  holdMs?: number
}

const LIVE_THROTTLE_MS = 120

/** Tap or drag along an element to pick a value from 0 to 1. */
export function useDrag({ value, onChange, onCommit, holdMs = 0 }: Options) {
  const [picked, setPicked] = useState<number | null>(null)
  const latest = useRef<number | null>(null)
  const lastSent = useRef(0)
  const release = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(release.current), [])

  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    latest.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    setPicked(latest.current)
    if (onChange && Date.now() - lastSent.current > LIVE_THROTTLE_MS) {
      lastSent.current = Date.now()
      onChange(latest.current)
    }
  }

  return {
    shown: picked ?? value,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        clearTimeout(release.current)
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      },
      onPointerMove: (e: React.PointerEvent) => { if (latest.current !== null) move(e) },
      onPointerUp: () => {
        if (latest.current === null) return
        onCommit?.(latest.current)
        latest.current = null
        release.current = setTimeout(() => setPicked(null), holdMs)
      },
      onPointerCancel: () => { latest.current = null; setPicked(null) },
    },
  }
}
