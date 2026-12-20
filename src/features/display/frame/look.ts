import { FontFamily } from '@beezyworks/design'
import type { ViewStyle } from 'react-native'

/**
 * The frame's own look, not the design system's: a gold dial on deep blue, one serif throughout. Gold is for what's
 * now or next, and for what can be pressed.
 */
export const INK = {
  /** The room the dial hangs in; it takes a tint of the hour's sky. */
  deep: '#050f20',
  base: '#0b2342',
  text: '#f5f8fc',
  soft: '#aebfd3',
  faint: '#7389a3',
  line: 'rgba(150, 185, 225, 0.2)',
  gold: '#f6cf87',
  goldDeep: '#e2a24c',
  /** Writing on gold. */
  onGold: '#2c1a03',
  key: '#1c4169',
  keyLow: '#112c4d',
  keyEdge: '#3f6a98',
}

export const MOON = '#f1eddc'
/** The day's light on the ring, dawn to dusk. */
export const DAY_RING = ['#f39a77', '#fbc98b', '#ffe9b5', '#ffe2a0', '#f8b868', '#ec7f55']

export const FACE = FontFamily.FrankRuhlLibre
export const FACE_BOLD = FontFamily.FrankRuhlLibreBold

/** Canvas px across; the height follows the screen's own shape. */
export const WIDTH = 800
export const SIDE = 48
export const TABS_H = 168
/** The dial's place when it has the screen, and the header it shrinks into. */
export const DIAL = { cx: 400, cy: 384, r: 272, height: 744 }
export const HEADER_H = 212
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

const gradient = (from: string, to: string) =>
  web({ backgroundImage: `linear-gradient(180deg, ${from}, ${to})` })

/** A key to press: raised, lit from above; pushed in while it's touched, gold while it's on. */
export const keyStyle = (on: boolean, pressed: boolean) => [
  {
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: on ? '#ffe7b8' : INK.keyEdge,
    transform: [{ translateY: pressed ? 4 : 0 }],
  },
  on ? gradient(INK.gold, INK.goldDeep) : gradient(INK.key, INK.keyLow),
  web({
    boxShadow: pressed
      ? '0 1px 2px rgba(0, 0, 0, 0.5)'
      : on
        ? '0 5px 0 #8a5a1c, 0 12px 28px rgba(246, 207, 135, 0.28)'
        : '0 5px 0 #081a31, 0 12px 22px rgba(0, 0, 0, 0.4)',
  }),
  eased('transform', 90),
]
