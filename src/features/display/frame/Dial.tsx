import type { DaySchedule, Minutes } from '@beitecha/engine'
import React from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg'

import { useT } from '@/features/luach/language'
import { DAY_RING, DIAL, eased, FACE, FACE_BOLD, INK, MOON, WIDTH } from './look'
import { dialArc, mix, moonPath, onDial, sunTimes } from './solar'
import { words } from './words'

const { cx, cy, r, height } = DIAL
const BAND = 40
/** The day's light is drawn in this many pieces, each its own color. */
const SLICES = 60
/** The line to the next minyan is drawn once it's this close. */
const NEAR = 4 * 60

/** The ring's color a fraction of the way through the day. */
function dayColor(at: number) {
  const x = Math.max(0, Math.min(0.9999, at)) * (DAY_RING.length - 1)
  return mix(DAY_RING[Math.floor(x)], DAY_RING[Math.floor(x) + 1], x % 1)
}

/**
 * The day as a ring: midnight at the bottom, lit from netz to shkia, notched at the zmanim named
 * around it, and the sun (by night the moon, as it is that Hebrew date) where it is now. A bright line runs from now to the next minyan. With
 * `small` the writing around it goes, for the corner of a page.
 */
export function Dial({
  day,
  minutes,
  hebrewDay,
  next,
  fastEnds,
  small,
}: {
  day: DaySchedule
  minutes: Minutes
  hebrewDay: number
  /** When the next minyan is, if it's today. */
  next?: Minutes
  /** On a fast. */
  fastEnds?: Minutes
  small: boolean
}) {
  const t = useT()
  const w = words(t.lang)
  const z = day.zmanim
  const { rise, set } = sunTimes(z)
  const slice = (set - rise) / SLICES
  const sunUp = minutes >= rise && minutes < set
  const body = onDial(minutes, cx, cy, r)
  const eve = day.tags.includes('erevShabbos') || day.tags.includes('erevYomTov')
  const out = day.tags.includes('motzeiShabbos') || day.tags.includes('motzeiYomTov')
  const labels: [string, Minutes | undefined][] = [
    [w.netz, z.sunrise],
    [w.shema, z.sofZmanShma],
    [w.sofTefila, z.sofZmanTefila],
    [w.chatzos, z.chatzos],
    [w.plag, z.plag],
    // They'd sit on each other, and on an erev the candles are what matters.
    eve && z.candleLighting !== undefined ? [w.candles, z.candleLighting] : [w.shkia, z.sunset],
    [w.havdalah, out ? z.havdalah : undefined],
    [w.fastEnds, fastEnds],
  ]
  const near = next !== undefined && next > minutes && next - minutes <= NEAR
  return (
    <Svg width={WIDTH} height={height} style={{ overflow: 'visible' }}>
      <Defs>
        <RadialGradient id="frame-sun">
          <Stop offset="0" stopColor="#fffdf2" />
          <Stop offset="0.6" stopColor="#ffe7a8" />
          <Stop offset="1" stopColor="#ffc861" />
        </RadialGradient>
        <RadialGradient id="frame-glow">
          <Stop offset="0" stopColor={sunUp ? '#ffd98c' : '#b9cdf0'} stopOpacity={0.75} />
          <Stop offset="0.35" stopColor={sunUp ? '#ffb85c' : '#7f9fd6'} stopOpacity={0.28} />
          <Stop offset="1" stopColor={sunUp ? '#ff9d4a' : '#5f82c4'} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="frame-face">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.07} />
          <Stop offset="0.72" stopColor="#ffffff" stopOpacity={0.02} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.28} />
        </RadialGradient>
      </Defs>

      {/* The sun lights the face from where it stands. */}
      <Circle
        cx={body.x}
        cy={body.y}
        r={300}
        fill="url(#frame-glow)"
        opacity={sunUp ? 0.55 : 0.35}
      />
      <Circle cx={cx} cy={cy} r={r - BAND / 2} fill="url(#frame-face)" />

      {/* The night's part of the ring. */}
      <Circle cx={cx} cy={cy} r={r} stroke="#1a3a60" strokeWidth={BAND} fill="none" />
      <Circle cx={cx} cy={cy} r={r + BAND / 2 + 1} stroke="#4c7099" strokeWidth={1} fill="none" />
      <Circle cx={cx} cy={cy} r={r - BAND / 2 - 1} stroke="#4c7099" strokeWidth={1} fill="none" />

      {/* Its bloom, then the day itself. */}
      {[84, 76, 68, 60, 52, 46].map((width) => (
        <Path
          key={width}
          d={dialArc(rise, set, cx, cy, r)}
          stroke="#ffc877"
          strokeOpacity={sunUp ? 0.04 : 0.012}
          strokeWidth={width}
          fill="none"
        />
      ))}
      {Array.from({ length: SLICES }, (_, i) => {
        const from = rise + i * slice
        const to = from + slice
        // Each runs a little under the next, so no seam shows.
        const piece = (a: Minutes, b: Minutes, opacity: number) => (
          <Path
            d={dialArc(a, Math.min(b + 0.6, set), cx, cy, r)}
            stroke={
              opacity === 1
                ? dayColor((i + 0.5) / SLICES)
                : mix('#1a3a60', dayColor((i + 0.5) / SLICES), opacity)
            }
            strokeWidth={BAND}
            fill="none"
          />
        )
        const lit = sunUp ? Math.max(from, minutes) : to
        return (
          <G key={i}>
            {lit > from && piece(from, Math.min(lit, to), 0.36)}
            {lit < to && piece(lit, to, 1)}
          </G>
        )
      })}
      {labels.map(([name, m]) => {
        if (m === undefined) return null
        const line = (a: number, b: number) => {
          const p = onDial(m, cx, cy, a)
          const q = onDial(m, cx, cy, b)
          return `M${p.x} ${p.y}L${q.x} ${q.y}`
        }
        return (
          <G key={name}>
            <Path d={line(r - BAND / 2, r + BAND / 2)} stroke={INK.deep} strokeWidth={5} />
            <Path
              d={line(r + BAND / 2 + 2, r + BAND / 2 + 20)}
              stroke={INK.gold}
              strokeWidth={3}
              strokeLinecap="round"
              strokeOpacity={m < minutes ? 0.5 : 1}
            />
          </G>
        )
      })}

      {/* A watch's minute track: every quarter hour, longer on the hour. */}
      {Array.from({ length: 96 }, (_, i) => {
        const whole = i % 4 === 0
        const a = onDial(i * 15, cx, cy, r - BAND / 2 - 10)
        const b = onDial(i * 15, cx, cy, r - BAND / 2 - (whole ? 22 : 15))
        return (
          <Path
            key={i}
            d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
            stroke="#c5d6ea"
            strokeWidth={whole ? 2.2 : 1.1}
            strokeOpacity={whole ? 0.75 : 0.35}
          />
        )
      })}

      {near && (
        <>
          <Path
            d={dialArc(minutes, next, cx, cy, r + BAND / 2 + 11)}
            stroke={INK.gold}
            strokeWidth={5}
            strokeLinecap="round"
            fill="none"
          />
          <Circle {...center(next, r + BAND / 2 + 11)} r={9} fill={INK.gold} />
          <Circle {...center(next, r + BAND / 2 + 11)} r={4} fill={INK.deep} />
        </>
      )}

      {sunUp ? (
        <>
          <Circle cx={body.x} cy={body.y} r={78} fill="url(#frame-glow)" />
          <Circle cx={body.x} cy={body.y} r={29} fill="url(#frame-sun)" />
        </>
      ) : (
        <>
          <Circle cx={body.x} cy={body.y} r={66} fill="url(#frame-glow)" />
          <Circle cx={body.x} cy={body.y} r={26} fill="#27456d" />
          <G transform={`translate(${body.x} ${body.y})`}>
            <Path d={moonPath(hebrewDay, 26)} fill={MOON} />
          </G>
        </>
      )}

      {!small &&
        labels.map(([name, m]) => {
          if (m === undefined) return null
          const spot = onDial(m, cx, cy, r + BAND / 2 + 32)
          // The close ones lean apart.
          const lean = name === w.shema ? -1 : name === w.sofTefila ? 1 : 0
          const p = {
            // The longer names on the right stay on the screen.
            x: Math.min(spot.x + lean * 8, spot.x > cx ? WIDTH - 18 - name.length * 9.4 : WIDTH),
            y: spot.y - lean * 8 + (name === w.fastEnds || name === w.havdalah ? 28 : 0),
          }
          const side = (p.x - cx) / r
          const anchor = Math.abs(side) < 0.25 ? 'middle' : side < 0 ? 'end' : 'start'
          // Above the ring they stand on it; beside it they're centered on their time.
          const y = p.y - (Math.abs(side) < 0.25 ? 18 : 4 + (cy - p.y) * 0.05)
          const over = m < minutes
          return (
            <G key={name} opacity={over ? 0.5 : 1}>
              <SvgText
                x={p.x}
                y={y}
                textAnchor={anchor}
                fontFamily={FACE}
                fontSize={20}
                fill={INK.soft}
              >
                {name}
              </SvgText>
              <SvgText
                x={p.x}
                y={y + 25}
                textAnchor={anchor}
                fontFamily={FACE_BOLD}
                fontSize={25}
                fill={INK.gold}
              >
                {t.clock(m)}
              </SvgText>
            </G>
          )
        })}
    </Svg>
  )
}

const center = (m: Minutes, radius: number) => {
  const p = onDial(m, cx, cy, radius)
  return { cx: p.x, cy: p.y }
}

export type DialSize = 'full' | 'holy' | 'corner'

/** Where the dial's center goes, and how small it gets. */
const PLACE: Record<DialSize, { x: number; y: number; scale: number }> = {
  full: { x: cx, y: cy, scale: 1 },
  holy: { x: 196, y: 174, scale: 0.53 },
  corner: { x: 124, y: 108, scale: 0.29 },
}

export function DialPlace({ size, children }: { size: DialSize; children: React.ReactNode }) {
  const { x, y, scale } = PLACE[size]
  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: WIDTH,
          height,
          transformOrigin: '0 0',
          transform: [{ translateX: x - cx * scale }, { translateY: y - cy * scale }, { scale }],
        },
        eased('transform', 620),
      ]}
    >
      {children}
    </View>
  )
}
