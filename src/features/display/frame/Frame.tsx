import {
  zmanimList,
  type DateString,
  type DaySchedule,
  type DisplayBlock,
  type DisplaySetup,
  type Minutes,
  type Notice,
  type Schedule,
} from '@beitecha/engine'
import { BookOpen, Clock, Megaphone, Sunrise } from 'lucide-react-native'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'

import { useT } from '@/features/luach/language'
import { shabbosGroups } from '@/features/luach/shabbosGroups'
import { blockOn, holy } from '../setup'
import { holyDay, isLocked } from './lock'
import { eased, GROUND, SIDE, TABS_H, web, WIDTH, type Ground } from './look'
import {
  LuachPanel,
  NewsPanel,
  ShiurimPanel,
  TefilaPanel,
  useDayTitles,
  useSponsorLines,
  useTefilaRows,
} from './panels'
import {
  byTime,
  GroundContext,
  isPast,
  rowStates,
  TimeRow,
  useGround,
  useRows,
  Words,
} from './parts'
import { Sky } from './Sky'
import { sunTimes } from './solar'
import { words } from './words'

const TABS = [
  { key: 'luach', Icon: Sunrise },
  { key: 'tefila', Icon: Clock },
  { key: 'shiurim', Icon: BookOpen },
  { key: 'news', Icon: Megaphone },
] as const
export type Tab = (typeof TABS)[number]['key']

/** An open tab closes after this long untouched, so the next person finds the clock and the next minyan. */
const IDLE_MS = 60_000
const TURN_MS = 12_000
/** Where the ground starts with a tab open. */
const OPEN_SKY = 236
/** The top of the sun's path, under the date. */
const APEX = 392

export interface FrameProps {
  schedule: Schedule
  setup: DisplaySetup
  /** Yesterday, today and the days after. */
  days: DaySchedule[]
  minutes: Minutes
  /** The canvas's height; it is always `WIDTH` across. */
  height: number
  /** The tab open at first. */
  initialTab?: Tab
}

/**
 * A touch frame for the shul's wall. The sky outside fills the top, the sun where it really is between netz and
 * shkia, with the time in it; the minyanim stand on the ground below, which rises over the sky when a tab is pressed.
 * On Shabbos and Yom Tov the tabs are gone, nothing takes a touch, and the ground lists the day's times.
 */
