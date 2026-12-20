import type { DaySchedule, Notice } from '@beitecha/engine'
import { AlertCircle } from 'lucide-react-native'
import React from 'react'
import { View } from 'react-native'

import { useT } from '@/features/luach/language'
import { INK, SIDE } from './look'
import { Words } from './parts'

/** More than this would leave no room for the day. The rest are still under Announcements. */
const MOST = 3

/** What's marked urgent for today, and from shkia for the Hebrew day that has begun too. */
export function urgentNotices(today: DaySchedule, hebrewDay: DaySchedule): Notice[] {
  const all = [...today.notices, ...(hebrewDay === today ? [] : hebrewDay.notices)]
  return all.filter((n, i) => n.urgent && all.findIndex((x) => x.id === n.id) === i).slice(0, MOST)
}

/** "The eruv is down": across the top of every page, weekday and Shabbos, for as long as the notice runs. */
export function Banner({
  notices,
  onHeight,
}: {
  notices: Notice[]
  onHeight: (height: number) => void
}) {
  const t = useT()
  const one = notices.length === 1
  return (
    <View
      role="alert"
      onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height))}
      style={{
        backgroundColor: INK.alert,
        // Over the sun's glow.
        zIndex: 1,
        paddingHorizontal: SIDE - 12,
        paddingVertical: one ? 18 : 14,
        gap: 10,
      }}
    >
      {notices.map((n) => {
        const title = n.title ? t.text(n.title) : ''
        const text = t.text(n.text)
        const head = title || text
        return (
          <View key={n.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 20 }}>
            <AlertCircle size={one ? 52 : 34} color={INK.onAlert} strokeWidth={2.25} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Words
                size={one ? (head.length > 34 ? 34 : 46) : 30}
                bold
                color={INK.onAlert}
                lines={one ? 3 : 1}
              >
                {head}
              </Words>
              {!!title && !!text && (
                <Words size={one ? 27 : 23} color={INK.onAlert} lines={one ? 3 : 1}>
                  {text}
                </Words>
              )}
            </View>
          </View>
        )
      })}
    </View>
  )
}
