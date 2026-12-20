import type { Minutes, ZmanTimes } from '@beitecha/engine'

const DAY = 24 * 60

/** The sky from overhead down to the horizon. */
export interface SkyColors {
  top: string
  low: string
}

type Rgb = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(', ')})`

// Deep enough at every hour for white writing.
const NIGHT = ['#0b1230', '#1b2a5c']
const DAWN = ['#2b2f72', '#8a4a70']
const SUNRISE = ['#2a4f95', '#a8606a']
const DAY_SKY = ['#17529f', '#3f74b4']
const NOON = ['#0f4da3', '#2a72c0']
const GOLDEN = ['#2a4590', '#7d6296']
const SUNSET = ['#33307a', '#b0515c']
const DUSK = ['#231f62', '#74406f']

/** Sunrise and sunset, with ordinary stand-ins where the sun gives none. */
export const sunTimes = (z: ZmanTimes) => ({
  rise: z.sunrise ?? 6 * 60,
  set: z.sunset ?? 18 * 60,
})

/** The day's sky at each of its turns; between them it blends, a little each minute. */
function keyframes(z: ZmanTimes): [Minutes, string[]][] {
  const { rise, set } = sunTimes(z)
  return [
    [rise - 80, NIGHT],
    [rise - 25, DAWN],
    [rise + 10, SUNRISE],
    [rise + 80, DAY_SKY],
    [z.chatzos ?? (rise + set) / 2, NOON],
    [set - 120, DAY_SKY],
    [set - 50, GOLDEN],
    [set - 10, SUNSET],
    [set + 25, DUSK],
    [set + 80, NIGHT],
  ]
}

export function skyAt(z: ZmanTimes, minutes: Minutes): SkyColors {
  const frames = keyframes(z)
  const i = frames.findIndex(([m]) => m > minutes)
  const [from, to] = i <= 0 ? [frames[frames.length - 1], frames[0]] : [frames[i - 1], frames[i]]
  const t = i <= 0 ? 0 : (minutes - from[0]) / (to[0] - from[0])
  const [top, low] = from[1].map((hex, n) => {
    const a = rgb(hex)
    const b = rgb(to[1][n])
    return css(a.map((v, c) => v + (b[c] - v) * t) as Rgb)
  })
  return { top, low }
}

/** Where a time is on the dial: midnight at the bottom, noon at the top, clockwise. */
export const angleAt = (minutes: Minutes) => (minutes / DAY) * 2 * Math.PI + Math.PI / 2

export const onDial = (minutes: Minutes, cx: number, cy: number, r: number) => ({
  x: cx + r * Math.cos(angleAt(minutes)),
  y: cy + r * Math.sin(angleAt(minutes)),
})

/** The stretch of the dial from one time to a later one, as an SVG path. */
export function dialArc(from: Minutes, to: Minutes, cx: number, cy: number, r: number): string {
  const a = onDial(from, cx, cy, r)
  const b = onDial(to, cx, cy, r)
  const large = (to - from + DAY) % DAY > DAY / 2 ? 1 : 0
  const n = (v: number) => v.toFixed(2)
  return `M${n(a.x)} ${n(a.y)}A${r} ${r} 0 ${large} 1 ${n(b.x)} ${n(b.y)}`
}

/** A blend of two colors, `t` of the way to the second; either `#rrggbb` or `rgb(r, g, b)`. */
export function mix(a: string, b: string, t: number): string {
  const read = (c: string) =>
    (c.startsWith('#') ? rgb(c) : (c.match(/\d+/g) ?? []).slice(0, 3).map(Number)) as Rgb
  const [x, y] = [read(a), read(b)]
  return css(x.map((v, i) => v + (y[i] - v) * t) as Rgb)
}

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
