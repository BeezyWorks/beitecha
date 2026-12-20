import { nowMinutesIn, todayIn, type DateString, type Minutes } from '@beitecha/engine'
import { useEffect, useState } from 'react'

import { API_URL } from '@/lib/config'
import { storage } from '@/lib/storage'
import { pretendTime } from './pretend'

const CHECK_MS = 10 * 60_000
const RETRY_MS = 30_000
const LAST_KEY = 'beitecha.lastTrueTime'
/** Any clock before this hasn't been set. */
const BUILT = Date.UTC(2026, 11, 1)

/** How far the device's clock is behind the server's, once asked. */
let offset: number | null = null

async function askServer(): Promise<boolean> {
  // A router that's up with no internet behind it can leave a request hanging.
  const gaveUp = new AbortController()
  const timer = setTimeout(() => gaveUp.abort(), 15_000)
  try {
    const sent = Date.now()
    const res = await fetch(`${API_URL}/health`, { cache: 'no-store', signal: gaveUp.signal })
    const got = Date.now()
    const server = Date.parse(res.headers.get('date') ?? '')
    if (!res.ok || Number.isNaN(server)) return false
    // The header is in whole seconds.
    offset = server + 500 - (sent + got) / 2
    storage.set(LAST_KEY, String(server))
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export interface TrueClock {
  today: DateString
  minutes: Minutes
  /** False when the device's clock can't be right (a frame forgets the time in a power cut) and nobody has corrected it. */
  known: boolean
}

/**
 * The shul's time, corrected by the server's clock. A cheap frame has no battery for its own, so until the server
 * answers it is trusted only if it's no earlier than the last time the server gave.
 */
export function useTrueClock(timeZone: string): TrueClock {
  const read = (): TrueClock => {
    const pretend = typeof window !== 'undefined' && pretendTime(window.location.search)
    if (pretend) return { ...pretend, known: true }
    const now = Date.now() + (offset ?? 0)
    const known = offset !== null || now >= Math.max(BUILT, Number(storage.get(LAST_KEY)) || 0)
    const date = new Date(now)
    return { today: todayIn(timeZone, date), minutes: nowMinutesIn(timeZone, date), known }
  }
  const [state, setState] = useState(read)
  useEffect(() => {
    // Checked each second so the minute turns on time, rendered only when it does.
    const tick = () =>
      setState((s) => {
        const n = read()
        return n.today === s.today && n.minutes === s.minutes && n.known === s.known ? s : n
      })
    let timer: ReturnType<typeof setTimeout>
    let active = true
    const check = async () => {
      const ok = await askServer()
      if (!active) return
      tick()
      timer = setTimeout(check, ok ? CHECK_MS : RETRY_MS)
    }
    tick()
    check()
    const seconds = setInterval(tick, 1000)
    return () => {
      active = false
      clearTimeout(timer)
      clearInterval(seconds)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeZone])
  return state
}
