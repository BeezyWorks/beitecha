import { QRCode } from '@beezyworks/design'
import {
  addDays,
  gregorianToHebrew,
  noticeCategory,
  occasionsBetween,
  specialZmanim,
  startOfWeek,
  yahrzeitsBetween,
  zmanimList,
  type DateString,
  type DaySchedule,
  type Minutes,
  type Notice,
  type NoticeLink,
  type Schedule,
} from '@beitecha/engine'
import React, { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { useT } from '@/features/luach/language'
import { occasionList, rememberedHeading, yahrzeitList } from '@/features/luach/remembered'
import { hasSponsor, sponsorGroups } from '@/features/luach/sponsorGroups'
import { SIDE } from './look'
import { byTime, rowStates, TimeRow, useGround, useRows, Words, type Row } from './parts'
import { words } from './words'

export interface PanelProps {
  schedule: Schedule
  /** Today and the days after. */
  days: DaySchedule[]
  minutes: Minutes
  /** The room between the top of the ground and the tabs. */
  height: number
}

const STRIP_H = 104
const PAD_TOP = 30
/** A list's rows fill the panel within these heights, and scroll when there are too many. */
const ROW_MIN = 50
const ROW_MAX = 74

const rowHeight = (count: number, room: number) =>
  Math.max(ROW_MIN, Math.min(ROW_MAX, Math.floor(room / Math.max(count, 1))))

function Scroller({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <ScrollView
      accessibilityLabel={label}
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: SIDE, paddingBottom: 36 }}
    >
      {children}
    </ScrollView>
  )
}

/** The week to pick a day from, starting today. */
function DayStrip({
  days,
  picked,
  onPick,
}: {
  days: DaySchedule[]
  picked: number
  onPick: (i: number) => void
}) {
  const t = useT()
  const ground = useGround()
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', gap: 8, paddingHorizontal: SIDE - 8, height: STRIP_H - 14 }}
    >
      {days.slice(0, 7).map((d, i) => {
        const on = i === picked
        return (
          <Pressable
            key={d.date}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={`${t.weekday(d.weekday)}, ${t.date(d.date)}`}
            onPress={() => onPick(i)}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 18,
              backgroundColor: on ? ground.ink : pressed ? ground.line : undefined,
            })}
          >
            <Words size={21} color={on ? ground.background : ground.soft}>
              {t.weekdayShort(d.weekday)}
            </Words>
            <Words size={30} serif color={on ? ground.background : ground.ink}>
              {Number(d.date.slice(8))}
            </Words>
          </Pressable>
        )
      })}
    </View>
  )
}

/** The day of the Omer counted on the night that begins this date. */
export function omerDay(date: DateString): number | undefined {
  const { day, month } = gregorianToHebrew(date)
  const n = month === 1 ? day - 15 : month === 2 ? day + 15 : month === 3 ? day + 44 : 0
  return n >= 1 && n <= 49 ? n : undefined
}

/** What a day is: its holidays, the week's parsha, the Omer. `jewish` leaves out the civil holidays. */
export function useDayTitles() {
  const t = useT()
  return (day: DaySchedule, jewish = false) => {
    const omer = omerDay(day.date)
    return [
      ...day.holidays
        .filter((_, i) => !jewish || !day.holidayIds?.[i]?.startsWith('civil:'))
        .map(t.text),
      t.parsha(day),
      omer ? words(t.lang).omer(omer) : undefined,
    ].filter((x): x is string => !!x)
  }
}

/** The picked day by name, with its Hebrew date across from it and what it is underneath. */
function DayHeading({ day, picked, height }: { day: DaySchedule; picked: number; height: number }) {
  const t = useT()
  const ground = useGround()
  const titles = useDayTitles()
  return (
    <View style={{ height, paddingHorizontal: SIDE, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 20 }}>
        <Words size={38} serif lines={1}>
          {picked === 0 ? t.s.today : picked === 1 ? t.s.tomorrow : t.dayTitle(day)}
        </Words>
        <Words size={34} serif lines={1}>
          {day.hebrew.he}
        </Words>
      </View>
      <Words size={23} color={ground.soft} lines={1}>
        {[`${t.weekday(day.weekday)}, ${t.date(day.date)}`, ...titles(day)].join(', ')}
      </Words>
    </View>
  )
}

