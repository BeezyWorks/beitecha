import type { DateString, DaySchedule, Minutes, Schedule } from '@beitecha/engine'
import React, { useEffect, useState } from 'react'
import { View } from 'react-native'

import { useT } from '@/features/luach/language'
import { shabbosGroups } from '@/features/luach/shabbosGroups'
import { holy } from '../setup'
import { holyDay } from './lock'
import { eased, INK, PINNED_H, SIDE, web } from './look'
import { NewsHeading, useNews, type NewsBlock, type ShowBlock } from './panels'
import { rowStates, TimeRow, useRows, Words, type Row } from './parts'
import { evenPages, newsPages, pageAt } from './turns'
import { words } from './words'

const PAD = 20
const DOTS_H = 44
/** Rows smaller than this can't be read across a room: the schedule takes another page instead. */
const MIN_ROW = 44
const MAX_ROW = 74
/** A heading takes a little more than a row. */
const HEADING = 1.15
const SCHEDULE_MS = 16_000
/** A page of announcements stays long enough to read slowly. */
const NEWS_MS = 11_000
const CHAR_MS = 38
/** Kept free for a section's heading, said again when it runs on to another page. */
const CONTINUED_H = 100
/** One item taller than the page rolls up after this long, at this pace. */
const ROLL_AFTER_MS = 9000
const ROLL_MS_PER_PX = 45
const FADE_MS = 450

interface Group {
  key: string
  date: DateString
  title: string
  rows: Row[]
}

/**
 * Shabbos and Yom Tov, turning by itself: the day's one schedule (minyanim, shiurim and kiddush together, in time
 * order, on as many pages as it needs), then a page of announcements, then the schedule again, so it's never long in
 * coming. `pinned` stays above the announcements; the schedule has those times in it.
 */
export function HolyPages({
  days,
  schedule,
  minutes,
  height,
  show,
  pinned,
}: {
  /** Yesterday, today and the days after. */
  days: DaySchedule[]
  schedule: Schedule
  minutes: Minutes
  height: number
  show: ShowBlock
  /** `PINNED_H` high. */
  pinned: React.ReactNode
}) {
  const t = useT()
  const now = days[1].date
  const groups = useGroups(days, minutes)
  const blocks = useNews(schedule, days.slice(1), show, false)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const measured = blocks.every((b) => heights[b.key] !== undefined)
  const newsRoom = height - PINNED_H - PAD - DOTS_H
  const news = measured
    ? newsPages(
        blocks.map((b, i) => ({
          height: heights[b.key],
          heading: !!b.heading,
          again: sectionOf(blocks, i)?.quiet ? 0 : CONTINUED_H,
        })),
        newsRoom,
      )
    : []

  // The rows share the room. A list too long for that at a readable size goes on to another page, and another.
  const room = height - PAD - DOTS_H
  const lines = groups.flatMap((g) => [
    { group: g, row: undefined as Row | undefined },
    ...g.rows.map((row) => ({ group: g, row: row as Row | undefined })),
  ])
  const schedulePages = evenPages(
    lines.map((l) => ({
      height: l.row ? MIN_ROW : MIN_ROW * HEADING,
      heading: !l.row,
      again: MIN_ROW * HEADING,
    })),
    room,
  ).map((page) => {
    const parts: (Group & { continued: boolean })[] = []
    for (const i of page) {
      const { group, row } = lines[i]
      if (parts[parts.length - 1]?.key !== group.key)
        parts.push({ ...group, rows: [], continued: !!row })
      if (row) parts[parts.length - 1].rows.push(row)
    }
    return parts
  })

  const [step, setStep] = useState(0)
  const [shown, setShown] = useState(true)
  const turn = pageAt(step, schedulePages.length, news.length)
  const turning = schedulePages.length + news.length > 1
  const onPage = turn.news ? (news[turn.page] ?? []) : []
  const first = onPage.length ? blocks[onPage[0]] : undefined
  // The section a page carries on from the one before.
  const section = first && !first.heading ? sectionOf(blocks, onPage[0]) : undefined
  const from = section?.quiet ? undefined : section
  const tall =
    onPage.reduce((sum, i) => sum + heights[blocks[i].key], from ? CONTINUED_H : 0) - newsRoom
  const roll = Math.max(0, Math.ceil(tall))
  const rollMs = roll * ROLL_MS_PER_PX
  const stay = turn.news
    ? Math.max(
        NEWS_MS + onPage.reduce((sum, i) => sum + blocks[i].chars, 0) * CHAR_MS,
        roll ? ROLL_AFTER_MS * 2 + rollMs : 0,
      )
    : SCHEDULE_MS
  const [rolled, setRolled] = useState(false)
  useEffect(() => {
    setRolled(false)
    if (!roll) return
    const timer = setTimeout(() => setRolled(true), ROLL_AFTER_MS)
    return () => clearTimeout(timer)
  }, [step, roll])
  useEffect(() => {
    if (!turning) return
    let swap: ReturnType<typeof setTimeout>
    const timer = setTimeout(() => {
      setShown(false)
      swap = setTimeout(() => {
        setStep((n) => n + 1)
        setShown(true)
      }, FADE_MS)
    }, stay)
    return () => {
      clearTimeout(timer)
      clearTimeout(swap)
    }
  }, [step, turning, stay])

  const states = new Map(
    [...new Set(groups.map((g) => g.date))].flatMap((date) => {
      const rows = groups.filter((g) => g.date === date).flatMap((g) => g.rows)
      const s = rowStates(rows, date === now ? minutes : null)
      return rows.map((r, i) => [`${date}:${r.key}`, s[i]] as const)
    }),
  )
  const page = schedulePages[turn.page] ?? []
  const unit = Math.min(MAX_ROW, room / page.reduce((n, g) => n + g.rows.length + HEADING, 0))
  const total = schedulePages.length + news.length
  const at = turn.news ? schedulePages.length + turn.page : turn.page

  return (
    <View style={{ height, overflow: 'hidden' }}>
      <View
        aria-hidden
        pointerEvents="none"
        style={{ position: 'absolute', left: SIDE, right: SIDE, top: 0, opacity: 0 }}
      >
        {blocks.map((b) => (
          <View
            key={b.key}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height
              setHeights((all) => (all[b.key] === h ? all : { ...all, [b.key]: h }))
            }}
          >
            {b.node}
          </View>
        ))}
      </View>
      <View style={[{ flex: 1, opacity: shown ? 1 : 0 }, eased('opacity', FADE_MS - 50)]}>
        {turn.news ? (
          <>
            {pinned}
            <View
              style={{
                height: newsRoom,
                marginTop: PAD,
                paddingHorizontal: SIDE,
                overflow: 'hidden',
              }}
            >
              <View
                key={step}
                style={[
                  { transform: [{ translateY: rolled ? -roll : 0 }] },
                  web({ transition: rolled ? `transform ${rollMs}ms linear` : 'none' }),
                ]}
              >
                {from && <NewsHeading title={words(t.lang).continued(from.heading!)} />}
                {onPage.map((i, n) =>
                  // At the top of a page there is nothing for a nameless section to be parted from.
                  blocks[i].quiet && n === 0 ? null : (
                    <React.Fragment key={blocks[i].key}>{blocks[i].node}</React.Fragment>
                  ),
                )}
              </View>
            </View>
          </>
        ) : (
          <View style={{ height: room, marginTop: PAD, paddingHorizontal: SIDE }}>
            {page.map((g) => (
              <View key={g.key}>
                <View style={{ height: unit * HEADING, justifyContent: 'flex-end' }}>
                  <Words size={Math.min(36, unit * 0.68)} bold color={INK.text} lines={1}>
                    {g.continued ? words(t.lang).continued(g.title) : g.title}
                  </Words>
                </View>
                {g.rows.map((row, i) => (
                  <TimeRow
                    key={row.key}
                    row={unit < 70 ? { ...row, detail: undefined } : row}
                    size={Math.min(32, unit * 0.62)}
                    height={unit}
                    fixed
                    state={states.get(`${g.date}:${row.key}`)}
                    last={i === g.rows.length - 1}
                  />
                ))}
              </View>
            ))}
          </View>
        )}
      </View>
      {total > 1 && (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: DOTS_H,
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {Array.from({ length: total }, (_, i) => (
            <View
              key={i}
              style={{
                width: i === at ? 26 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === at ? INK.gold : INK.line,
              }}
            />
          ))}
        </View>
      )}
    </View>
  )
}

