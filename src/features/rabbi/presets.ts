import {
  ANCHOR_NAMES,
  newTime,
  parseTime,
  type Anchor,
  type MinyanTime,
  type Occasion,
  type OccasionId,
} from './minyanim'

/** The common times for each kind of day, so most answers are a tap. */

type Preset = string | [minutes: number, direction: 'before' | 'after', anchor: Anchor]

const PRESETS: Record<OccasionId, Preset[]> = {
  weekday: ['6:00', '6:15', '6:30', '6:45', '7:00', '7:30', '8:00', [30, 'before', 'sunrise']],
  monThu: ['5:45', '6:00', '6:15', '6:20', '6:30', '6:45'],
  special: ['5:45', '6:00', '6:15', '6:20', '6:30', '6:45'],
  sunday: ['7:00', '7:30', '8:00', '8:15', '8:30', '9:00'],
  shabbosShacharis: ['7:30', '8:00', '8:30', '8:45', '9:00', '9:15', '9:30'],
  weekdayMincha: [
    [10, 'before', 'sunset'],
    [15, 'before', 'sunset'],
    [20, 'before', 'sunset'],
    [30, 'before', 'sunset'],
    '1:30',
    '2:00',
  ],
  weekdayMaariv: [[0, 'after', 'tzeis'], '8:00', '8:45', '9:00', '9:30', '10:00'],
  fridayMincha: [
    [0, 'after', 'candleLighting'],
    [10, 'after', 'candleLighting'],
    [10, 'before', 'sunset'],
    [0, 'before', 'plag'],
  ],
  shabbosMincha: [
    [20, 'before', 'sunset'],
    [30, 'before', 'sunset'],
    [45, 'before', 'sunset'],
    [60, 'before', 'sunset'],
  ],
  motzeiMaariv: [
    [0, 'after', 'havdalah'],
    [10, 'before', 'havdalah'],
    [10, 'after', 'havdalah'],
  ],
}

export function presetsFor(occasion: Occasion): MinyanTime[] {
  return PRESETS[occasion.id].map((p) =>
    typeof p === 'string'
      ? { ...newTime(occasion), mode: 'clock', clock: p }
      : { ...newTime(occasion), mode: 'zman', minutes: p[0], direction: p[1], anchor: p[2] },
  )
}

/** The same minyan time, however the week and Maariv are set. */
export const sameTime = (a: MinyanTime, b: MinyanTime, occasion: Occasion) =>
  a.mode === 'clock'
    ? b.mode === 'clock' &&
      parseTime(a.clock, occasion.tefila) === parseTime(b.clock, occasion.tefila)
    : b.mode === 'zman' &&
      a.minutes === b.minutes &&
      a.anchor === b.anchor &&
      (a.direction === b.direction || !a.minutes)

export function chipLabel(t: MinyanTime, occasion: Occasion): string {
  if (t.mode === 'clock') {
    const m = parseTime(t.clock, occasion.tefila) ?? 0
    return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`
  }
  if (occasion.id === 'weekday' && t.anchor === 'sunrise') return 'Netz minyan'
  const name = ANCHOR_NAMES[t.anchor]
  if (t.minutes) return `${t.minutes} min ${t.direction} ${name}`
  return t.anchor === 'havdalah' ? 'When Shabbos is over' : `At ${name}`
}