export function Frame({ schedule, setup, days, minutes, height, initialTab }: FrameProps) {
  const t = useT()
  const [, today, tomorrow] = days
  const locked = isLocked(days, minutes)
  const [tab, setTab] = useState<Tab | null>(initialTab ?? null)
  const open = locked ? null : tab
  const root = useRef<View>(null)

  useEffect(() => {
    if (locked) setTab(null)
  }, [locked])

  useEffect(() => {
    if (!open) return
    const node = root.current as unknown as HTMLElement | null
    let timer = setTimeout(() => setTab(null), IDLE_MS)
    const again = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setTab(null), IDLE_MS)
    }
    const events = ['pointerdown', 'touchmove', 'wheel', 'scroll']
    for (const e of events) node?.addEventListener?.(e, again, { capture: true, passive: true })
    return () => {
      clearTimeout(timer)
      for (const e of events) node?.removeEventListener?.(e, again, { capture: true })
    }
  }, [open])

  const { rise, set } = sunTimes(today.zmanim)
  const sunUp = minutes >= rise && minutes < set
  const ground = GROUND[(setup.theme ?? (sunUp ? 'light' : 'dark')) === 'light' ? 'day' : 'night']
  // The Hebrew date moves on at shkia.
  const hebrewDay = minutes >= set && tomorrow ? tomorrow : today
  const homeSky = Math.round(height * (locked ? 0.36 : 0.51))
  const marks = useMemo(
    () =>
      zmanimList(today)
        .map((z) => z.minutes)
        .filter((m) => m > rise && m < set),
    [today, rise, set],
  )
  const show = (block: DisplayBlock) => blockOn(setup, block)
  const panel = {
    schedule,
    days: days.slice(1),
    minutes,
    height: height - OPEN_SKY - TABS_H,
  }
  // One still being typed in the admin has no address to scan yet.
  const links = (setup.links ?? []).filter(
    (l) => /^https:\/\/\S+\.\S+/.test(l.url) && t.text(l.title),
  )
  const rise0 = homeSky - OPEN_SKY

  return (
    <GroundContext.Provider value={ground}>
      <View
        ref={root}
        pointerEvents={locked ? 'none' : 'auto'}
        style={[
          { width: WIDTH, height, overflow: 'hidden', backgroundColor: ground.background },
          web({
            userSelect: 'none',
            touchAction: locked ? 'none' : 'manipulation',
            direction: t.rtl ? 'rtl' : 'ltr',
          }),
        ]}
      >
        <Pressable
          accessibilityLabel={open ? 'Close' : undefined}
          disabled={!open}
          onPress={() => setTab(null)}
          style={{ height: homeSky }}
        >
          <Sky
            zmanim={today.zmanim}
            minutes={minutes}
            hebrewDay={hebrewDay.hebrew.day}
            height={homeSky}
            apex={open ? undefined : locked ? homeSky - 92 : APEX}
            marks={marks}
          />
          <Heading
            today={today}
            tomorrow={tomorrow}
            hebrewDay={hebrewDay}
            minutes={minutes}
            open={!!open}
            locked={locked}
            height={homeSky}
          />
        </Pressable>

        <View
          style={[
            {
              position: 'absolute',
              top: OPEN_SKY,
              left: 0,
              right: 0,
              height: height - OPEN_SKY,
              backgroundColor: ground.background,
              transform: [{ translateY: open ? 0 : rise0 }],
            },
            eased('transform'),
          ]}
        >
          {open ? (
            <View key={open} style={{ height: panel.height }}>
              {open === 'luach' && <LuachPanel {...panel} />}
              {open === 'tefila' && <TefilaPanel {...panel} />}
              {open === 'shiurim' && <ShiurimPanel {...panel} />}
              {open === 'news' && <NewsPanel {...panel} links={links} show={show} />}
            </View>
          ) : locked ? (
            <HolyDay
              days={days}
              schedule={schedule}
              minutes={minutes}
              height={height - homeSky}
              notices={show('notices') ? today.notices : []}
            />
          ) : (
            <Home
              today={today}
              tomorrow={tomorrow}
              minutes={minutes}
              height={height - homeSky - TABS_H}
              notices={show('notices') ? today.notices : []}
            />
          )}
        </View>

        {!locked && <TabBar open={open} onPress={(k) => setTab(k === open ? null : k)} />}
      </View>
    </GroundContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// In the sky: the time, the date, the next zman

const WHITE = '#ffffff'
const shade = web({ textShadow: '0 1px 12px rgba(8, 20, 45, 0.35)' })

function Heading({
  today,
  tomorrow,
  hebrewDay,
  minutes,
  open,
  locked,
  height,
}: {
  today: DaySchedule
  tomorrow?: DaySchedule
  hebrewDay: DaySchedule
  minutes: Minutes
  open: boolean
  locked: boolean
  height: number
}) {
  const t = useT()
  const titles = useDayTitles()
  const clock = t.clock(minutes)
  const civil = `${t.weekday(today.weekday)}, ${t.date(today.date)}`
  const ahead = zmanimList(today).find((z) => z.minutes > minutes)
  const first = !ahead && tomorrow ? zmanimList(tomorrow)[0] : undefined
  const next = ahead ?? (first && { ...first, minutes: first.minutes + 24 * 60 })
  const what = titles(hebrewDay, true).slice(0, 2).join(', ')
  const layer = (shown: boolean) => [
    { position: 'absolute' as const, top: 0, left: 0, right: 0, opacity: shown ? 1 : 0 },
    shade,
    eased('opacity', 260),
  ]
  return (
    <>
      <View
        aria-hidden={open}
        style={[...layer(!open), { height, alignItems: 'center', paddingTop: locked ? 22 : 30 }]}
      >
        <Words
          size={locked ? 176 : 204}
          serif
          color={WHITE}
          style={{ lineHeight: locked ? 190 : 216, letterSpacing: -4 }}
        >
          {clock}
        </Words>
        <Words size={48} serif color={WHITE} lines={1}>
          {hebrewDay.hebrew.he}
        </Words>
        <Words size={26} color={WHITE} lines={1}>
          {what ? `${civil}, ${what}` : civil}
        </Words>
        {next && !locked && (
          <View
            style={{
              position: 'absolute',
              bottom: 62,
              alignItems: 'center',
            }}
          >
            <Words size={26} color={WHITE}>
              {`${t.text(next.name)} ${t.until(next.minutes - minutes)}`}
            </Words>
            <Words size={66} serif color={WHITE}>
              {t.clock(next.minutes)}
            </Words>
          </View>
        )}
      </View>
      <View
        aria-hidden={!open}
        style={[
          ...layer(open),
          {
            height: OPEN_SKY,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: SIDE,
          },
        ]}
      >
        <Words size={138} serif color={WHITE} style={{ letterSpacing: -3 }}>
          {clock}
        </Words>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <Words size={38} serif color={WHITE} lines={1}>
            {hebrewDay.hebrew.he}
          </Words>
          <Words size={24} color={WHITE} lines={1}>
            {civil}
          </Words>
        </View>
      </View>
    </>
  )
}

// ---------------------------------------------------------------------------
// On the ground, with no tab open

const NEXT_H = 132
const ROW_H = 60
const TICKER_H = 112

function Home({
  today,
  tomorrow,
  minutes,
  height,
  notices,
}: {
  today: DaySchedule
  tomorrow?: DaySchedule
  minutes: Minutes
  height: number
  notices: Notice[]
}) {
  const t = useT()
  const ground = useGround()
  const rowsOf = useRows()
  const tefila = useTefilaRows()
  const rowsFor = (day: DaySchedule) =>
    [...tefila(day), ...day.events.filter((e) => e.kind === 'shiur').map(rowsOf.event)].sort(byTime)
  const left = rowsFor(today).filter((r) => r.minutes !== null && !isPast(r, minutes))
  const over = !left.some((r) => !r.cancelled && !r.untimed)
  const rows = over && tomorrow ? rowsFor(tomorrow) : left
  const next = rows.find((r) => !r.cancelled && !r.untimed)
  const ticker = useTicker(notices)
  const room = height - NEXT_H - 26 - (ticker ? TICKER_H : 20)
  const fits = Math.max(0, Math.floor(room / ROW_H))
  const rest = rows.filter((r) => r !== next).slice(0, fits)
  // Room left under today's last minyan goes to tomorrow's first ones, under a heading a row high.
  const then =
    !over && tomorrow ? rowsFor(tomorrow).slice(0, Math.max(0, fits - rest.length - 1)) : []
  if (!next)
    return (
      <View style={{ padding: SIDE }}>
        <Words size={30} color={ground.soft}>
          {t.s.noMinyanim}
        </Words>
      </View>
    )
  return (
    <View style={{ height, paddingHorizontal: SIDE, paddingTop: 26 }}>
      <View
        style={{
          height: NEXT_H - 12,
          marginHorizontal: -18,
          paddingHorizontal: 26,
          marginBottom: 12,
          borderRadius: 26,
          backgroundColor: ground.glow,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 20,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Words size={next.name.length > 18 ? 32 : 42} serif color={ground.onGlow} lines={1}>
            {next.name}
          </Words>
          <Words size={25} color={ground.onGlow} lines={1}>
            {over ? t.s.tomorrow : t.until((next.minutes ?? minutes) - minutes)}
            {next.detail ? `, ${next.detail}` : ''}
          </Words>
        </View>
        <Words size={82} serif color={ground.onGlow} style={{ letterSpacing: -2 }}>
          {next.time}
        </Words>
      </View>
      {rest.map((row, i) => (
        <TimeRow key={row.key} row={row} size={29} height={ROW_H} last={i === rest.length - 1} />
      ))}
      {then.length > 0 && tomorrow && (
        <>
          <View style={{ height: ROW_H, justifyContent: 'flex-end' }}>
            <Words size={27} serif color={ground.soft}>
              {holy(tomorrow) ? t.dayTitle(tomorrow) : t.s.tomorrow}
            </Words>
          </View>
          {then.map((row, i) => (
            <TimeRow
              key={row.key}
              row={row}
              size={29}
              height={ROW_H}
              last={i === then.length - 1}
            />
          ))}
        </>
      )}
      {ticker && <Ticker {...ticker} />}
    </View>
  )
}

/** The day's sponsors and mazal tovs, taking turns on one line. */
function useTicker(notices: Notice[]) {
  const t = useT()
  const sponsorLines = useSponsorLines()
  const items = notices
    .filter((n) => n.kind === 'sponsor' || n.kind === 'simcha')
    .map((n) => {
      const { name, why } = sponsorLines(n)
      const text = why ? `${name}, ${why}` : name
      // Many are already written "Sponsored by…".
      return { id: n.id, label: /^sponsored/i.test(text) ? '' : t.noticeKind(n.kind), text }
    })
  const [turn, setTurn] = useState(0)
  const [shown, setShown] = useState(true)
  const count = items.length
  useEffect(() => {
    if (count < 2) return
    let swap: ReturnType<typeof setTimeout>
    const timer = setInterval(() => {
      setShown(false)
      swap = setTimeout(() => {
        setTurn((n) => n + 1)
        setShown(true)
      }, 500)
    }, TURN_MS)
    return () => {
      clearInterval(timer)
      clearTimeout(swap)
    }
  }, [count])
  return count ? { item: items[turn % count], shown } : undefined
}

function Ticker({ item, shown }: NonNullable<ReturnType<typeof useTicker>>) {
  const ground = useGround()
  return (
    <View
      style={[
        {
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          bottom: 0,
          height: TICKER_H,
          justifyContent: 'center',
          opacity: shown ? 1 : 0,
        },
        eased('opacity', 450),
      ]}
    >
      {!!item.label && (
        <Words size={22} serif color={ground.ink}>
          {item.label}
        </Words>
      )}
      <Words size={22} color={ground.soft} lines={2}>
        {item.text}
      </Words>
    </View>
  )
}

// ---------------------------------------------------------------------------
// On the ground, on Shabbos and Yom Tov

/** On Shabbos, what began this many minutes ago leaves the list. */
const OVER = 90

/** The day's whole list in time order, its rows as tall as the room allows. What's over steps back, what's next glows. */
function HolyDay({
  days,
  schedule,
  minutes,
  height,
  notices,
}: {
  days: DaySchedule[]
  schedule: Schedule
  minutes: Minutes
  height: number
  notices: Notice[]
}) {
  const t = useT()
  const ground = useGround()
  const w = words(t.lang)
  const rowsOf = useRows()
  const ticker = useTicker(notices)
  const now: DateString = days[1].date
  const span = holyDay(days, minutes)
  if (!span) return null
  const { before, day } = span
  const zman = (d: DaySchedule, id: 'candleLighting' | 'havdalah') =>
    d.zmanim[id] === undefined ? [] : [{ id, name: { en: id }, minutes: d.zmanim[id]! }]
  const after = days[days.indexOf(day) + 1]
  // A weekday Yom Tov goes by its name; Shabbos by its own.
  const holidayTitle =
    day.weekday !== 6 && day.holidays[0] ? t.text(day.holidays[0]) : t.dayTitle(day)
  const groups = shabbosGroups(before, day, {
    // The second night's candles wait for tzeis, so only an ordinary erev has a time of its own.
    friday: holy(before) && day.weekday !== 6 ? [] : zman(before, 'candleLighting'),
    shabbos: [
      ...(schedule.settings.print?.shabbosZmanim?.shabbos ?? [])
        .filter((id) => id !== 'havdalah' && id !== 'candleLighting')
        .flatMap((id) =>
          day.zmanim[id] === undefined
            ? []
            : [{ id, name: day.zmanNames?.[id] ?? { en: id }, minutes: day.zmanim[id]! }],
        ),
      ...(holy(after) ? [] : zman(day, 'havdalah')),
    ].sort((a, b) => a.minutes - b.minutes),
  })
    // Last night's minyanim give their room to today's.
    .filter((g) => g.key !== 'friday' || g.day.date === now)
    .map((g) => ({
      key: g.key,
      date: g.day.date,
      title:
        g.key === 'friday'
          ? t.weekday(g.day.weekday)
          : g.key === 'morning'
            ? holidayTitle
            : w.afternoon,
      rows: g.rows
        .map((r) =>
          r.type === 'event'
            ? rowsOf.event(r.event)
            : rowsOf.zman(r.zman.id, r.zman.minutes, day.zmanNames?.[r.zman.id]),
        )
        // Long over: what's still to come grows into its place.
        .filter((r) => g.day.date !== now || !isPast(r, minutes, OVER)),
    }))
    .filter((g) => g.rows.length > 0)
  const all = groups.flatMap((g) => g.rows.map((row) => ({ row, date: g.date })))
  const states = new Map(
    [now, day.date].flatMap((date) => {
      const rows = all.filter((x) => x.date === date).map((x) => x.row)
      const s = rowStates(rows, date === now ? minutes : null)
      return rows.map((r, i) => [`${date}:${r.key}`, s[i]] as const)
    }),
  )
  // A heading takes a little more than a row.
  const unitIn = (room: number) => Math.min(76, room / (all.length + groups.length * 1.15))
  const full = height - 24 - 20
  const withTicker = unitIn(full - TICKER_H + 20)
  // A full day needs the sponsors' line for its times.
  const sponsors = withTicker >= 42 ? ticker : undefined
  const unit = sponsors ? withTicker : unitIn(full)
  const size = Math.min(32, unit * 0.62)
  return (
    <View style={{ height, paddingTop: 24, paddingHorizontal: SIDE, overflow: 'hidden' }}>
      {groups.map((g) => (
        <View key={g.key}>
          <View style={{ height: unit * 1.15, justifyContent: 'flex-end' }}>
            <Words size={Math.min(34, unit * 0.66)} serif color={ground.soft} lines={1}>
              {g.title}
            </Words>
          </View>
          {g.rows.map((row, i) => (
            <TimeRow
              key={row.key}
              // One line each when they're many: a detail would push the last ones off.
              row={unit < 72 ? { ...row, detail: undefined } : row}
              size={size}
              height={unit}
              fixed
              state={states.get(`${g.date}:${row.key}`)}
              last={i === g.rows.length - 1}
            />
          ))}
        </View>
      ))}
      {sponsors && <Ticker {...sponsors} />}
    </View>
  )
}

// ---------------------------------------------------------------------------
// Tabs

function TabBar({ open, onPress }: { open: Tab | null; onPress: (k: Tab) => void }) {
  const t = useT()
  const ground = useGround()
  const w = words(t.lang)
  const width = (WIDTH - 24) / TABS.length
  const i = TABS.findIndex((x) => x.key === open)
  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: TABS_H,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        backgroundColor: ground.raised,
        borderTopWidth: 1,
        borderTopColor: ground.line,
      }}
    >
      <View
        style={[
          {
            position: 'absolute',
            top: 10,
            bottom: 10,
            [t.rtl ? 'right' : 'left']: 16,
            width: width - 8,
            borderRadius: 24,
            backgroundColor: ground.ink,
            opacity: i < 0 ? 0 : 1,
            transform: [{ translateX: Math.max(i, 0) * width * (t.rtl ? -1 : 1) }],
          },
          eased('transform, opacity', 320),
        ]}
      />
      {TABS.map(({ key, Icon }) => (
        <TabButton
          key={key}
          label={w[key]}
          on={key === open}
          ground={ground}
          Icon={Icon}
          onPress={() => onPress(key)}
        />
      ))}
    </View>
  )
}

function TabButton({
  label,
  on,
  ground,
  Icon,
  onPress,
}: {
  label: string
  on: boolean
  ground: Ground
  Icon: typeof Clock
  onPress: () => void
}) {
  const color = on ? ground.background : ground.ink
  return (
    <Pressable
      accessibilityRole="tab"
      aria-selected={on}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
        eased('transform', 140),
      ]}
    >
      <Icon size={36} color={color} strokeWidth={1.75} />
      <Words size={21} color={color} lines={1}>
        {label}
      </Words>
    </Pressable>
  )
}
