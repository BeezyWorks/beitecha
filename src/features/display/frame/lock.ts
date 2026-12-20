import type { DaySchedule, Minutes } from '@beitecha/engine'

import { ended, erev, holy } from '../setup'

/** The frame stops taking touch this long before candle lighting. */
export const LOCK_MARGIN = 5
/** Candle lighting before sunset, for a day that has no time of its own for it. */
const CANDLES = 18

/**
 * Whether touch is off: from shortly before candle lighting to Havdalah, with back-to-back holy days (a two-day Yom
 * Tov, Yom Tov into Shabbos) as one stretch. `days` starts with yesterday, then today.
 */
export function isLocked(days: DaySchedule[], minutes: Minutes): boolean {
  const [, today, tomorrow] = days
  if (!today) return false
  if (holy(today)) return holy(tomorrow) || !ended(today, minutes)
  if (!erev(today) && !holy(tomorrow)) return false
  const { candleLighting, sunset } = today.zmanim
  const candles = candleLighting ?? (sunset === undefined ? undefined : sunset - CANDLES)
  return candles !== undefined && minutes >= candles - LOCK_MARGIN
}

/** Whether what's on the screen may no longer change: while it's locked, from shkia on. */
export function isHeld(days: DaySchedule[], minutes: Minutes): boolean {
  const [, today] = days
  if (!isLocked(days, minutes)) return false
  return holy(today) || minutes >= (today.zmanim.sunset ?? 0)
}

/** The holy day whose times belong on the screen, and the day before it: the current one until it ends, else the next. */
export function holyDay(
  days: DaySchedule[],
  minutes: Minutes,
): { before: DaySchedule; day: DaySchedule } | undefined {
  const [, today] = days
  if (!today) return undefined
  const from = holy(today) && !ended(today, minutes) ? 1 : 2
  const i = days.findIndex((d, n) => n >= from && holy(d))
  return i < 0 ? undefined : { before: days[i - 1], day: days[i] }
}
