/**
 * A shitah's distance from netz (a morning zman) or shkiah: the sun's angle below the horizon, fixed clock minutes, or
 * minutes zmaniyos. A zmani minute is 1/720 of a day: the GR"A's (netz to shkiah), or with `mga` the Magen Avraham's.
 */
export type ZmanOffset = { angle: number } | { minutes: number } | { zmaniyos: number; mga?: true }

export type OffsetKind = 'angle' | 'minutes' | 'zmaniyos'

export const offsetKind = (o: ZmanOffset): OffsetKind =>
  'angle' in o ? 'angle' : 'minutes' in o ? 'minutes' : 'zmaniyos'

export const offsetValue = (o: ZmanOffset): number =>
  'angle' in o ? o.angle : 'minutes' in o ? o.minutes : o.zmaniyos

export const makeOffset = (kind: OffsetKind, n: number): ZmanOffset =>
  kind === 'angle' ? { angle: n } : kind === 'minutes' ? { minutes: n } : { zmaniyos: n }

/** A short stable spelling, for answers: `a16.1`, `m72`, `z72` (GR"A day), `y72` (M"A day). */
export const offsetKey = (o: ZmanOffset) =>
  `${'zmaniyos' in o && o.mga ? 'y' : offsetKind(o)[0]}${offsetValue(o)}`

/** Reads `offsetKey`, refusing anything the sun or the day can't give. */
export function readOffset(key: string): ZmanOffset | undefined {
  const m = /^([amzy])(\d{1,3}(?:\.\d{1,3})?)$/.exec(key)
  if (!m) return undefined
  const kind = m[1] === 'a' ? 'angle' : m[1] === 'm' ? 'minutes' : 'zmaniyos'
  const n = Number(m[2])
  if (!(n > 0 && n <= (kind === 'angle' ? 26 : 150))) return undefined
  return m[1] === 'y' ? { zmaniyos: n, mga: true } : makeOffset(kind, n)
}

/**
 * In words: "16.1°", "72 fixed minutes before netz". With `days`, a zmani minute says whose day it is.
 */
export function offsetLabel(
  o: ZmanOffset,
  side: 'before netz' | 'after shkiah' | '' = '',
  days = false,
) {
  if ('angle' in o) return `${o.angle}°`
  const how =
    'minutes' in o
      ? `${o.minutes} fixed minutes`
      : `${o.zmaniyos} minutes zmaniyos${days ? (o.mga ? ' (M"A)' : ' (GR"A)') : ''}`
  return side ? `${how} ${side}` : how
}
