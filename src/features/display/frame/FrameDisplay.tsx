import { addDays, type DisplaySetup, isZmanShown } from '@beitecha/engine'
import React, { useEffect, useRef, useState } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import { Blackout } from '@/components/Blackout'
import { ScaleToFit } from '@/components/ScaleToFit'
import { ThemeRoot } from '@/components/ThemeRoot'
import { LanguageProvider, makeT } from '@/features/luach/language'
import { ZmanimShown } from '@/features/luach/zmanimShown'
import { useDays } from '@/features/luach/useDays'
import type { ShulFeed } from '@/lib/api'
import { driftFor, FRAME_SLEEP_AFTER, isAsleep } from '../setup'
import { useDisplayUpkeep } from '../useDisplayUpkeep'
import { Frame } from './Frame'
import { isHeld, isLocked } from './lock'
import { INK, WIDTH } from './look'
import { Words } from './parts'
import { useTrueClock } from './useTrueClock'
import { words } from './words'

/** A touch wakes a sleeping frame for this long. */
const WAKE_MS = 2 * 60_000

/** The canvas takes the screen's own shape, within what the layout can fill. */
export const frameHeight = (width: number, height: number) =>
  Math.round(Math.max(1200, Math.min(1460, (WIDTH * height) / width)))

/** `/<slug>/display/<id>` of a touch frame. */
export function FrameDisplay({
  slug,
  feed: latest,
  setup: latestSetup,
}: {
  slug: string
  feed: ShulFeed
  setup: DisplaySetup
}) {
  const window = useWindowDimensions()
  const { today, minutes, known } = useTrueClock(latest.schedule.settings.location.timeZone)
  // Nothing changes by anyone's hand on Shabbos or Yom Tov: what was published before it stays until it's over.
  const held = useRef({ feed: latest, setup: latestSetup })
  const heldDays = useDays(held.current.feed.schedule, addDays(today, -1), 10)
  const locked = known && isLocked(heldDays, minutes)
  // Until shkia, though: the eruv may only be checked on Friday afternoon.
  const heldFast = known && isHeld(heldDays, minutes)
  if (!heldFast) held.current = { feed: latest, setup: latestSetup }
  const { feed, setup } = held.current
  const days = useDays(feed.schedule, addDays(today, -1), 10)
  useDisplayUpkeep(slug, today, latestSetup.id, locked || !known)

  const [awake, setAwake] = useState(false)
  useEffect(() => {
    if (!awake) return
    const timer = setTimeout(() => setAwake(false), WAKE_MS)
    return () => clearTimeout(timer)
  }, [awake])
  const sleeping = isAsleep(setup.sleep, days[1], minutes, {
    after: FRAME_SLEEP_AFTER,
    yesterday: days[0],
  })
  const asleep = known && sleeping && (locked || !awake)

  const { settings } = feed.schedule
  const t = makeT(settings.language, settings.timeFormat, settings.names)
  const height = frameHeight(window.width, window.height)
  return (
    <ThemeRoot brandColor={feed.profile.brandColor} mode="light">
      <LanguageProvider language={t.lang} timeFormat={t.customTimeFormat} names={t.names}>
        <ZmanimShown shown={isZmanShown(settings, setup.zmanim)}>
          <View style={{ flex: 1, backgroundColor: INK.deep }}>
            {known ? (
              !asleep && (
                <ScaleToFit
                  width={WIDTH}
                  height={height}
                  // An LCD doesn't burn in, and a nudge would bare the edge of a picture that fills the screen.
                  shift={setup.screen === 'oled' ? driftFor('oled', minutes) : undefined}
                >
                  <Frame
                    schedule={feed.schedule}
                    setup={setup}
                    days={days}
                    minutes={minutes}
                    height={height}
                  />
                </ScaleToFit>
              )
            ) : (
              <NoClock language={t.lang} />
            )}
            {asleep && (
              <Pressable
                accessibilityLabel="Wake the screen"
                disabled={locked}
                onPress={() => setAwake(true)}
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              >
                <Blackout />
              </Pressable>
            )}
          </View>
        </ZmanimShown>
      </LanguageProvider>
    </ThemeRoot>
  )
}

/** Better no times than wrong ones. */
function NoClock({ language }: { language: 'en' | 'he' }) {
  const w = words(language)
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, gap: 12 }}>
      <Words size={44} bold style={{ textAlign: 'center' }}>
        {w.noClock}
      </Words>
      <Words size={26} color={INK.soft} style={{ textAlign: 'center' }}>
        {w.noClockWhy}
      </Words>
    </View>
  )
}