export function LuachPanel({ schedule, days, minutes, height }: PanelProps) {
  const t = useT()
  const rowsOf = useRows()
  const [picked, setPicked] = useState(0)
  const day = days[picked] ?? days[0]
  const listed: Row[] = zmanimList(day).map((z) => rowsOf.zman(z.id, z.minutes, z.name))
  const special = specialZmanim(startOfWeek(day.date), schedule.settings)
    .flatMap((g) => g.rows)
    .filter((r) => r.date === day.date)
    .map((r) => rowsOf.zman(`special:${r.id}`, r.minutes, r.name))
  const rows = [
    ...listed,
    ...special.filter((s) => !listed.some((l) => l.name === s.name && l.minutes === s.minutes)),
  ]
    .sort(byTime)
    .map((r) => ({ ...r, zman: false }))
  const states = rowStates(rows, picked === 0 ? minutes : null)
  const heading = 112
  const h = rowHeight(rows.length, height - PAD_TOP - STRIP_H - heading - 24)
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      <DayStrip days={days} picked={picked} onPick={setPicked} />
      <DayHeading day={day} picked={picked} height={heading} />
      <Scroller key={day.date} label={words(t.lang).luach}>
        {rows.map((row, i) => (
          <TimeRow
            key={row.key}
            row={row}
            size={27}
            height={h}
            state={states[i]}
            last={i === rows.length - 1 || states[i + 1] === 'next'}
          />
        ))}
      </Scroller>
    </View>
  )
}

/** A day's minyanim and programs (not its shiurim), with candle lighting and Havdalah at their place. */
export function useTefilaRows() {
  const rowsOf = useRows()
  return (day: DaySchedule): Row[] => {
    const rows = day.events.filter((e) => e.kind !== 'shiur').map(rowsOf.event)
    const { candleLighting, havdalah } = day.zmanim
    const eve = day.tags.includes('erevShabbos') || day.tags.includes('erevYomTov')
    const night = day.tags.includes('motzeiShabbos') || day.tags.includes('motzeiYomTov')
    if (eve && candleLighting !== undefined)
      rows.push(rowsOf.zman('candleLighting', candleLighting))
    if (night && havdalah !== undefined) rows.push(rowsOf.zman('havdalah', havdalah))
    return rows.sort(byTime)
  }
}

export function TefilaPanel({ days, minutes, height }: PanelProps) {
  const t = useT()
  const ground = useGround()
  const rowsFor = useTefilaRows()
  const [picked, setPicked] = useState(0)
  const day = days[picked] ?? days[0]
  const rows = rowsFor(day)
  const states = rowStates(rows, picked === 0 ? minutes : null)
  const heading = 112
  const h = Math.min(92, rowHeight(rows.length, height - PAD_TOP - STRIP_H - heading - 24) + 14)
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      <DayStrip days={days} picked={picked} onPick={setPicked} />
      <DayHeading day={day} picked={picked} height={heading} />
      <Scroller key={day.date} label={words(t.lang).tefila}>
        {rows.length === 0 && (
          <Words size={27} color={ground.soft}>
            {words(t.lang).noTefilos}
          </Words>
        )}
        {rows.map((row, i) => (
          <TimeRow
            key={row.key}
            row={row}
            size={33}
            height={h}
            state={states[i]}
            last={i === rows.length - 1 || states[i + 1] === 'next'}
          />
        ))}
      </Scroller>
    </View>
  )
}

export function ShiurimPanel({ days, minutes }: PanelProps) {
  const t = useT()
  const ground = useGround()
  const rowsOf = useRows()
  const week = days.slice(0, 7).flatMap((day, i) => {
    const rows = day.events
      .filter((e) => e.kind === 'shiur')
      .filter((e) => i > 0 || e.minutes === null || e.minutes >= minutes - 30)
      .map(rowsOf.event)
      .sort(byTime)
    return rows.length ? [{ day, rows, i }] : []
  })
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      <Scroller label={words(t.lang).shiurim}>
        {week.length === 0 && (
          <Words size={27} color={ground.soft}>
            {words(t.lang).noShiurim}
          </Words>
        )}
        {week.map(({ day, rows, i }) => (
          <View key={day.date} style={{ marginBottom: 34 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 14 }}>
              <Words size={34} serif>
                {i === 0 ? t.s.today : i === 1 ? t.s.tomorrow : t.dayTitle(day)}
              </Words>
              <Words size={22} color={ground.soft}>
                {t.dateShort(day.date)}
              </Words>
            </View>
            {rows.map((row, n) => (
              <TimeRow key={row.key} row={row} size={29} height={72} last={n === rows.length - 1} />
            ))}
          </View>
        ))}
      </Scroller>
    </View>
  )
}

