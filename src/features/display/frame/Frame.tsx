import {
  addDays,
  specialZmanim,
  startOfWeek,
  type DaySchedule,
  type DisplayBlock,
  type DisplaySetup,
  type Minutes,
  type Notice,
  type Schedule,
} from '@beitecha/engine'
import { BookOpen, Clock, Home as HomeIcon, Megaphone, Sunrise } from 'lucide-react-native'
import React, { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'

import { useT } from '@/features/luach/language'
import { useDays } from '@/features/luach/useDays'
import { useZmanimList } from '@/features/luach/zmanimShown'
import { blockOn, holy } from '../setup'
import { Dial, DialPlace, type DialSize } from './Dial'
import { HolyPages } from './HolyPages'
import { headlines } from './headlines'
import { Key } from './Key'
import { holyDay, isLocked } from './lock'
import {
  DIAL,
  eased,
  HEADER_H,
  HOLY_H,
  FACE_BOLD,
  INK,
  PINNED_H,
  SIDE,
  TABS_H,
  web,
  WIDTH,
} from './look'
import {
  hebrewDate,
  LuachPanel,
  NewsPanel,
  Notes,
  ShiurimPanel,
  sponsorLines,
  TefilaPanel,
  useDayTitles,
  useNotes,
  useTefilaRows,
} from './panels'
import { byTime, isPast, TimeRow, useRows, Words } from './parts'
import { Banner, urgentNotices } from './Banner'
import { skyAt, sunTimes } from './solar'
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
 * A touch frame for the shul's wall: the day as a gold dial with the time in it, the next minyanim under it, and four
 * keys. A key opens its page and the dial moves into the corner. On Shabbos and Yom Tov the keys are gone, nothing
 * takes a touch, and the day's pages turn by themselves beneath the dial.
 */
export function Frame({ schedule, setup, days, minutes, height: whole, initialTab }: FrameProps) {
  const t = useT()
  const [, today, tomorrow] = days
  const locked = isLocked(days, minutes)
  const [tab, setTab] = useState<Tab | null>(initialTab ?? null)
  const open = locked ? null : tab
  const root = useRef<View>(null)
  // This week from its Sunday, and next week: what the day keys pick from.
  const weeks = useDays(schedule, startOfWeek(today.date), 14)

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

  const { set } = sunTimes(today.zmanim)
  // The Hebrew date moves on at shkia.
  const hebrewDay = minutes >= set && tomorrow ? tomorrow : today
  // It goes on being Shabbos from shkia to Havdalah; between two days of Yom Tov the second begins.
  const lingers = locked && holy(today) && !(tomorrow && holy(tomorrow))
  const named = lingers ? today : hebrewDay
  const urgent = urgentNotices(today, hebrewDay)
  const [bannerH, setBannerH] = useState(0)
  // Everything else is laid out in what an urgent notice leaves.
  const height = whole - (urgent.length ? bannerH : 0)
  const notes = useNotes(schedule)(named, named !== today)
  const fast = useFast(schedule, today, hebrewDay, minutes)
  const sky = skyAt(today.zmanim, minutes)
  const tefila = useTefilaRows()
  const minyan = tefila(today).find(
    (r) => !r.cancelled && !r.untimed && !r.zman && r.minutes !== null && !isPast(r, minutes),
  )
  const show = (block: DisplayBlock) => blockOn(setup, block)
  const panel = {
    schedule,
    days: days.slice(1),
    weeks,
    minutes,
    height: height - HEADER_H - TABS_H,
  }
  // One still being typed in the admin has no address to scan yet.
  const links = (setup.links ?? []).filter(
    (l) => /^https:\/\/\S+\.\S+/.test(l.url) && t.text(l.title),
  )
  const size = open ? 'corner' : locked ? 'holy' : 'full'
  const dial: DialSize = locked ? 'holy' : 'full'

  return (
    <View
      ref={root}
      pointerEvents={locked ? 'none' : 'auto'}
      style={[
        { width: WIDTH, height: whole, overflow: 'hidden', backgroundColor: INK.deep },
        web({
          backgroundImage: `linear-gradient(180deg, ${sky.top} 10%, ${sky.low} 100%)`,
          userSelect: 'none',
          touchAction: locked ? 'none' : 'manipulation',
          direction: t.rtl ? 'rtl' : 'ltr',
        }),
      ]}
    >
      {urgent.length > 0 && <Banner notices={urgent} onHeight={setBannerH} />}
      <View style={{ height }}>
        <DialPlace size={dial} hidden={!!open}>
          <Dial
            day={today}
            minutes={minutes}
            hebrewDay={hebrewDay.hebrew.day}
            next={minyan?.minutes ?? undefined}
            fastEnds={today.tags.includes('fast') ? today.zmanim.fastEnds : undefined}
            small={locked}
          />
        </DialPlace>
        <Heading
          today={today}
          hebrewDay={hebrewDay}
          named={named}
          notes={notes}
          fast={fast}
          minutes={minutes}
          size={size}
          onClose={() => setTab(null)}
        />
        {open ? (
          <View
            key={open}
            style={{ position: 'absolute', top: HEADER_H, left: 0, right: 0, height: panel.height }}
          >
            {open === 'luach' && <LuachPanel {...panel} />}
            {open === 'tefila' && <TefilaPanel {...panel} />}
            {open === 'shiurim' && <ShiurimPanel {...panel} />}
            {open === 'news' && <NewsPanel {...panel} links={links} show={show} />}
          </View>
        ) : locked ? (
          <View style={{ position: 'absolute', top: HOLY_H, left: 0, right: 0 }}>
            <HolyPages
              days={days}
              schedule={schedule}
              minutes={minutes}
              height={height - HOLY_H}
              show={show}
              pinned={<Pinned days={days} minutes={minutes} />}
            />
          </View>
        ) : (
          <View style={{ position: 'absolute', top: DIAL.height, left: 0, right: 0 }}>
            <Home
              today={today}
              tomorrow={tomorrow}
              minutes={minutes}
              height={height - DIAL.height - TABS_H}
              notices={show('notices') ? today.notices : []}
            />
          </View>
        )}
        {!locked && <TabBar open={open} onPress={(k) => setTab(k === open ? null : k)} />}
      </View>
    </View>
  )
}

// ---------------------------------------------------------------------------
// The time and the date: in the dial, or beside it

interface Fast {
  title: string
  /** "Fast ends 5:13" */
  says: string
}

/** A public fast from the evening before until it is over, and when it begins or, once it has, ends. */
function useFast(
  schedule: Schedule,
  today: DaySchedule,
  hebrewDay: DaySchedule,
  minutes: Minutes,
): Fast | undefined {
  const t = useT()
  const w = words(t.lang)
  for (const { date } of [today, hebrewDay]) {
    const fast = specialZmanim(startOfWeek(date), schedule.settings).find(
      (g) => g.key !== 'pesach' && g.rows.some((r) => r.id === 'fastEnds' && r.date === date),
    )
    const begins = fast?.rows.find((r) => r.id === 'fastBegins')
    const ends = fast?.rows.find((r) => r.id === 'fastEnds')
    if (!fast || !ends || (ends.date === today.date && minutes >= ends.minutes)) continue
    const ahead =
      begins &&
      (begins.date > today.date || (begins.date === today.date && minutes < begins.minutes))
    const row = ahead ? begins : ends
    return {
      title: w.holiday(t.text(fast.title)),
      says: w.fast(t.text(row.name), t.clock(row.minutes)),
    }
  }
  return undefined
}

function Heading({
  today,
  hebrewDay,
  named,
  notes,
  fast,
  minutes,
  size,
  onClose,
}: {
  today: DaySchedule
  hebrewDay: DaySchedule
  /** The day whose holiday and parsha it still, or already, is. */
  named: DaySchedule
  notes: string[]
  fast?: Fast
  minutes: Minutes
  /** `corner` = at the top of an open page. */
  size: DialSize | 'corner'
  onClose: () => void
}) {
  const t = useT()
  const titles = useDayTitles()
  const clock = t.clock(minutes)
  const civil = `${t.weekday(today.weekday)}, ${t.date(today.date)}`
  const names = titles(named, true)
  const parsha = t.parsha(named)
  // On a holy day with a name of its own the parsha is only next week's, or is at the head of the list below.
  const called = size === 'holy' && names.length > 1 ? names.filter((n) => n !== parsha) : names
  const what = fast ? fast.title : called.slice(0, 2).join(', ')
  const next = useZmanimList(today).find((z) => z.minutes > minutes)
  const layer = (shown: boolean) => [
    { position: 'absolute' as const, top: 0, opacity: shown ? 1 : 0 },
    // Out at once, in once the dial has made room.
    eased('opacity', shown ? 520 : 120),
  ]
  const start = { textAlign: t.rtl ? 'right' : 'left' } as const
  return (
    <>
      <View
        aria-hidden={size !== 'full'}
        pointerEvents="none"
        style={[
          ...layer(size === 'full'),
          {
            top: DIAL.cy - 190,
            left: DIAL.cx - 220,
            width: 440,
            height: 380,
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <Words size={40} bold color={INK.text} lines={1}>
          {hebrewDate(hebrewDay)}
        </Words>
        <Words size={clock.length > 4 ? 162 : 186} style={{ lineHeight: 186, letterSpacing: -4 }}>
          {clock}
        </Words>
        <Words size={26} color={INK.soft} lines={1}>
          {civil}
        </Words>
        <Words
          size={what.length > 36 ? 20 : what.length > 28 ? 22 : 26}
          color={fast ? INK.text : INK.soft}
          lines={1}
        >
          {what}
        </Words>
        {fast && (
          <Words size={33} bold color={INK.gold} lines={1}>
            {fast.says}
          </Words>
        )}
      </View>

      {/* What's different in davening, between the dial and the next minyan. */}
      <View
        aria-hidden={size !== 'full'}
        pointerEvents="none"
        style={[
          ...layer(size === 'full'),
          {
            top: DIAL.cy + DIAL.r + 26,
            left: SIDE,
            right: SIDE,
            height: DIAL.height - DIAL.cy - DIAL.r - 26,
            justifyContent: 'center',
          },
        ]}
      >
        <Notes notes={notes} center />
      </View>

      <View
        aria-hidden={size !== 'holy'}
        pointerEvents="none"
        style={[
          ...layer(size === 'holy'),
          { left: 392, right: SIDE - 8, height: HOLY_H, justifyContent: 'center' },
        ]}
      >
        <Words size={clock.length > 4 ? 142 : 168} style={{ lineHeight: 146, letterSpacing: -4 }}>
          {clock}
        </Words>
        <Words size={40} bold color={INK.text} lines={1} style={start}>
          {hebrewDate(hebrewDay)}
        </Words>
        <Words size={25} color={INK.soft} lines={1}>
          {civil}
        </Words>
        <Words size={what.length > 30 ? 21 : 25} color={INK.soft} lines={1}>
          {what}
        </Words>
        {notes.length > 0 && (
          <View style={{ paddingTop: 4 }}>
            <Notes notes={notes} size={24} />
          </View>
        )}
      </View>
      {next && (
        <View
          aria-hidden={size !== 'holy'}
          pointerEvents="none"
          style={[
            ...layer(size === 'holy'),
            {
              left: 96,
              width: 210,
              height: HOLY_H,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <Words size={23} color={INK.soft} lines={2} style={{ textAlign: 'center' }}>
            {t.text(next.name).replace(/ \((?:sun(?:rise|set))\)/, '')}
          </Words>
          <Words size={54} color={INK.gold}>
            {t.clock(next.minutes)}
          </Words>
        </View>
      )}

      <View
        aria-hidden={size !== 'corner'}
        pointerEvents={size === 'corner' ? 'auto' : 'none'}
        style={[
          ...layer(size === 'corner'),
          {
            left: SIDE,
            right: SIDE - 8,
            height: HEADER_H,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 24,
          },
        ]}
      >
        <Words size={112} style={{ letterSpacing: -3 }}>
          {clock}
        </Words>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Words size={27} bold color={INK.text} lines={1} style={start}>
            {hebrewDate(hebrewDay)}
          </Words>
          <Words size={20} color={INK.soft} lines={2}>
            {civil}
          </Words>
        </View>
        <Key
          accessibilityRole="button"
          accessibilityLabel="Home"
          disabled={size !== 'corner'}
          onPress={onClose}
          style={{ width: 88, height: 88, alignItems: 'center', justifyContent: 'center' }}
        >
          {(lit) => <HomeIcon size={42} color={lit ? INK.onKey : INK.text} strokeWidth={2} />}
        </Key>
      </View>
    </>
  )
}

/** What everyone wants to know on Shabbos, up the whole time its pages turn. */
function Pinned({ days, minutes }: { days: DaySchedule[]; minutes: Minutes }) {
  const t = useT()
  const w = words(t.lang)
  const day = holyDay(days, minutes)?.day
  if (!day) return null
  const after = days[days.indexOf(day) + 1]
  const tomorrow = day.date !== days[1].date
  const tzeis = after && holy(after) ? w.tzeis : day.weekday === 6 ? w.tzeisShabbos : w.tzeisYomTov
  // Each goes once it has passed, and the last one left takes the whole width.
  const items = headlines(day, after).filter((x) => tomorrow || x.minutes >= minutes)
  const next = tomorrow ? undefined : items[0]
  const alone = items.length === 1
  if (!items.length) return <View style={{ height: PINNED_H }} />
  return (
    <View
      style={{
        height: PINNED_H,
        marginHorizontal: SIDE,
        borderTopWidth: 1.5,
        borderBottomWidth: 1.5,
        borderColor: INK.rule,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 20,
      }}
    >
      {items.map((x) => (
        <View
          key={x.key}
          style={[
            { flexShrink: 1, minWidth: 0 },
            alone && {
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            },
          ]}
        >
          <Words size={alone ? 42 : 24} color={x === next ? INK.text : INK.soft} lines={1}>
            {x.name ? t.text(x.name) : tzeis}
            {tomorrow && x === items[0] ? `, ${t.s.tomorrow.toLowerCase()}` : ''}
          </Words>
          <Words
            size={alone ? 84 : 62}
            bold={x === next}
            color={INK.gold}
            style={{ lineHeight: alone ? 90 : 66 }}
          >
            {t.clock(x.minutes)}
          </Words>
        </View>
      ))}
    </View>
  )
}

// ---------------------------------------------------------------------------
// Under the dial, with no tab open

const NEXT_H = 112
const ROW_H = 54
const TICKER_H = 84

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
  const rowsOf = useRows()
  const tefila = useTefilaRows()
  const rowsFor = (day: DaySchedule) =>
    [...tefila(day), ...day.events.filter((e) => e.kind === 'shiur').map(rowsOf.event)].sort(byTime)
  const left = rowsFor(today).filter((r) => r.minutes !== null && !isPast(r, minutes))
  const over = !left.some((r) => !r.cancelled && !r.untimed)
  const rows = over && tomorrow ? rowsFor(tomorrow) : left
  const next = rows.find((r) => !r.cancelled && !r.untimed)
  const sponsors = useTicker(notices)
  // Under an urgent notice there may be room for one or the other, and the minyanim come first.
  const ticker = height >= NEXT_H + ROW_H + TICKER_H ? sponsors : undefined
  const room = height - NEXT_H - (ticker ? TICKER_H : 20)
  const fits = Math.max(0, Math.floor(room / ROW_H))
  const rest = rows.filter((r) => r !== next).slice(0, fits)
  // Room left under today's last minyan goes to tomorrow's first ones.
  const then = !over && tomorrow ? rowsFor(tomorrow).slice(0, Math.max(0, fits - rest.length)) : []
  if (!next)
    return (
      <View style={{ padding: SIDE }}>
        <Words size={30} color={INK.soft}>
          {t.s.noMinyanim}
        </Words>
      </View>
    )
  return (
    <View style={{ height, paddingHorizontal: SIDE }}>
      <View
        style={{
          height: NEXT_H,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 20,
          borderBottomWidth: 1.5,
          borderBottomColor: INK.rule,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Words size={next.name.length > 18 ? 36 : 48} bold lines={1}>
            {next.name}
          </Words>
          <Words size={25} color={INK.gold} lines={1}>
            {over ? t.s.tomorrow : t.until((next.minutes ?? minutes) - minutes)}
            {next.detail ? `, ${next.detail}` : ''}
          </Words>
        </View>
        <Words size={92} color={INK.gold} style={{ letterSpacing: -2 }}>
          {next.time}
        </Words>
      </View>
      {rest.map((row, i) => (
        <TimeRow
          key={row.key}
          row={{ ...row, detail: undefined }}
          size={29}
          height={ROW_H}
          fixed
          last={i === rest.length - 1 && !then.length}
        />
      ))}
      {tomorrow &&
        then.map((row, i) => (
          <TimeRow
            key={row.key}
            row={{
              ...row,
              detail: undefined,
              aside: holy(tomorrow) ? t.weekday(tomorrow.weekday) : t.s.tomorrow,
            }}
            size={29}
            height={ROW_H}
            fixed
            last={i === then.length - 1}
          />
        ))}
      {ticker && <Ticker {...ticker} />}
    </View>
  )
}

/** Who sponsored the announcements (or the day), one at a time. An event's sponsors are under Announcements. */
function useTicker(notices: Notice[]) {
  const t = useT()
  const items = notices
    .filter((n) => n.kind === 'sponsor' && !n.eventId)
    .map((n) => {
      const { name, why, written } = sponsorLines(t, n)
      return {
        id: n.id,
        label:
          n.sponsors === 'notices' ? words(t.lang).announcementSponsor : t.noticeKind('sponsor'),
        name,
        text: written ?? why ?? '',
      }
    })
  const [turn, setTurn] = useState(0)
  return items.length
    ? { item: items[turn % items.length], turn, onDone: () => setTurn((n) => n + 1) }
    : undefined
}

const TICKER_LINE = 28
/** The room for a sponsor's words. It never grows: what's longer rolls up through it. */
const TICKER_ROOM = TICKER_LINE * 2
const ROLL_AFTER_MS = 6000
/** About three seconds a line. */
const ROLL_MS_PER_PX = 110
const FADE_MS = 450

function Ticker({ item, turn, onDone }: NonNullable<ReturnType<typeof useTicker>>) {
  const [shown, setShown] = useState(true)
  const [rolled, setRolled] = useState(false)
  const [tall, setTall] = useState(0)
  const roll = Math.max(0, Math.round(tall) - TICKER_ROOM)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    setShown(true)
    setRolled(false)
    const stay = roll ? ROLL_AFTER_MS * 2 + roll * ROLL_MS_PER_PX : TURN_MS
    const timers = [
      setTimeout(() => setRolled(roll > 0), ROLL_AFTER_MS),
      setTimeout(() => setShown(false), stay),
      setTimeout(() => done.current(), stay + FADE_MS),
    ]
    return () => timers.forEach(clearTimeout)
  }, [turn, item.id, roll])
  return (
    <View
      style={[
        {
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          bottom: 0,
          height: TICKER_H,
          opacity: shown ? 1 : 0,
        },
        eased('opacity', FADE_MS),
      ]}
    >
      <Words size={22} bold color={INK.text} lines={1}>
        {item.label}
      </Words>
      <View style={{ height: TICKER_ROOM, overflow: 'hidden' }}>
        <View
          key={turn}
          onLayout={(e) => setTall(e.nativeEvent.layout.height)}
          style={[
            { transform: [{ translateY: rolled ? -roll : 0 }] },
            web({ transition: rolled ? `transform ${roll * ROLL_MS_PER_PX}ms linear` : 'none' }),
          ]}
        >
          <Words size={22} color={INK.soft} style={{ lineHeight: TICKER_LINE }}>
            {!!item.name && (
              <Text style={{ color: INK.text, fontFamily: FACE_BOLD }}>{item.name} </Text>
            )}
            {item.text}
          </Words>
        </View>
      </View>
    </View>
  )
}

// ---------------------------------------------------------------------------
// Tabs

function TabBar({ open, onPress }: { open: Tab | null; onPress: (k: Tab) => void }) {
  const w = words(useT().lang)
  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: TABS_H,
        paddingHorizontal: 24,
        paddingTop: 14,
        paddingBottom: 28,
        flexDirection: 'row',
        gap: 14,
      }}
    >
      {TABS.map(({ key, Icon }) => {
        const on = key === open
        return (
          <Key
            key={key}
            on={on}
            toggles
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={w[key]}
            onPress={() => onPress(key)}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            {(lit) => (
              <>
                <Icon size={42} color={lit ? INK.onKey : INK.text} strokeWidth={1.75} />
                <Words size={20.5} bold color={lit ? INK.onKey : INK.text} lines={1}>
                  {w[key]}
                </Words>
              </>
            )}
          </Key>
        )
      })}
    </View>
  )
}
