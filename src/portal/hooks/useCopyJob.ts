import { useState, useEffect } from 'react'
import type { CopyJob } from '../types/portal.types'
import { portalApi } from '../api/portalApi'

/** Follows a copy running on the clock until it is done. */
export function useCopyJob(jobId: string): { job: CopyJob | null; lost: boolean } {
  const [job, setJob] = useState<CopyJob | null>(null)
  const [lost, setLost] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    let failures = 0
    const poll = async () => {
      try {
        const next = await portalApi.getCopyJob(jobId)
        if (stopped) return
        failures = 0
        setJob(next)
        if (next.done) return
      } catch {
        if (stopped) return
        // A WiFi hiccup is fine; a clock that restarted has forgotten the job.
        if (++failures >= 5) { setLost(true); return }
      }
      timer = setTimeout(poll, 1000)
    }
    poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [jobId])

  return { job, lost }
}
