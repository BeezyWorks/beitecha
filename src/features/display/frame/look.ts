import { FontFamily } from '@beezyworks/design'
import type { ViewStyle } from 'react-native'

/**
 * The frame's own look. It is a picture as much as a screen, so its sky and the ground under it are drawn here and not
 * from the design system's tokens (the sky's colors are in `solar.ts`).
 */
export interface Ground {
  background: string
  ink: string
  soft: string
  line: string
  /** Behind what's next: the sun's color, wherever the eye should land. */
  glow: string
  onGlow: string
  raised: string
}

export const GROUND: Record<'day' | 'night', Ground> = {
  day: {
    background: '#f3f7f9',
    ink: '#12283b',
    soft: '#526678',
    line: '#d8e2e8',
    glow: '#ffe2a6',
    onGlow: '#3b2a08',
    raised: '#ffffff',
  },
  night: {
    background: '#0e1a2f',
    ink: '#e9eff6',
    soft: '#9aabc0',
    line: '#24334d',
    glow: '#3a3a45',
    onGlow: '#ffd98f',
    raised: '#182741',
  },
}

export const SUN = '#ffe3a3'
export const MOON = '#f1eddc'

export const SERIF = FontFamily.FrankRuhlLibre
export const SERIF_BOLD = FontFamily.FrankRuhlLibreBold
export const SANS = FontFamily.Rubik

/** Canvas px across; the height follows the screen's own shape. */
export const WIDTH = 800
export const SIDE = 44
export const TABS_H = 124

/** Web-only CSS that React Native's types don't know. */
export const web = (css: Record<string, string | number>) => css as unknown as ViewStyle

const reduced =
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A change that answers a touch: only transform and opacity, which a cheap frame can animate. */
export const eased = (property: string, ms = 420) =>
  web({
    transitionProperty: property,
    transitionDuration: `${reduced ? 0 : ms}ms`,
    transitionTimingFunction: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
  })
