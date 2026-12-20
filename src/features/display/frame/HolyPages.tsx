import type { DateString, DaySchedule, Minutes, Schedule } from '@beitecha/engine'
import React, { useEffect, useState } from 'react'
import { View } from 'react-native'

import { useT } from '@/features/luach/language'
import { shabbosGroups } from '@/features/luach/shabbosGroups'
import { holy } from '../setup'
import { holyDay } from './lock'
import { eased, INK, SIDE, web } from './look'
import { NewsHeading, useNews, ZMANIM_H, ZmanimStrip, type ShowBlock } from './panels'
import { rowStates, TimeRow, useRows, Words, type Row } from './parts'
import { newsPages, pageAt } from './turns'
import { words } from './words'

const PAD = 20
const DOTS_H = 44
/** Rows smaller than this can't be read across a room: the schedule takes a second page instead. */
const MIN_ROW = 40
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
 * order, its zmanim underneath), then a page of announcements, then the schedule again, so it's never long in coming.
 */
export function HolyPages({
  days,
  schedule,
  minutes,
  height,
  show,
}: {
  /** Yesterday, today and the days after. */
  days: DaySchedule[]
  schedule: Schedule
  minutes: Minutes
  height: number
  show: ShowBlock
}) {
  const t = useT()
  const now = days[1].date
  const groups = useGroups(days, minutes)
  const blocks = useNews(schedule, days.slice(1), show, false)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const measured = blocks.every((b) => heights[b.key] !== undefined)
  const news = measured
    ? newsPages(
        blocks.map((b) => ({ height: heights[b.key], heading: !!b.heading })),
        height - PAD - DOTS_H,
        CONTINUED_H,
      )
    : []

  // Rows share the room; when that makes them too small, the afternoon waits for a page of its own.
  const room = height - PAD - DOTS_H - ZMANIM_H
  const unitFor = (gs: Group[]) =>
    Math.min(MAX_ROW, room / gs.reduce((n, g) => n + g.rows.length + HEADING, 0))
  const split = groups.length > 1 && unitFor(groups) < MIN_ROW
  const schedulePages = split ? [groups.slice(0, -1), groups.slice(-1)] : [groups]

  const [step, setStep] = useState(0)
  const [shown, setShown] = useState(true)
  const turn = pageAt(step, schedulePages.length, news.length)
  const turning = schedulePages.length + news.length > 1
  const onPage = turn.news ? (news[turn.page] ?? []) : []
  const first = onPage.length ? blocks[onPage[0]] : undefined
  // The section a page carries on from the one before.
  const from =
    first &&
    !first.heading &&
    blocks
      .slice(0, onPage[0])
      .reverse()
      .find((b) => b.heading)
  const tall =
    onPage.reduce((sum, i) => sum + heights[blocks[i].key], from ? CONTINUED_H : 0) -
    (height - PAD - DOTS_H)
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
  const page = schedulePages[turn.page] ?? groups
  const unit = unitFor(page)
  const day = holyDay(days, minutes)?.day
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
      <View
        style={[
          { flex: 1, paddingTop: PAD, paddingHorizontal: SIDE, opacity: shown ? 1 : 0 },
          eased('opacity', FADE_MS - 50),
        ]}
      >
        {turn.news ? (
          <View style={{ height: height - PAD - DOTS_H, overflow: 'hidden' }}>
            <View
              key={step}
              style={[
                { transform: [{ translateY: rolled ? -roll : 0 }] },
                web({ transition: rolled ? `transform ${rollMs}ms linear` : 'none' }),
              ]}
            >
              {from && <NewsHeading title={words(t.lang).continued(from.heading!)} />}
              {onPage.map((i) => (
                <React.Fragment key={blocks[i].key}>{blocks[i].node}</React.Fragment>
              ))}
            </View>
          </View>
        ) : (
          <>
            <View style={{ height: room }}>
              {page.map((g) => (
                <View key={g.key}>
                  <View style={{ height: unit * HEADING, justifyContent: 'flex-end' }}>
                    <Words size={Math.min(36, unit * 0.68)} bold color={INK.gold} lines={1}>
                      {g.title}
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
            {day && (
              <ZmanimStrip skip="tzeis" day={day} minutes={day.date === now ? minutes : null} />
            )}
          </>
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

/** The holy day's whole list, in time order: its eve (while that's today), morning and afternoon. */
function useGroups(days: DaySchedule[], minutes: Minutes): Group[] {
  const t = useT()
  const rowsOf = useRows()
  const now = days[1].date
  const span = holyDay(days, minutes)
  if (!span) return []
  const { before, day } = span
  const zman = (d: DaySchedule, id: 'candleLighting' | 'havdalah') =>
    d.zmanim[id] === undefined ? [] : [{ id, name: { en: id }, minutes: d.zmanim[id]! }]
  const title = {
    friday: t.weekday(before.weekday),
    // A weekday Yom Tov goes by its name; Shabbos by its own.
    morning: day.weekday !== 6 && day.holidays[0] ? t.text(day.holidays[0]) : t.dayTitle(day),
    afternoon: words(t.lang).afternoon,
  }
  return (
    shabbosGroups(before, day, {
      // The second night's candles wait for tzeis, so only an ordinary erev has a time of its own.
      friday: holy(before) && day.weekday !== 6 ? [] : zman(before, 'candleLighting'),
      shabbos: holy(days[days.indexOf(day) + 1]) ? [] : zman(day, 'havdalah'),
    })
      // Last night's minyanim give their room to today's.
      .filter((g) => g.key !== 'friday' || g.day.date === now)
      .map((g) => ({
        key: g.key,
        date: g.day.date,
        title: title[g.key],
        rows: g.rows.map((r) =>
          r.type === 'event' ? rowsOf.event(r.event) : rowsOf.zman(r.zman.id, r.zman.minutes),
        ),
      }))
      .filter((g) => g.rows.length > 0)
  )
}
