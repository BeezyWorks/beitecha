/**
 * Merging a calendar into the schedule. Each imported event is an ordinary one-time event, editable like any other;
 * beside it we keep what the calendar last said (`base`). Comparing the three tells who changed what, part by part:
 * the calendar's change is taken unless the shul changed that part too, and then the shul's stays until someone
 * chooses. Pure, so a save can be retried on a newer schedule.
 */
import { addDays, type DateString, type Exception, type Schedule } from '@beitecha/engine'

import type { FeedItem, Fields } from './feedParse'

/** Past imported events are cleared after this long, so a weekly series doesn't pile up. */
const KEEP_PAST_DAYS = 30

/** The parts that change hands separately. A day and its times go together: half a move helps no one. */
export const PARTS = ['when', 'name', 'place', 'description', 'link'] as const
export type Part = (typeof PARTS)[number]

const KEYS: Record<Part, (keyof Fields)[]> = {
  when: ['date', 'time', 'end'],
  name: ['name'],
  place: ['place'],
  description: ['description'],
  link: ['link'],
}

export interface ItemState {
  /** The exception's id; the event's is `event-<id>`. */
  id: string
  base: Fields
  /** `removed`: deleted here, so it stays away. `detached`: ours now; the calendar no longer touches it. */
  status?: 'removed' | 'detached'
  /** Parts both changed, where ours is showing. */
  conflicts?: Part[]
  /** The calendar dropped it, but it had been worked on here. */
  gone?: boolean
}

export type FeedState = Record<string, ItemState>

export type Added = Extract<Exception, { type: 'add' }>

export const findEntry = (schedule: Schedule, id: string): Added | undefined =>
  schedule.exceptions.find((x): x is Added => x.type === 'add' && x.id === id)

/** An entry in the calendar's terms. */
export function fieldsOf(x: Added): Fields {
  const e = x.event
  return {
    date: x.date,
    time: 'clock' in x.time ? x.time.clock : '',
    end: x.end ? ('clock' in x.end ? x.end.clock : '') : null,
    name: e.name.en,
    place: e.room ?? e.location ?? '',
    description: e.description?.en ?? '',
    link: e.link ?? '',
  }
}

export const same = (part: Part, a: Fields, b: Fields) => KEYS[part].every((k) => a[k] === b[k])

/** `x` with those parts as the calendar has them; the rest (Hebrew name, audience, hiding…) is left alone. */
function withParts(x: Added, parts: readonly Part[], from: Fields): Added {
  let out: Added = { ...x, event: { ...x.event } }
  for (const part of parts) {
    if (part === 'when') {
      const { end: _, ...rest } = out
      out = { ...rest, date: from.date, time: { clock: from.time }, ...(from.end && { end: { clock: from.end } }) }
    } else if (part === 'name') {
      out.event.name = { ...out.event.name, en: from.name }
    } else if (part === 'place') {
      delete out.event.room
      delete out.event.location
      // An address goes in "somewhere else"; anything else is taken for a room.
      if (from.place) out.event[/,|\d{3}/.test(from.place) ? 'location' : 'room'] = from.place
    } else if (part === 'description') {
      if (from.description) out.event.description = { ...out.event.description, en: from.description }
      else delete out.event.description
    } else if (from.link) out.event.link = from.link
    else delete out.event.link
  }
  return out
}

export function newEntry(id: string, item: Pick<FeedItem, 'fields' | 'recurring'>): Added {
  const blank: Added = {
    id,
    type: 'add',
    date: item.fields.date,
    time: { clock: item.fields.time },
    // A weekly class from the calendar shouldn't fill "Coming up" with itself.
    event: { id: `event-${id}`, name: { en: '' }, kind: 'other', ...(item.recurring && { announce: false }) },
  }
  return withParts(blank, PARTS, item.fields)
}

/** Replaces an entry, taking its changes for the day and its sponsorships along when it moves. */
export function replaceEntry(schedule: Schedule, next: Added): Schedule {
  const old = findEntry(schedule, next.id)
  if (!old) return { ...schedule, exceptions: [...schedule.exceptions, next] }
  const moved = old.date !== next.date
  return {
    ...schedule,
    exceptions: schedule.exceptions.map((x) => {
      if (x.id === next.id) return next
      if (moved && x.type !== 'add' && x.eventId === next.event.id && x.date === old.date)
        return { ...x, date: next.date }
      return x
    }),
    notices: moved
      ? schedule.notices.map((n) =>
          n.eventId === next.event.id && n.from === old.date
            ? { ...n, from: next.date, ...(n.to === old.date && { to: next.date }) }
            : n,
        )
      : schedule.notices,
  }
}

