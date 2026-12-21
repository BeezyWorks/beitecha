import { FontFamily } from '@beezyworks/design'
import type { ViewStyle } from 'react-native'

/**
 * The frame's own look, not the design system's: the sky at this hour (`skyAt`) behind flat, see-through keys, one serif
 * throughout, white writing. `gold` is for what's next and nothing else.
 */
export const INK = {
  /** Behind everything, for an edge the sky doesn't reach. */
  deep: '#0b1230',
  text: '#ffffff',
  soft: 'rgba(255, 255, 255, 0.84)',
  faint: 'rgba(255, 255, 255, 0.72)',
  line: 'rgba(255, 255, 255, 0.18)',
  rule: 'rgba(255, 255, 255, 0.3)',
  gold: '#ffe28a',
  /** Behind the row that's next. */
  goldWash: 'rgba(255, 255, 255, 0.16)',
  key: 'rgba(255, 255, 255, 0.15)',
  keyOn: '#ffffff',
  onKey: '#16325c',
  panel: 'rgba(255, 255, 255, 0.12)',
  /** An urgent notice: the one solid block of color, which no hour's sky comes near. */
  alert: '#ffd23f',
  onAlert: '#1b1503',
}

/** The dial: the day's light, dawn to dusk, on a band cut into the sky. */
export const RING = {
  day: ['#ffb199', '#ffd08a', '#fff0b0', '#ffe78f', '#ffc46b', '#ff8f70'],
  /** How much of its light the part that's over keeps. */
  past: 0.4,
  night: 'rgba(6, 24, 66, 0.32)',
  /** The same band after dark, when there's nothing to cut into. */
  afterDark: 'rgba(255, 255, 255, 0.1)',
  notch: 'rgba(8, 22, 62, 0.75)',
  moon: '#ffffff',
  moonDark: '#34518c',
}

export const FACE = FontFamily.FrankRuhlLibre
export const FACE_BOLD = FontFamily.FrankRuhlLibreBold

/** Canvas px across; the height follows the screen's own shape. */
export const WIDTH = 800
export const SIDE = 48
export const TABS_H = 168
/** The dial's place when it has the screen; and the header of an open page, which has no dial. */
export const DIAL = { cx: 400, cy: 384, r: 272, height: 744 }
export const HEADER_H = 168
/** On Shabbos: the dial beside the time, then the pinned times, above the pages. */
export const HOLY_H = 344
export const PINNED_H = 124

/** Web-only CSS that React Native's types don't know. */
export const web = (css: Record<string, string | number>) => css as unknown as ViewStyle

const reduced =
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A change that answers a touch: only transform and opacity, which a cheap frame can animate. */
export const eased = (property: string, ms = 480) =>
  web({
    transitionProperty: property,
    transitionDuration: `${reduced ? 0 : ms}ms`,
    transitionTimingFunction: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
  })

/** A key to press: flat, white while it's on, and it gives a little under a finger. */
export const keyStyle = (on: boolean, pressed: boolean) => [
  {
    borderRadius: 22,
    backgroundColor: on ? INK.keyOn : INK.key,
    transform: [{ scale: pressed ? 0.96 : 1 }],
  },
  eased('transform', 120),
]