/** One thing on the announcements: a heading, or an item under it. The Shabbos pages break between these. */
export interface NewsBlock {
  key: string
  heading?: boolean
  node: React.ReactNode
}

function Code({ url, size }: { url: string; size: number }) {
  return (
    <View style={{ borderRadius: 14, overflow: 'hidden' }}>
      <QRCode value={url} size={size} quietZone={2} logo={false} />
    </View>
  )
}

/** `under`: the heading it's listed below; a notice titled the same ("Mazal Tov") doesn't say it twice. */
function NoticeItem({ notice, under, codes }: { notice: Notice; under: string; codes: boolean }) {
  const t = useT()
  const ground = useGround()
  const url = notice.links?.[0]?.url ?? notice.link
  const what = notice.links?.[0]?.title
  const title = notice.title ? t.text(notice.title) : ''
  const said = title.trim().toLowerCase() === under.toLowerCase()
  return (
    <View style={{ flexDirection: 'row', gap: 24 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {!!title && !said && <Words size={28}>{title}</Words>}
        {!!t.text(notice.text) && (
          <Words size={said ? 26 : 23} color={said ? ground.ink : ground.soft}>
            {t.text(notice.text)}
          </Words>
        )}
      </View>
      {codes && !!url && (
        <View style={{ width: 132, alignItems: 'center', gap: 4 }}>
          <Code url={url} size={132} />
          {!!what && (
            <Words size={18} color={ground.soft} style={{ textAlign: 'center' }}>
              {t.text(what)}
            </Words>
          )}
        </View>
      )}
    </View>
  )
}

/** A sponsor's name over what it's for, or the sponsorship as it was written. */
export function useSponsorLines() {
  const t = useT()
  return (n: Notice) =>
    hasSponsor(n)
      ? { name: t.text(n.sponsoredBy!), why: n.inHonorOf ? t.text(n.inHonorOf) : t.text(n.text) }
      : { name: t.text(n.text), why: undefined }
}

export type ShowBlock = (
  block: 'notices' | 'yahrzeits' | 'birthdays' | 'anniversaries' | 'cholim',
) => boolean

/** Everything announced on `today`, in order. `codes` = with the notices' QR codes. */
export function useNews(
  schedule: Schedule,
  days: DaySchedule[],
  show: ShowBlock,
  codes: boolean,
): NewsBlock[] {
  const t = useT()
  const ground = useGround()
  const sponsorLines = useSponsorLines()
  const { settings } = schedule
  const [today] = days
  const notices = show('notices') ? today.notices : []
  const sponsors = notices.filter((n) => n.kind === 'sponsor')
  const groups = sponsorGroups(t, sponsors, days)
  const loose = sponsors.filter((n) => !hasSponsor(n))
  const of = (kind: Notice['kind']) => notices.filter((n) => n.kind === kind)
  const plain = notices.filter((n) => n.kind === 'announcement' || n.kind === 'reminder')
  const filed = (settings.noticeCategories ?? [])
    .map((c) => ({ c, items: plain.filter((n) => noticeCategory(settings, n)?.id === c.id) }))
    .filter((x) => x.items.length)
  const unfiled = plain.filter((n) => !noticeCategory(settings, n))
  const until = (n = 7) => addDays(today.date, n - 1)
  const lists = [
    ...(show('yahrzeits')
      ? [
          yahrzeitList(
            yahrzeitsBetween(schedule.yahrzeits, today.date, until(settings.yahrzeits?.days)),
            settings.yahrzeits,
          ),
        ]
      : []),
    ...(show('birthdays')
      ? [
          occasionList(
            'birthday',
            occasionsBetween(schedule.birthdays, today.date, until(settings.birthdays?.days)),
            settings.birthdays,
          ),
        ]
      : []),
    ...(show('anniversaries')
      ? [
          occasionList(
            'anniversary',
            occasionsBetween(
              schedule.anniversaries,
              today.date,
              until(settings.anniversaries?.days),
            ),
            settings.anniversaries,
          ),
        ]
      : []),
  ].filter((l) => l.items.length)
  const cholim = show('cholim') ? (schedule.cholim ?? []) : []
  const section = (title: string, items: NewsBlock[]): NewsBlock[] =>
    items.length
      ? [
          {
            key: `heading:${title}`,
            heading: true,
            node: (
              <Words size={34} serif style={{ paddingTop: 22, paddingBottom: 12 }}>
                {title}
              </Words>
            ),
          },
          ...items,
        ]
      : []
  const entry = (key: string, name: string, under?: string): NewsBlock => ({
    key,
    node: (
      <View style={{ paddingBottom: 18 }}>
        <Words size={26}>{name}</Words>
        {!!under && (
          <Words size={22} color={ground.soft}>
            {under}
          </Words>
        )}
      </View>
    ),
  })
  const items = (title: string, list: Notice[]) =>
    section(
      title,
      list.map((n) => ({
        key: n.id,
        node: (
          <View style={{ paddingBottom: 20 }}>
            <NoticeItem notice={n} under={title} codes={codes} />
          </View>
        ),
      })),
    )
  const sponsorList = (title: string, list: Notice[]) =>
    section(
      title,
      list.map((n) => {
        const { name, why } = sponsorLines(n)
        return entry(n.id, name, why)
      }),
    )
  const pairs = cholim.filter((_, i) => i % 2 === 0).map((c, i) => [c, cholim[i * 2 + 1]] as const)
  return [
    ...groups.flatMap((g) => sponsorList(g.title, g.sponsors)),
    ...sponsorList(t.s.sponsorships, loose),
    ...items(t.noticeKind('simcha'), of('simcha')),
    ...items(t.noticeKind('condolence'), of('condolence')),
    ...items(t.s.announcements, unfiled),
    ...filed.flatMap(({ c, items: list }) => items(t.text(c.name), list)),
    ...lists.flatMap((l) => {
      const heading = rememberedHeading(t, l)
      return section(
        t.nameRtl && heading.he ? heading.he : heading.en,
        l.items.map((e) => entry(e.key, t.yahrzeitNames(e.person, l.names).join(', '), e.when(t))),
      )
    }),
    ...section(
      t.s.refuahShleimah,
      pairs.map(([a, b]) => ({
        key: a.id,
        node: (
          <View style={{ flexDirection: 'row', gap: 16, paddingBottom: 10 }}>
            <Words size={24} style={{ flex: 1 }}>
              {t.choleh(a)}
            </Words>
            <Words size={24} style={{ flex: 1 }}>
              {b ? t.choleh(b) : ''}
            </Words>
          </View>
        ),
      })),
    ),
  ]
}

export function NewsPanel({
  schedule,
  days,
  links,
  show,
}: PanelProps & { links: NoticeLink[]; show: ShowBlock }) {
  const t = useT()
  const ground = useGround()
  const blocks = useNews(schedule, days, show, true)
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP - 22 }}>
      <Scroller label={words(t.lang).news}>
        {blocks.length === 0 && (
          <Words size={27} color={ground.soft} style={{ paddingTop: 22 }}>
            {words(t.lang).noNews}
          </Words>
        )}
        {blocks.map((b) => (
          <React.Fragment key={b.key}>{b.node}</React.Fragment>
        ))}
      </Scroller>
      {links.length > 0 && (
        <View
          style={{
            flexDirection: 'row',
            gap: 28,
            paddingHorizontal: SIDE,
            paddingVertical: 22,
            backgroundColor: ground.raised,
            borderTopWidth: 1,
            borderTopColor: ground.line,
          }}
        >
          {links.slice(0, 3).map((l) => (
            <View
              key={l.url}
              style={{
                flex: 1,
                minWidth: 0,
                flexDirection: links.length > 2 ? 'column' : 'row',
                alignItems: 'center',
                gap: links.length > 2 ? 8 : 20,
              }}
            >
              <Code url={l.url} size={150} />
              <Words
                size={links.length > 1 ? 25 : 34}
                serif
                lines={3}
                style={links.length > 2 ? { textAlign: 'center' } : { flex: 1 }}
              >
                {t.text(l.title)}
              </Words>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
