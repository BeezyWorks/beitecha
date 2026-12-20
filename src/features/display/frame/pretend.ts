import type { DateString, Minutes } from '@beitecha/engine'

/** `?at=2026-12-25T16:30`: pretend the shul's clock says this, to look at a Shabbos ahead of time. */
export function pretendTime(search: string): { today: DateString; minutes: Minutes } | undefined {
  const m = /[?&]at=(\d{4}-\d{2}-\d{2})(?:T|%20)(\d{1,2})(?::|%3A)(\d{2})/i.exec(search)
  return m ? { today: m[1], minutes: Number(m[2]) * 60 + Number(m[3]) } : undefined
}
