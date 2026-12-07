import type { ZmanOffset } from '@beitecha/engine'

export type OffsetKind = 'angle' | 'minutes' | 'zmaniyos'

export const offsetKind = (o: ZmanOffset): OffsetKind =>
  'angle' in o ? 'angle' : 'minutes' in o ? 'minutes' : 'zmaniyos'

export const offsetValue = (o: ZmanOffset): number =>
  'angle' in o ? o.angle : 'minutes' in o ? o.minutes : o.zmaniyos

export const makeOffset = (kind: OffsetKind, n: number): ZmanOffset =>
  kind === 'angle' ? { angle: n } : kind === 'minutes' ? { minutes: n } : { zmaniyos: n }

/** A short stable spelling, for answers: `a16.1`, `m72`, `z72`. */
export const offsetKey = (o: ZmanOffset) => `${offsetKind(o)[0]}${offsetValue(o)}`

/** Reads `offsetKey`, refusing anything the sun or the day can't give. */
export function readOffset(key: string): ZmanOffset | undefined {
  const m = /^([amz])(\d{1,3}(?:\.\d{1,3})?)$/.exec(key)
  if (!m) return undefined
  const kind = m[1] === 'a' ? 'angle' : m[1] === 'm' ? 'minutes' : 'zmaniyos'
  const n = Number(m[2])
  return n > 0 && n <= (kind === 'angle' ? 26 : 150) ? makeOffset(kind, n) : undefined
}

/** In words: "16.1°", "72 fixed minutes before netz", "72 minutes zmaniyos after shkiah". */
export function offsetLabel(o: ZmanOffset, side: 'before netz' | 'after shkiah' | '' = '') {
  if ('angle' in o) return `${o.angle}°`
  const how = 'minutes' in o ? `${o.minutes} fixed minutes` : `${o.zmaniyos} minutes zmaniyos`
  return side ? `${how} ${side}` : how
}
