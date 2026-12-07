import { LIMITS, addDays, sanitizeLink, sanitizeText, type DateString } from '@beitecha/engine'
import ICAL from 'ical.js'

/** A one-time event comes in this far ahead; a repeating one only as far as `RECURRING_DAYS`. */
export const SINGLE_DAYS = 365
export const RECURRING_DAYS = 90
export const MAX_ITEMS = 300
/** A series that began long ago is walked from its start; this stops a runaway rule. */
const MAX_STEPS = 20_000

/** What a calendar says about an event, in the terms Beitecha keeps it. */
export interface Fields {
  date: DateString
  /** `HH:MM` in the shul's time zone. */
  time: string
  end: string | null
  name: string
  place: string
  description: string
  link: string
}

export interface FeedItem {
  /** Stable across syncs: the UID, plus the day for one of a repeating series. */
  key: string
  recurring: boolean
  fields: Fields
}

export interface ParsedFeed {
  items: FeedItem[]
  /** Upcoming all-day events, which have no time to show and are left out. */
  allDay: number
  /** Every VEVENT in the file, past ones too. */
  total: number
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (t: ICAL.Time): DateString => `${t.year}-${pad(t.month)}-${pad(t.day)}`

const formats = new Map<string, Intl.DateTimeFormat | null>()
function formatFor(zone: string): Intl.DateTimeFormat | null {
  let f = formats.get(zone)
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      f = null
    }
    formats.set(zone, f)
  }
  return f
}

/** The wall clock in a zone at an instant, as if it were UTC. */
function wallAt(instant: number, format: Intl.DateTimeFormat): number {
  const p: Record<string, number> = {}
  for (const part of format.formatToParts(instant)) p[part.type] = Number(part.value)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
}

/** A calendar's time on the shul's clock. A time with no zone is already the shul's. */
function inZone(t: ICAL.Time, tzid: string | undefined, shulZone: string): { date: DateString; time: string } {
  const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute)
  const from = tzid ? formatFor(tzid) : null
  let instant: number | null = null
  if (from) {
    const guess = wall - (wallAt(wall, from) - wall)
    instant = wall - (wallAt(guess, from) - guess)
  } else if (t.zone && t.zone !== ICAL.Timezone.localTimezone) {
    // UTC, or a zone the file describes itself (Outlook's "Eastern Standard Time").
    instant = t.toUnixTime() * 1000
  }
  const local = new Date(instant === null ? wall : wallAt(instant, formatFor(shulZone)!))
  return {
    date: local.toISOString().slice(0, 10),
    time: local.toISOString().slice(11, 16),
  }
}

/** Outside text as one line (or a paragraph) that fits: markup and addresses dropped, long words broken, cut short. */
function clean(input: unknown, max: number): string {
  if (typeof input !== 'string') return ''
  const plain = input
    .replace(/<\s*(br|\/p|\/div|\/li)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, '’')
    .replace(/&quot;/gi, '"')
    .replace(/https?:\/\/\S+/g, '')
    .replace(new RegExp(`(\\S{${LIMITS.word}})(?=\\S)`, 'g'), '$1 ')
  const result = sanitizeText(plain, { max: 1_000_000 })
  if (!result.ok) return ''
  const chars = [...result.text]
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : result.text
}

function linkOf(component: ICAL.Component): string {
  const url = component.getFirstPropertyValue('url')
  if (typeof url !== 'string') return ''
  const result = sanitizeLink(url)
  return result.ok ? result.text : ''
}

/** The upcoming events of an iCalendar file, from `today` (the shul's). Throws on a file that isn't one. */
export function parseFeed(text: string, shulZone: string, today: DateString): ParsedFeed {
  const calendar = new ICAL.Component(ICAL.parse(text))
  if (calendar.name !== 'vcalendar') throw new Error('not a calendar')
  const components = calendar.getAllSubcomponents('vevent')

  const masters = new Map<string, ICAL.Event>()
  const overrides: ICAL.Event[] = []
  const singles: ICAL.Event[] = []
  for (const component of components) {
    if (!component.getFirstPropertyValue('dtstart')) continue
    const event = new ICAL.Event(component, { strictExceptions: true, exceptions: [] })
    if (event.isRecurrenceException()) overrides.push(event)
    else if (event.isRecurring()) masters.set(event.uid, event)
    else singles.push(event)
  }
  for (const o of overrides) {
    const master = masters.get(o.uid)
    if (master) master.relateException(o)
    else singles.push(o)
  }

  const items: FeedItem[] = []
  let allDay = 0
  const lastSingle = addDays(today, SINGLE_DAYS)
  const lastRecurring = addDays(today, RECURRING_DAYS)
  const seen = new Map<string, number>()

  const take = (event: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, key: string, recurring: boolean) => {
    const component = event.component
    if (String(component.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return
    const last = recurring ? lastRecurring : lastSingle
    if (start.isDate) {
      const date = dayOf(start)
      if (date >= today && date <= last) allDay++
      return
    }
    const tzid = (name: string) => component.getFirstProperty(name)?.getParameter('tzid') as string | undefined
    const from = inZone(start, tzid('dtstart'), shulZone)
    if (from.date < today || from.date > last) return
    const to = end && inZone(end, tzid('dtend') ?? tzid('dtstart'), shulZone)
    const name = clean(event.summary, LIMITS.name)
    if (!name) return
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    items.push({
      key: n > 1 ? `${key}#${n}` : key,
      recurring,
      fields: {
        date: from.date,
        time: from.time,
        end: to && to.date === from.date && to.time > from.time ? to.time : null,
        name,
        place: clean(event.location, LIMITS.name),
        description: clean(event.description, LIMITS.text),
        link: linkOf(component),
      },
    })
  }

  for (const event of singles) {
    const uid = event.uid ?? `${event.summary} ${event.startDate}`
    const key = event.recurrenceId ? `${uid}#${dayOf(event.recurrenceId)}` : uid
    take(event, event.startDate, event.endDate, key, !!event.recurrenceId)
  }
  for (const [uid, event] of masters) {
    const iterator = event.iterator()
    const stop = addDays(lastRecurring, 1)
    for (let i = 0; i < MAX_STEPS; i++) {
      const next = iterator.next()
      if (!next || dayOf(next) > stop) break
      // Well before today: not worth working out (a day of slack for time zones and moved ones).
      if (dayOf(next) < addDays(today, -31)) continue
      const at = event.getOccurrenceDetails(next)
      // Keyed by the day, not the time, so moving the whole series keeps each date's edits.
      take(at.item, at.startDate, at.endDate, `${uid}#${dayOf(next)}`, true)
    }
  }

  items.sort((a, b) => `${a.fields.date} ${a.fields.time}`.localeCompare(`${b.fields.date} ${b.fields.time}`))
  return { items: items.slice(0, MAX_ITEMS), allDay, total: components.length }
}
