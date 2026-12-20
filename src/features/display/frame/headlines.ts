import type { DaySchedule, Localized, Minutes, Occurrence } from '@beitecha/engine'

import { holy } from '../setup'

/** A shiur counts as the one before Mincha when it starts this close to it. */
const BEFORE_MINCHA = 120

export interface Headline {
  key: 'shiur' | 'mincha' | 'tzeis'
  /** The shul's own name for it; tzeis has none, the frame names it. */
  name?: Localized
  minutes: Minutes
}

/**
 * The times everyone comes to the screen for on a holy day, which stay up while its pages turn: the shiur before
 * Mincha, Mincha, and tzeis (Havdalah's time, unless another holy day follows).
 */
export function headlines(day: DaySchedule, after?: DaySchedule): Headline[] {
  const timed = day.events.filter(
    (e): e is Occurrence & { minutes: Minutes } => !e.cancelled && !e.untimed && e.minutes !== null,
  )
  const last = <T extends { minutes: Minutes }>(list: T[]): T | undefined =>
    [...list].sort((a, b) => b.minutes - a.minutes)[0]
  const mincha = last(timed.filter((e) => e.tefila === 'mincha' || e.tefila === 'minchaMaariv'))
  const shiur =
    mincha &&
    last(
      timed.filter(
        (e) =>
          e.kind === 'shiur' &&
          e.minutes < mincha.minutes &&
          e.minutes >= mincha.minutes - BEFORE_MINCHA,
      ),
    )
  const { havdalah, tzeis } = day.zmanim
  const night = after && holy(after) ? tzeis : (havdalah ?? tzeis)
  return [
    ...(shiur ? [{ key: 'shiur' as const, name: shiur.name, minutes: shiur.minutes }] : []),
    ...(mincha ? [{ key: 'mincha' as const, name: mincha.name, minutes: mincha.minutes }] : []),
    ...(night === undefined ? [] : [{ key: 'tzeis' as const, minutes: night }]),
  ]
}
