import { Stack } from '@beezyworks/design'
import {
  addDays,
  Calendar,
  todayIn,
  type DisplaySetup,
  type Minutes,
  type Schedule,
  isZmanShown,
} from '@beitecha/engine'
import React, { useMemo, useState } from 'react'
import { View } from 'react-native'

import { Segments } from '@/components/Segments'
import { Frame } from '@/features/display/frame/Frame'
import { WIDTH } from '@/features/display/frame/look'
import { erev, holy } from '@/features/display/setup'
import { LanguageProvider, makeT } from '@/features/luach/language'
import { ZmanimShown } from '@/features/luach/zmanimShown'

const HEIGHT = 1280
const SCALE = 0.42
const NOON = 12 * 60

type When = 'weekday' | 'erev' | 'night' | 'shabbos'

/** The frame as it will look, from the settings on the page, saved or not. The tabs work. */
export function FramePreview({ schedule, setup }: { schedule: Schedule; setup: DisplaySetup }) {
  const [when, setWhen] = useState<When>('weekday')
  const today = todayIn(schedule.settings.location.timeZone)
  const { days, minutes } = useMemo(() => {
    const calendar = new Calendar(schedule)
    const ahead = calendar.range(today, 12, { allZmanim: true })
    const holyAt = Math.max(
      1,
      ahead.findIndex((d, i) => i > 0 && holy(d) && !holy(ahead[i - 1])),
    )
    const plain = ahead.findIndex((d) => !holy(d) && !erev(d))
    const eve = ahead[holyAt - 1]
    const at: Record<When, [number, Minutes]> = {
      weekday: [Math.max(plain, 0), NOON + 90],
      erev: [holyAt - 1, NOON],
      night: [holyAt - 1, (eve.zmanim.sunset ?? 18 * 60) + 5],
      shabbos: [holyAt, 10 * 60],
    }
    const [i, m] = at[when]
    return { days: calendar.range(addDays(today, i - 1), 10, { allZmanim: true }), minutes: m }
  }, [schedule, today, when])
  const { settings } = schedule
  const t = makeT(settings.language, settings.timeFormat, settings.names)
  return (
    <Stack gap="sm">
      <Segments<When>
        options={[
          { key: 'weekday', label: 'Weekday' },
          { key: 'erev', label: 'Erev' },
          { key: 'night', label: 'Leil Shabbos' },
          { key: 'shabbos', label: 'Shabbos' },
        ]}
        value={when}
        onChange={setWhen}
        accessibilityLabel="Preview"
      />
      <View
        style={{
          width: WIDTH * SCALE,
          height: HEIGHT * SCALE,
          borderRadius: 14,
          overflow: 'hidden',
          alignSelf: 'center',
        }}
      >
        <View
          style={{
            width: WIDTH,
            height: HEIGHT,
            transformOrigin: 'top left',
            transform: [{ scale: SCALE }],
          }}
        >
          <LanguageProvider language={t.lang} timeFormat={t.customTimeFormat} names={t.names}>
            <ZmanimShown shown={isZmanShown(settings, setup.zmanim)}>
              <Frame
                key={when}
                schedule={schedule}
                setup={setup}
                days={days}
                minutes={minutes}
                height={HEIGHT}
              />
            </ZmanimShown>
          </LanguageProvider>
        </View>
      </View>
    </Stack>
  )
}