export const removeEntry = (schedule: Schedule, id: string): Schedule => ({
  ...schedule,
  exceptions: schedule.exceptions.filter((x) => x.id !== id),
})

/** Whether someone here has put work into it: changed what came in, or hung something on it. */
function worked(schedule: Schedule, x: Added, base: Fields): boolean {
  const ours = fieldsOf(x)
  return (
    PARTS.some((p) => !same(p, ours, base)) ||
    schedule.notices.some((n) => n.eventId === x.event.id) ||
    schedule.exceptions.some((o) => o.type !== 'add' && o.eventId === x.event.id)
  )
}

const alike = (a: Fields, b: Fields) =>
  a.date === b.date && a.time === b.time && a.name.toLocaleLowerCase() === b.name.toLocaleLowerCase()

export interface Incoming extends FeedItem {
  /** The id it gets if it is new. */
  id: string
}

/** The schedule and state after a sync. The schedule is the same object when nothing in it changed. */
export function mergeFeed(
  schedule: Schedule,
  state: FeedState,
  items: Incoming[],
  today: DateString,
): { schedule: Schedule; state: FeedState } {
  let out = schedule
  const next: FeedState = {}

  for (const item of items) {
    const was = state[item.key]
    const theirs = item.fields
    const id = was?.id ?? item.id
    const entry = findEntry(out, id)

    if (!was) {
      if (entry) next[item.key] = { id, base: theirs }
      // Already typed in by hand: leave theirs as it is rather than list it twice.
      else if (out.exceptions.some((x) => x.type === 'add' && alike(fieldsOf(x), theirs)))
        next[item.key] = { id, base: theirs, status: 'detached' }
      else {
        out = replaceEntry(out, newEntry(id, item))
        next[item.key] = { id, base: theirs }
      }
      continue
    }
    if (was.status) {
      next[item.key] = { ...was, base: theirs }
      continue
    }
    if (!entry) {
      next[item.key] = { id, base: theirs, status: 'removed' }
      continue
    }

    const ours = fieldsOf(entry)
    const changed = PARTS.filter((p) => !same(p, theirs, was.base))
    const take = changed.filter((p) => same(p, ours, was.base) && !same(p, ours, theirs))
    const merged = take.length ? withParts(entry, take, theirs) : entry
    if (take.length) out = replaceEntry(out, merged)
    const now = fieldsOf(merged)
    // A conflict lasts until the two agree, whether it arose now or before.
    const conflicts = PARTS.filter(
      (p) => (was.conflicts?.includes(p) || (changed.includes(p) && !take.includes(p))) && !same(p, now, theirs),
    )
    next[item.key] = { id, base: theirs, ...(conflicts.length && { conflicts }) }
  }

  for (const [key, was] of Object.entries(state)) {
    if (next[key]) continue
    const entry = findEntry(out, was.id)
    const date = entry?.date ?? was.base.date
    if (date < today) {
      // It has happened. Keep track of it until it is cleared away.
      if (date >= addDays(today, -KEEP_PAST_DAYS)) next[key] = was
      else if (entry && !was.status && !worked(out, entry, was.base)) out = removeEntry(out, was.id)
    } else if (was.status) {
      // Remembered, so a calendar that drops it and brings it back doesn't undo the choice.
      next[key] = was
    } else if (entry) {
      if (worked(out, entry, was.base)) next[key] = { ...was, conflicts: undefined, gone: true }
      else out = removeEntry(out, was.id)
    }
  }

  return { schedule: out, state: next }
}

export type Choice = 'theirs' | 'mine' | 'remove' | 'keep' | 'restore'

/** What a gabbai decides about one event. Null when it no longer applies. */
export function resolveItem(
  schedule: Schedule,
  state: FeedState,
  key: string,
  choice: Choice,
): { schedule: Schedule; state: FeedState } | null {
  const was = state[key]
  if (!was) return null
  const entry = findEntry(schedule, was.id)
  const put = (s: Schedule, item: ItemState) => ({ schedule: s, state: { ...state, [key]: item } })
  const { id, base } = was
  if (choice === 'theirs' || choice === 'mine') {
    if (!entry || !was.conflicts?.length) return null
    const s = choice === 'theirs' ? replaceEntry(schedule, withParts(entry, was.conflicts, base)) : schedule
    return put(s, { id, base })
  }
  if (choice === 'restore') {
    if (was.status !== 'removed') return null
    return put(replaceEntry(schedule, newEntry(id, { fields: base, recurring: key.includes('#') })), { id, base })
  }
  if (!was.gone) return null
  return choice === 'remove'
    ? put(removeEntry(schedule, id), { id, base, status: 'removed' })
    : put(schedule, { id, base, status: 'detached' })
}
