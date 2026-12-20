import { QRCode } from '@beezyworks/design'
import {
  addDays,
  gregorianToHebrew,
  noticeCategory,
  nusachNotes,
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
import React, { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { useT } from '@/features/luach/language'
import { occasionList, rememberedHeading, yahrzeitList } from '@/features/luach/remembered'
import { holy } from '../setup'
import { INK, keyStyle, SIDE, web } from './look'
import { byTime, rowStates, TimeRow, useRows, Words, type Row } from './parts'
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
const PAD_TOP = 14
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
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', gap: 10, paddingHorizontal: SIDE - 16, height: STRIP_H - 14 }}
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
            style={({ pressed }) => [
              { flex: 1, alignItems: 'center', justifyContent: 'center' },
              ...keyStyle(on, pressed),
              { borderRadius: 16 },
            ]}
          >
            <Words size={20} color={on ? INK.onGold : INK.soft}>
              {t.weekdayShort(d.weekday)}
            </Words>
            <Words size={30} bold color={on ? INK.onGold : INK.text}>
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
/** "יא טבת תשפז": the Hebrew date without its geresh and gershayim. */
export const hebrewDate = (day: Pick<DaySchedule, 'hebrew'>) =>
  day.hebrew.he.replace(/[\u05f3\u05f4"'’”]/g, '')

/** Which day of Chanukah it is; 0 = the day before. */
export function chanukahDay(date: DateString): number | undefined {
  const { year, month, day } = gregorianToHebrew(date)
  for (const back of Array.from({ length: 9 }, (_, i) => i)) {
    const h = back ? gregorianToHebrew(addDays(date, -back)) : { year, month, day }
    if (h.month === KISLEV && h.day === 24) return back
  }
  return undefined
}
const KISLEV = 9

/**
 * What a day is called here: its holidays, then its parsha. Chanukah goes by its day, since the calendar's "3 Candles"
 * are the coming evening's, and the Hebrew date here has moved on by then.
 */
export function useDayTitles() {
  const t = useT()
  const w = words(t.lang)
  return (day: DaySchedule, jewish = false) => {
    const chanukah = chanukahDay(day.date)
    return [
      ...(chanukah === undefined ? [] : [w.chanukah(chanukah)]),
      ...day.holidays
        .filter((h) => !/^(Chanukah|Chag HaBanot)/.test(h.en))
        .filter((h) => {
          const i = day.holidays.indexOf(h)
          return !jewish || !day.holidayIds?.[i]?.startsWith('civil:')
        })
        .map((h) => w.holiday(t.text(h))),
      t.parsha(day),
    ].filter((x): x is string => !!x)
  }
}

/**
 * What's different in a day's davening, the count of the Omer first. `evening`: the Hebrew date has just begun, so what
 * is only said by day waits for morning.
 */
export function useNotes(schedule: Schedule) {
  const t = useT()
  const w = words(t.lang)
  return (day: DaySchedule, evening = false): string[] => {
    const omer = omerDay(day.date)
    return [
      ...(omer ? [w.omer(omer)] : []),
      ...nusachNotes(day, !!schedule.settings.location.israel)
        .filter((n) => !evening || !n.day)
        .map((n) => t.text(n.text)),
    ]
  }
}

/** Side by side, wrapping to a second line when there are many. */
export function Notes({
  notes,
  size = 25,
  center,
}: {
  notes: string[]
  size?: number
  center?: boolean
}) {
  const s = notes.join('').length > 52 ? size * 0.84 : size
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: center ? 'center' : 'flex-start',
        columnGap: 26,
      }}
    >
      {notes.map((n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: INK.goldDeep }} />
          <Words size={s} color={INK.gold} lines={1}>
            {n}
          </Words>
        </View>
      ))}
    </View>
  )
}

/** Room for the day's name, and for what's different in its davening. */
const headingHeight = (notes: string[]) =>
  notes.length ? (notes.join('').length > 60 ? 176 : 150) : 112

