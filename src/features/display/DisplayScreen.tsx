import { SemanticColor, Stack } from '@beezyworks/design'
import {
  addDays,
  occasionsBetween,
  specialZmanim,
  startOfWeek,
  yahrzeitsBetween,
  type DisplaySetup,
  isZmanShown,
} from '@beitecha/engine'
import React from 'react'

import { Blackout } from '@/components/Blackout'
import { Centered } from '@/components/Centered'
import { usePageTitle } from '@/components/PageTitle'
import { ScaleToFit } from '@/components/ScaleToFit'
import { ThemeRoot } from '@/components/ThemeRoot'
import { ZmanimShown } from '@/features/luach/zmanimShown'
import { LanguageProvider, makeT } from '@/features/luach/language'
import { useDays } from '@/features/luach/useDays'
import { useShulClock } from '@/features/luach/useShulClock'
import { useShulFeed } from '@/features/luach/useShulFeed'
import type { ShulFeed } from '@/lib/api'
import { Board, CANVAS } from './Board'
import { FrameDisplay } from './frame/FrameDisplay'
import { useOfflineStart } from './offline'
import { driftFor, findSetup, isAsleep } from './setup'
import { useDisplayUpkeep } from './useDisplayUpkeep'

const POLL_MS = 5 * 60_000

/** A display's address: a monitor to point a TV's browser at and leave, or a touch frame. `setup` is the id in `/<slug>/display/<id>`. */
export function DisplayScreen({ slug, setup: setupId }: { slug: string; setup?: string }) {
  const { feed, notFound } = useShulFeed(slug, POLL_MS)
  useOfflineStart(slug)
  usePageTitle(
    feed
      ? `${makeT(feed.schedule.settings.language).text(feed.profile.name)} · Display`
      : undefined,
  )

  if (!feed)
    return notFound ? (
      <Centered title="No such shul" body={`Check the address: /${slug}/display`} />
    ) : (
      <Centered loading />
    )
  const setup = findSetup(feed.schedule.settings.displays, setupId)
  if (!setup)
    return <Centered title="No such display" body={`Check the address: /${slug}/display`} />
  return setup.kind === 'frame' ? (
    <FrameDisplay slug={slug} feed={feed} setup={setup} />
  ) : (
    <Monitor slug={slug} feed={feed} setup={setup} />
  )
}

/** The monitor in the lobby. */
function Monitor({ slug, feed, setup }: { slug: string; feed: ShulFeed; setup: DisplaySetup }) {
  const { settings } = feed.schedule
  const { today, minutes } = useShulClock(settings.location.timeZone, 5_000)
  // From yesterday: when today is Shabbos, yesterday is the erev its minyanim start from.
  const [yesterday, ...days] = useDays(feed.schedule, addDays(today, -1), 9)
  useDisplayUpkeep(slug, today, setup.id)
  const t = makeT(settings.language, settings.timeFormat, settings.names)

  // OLED panels burn in, so they default to the dark theme.
  const mode = setup.theme ?? (setup.screen === 'oled' ? 'dark' : 'light')
  const { width, height } = CANVAS[setup.orientation ?? 'landscape']
  const notices = feed.schedule.notices
    .filter((n) => (n.to ?? n.from) >= today && n.from <= addDays(today, 7))
    .sort((a, b) => a.from.localeCompare(b.from))
  const asleep = !!days[0] && isAsleep(setup.sleep, days[0], minutes)

  return (
    <ThemeRoot brandColor={feed.profile.brandColor} mode={mode}>
      <LanguageProvider language={t.lang} timeFormat={t.customTimeFormat} names={t.names}>
        <ZmanimShown shown={isZmanShown(settings, setup.zmanim)}>
          <Stack fill background={SemanticColor.SurfaceBackground}>
            <ScaleToFit width={width} height={height} shift={driftFor(setup.screen, minutes)}>
              {days[0] && !asleep && (
                <Board
                  name={feed.profile.name}
                  slug={slug}
                  setup={setup}
                  yesterday={yesterday}
                  days={days}
                  minutes={minutes}
                  notices={notices}
                  categories={feed.schedule.settings.noticeCategories}
                  cholim={feed.schedule.cholim ?? []}
                  yahrzeits={yahrzeitsBetween(
                    feed.schedule.yahrzeits,
                    days[0].date,
                    addDays(days[0].date, (feed.schedule.settings.yahrzeits?.days ?? 7) - 1),
                  )}
                  yahrzeitSettings={feed.schedule.settings.yahrzeits}
                  birthdays={occasionsBetween(
                    feed.schedule.birthdays,
                    days[0].date,
                    addDays(days[0].date, (feed.schedule.settings.birthdays?.days ?? 7) - 1),
                  )}
                  birthdaySettings={feed.schedule.settings.birthdays}
                  anniversaries={occasionsBetween(
                    feed.schedule.anniversaries,
                    days[0].date,
                    addDays(days[0].date, (feed.schedule.settings.anniversaries?.days ?? 7) - 1),
                  )}
                  anniversarySettings={feed.schedule.settings.anniversaries}
                  shabbosZmanim={feed.schedule.settings.print?.shabbosZmanim}
                  specialZmanim={specialZmanim(startOfWeek(days[0].date), feed.schedule.settings)}
                />
              )}
            </ScaleToFit>
            {asleep && <Blackout />}
          </Stack>
        </ZmanimShown>
      </LanguageProvider>
    </ThemeRoot>
  )
}
