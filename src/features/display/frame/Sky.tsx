import type { Minutes, ZmanTimes } from '@beitecha/engine'
import React from 'react'
import { View } from 'react-native'
import Svg, { Circle, G, Path } from 'react-native-svg'

import { MOON, SUN, web, WIDTH } from './look'
import { bodyAt, moonPath, onArc, skyAt, starlight } from './solar'

/** x, y (of the sky's height) and size of each star, kept clear of the middle, where the writing is. */
const STARS = [
  [0.05, 0.08, 2.2],
  [0.13, 0.31, 1.5],
  [0.04, 0.5, 1.8],
  [0.19, 0.05, 1.4],
  [0.1, 0.68, 1.3],
  [0.31, 0.03, 1.8],
  [0.47, 0.06, 1.3],
  [0.62, 0.03, 2],
  [0.77, 0.07, 1.4],
  [0.9, 0.04, 2.4],
  [0.95, 0.22, 1.5],
  [0.88, 0.38, 2],
  [0.96, 0.55, 1.4],
  [0.9, 0.71, 1.7],
  [0.2, 0.57, 1.6],
  [0.81, 0.58, 1.3],
] as const

const SUN_R = 27
const MOON_R = 24

/**
 * The sky over the shul as it is now: its color by the day's own zmanim, and the sun on its way from netz at the left
 * horizon to shkia at the right. At night the moon takes the same path, in the shape it has on that Hebrew date.
 */
export function Sky({
  zmanim,
  minutes,
  hebrewDay,
  height,
  apex,
  marks,
}: {
  zmanim: ZmanTimes
  minutes: Minutes
  hebrewDay: number
  /** Where the ground starts. */
  height: number
  /** The top of the sun's path; absent = no path, only the sky. */
  apex?: number
  /** Zmanim to dot along the sun's path. */
  marks: Minutes[]
}) {
  const sky = skyAt(zmanim, minutes)
  const stars = starlight(zmanim, minutes)
  const body = bodyAt(zmanim, minutes)
  const cx = WIDTH / 2
  const rx = WIDTH / 2 - 56
  const ry = apex === undefined ? 0 : height - apex
  const at = onArc(body.along, cx, height, rx, ry)
  const r = body.sun ? SUN_R : MOON_R
  return (
    <View
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0, height },
        web({
          backgroundImage: `linear-gradient(180deg, ${sky.top} 0%, ${sky.mid} 80%, ${sky.low} 100%)`,
        }),
      ]}
    >
      <Svg width={WIDTH} height={height}>
        {stars > 0 &&
          STARS.map(([x, y, size], i) => (
            <Circle
              key={i}
              cx={x * WIDTH}
              cy={y * height}
              r={size}
              fill="#ffffff"
              opacity={stars * (0.45 + (i % 3) * 0.2)}
            />
          ))}
        {apex !== undefined && (
          <>
            <Path
              d={`M${cx - rx} ${height}A${rx} ${ry} 0 0 1 ${cx + rx} ${height}`}
              stroke="#ffffff"
              strokeOpacity={0.28}
              strokeWidth={2}
              fill="none"
            />
            {body.sun &&
              marks.map((m) => {
                const p = onArc(bodyAt(zmanim, m).along, cx, height, rx, ry)
                return (
                  <Circle
                    key={m}
                    cx={p.x}
                    cy={p.y}
                    r={5}
                    fill="#ffffff"
                    opacity={m < minutes ? 0.4 : 0.95}
                  />
                )
              })}
            {body.sun ? (
              <>
                <Circle cx={at.x} cy={at.y} r={r * 1.55} fill={SUN} opacity={0.16} />
                <Circle cx={at.x} cy={at.y} r={r * 1.27} fill={SUN} opacity={0.26} />
                <Circle cx={at.x} cy={at.y} r={r} fill={SUN} />
              </>
            ) : (
              <>
                <Circle cx={at.x} cy={at.y} r={r} fill={sky.mid} />
                <Circle cx={at.x} cy={at.y} r={r} fill={MOON} opacity={0.12} />
                <G transform={`translate(${at.x} ${at.y})`}>
                  <Path d={moonPath(hebrewDay, r)} fill={MOON} />
                </G>
              </>
            )}
          </>
        )}
      </Svg>
    </View>
  )
}
