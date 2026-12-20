import type { Minutes, ZmanTimes } from '@beitecha/engine'

const DAY = 24 * 60

/** The sky from overhead down to the horizon. */
export interface SkyColors {
  top: string
  mid: string
  low: string
}

type Rgb = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(', ')})`

/** The upper two carry white writing, so they stay deep enough for it at every hour. */
const NIGHT = ['#0b1730', '#172a4f', '#33497a']
const DAWN = ['#1b2c58', '#54598f', '#d98f7c']
const SUNRISE = ['#2f5f97', '#6d7fae', '#f6bd84']
const MORNING = ['#1f659f', '#3a82b8', '#9fcbe4']
const NOON = ['#17609f', '#3380ba', '#93c6e4']
const GOLDEN = ['#28598f', '#5c7da6', '#f4c98c']
const SUNSET = ['#2a3a75', '#8b5680', '#f39b5d']
const DUSK = ['#172650', '#4a4478', '#b9677a']

/** Sunrise and sunset, with ordinary stand-ins where the sun gives none. */
export const sunTimes = (z: ZmanTimes) => ({
  rise: z.sunrise ?? 6 * 60,
  set: z.sunset ?? 18 * 60,
})

/** The day's sky at each of its zmanim; between them it blends. */
function keyframes(z: ZmanTimes): [Minutes, string[]][] {
  const { rise, set } = sunTimes(z)
  const alos = Math.min(z.alos ?? rise - 80, rise - 30)
  const tzeis = Math.max(z.tzeis ?? set + 45, set + 20)
  return [
    [alos, NIGHT],
    [(alos + rise) / 2 + 10, DAWN],
    [rise, SUNRISE],
    [rise + 75, MORNING],
    [z.chatzos ?? (rise + set) / 2, NOON],
    [set - 75, MORNING],
    [set - 25, GOLDEN],
    [set, SUNSET],
    [(set + tzeis) / 2, DUSK],
    [tzeis + 10, NIGHT],
  ]
}

export function skyAt(z: ZmanTimes, minutes: Minutes): SkyColors {
  const frames = keyframes(z)
  const i = frames.findIndex(([m]) => m > minutes)
  const [from, to] = i <= 0 ? [frames[frames.length - 1], frames[0]] : [frames[i - 1], frames[i]]
  const t = i <= 0 ? 0 : (minutes - from[0]) / (to[0] - from[0])
  const [top, mid, low] = from[1].map((hex, n) => {
    const a = rgb(hex)
    const b = rgb(to[1][n])
    return css(a.map((v, c) => v + (b[c] - v) * t) as Rgb)
  })
  return { top, mid, low }
}

/** How much the stars show: none by day, all of them from tzeis to alos. */
export function starlight(z: ZmanTimes, minutes: Minutes): number {
  const { rise, set } = sunTimes(z)
  const alos = z.alos ?? rise - 80
  const tzeis = z.tzeis ?? set + 45
  if (minutes < rise) return Math.max(0, Math.min(1, (rise - minutes) / (rise - alos)))
  return Math.max(0, Math.min(1, (minutes - set) / (tzeis - set)))
}

/** The sun by day or the moon by night, and how far it is along its way: 0 at the left horizon, 1 at the right. */
export function bodyAt(z: ZmanTimes, minutes: Minutes): { sun: boolean; along: number } {
  const { rise, set } = sunTimes(z)
  if (minutes >= rise && minutes <= set)
    return { sun: true, along: (minutes - rise) / (set - rise) }
  const night = DAY - set + rise
  const since = minutes > set ? minutes - set : minutes + DAY - set
  return { sun: false, along: Math.min(1, since / night) }
}

/** A point `along` the arc whose ends are on the horizon. */
export const onArc = (along: number, cx: number, horizon: number, rx: number, ry: number) => ({
  x: cx - rx * Math.cos(Math.PI * along),
  y: horizon - ry * Math.sin(Math.PI * along),
})

/**
 * The lit part of the moon on a Hebrew day (new at the molad, full on the 15th), as seen from the north: it grows
 * from the right. An SVG path around 0,0.
 */
export function moonPath(hebrewDay: number, r: number): string {
  const phase = (Math.min(hebrewDay, 29.5) / 29.53) * 2 * Math.PI
  const waxing = phase <= Math.PI
  const rx = Math.abs(Math.cos(phase)) * r
  // The outer edge on the lit side, then back along the terminator, which bulges away from it past the half moon.
  const gibbous = Math.cos(phase) < 0
  const outer = waxing ? 1 : 0
  const inner = waxing === gibbous ? 1 : 0
  return `M0 ${-r}A${r} ${r} 0 0 ${outer} 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${inner} 0 ${-r}Z`
}
