import type { Localized, Minutes, Occurrence, ZmanKey } from '@beitecha/engine'
import React, { createContext, useContext } from 'react'
import { Text, View, type TextStyle } from 'react-native'

import { useT } from '@/features/luach/language'
import { GROUND, SANS, SERIF_BOLD, type Ground } from './look'
import { words } from './words'

export const GroundContext = createContext<Ground>(GROUND.day)
export const useGround = () => useContext(GroundContext)

export function Words({
  size,
  color,
  serif,
  lines,
  style,
  children,
}: {
  size: number
  color?: string
  serif?: boolean
  lines?: number
  style?: TextStyle
  children: React.ReactNode
}) {
  const ground = useGround()
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: serif ? SERIF_BOLD : SANS,
          fontSize: size,
          lineHeight: Math.round(size * 1.28),
          color: color ?? ground.ink,
          // Only the serif writes the times; the sans's tabular parentheses are as wide as its digits.
          ...(serif && { fontVariant: ['tabular-nums'] }),
        },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

/** One time on a list: a minyan or shiur, or a zman at its place among them. */
export interface Row {
  key: string
  name: string
  /** The line under the name: who gives it, where, what's different. */
  detail?: string
  minutes: Minutes | null
  time: string
  cancelled?: boolean
  zman?: boolean
  /** Said by what it follows ("after Shacharis"): `minutes` is when that starts, not this. */
  untimed?: boolean
}

/** How long after its anchor starts an untimed event may still be ahead: the kiddush after a Shabbos Shacharis. */
const FOLLOWS = 180

/** Whether a row is behind us, by at least `margin` minutes. */
export const isPast = (r: Row, now: Minutes, margin = 0) =>
  r.minutes !== null && r.minutes + (r.untimed ? FOLLOWS : margin) < now

export function useRows() {
  const t = useT()
  const w = words(t.lang)
  return {
    event: (e: Occurrence): Row => ({
      key: `${e.eventId}:${e.minutes}`,
      name: t.text(e.name),
      detail:
        [
          e.source === 'exception' && !e.cancelled ? w.changed : undefined,
          e.speaker && t.text(e.speaker),
          e.topic && t.text(e.topic),
          e.room,
          e.location,
          !e.untimed && e.relative ? t.relative(e.relative) : undefined,
          e.note && t.text(e.note),
        ]
          .filter(Boolean)
          .join(', ') || undefined,
      minutes: e.minutes,
      time: e.cancelled
        ? t.s.cancelled
        : e.untimed && e.relative
          ? t.relative(e.relative)
          : e.minutes === null
            ? ''
            : t.clock(e.minutes),
      cancelled: e.cancelled,
      untimed: e.untimed,
    }),
    zman: (id: ZmanKey, minutes: Minutes, name?: Localized): Row => ({
      key: `zman:${id}`,
      name: name ? t.text(name) : t.zman(id),
      minutes,
      time: t.clock(minutes),
      zman: true,
    }),
  }
}

export const byTime = (a: Row, b: Row) => (a.minutes ?? Infinity) - (b.minutes ?? Infinity)

export function TimeRow({
  row,
  size = 30,
  height,
  state = 'ahead',
  last,
  fixed,
}: {
  row: Row
  size?: number
  height: number
  /** `next` glows; `past` steps back. */
  state?: 'past' | 'next' | 'ahead'
  last?: boolean
  /** Exactly `height`, for a list that has to fit. */
  fixed?: boolean
}) {
  const ground = useGround()
  const next = state === 'next'
  const ink = next ? ground.onGlow : row.zman || row.cancelled ? ground.soft : ground.ink
  return (
    <View
      style={{
        ...(fixed ? { height } : { minHeight: height, paddingVertical: 4 }),
        flexDirection: 'row',
        alignItems: 'center',
        gap: 20,
        marginHorizontal: -18,
        paddingHorizontal: 18,
        borderRadius: next ? 18 : 0,
        backgroundColor: next ? ground.glow : undefined,
        opacity: state === 'past' ? 0.45 : 1,
        borderBottomWidth: last || next ? 0 : 1,
        borderBottomColor: ground.line,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Words
          size={size}
          color={ink}
          lines={1}
          style={row.cancelled ? { textDecorationLine: 'line-through' } : undefined}
        >
          {row.name}
        </Words>
        {!!row.detail && (
          <Words size={Math.max(18, size * 0.66)} color={next ? ink : ground.soft} lines={1}>
            {row.detail}
          </Words>
        )}
      </View>
      <Words size={row.time.length > 8 ? size * 0.8 : size * 1.16} color={ink} serif lines={1}>
        {row.time}
      </Words>
    </View>
  )
}

/** Past, next or ahead for each row of today's list. */
export function rowStates(rows: Row[], minutes: Minutes | null): ('past' | 'next' | 'ahead')[] {
  if (minutes === null) return rows.map(() => 'ahead')
  const next = rows.findIndex(
    (r) => !r.cancelled && !r.untimed && r.minutes !== null && r.minutes >= minutes,
  )
  return rows.map((r, i) => (i === next ? 'next' : isPast(r, minutes) ? 'past' : 'ahead'))
}