/** The picked day by name, with its Hebrew date across from it and what it is underneath. */
function DayHeading({
  day,
  picked,
  height,
  notes,
}: {
  day: DaySchedule
  picked: number
  height: number
  notes: string[]
}) {
  const t = useT()
  const titles = useDayTitles()
  return (
    <View style={{ height, paddingHorizontal: SIDE, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 20 }}>
        <Words size={38} bold lines={1}>
          {picked === 0 ? t.s.today : picked === 1 ? t.s.tomorrow : t.dayTitle(day)}
        </Words>
        <Words size={34} bold lines={1}>
          {hebrewDate(day)}
        </Words>
      </View>
      <Words size={23} color={INK.soft} lines={1}>
        {[`${t.weekday(day.weekday)}, ${t.date(day.date)}`, ...titles(day)].join(', ')}
      </Words>
      {notes.length > 0 && (
        <View style={{ paddingTop: 8 }}>
          <Notes notes={notes} size={24} />
        </View>
      )}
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
  const notes = useNotes(schedule)(day)
  const heading = headingHeight(notes)
  const h = rowHeight(rows.length, height - PAD_TOP - STRIP_H - heading - 24)
  // Where now is among them: between the last one past and the next.
  const n = states.indexOf('next')
  const now =
    picked > 0
      ? undefined
      : n < 0
        ? rows.length
        : n === 0
          ? 0
          : n -
            1 +
            (minutes - rows[n - 1].minutes!) / Math.max(1, rows[n].minutes! - rows[n - 1].minutes!)
  const y = (i: number) => h * (i + 0.5)
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      <DayStrip days={days} picked={picked} onPick={setPicked} />
      <DayHeading day={day} picked={picked} height={heading} notes={notes} />
      <Scroller key={day.date} label={words(t.lang).luach}>
        {/* The dial's ring, unrolled: the day runs down it, gold as far as now. */}
        <View style={{ position: 'absolute', left: SIDE + 12, top: 0 }}>
          <View style={{ ...RAIL, top: y(0), height: y(rows.length - 1) - y(0) }} />
          {now !== undefined && (
            <View
              style={[
                { ...RAIL, top: y(0), height: Math.min(now, rows.length - 1) * h },
                web({ backgroundImage: 'linear-gradient(180deg, #7a5a34, #f6cf87)' }),
              ]}
            />
          )}
        </View>
        {rows.map((row, i) => {
          const next = states[i] === 'next'
          const past = states[i] === 'past'
          return (
            <View key={row.key} style={{ height: h, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ width: 26, alignItems: 'center' }}>
                <View
                  style={{
                    width: next ? 20 : 14,
                    height: next ? 20 : 14,
                    borderRadius: 10,
                    borderWidth: next ? 4 : 2,
                    borderColor: past ? '#b08a4e' : next ? INK.gold : INK.keyEdge,
                    backgroundColor: past ? '#b08a4e' : INK.base,
                  }}
                />
              </View>
              <View
                style={{
                  flex: 1,
                  height: h,
                  marginLeft: 22,
                  flexDirection: 'row',
                  alignItems: 'center',
                  opacity: past ? 0.5 : 1,
                  borderBottomWidth: i === rows.length - 1 ? 0 : 1,
                  borderBottomColor: INK.line,
                }}
              >
                <Words
                  size={next ? 34 : 29}
                  bold={next}
                  color={next ? INK.gold : undefined}
                  style={{ flex: 1 }}
                >
                  {row.name}
                </Words>
                <Words size={next ? 46 : 36} bold={next} color={next ? INK.gold : undefined}>
                  {row.time}
                </Words>
              </View>
            </View>
          )
        })}
        {now !== undefined && now > 0 && now < rows.length && (
          <View
            style={[
              {
                position: 'absolute',
                left: SIDE + 1,
                top: y(Math.min(now, rows.length - 1)) - 12,
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: '#fff3cf',
              },
              web({ boxShadow: '0 0 22px 8px rgba(255, 200, 110, 0.65)' }),
            ]}
          />
        )}
      </Scroller>
    </View>
  )
}