/** The heading a block is under. */
const sectionOf = (blocks: NewsBlock[], i: number) =>
  blocks
    .slice(0, i + 1)
    .reverse()
    .find((b) => b.heading)

/** The holy day's whole list, in time order: its eve (while that's today), then the day. */
function useGroups(days: DaySchedule[], minutes: Minutes): Group[] {
  const t = useT()
  const rowsOf = useRows()
  const now = days[1].date
  const span = holyDay(days, minutes)
  if (!span) return []
  const { before, day } = span
  const zman = (d: DaySchedule, id: 'candleLighting' | 'havdalah') =>
    d.zmanim[id] === undefined ? [] : [{ id, name: { en: id }, minutes: d.zmanim[id]! }]
  // A weekday Yom Tov goes by its name; Shabbos by its own.
  const name = day.weekday !== 6 && day.holidays[0] ? t.text(day.holidays[0]) : t.dayTitle(day)
  const listed = shabbosGroups(before, day, {
    // The second night's candles wait for tzeis, so only an ordinary erev has a time of its own.
    friday: holy(before) && day.weekday !== 6 ? [] : zman(before, 'candleLighting'),
    shabbos: holy(days[days.indexOf(day) + 1]) ? [] : zman(day, 'havdalah'),
  })
  // The day is one list, morning to night. Last night's minyanim give their room to it.
  return [
    { key: 'eve', of: before, title: t.weekday(before.weekday) },
    { key: 'day', of: day, title: name },
  ]
    .filter(({ of }) => of === day || of.date === now)
    .map(({ key, of, title }) => ({
      key,
      date: of.date,
      title,
      rows: listed
        .filter((g) => g.day === of)
        .flatMap((g) => g.rows)
        .map((r) =>
          r.type === 'event' ? rowsOf.event(r.event) : rowsOf.zman(r.zman.id, r.zman.minutes),
        ),
    }))
    .filter((g) => g.rows.length > 0)
}