const RAIL = {
  position: 'absolute' as const,
  left: -1,
  width: 4,
  borderRadius: 2,
  backgroundColor: INK.key,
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

export function TefilaPanel({ schedule, days, minutes, height }: PanelProps) {
  const t = useT()
  const rowsFor = useTefilaRows()
  const [picked, setPicked] = useState(0)
  const day = days[picked] ?? days[0]
  const rows = rowsFor(day)
  const states = rowStates(rows, picked === 0 ? minutes : null)
  const notes = useNotes(schedule)(day)
  const heading = headingHeight(notes)
  const h = Math.max(
    58,
    Math.min(100, (height - PAD_TOP - STRIP_H - heading - 24) / Math.max(rows.length, 1)),
  )
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      <DayStrip days={days} picked={picked} onPick={setPicked} />
      <DayHeading day={day} picked={picked} height={heading} notes={notes} />
      <Scroller key={day.date} label={words(t.lang).tefila}>
        {rows.length === 0 && (
          <Words size={27} color={INK.soft}>
            {words(t.lang).noTefilos}
          </Words>
        )}
        {rows.map((row, i) => (
          <TimeRow
            key={row.key}
            row={row}
            size={h > 80 ? 40 : 33}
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
          <Words size={27} color={INK.soft}>
            {words(t.lang).noShiurim}
          </Words>
        )}
        {week.map(({ day, rows, i }) => (
          <View key={day.date} style={{ marginBottom: 34 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 14 }}>
              <Words size={34} bold>
                {i === 0 ? t.s.today : i === 1 ? t.s.tomorrow : t.dayTitle(day)}
              </Words>
              <Words size={22} color={INK.soft}>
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
  /** A section's name, when this is its heading. */
  heading?: string
  /** A section that needs no name on the page; only a key to jump to it. */
  quiet?: boolean
  /** How much there is to read. */
  chars: number
  node: React.ReactNode
}

/** Where a section without a name begins: the rule alone. */
function Break() {
  return (
    <View
      style={{
        marginTop: 14,
        marginBottom: 24,
        height: 1.5,
        backgroundColor: 'rgba(246, 207, 135, 0.4)',
      }}
    />
  )
}

/** A section's heading: gold, over a rule. */
export function NewsHeading({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={{ paddingTop: 22, paddingBottom: 16 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 16,
          paddingBottom: 8,
          borderBottomWidth: 1.5,
          borderBottomColor: 'rgba(246, 207, 135, 0.4)',
        }}
      >
        <Words size={36} bold color={INK.gold}>
          {title}
        </Words>
        {!!aside && (
          <Words size={23} color={INK.soft}>
            {aside}
          </Words>
        )}
      </View>
    </View>
  )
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
  const url = notice.links?.[0]?.url ?? notice.link
  const what = notice.links?.[0]?.title
  const title = notice.title ? t.text(notice.title) : ''
  const said = title.trim().toLowerCase() === under.toLowerCase()
  return (
    <View style={{ flexDirection: 'row', gap: 24 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {!!title && !said && (
          <Words size={30} bold>
            {title}
          </Words>
        )}
        {!!t.text(notice.text) && (
          <Words size={said ? 29 : 26} color={said ? INK.text : INK.soft}>
            {t.text(notice.text)}
          </Words>
        )}
      </View>
      {codes && !!url && (
        <View style={{ width: 132, alignItems: 'center', gap: 4 }}>
          <Code url={url} size={132} />
          {!!what && (
            <Words size={18} color={INK.soft} style={{ textAlign: 'center' }}>
              {t.text(what)}
            </Words>
          )}
        </View>
      )}
    </View>
  )
}

/** Who sponsored and their dedication. One with no "Sponsored by" has only the line it was `written` as. */
export function sponsorLines(
  t: ReturnType<typeof useT>,
  n: Notice,
): { name: string; why?: string; written?: string } {
  if (!n.sponsoredBy) return { name: '', written: t.text(n.text) }
  return { name: t.text(n.sponsoredBy), why: n.inHonorOf ? t.text(n.inHonorOf) : undefined }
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
  const w = words(t.lang)
  const { settings } = schedule
  const [today] = days
  const notices = show('notices') ? today.notices : []
  // The coming days' too: who is giving this Shabbos's kiddush is news all week. On a holy day, only as far as it lasts.
  const ahead = holy(today)
    ? days.slice(
        0,
        Math.max(
          1,
          days.findIndex((d) => !holy(d)),
        ),
      )
    : days.slice(0, 7)
  const given = new Map<string, { day: DaySchedule; name: string; at: number; list: Notice[] }>()
  if (show('notices'))
    for (const [i, day] of ahead.entries())
      for (const n of day.notices) {
        if (n.kind !== 'sponsor' || !n.eventId) continue
        const at = day.events.findIndex((e) => e.eventId === n.eventId)
        const event =
          at >= 0 ? day.events[at].name : schedule.events.find((e) => e.id === n.eventId)?.name
        if (!event) continue
        const g = given.get(n.eventId) ?? { day, name: t.text(event), at: i * 100 + at, list: [] }
        if (!g.list.some((x) => x.id === n.id)) g.list.push(n)
        given.set(n.eventId, g)
      }
  const events = [...given.values()].sort((a, b) => a.at - b.at)
  const said = new Set(events.flatMap((g) => g.list.map((n) => n.id)))
  const loose = notices.filter((n) => n.kind === 'sponsor' && !said.has(n.id))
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
  const section = (
    title: string,
    items: NewsBlock[],
    aside?: string,
    quiet?: boolean,
  ): NewsBlock[] =>
    items.length
      ? [
          {
            key: `heading:${title}`,
            heading: title,
            chars: 0,
            quiet,
            node: quiet ? <Break /> : <NewsHeading title={title} aside={aside} />,
          },
          ...items,
        ]
      : []
  const entry = (key: string, name: string, under?: string): NewsBlock => ({
    key,
    chars: name.length + (under?.length ?? 0),
    node: (
      <View style={{ paddingBottom: 20 }}>
        {!!name && (
          <Words size={32} bold>
            {name}
          </Words>
        )}
        {!!under && (
          <Words size={26} color={INK.soft}>
            {under}
          </Words>
        )}
      </View>
    ),
  })
  const items = (title: string, list: Notice[], quiet?: boolean) =>
    section(
      title,
      list.map((n) => ({
        key: n.id,
        chars: t.text(n.text).length + (n.title ? t.text(n.title).length : 0),
        node: (
          <View style={{ paddingBottom: 24 }}>
            <NoticeItem notice={n} under={title} codes={codes} />
          </View>
        ),
      })),
      undefined,
      quiet,
    )
  const sponsorList = (title: string, list: Notice[], aside?: string) =>
    section(
      title,
      list.map((n) => {
        const { name, why, written } = sponsorLines(t, n)
        return written === undefined ? entry(n.id, name, why) : entry(n.id, '', written)
      }),
      aside,
    )
  const pairs = cholim.filter((_, i) => i % 2 === 0).map((c, i) => [c, cholim[i * 2 + 1]] as const)
  return [
    ...events.flatMap((g) =>
      sponsorList(
        w.sponsorOf(g.name, g.list.length > 1),
        g.list,
        g.day.date === today.date ? undefined : t.dayTitle(g.day),
      ),
    ),
    ...sponsorList(
      w.announcementSponsors,
      loose.filter((n) => n.sponsors === 'notices'),
    ),
    ...sponsorList(
      t.s.sponsorships,
      loose.filter((n) => n.sponsors !== 'notices'),
    ),
    ...items(t.noticeKind('simcha'), of('simcha')),
    ...items(t.noticeKind('condolence'), of('condolence')),
    ...items(t.s.announcements, unfiled, true),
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
        chars: 30,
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
  const blocks = useNews(schedule, days, show, true)
  const scroller = useRef<ScrollView>(null)
  const tops = useRef<Record<string, number>>({})
  const [at, setAt] = useState<string>()
  const headings = blocks.filter((b) => b.heading)
  const here = at ?? headings[0]?.key
  // The row of keys follows along, so the gold one is always in sight.
  const keys = useRef<ScrollView>(null)
  const lefts = useRef<Record<string, number>>({})
  useEffect(() => {
    if (at)
      keys.current?.scrollTo({ x: Math.max(0, (lefts.current[at] ?? 0) - 120), animated: true })
  }, [at])
  return (
    <View style={{ flex: 1, paddingTop: PAD_TOP }}>
      {headings.length > 1 && (
        <View style={{ height: 84 }}>
          <ScrollView
            ref={keys}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingHorizontal: SIDE - 16, paddingBottom: 16 }}
          >
            {headings.map((b) => (
              <Pressable
                key={b.key}
                accessibilityRole="button"
                accessibilityLabel={b.heading}
                onLayout={(e) => (lefts.current[b.key] = e.nativeEvent.layout.x)}
                onPress={() => {
                  setAt(b.key)
                  scroller.current?.scrollTo({ y: tops.current[b.key] ?? 0, animated: true })
                }}
                style={({ pressed }) => [
                  { height: 62, justifyContent: 'center', paddingHorizontal: 22 },
                  ...keyStyle(b.key === here, pressed),
                  { borderRadius: 16 },
                ]}
              >
                <Words size={23} bold color={b.key === here ? INK.onGold : INK.text}>
                  {b.heading}
                </Words>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      <ScrollView
        ref={scroller}
        accessibilityLabel={words(t.lang).news}
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y + 40
          const top = headings.filter((b) => (tops.current[b.key] ?? Infinity) <= y).pop()
          if (top && top.key !== here) setAt(top.key)
        }}
        contentContainerStyle={{ paddingHorizontal: SIDE, paddingBottom: 60 }}
      >
        {blocks.length === 0 && (
          <Words size={30} color={INK.soft} style={{ paddingTop: 22 }}>
            {words(t.lang).noNews}
          </Words>
        )}
        {blocks.map((b, i) => (
          <View
            key={b.key}
            onLayout={b.heading ? (e) => (tops.current[b.key] = e.nativeEvent.layout.y) : undefined}
          >
            {b.quiet && i === 0 ? <View style={{ height: 24 }} /> : b.node}
          </View>
        ))}
      </ScrollView>
      {links.length > 0 && (
        <View
          style={{
            flexDirection: 'row',
            gap: 28,
            paddingHorizontal: SIDE,
            paddingVertical: 22,
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            borderTopWidth: 1.5,
            borderTopColor: 'rgba(246, 207, 135, 0.4)',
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
                bold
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
