import { customZmanProblem } from './custom'
import { isKnownHoliday } from './day'
import { addDays, parseDate } from './dates'
import { localHolidayDates } from './local'
import { effectiveHolidays } from './localPresets'
import { Calendar } from './schedule'
import {
  AUDIENCES,
  DAY_TAGS,
  EVENT_CATEGORIES,
  NOTICE_KINDS,
  SELICHOS_NUSACHIM,
  TEFILA_TYPES,
  ZMAN_IDS,
  type Condition,
  type DateString,
  type EventDef,
  type Exception,
  type RelativeTo,
  type Schedule,
  type TimeExpr,
} from './types'

export interface Issue {
  level: 'error' | 'warning'
  message: string
  eventId?: string
  exceptionId?: string
  date?: DateString
}

/** The events (or, with `'zman'`, the zmanim) an expression uses. */
function eventRefs(expr: TimeExpr, out: string[] = [], key: 'event' | 'zman' = 'event'): string[] {
  const walk = (e: TimeExpr | undefined) => e && eventRefs(e, out, key)
  if (key === 'event' && 'event' in expr) out.push(expr.event)
  else if (key === 'zman' && 'zman' in expr) out.push(expr.zman)
  else if ('offset' in expr) walk(expr.of)
  else if ('earliest' in expr) expr.earliest.forEach(walk)
  else if ('latest' in expr) expr.latest.forEach(walk)
  else if ('clamp' in expr) [expr.clamp, expr.min, expr.max].forEach(walk)
  else if ('round' in expr) walk(expr.round)
  else if ('weekly' in expr) walk(expr.weekly)
  else if ('if' in expr) [expr.if.left, expr.if.right, expr.then, expr.otherwise].forEach(walk)
  return out
}

/** The time expressions a condition tests. */
function conditionTimes(c: Condition, out: TimeExpr[] = []): TimeExpr[] {
  if ('time' in c) out.push(c.time.left, c.time.right)
  else if ('all' in c) c.all.forEach((x) => conditionTimes(x, out))
  else if ('any' in c) c.any.forEach((x) => conditionTimes(x, out))
  else if ('not' in c) conditionTimes(c.not, out)
  return out
}

/** The values a condition gives `key` (`localHoliday`, `holiday` or `tag`), however deep. */
function conditionRefs(c: Condition, key: 'localHoliday' | 'holiday' | 'tag', out: string[] = []): string[] {
  if (key in c) out.push(String((c as Record<string, unknown>)[key]))
  else if ('all' in c) c.all.forEach((x) => conditionRefs(x, key, out))
  else if ('any' in c) c.any.forEach((x) => conditionRefs(x, key, out))
  else if ('not' in c) conditionRefs(c.not, key, out)
  return out
}

const TAGS: readonly string[] = DAY_TAGS

const relativeRefs = (r: RelativeTo): string[] => ('between' in r ? r.between : ['after' in r ? r.after : r.before])

const isLink = (s: string) => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(s)

/** What's wrong with an event's details (not its rules), as messages. */
function detailProblems(e: Omit<EventDef, 'rules'>): { level: Issue['level']; message: string }[] {
  const out: { level: Issue['level']; message: string }[] = []
  if (e.category !== undefined && !EVENT_CATEGORIES.includes(e.category)) {
    out.push({ level: 'error', message: `"${e.name.en}" has an unknown category "${e.category}"` })
  }
  if (e.category && e.kind !== 'other') {
    out.push({ level: 'warning', message: `"${e.name.en}" is a ${e.kind === 'tefila' ? 'minyan' : 'shiur'}; its category is ignored` })
  }
  if (e.audience !== undefined && !AUDIENCES.includes(e.audience)) {
    out.push({ level: 'error', message: `"${e.name.en}" is for an unknown audience "${e.audience}"` })
  }
  if (e.duration !== undefined && !(Number.isInteger(e.duration) && e.duration > 0)) {
    out.push({ level: 'error', message: `"${e.name.en}" lasts ${e.duration} minutes` })
  }
  if (e.link !== undefined && !isLink(e.link)) {
    out.push({ level: 'warning', message: `"${e.name.en}" has a link that isn't an https address` })
  }
  return out
}

function conditionIsEmpty(c: Condition): boolean {
  return ('weekday' in c && c.weekday.length === 0) || ('any' in c && c.any.length === 0)
}

/**
 * Static checks plus a dry run over `days` from `from`: unknown references,
 * cycles, evaluation errors, and exceptions that no longer land on anything.
 */
export function validate(schedule: Schedule, from: DateString, days = 400): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  for (const e of schedule.events) {
    if (ids.has(e.id)) issues.push({ level: 'error', eventId: e.id, message: `Two events share the id "${e.id}"` })
    ids.add(e.id)
  }
  const localHolidays = effectiveHolidays(schedule.settings)
  const localIds = new Set(localHolidays.map((h) => h.id))
  /** The local holiday a mistaken `tag` or `holiday` most likely meant: by id, or by its English name. */
  const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const localFor = (ref: string) =>
    localHolidays.find((h) => h.id === ref || slug(h.id) === slug(ref) || slug(h.name.en) === slug(ref))?.id
  const ownIds = new Set<string>()
  for (const h of schedule.settings.localHolidays ?? []) {
    if (ownIds.has(h.id)) issues.push({ level: 'error', message: `Two local holidays share the id "${h.id}"` })
    ownIds.add(h.id)
    // A rule that lands nowhere in two years is a typo (month 13, February 30th, …).
    const year = parseDate(from).year
    if (!localHolidayDates([h], year).size && !localHolidayDates([h], year + 1).size) {
      issues.push({ level: 'warning', message: `Local holiday "${h.name.en}" never lands on a date` })
    }
  }
  const custom = schedule.settings.zmanim?.custom ?? []
  for (const c of custom) {
    const problem = customZmanProblem(c, custom)
    if (problem) issues.push({ level: 'error', message: problem })
  }
  const zmanim = new Set<string>([...ZMAN_IDS, ...custom.map((c) => c.id)])
  const known = new Set([...ids, ...schedule.exceptions.flatMap((x) => (x.type === 'add' ? [x.event.id] : []))])

  for (const e of schedule.events) {
    if (e.kind === 'tefila' && !TEFILA_TYPES.includes(e.tefila!)) {
      issues.push({ level: 'error', eventId: e.id, message: `Minyan "${e.name.en}" needs its tefila: Shacharis, Mincha, Maariv, Mincha/Maariv or Selichos` })
    }
    if (e.tefila === 'selichos' && !SELICHOS_NUSACHIM.includes(e.nusach!)) {
      issues.push({ level: 'error', eventId: e.id, message: `Selichos "${e.name.en}" needs its nusach: Ashkenaz or Sefard` })
    }
    if (e.nusach && e.tefila !== 'selichos') {
      issues.push({ level: 'warning', eventId: e.id, message: `"${e.name.en}" isn't a selichos minyan, so its nusach is ignored` })
    }
    if (e.kind !== 'tefila' && e.tefila) {
      issues.push({ level: 'warning', eventId: e.id, message: `"${e.name.en}" isn't a minyan but has a tefila` })
    }
    e.rules.forEach((rule, i) => {
      const bad = (d?: string) => d !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(d)
      if (bad(rule.from) || bad(rule.to)) {
        issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} has a start or end that isn't a date (YYYY-MM-DD)` })
      } else if (rule.from && rule.to && rule.from > rule.to) {
        issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} ends before it starts` })
      }
      if (rule.when && conditionIsEmpty(rule.when)) {
        issues.push({ level: 'warning', eventId: e.id, message: `Rule ${i + 1} never applies` })
      }
      for (const ref of rule.when ? conditionRefs(rule.when, 'localHoliday') : []) {
        if (!localIds.has(ref)) issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} uses unknown local holiday "${ref}"` })
      }
      // A tag or holiday name that matches nothing would quietly never apply, so the day falls to a later rule.
      for (const ref of rule.when ? conditionRefs(rule.when, 'tag') : []) {
        if (!TAGS.includes(ref)) {
          const id = localFor(ref)
          const local = id ? ` (it's a local holiday: use { localHoliday: "${id}" })` : ''
          issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} uses unknown day tag "${ref}"${local}` })
        }
      }
      for (const ref of rule.when ? conditionRefs(rule.when, 'holiday') : []) {
        if (isKnownHoliday(ref)) continue
        const local = localFor(ref)
        const hint = local
          ? ` (it's a local holiday: use { localHoliday: "${local}" })`
          : ' (use a Hebcal name such as "Sukkot", "Shavuot", "Erev Yom Kippur", "Asara B\'Tevet" or "Pesach VII")'
        issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} uses unknown holiday "${ref}"${hint}` })
      }
      const tested = rule.when ? conditionTimes(rule.when) : []
      for (const ref of [...(rule.time ? eventRefs(rule.time) : []), ...(rule.end ? eventRefs(rule.end) : []), ...tested.flatMap((t) => eventRefs(t))]) {
        if (!known.has(ref)) issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} uses unknown event "${ref}"` })
      }
      for (const ref of [...(rule.time ? eventRefs(rule.time, [], 'zman') : []), ...(rule.end ? eventRefs(rule.end, [], 'zman') : []), ...tested.flatMap((t) => eventRefs(t, [], 'zman'))]) {
        if (!zmanim.has(ref)) issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} uses unknown zman "${ref}"` })
      }
      if (rule.untimed && (!rule.relative || 'between' in rule.relative)) {
        issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} has no time, so it needs to be "after" or "before" another event` })
      }
      for (const ref of rule.relative ? relativeRefs(rule.relative) : []) {
        if (!known.has(ref)) issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} is said by unknown event "${ref}"` })
        else if (ref === e.id) issues.push({ level: 'error', eventId: e.id, message: `Rule ${i + 1} is said by its own event` })
      }
    })
    for (const p of detailProblems(e)) issues.push({ ...p, eventId: e.id })
  }
  for (const x of schedule.exceptions) {
    if (x.type === 'add') for (const p of detailProblems(x.event)) issues.push({ ...p, exceptionId: x.id, date: x.date })
  }

  const added = new Map(
    schedule.exceptions.flatMap((x): [string, Extract<Exception, { type: 'add' }>][] => (x.type === 'add' ? [[x.event.id, x]] : [])),
  )
  for (const n of schedule.notices) {
    const what = `${n.kind} "${(n.title ?? n.text).en.slice(0, 40)}"`
    if (!NOTICE_KINDS.includes(n.kind)) {
      issues.push({ level: 'error', date: n.from, message: `Notice of unknown kind "${n.kind}"` })
      continue
    }
    if (n.to && n.to < n.from) issues.push({ level: 'error', date: n.from, message: `The ${what} ends before it starts` })
    if (n.eventId && !known.has(n.eventId)) {
      issues.push({ level: 'warning', date: n.from, message: `The ${what} is for an event that doesn't exist ("${n.eventId}")` })
    }
    if (n.category && n.kind !== 'announcement') issues.push({ level: 'warning', date: n.from, message: `The ${what} isn't an announcement, so it has no category` })
    else if (n.category && !schedule.settings.noticeCategories?.some((c) => c.id === n.category)) {
      issues.push({ level: 'warning', date: n.from, message: `The ${what} is filed under a category that doesn't exist ("${n.category}")` })
    }
    if (n.sponsors && n.kind !== 'sponsor') issues.push({ level: 'warning', date: n.from, message: `The ${what} isn't a sponsorship` })
    if (n.sponsors && n.eventId) issues.push({ level: 'warning', date: n.from, message: `The ${what} sponsors an event and the ${n.sponsors} both` })
    const event = n.eventId ? added.get(n.eventId) : undefined
    if (n.kind === 'reminder' && event && event.date < n.from) {
      issues.push({ level: 'warning', date: n.from, message: `The ${what} starts after its event (${event.date})` })
    }
    if (n.link !== undefined && !isLink(n.link)) {
      issues.push({ level: 'warning', date: n.from, message: `The ${what} has a link that isn't an https address` })
    }
    for (const l of n.links ?? []) {
      if (!isLink(l.url)) {
        issues.push({ level: 'warning', date: n.from, message: `The ${what} has a QR link that isn't an https address` })
      }
      if (!l.title.en.trim() && !l.title.he?.trim()) {
        issues.push({ level: 'warning', date: n.from, message: `The ${what} has a QR link without a title` })
      }
    }
  }

  const cal = new Calendar(schedule)
  const errorsSeen = new Set<string>()
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    for (const o of cal.occurrences(date, { includeInternal: true })) {
      if (o.error && !errorsSeen.has(`${o.eventId}:${o.error}`)) {
        errorsSeen.add(`${o.eventId}:${o.error}`)
        issues.push({ level: 'error', eventId: o.eventId, date, message: o.error })
      }
      if (o.endMinutes !== undefined && o.minutes !== null && o.endMinutes <= o.minutes && !errorsSeen.has(`${o.eventId}:end`)) {
        errorsSeen.add(`${o.eventId}:end`)
        issues.push({ level: 'warning', eventId: o.eventId, date, message: `"${o.name.en}" ends before it starts` })
      }
    }
  }

  for (const x of schedule.exceptions) {
    if (x.type === 'add') continue
    if (!known.has(x.eventId)) {
      issues.push({ level: 'warning', exceptionId: x.id, date: x.date, message: `Exception for a deleted event "${x.eventId}"` })
      continue
    }
    // Would the event have happened that day without its exceptions?
    const bare = new Calendar({ ...schedule, exceptions: [] }).resolve(x.eventId, x.date)
    if (bare.minutes === null && x.type !== 'retime') {
      issues.push({
        level: 'warning',
        exceptionId: x.id,
        eventId: x.eventId,
        date: x.date,
        message: `"${x.eventId}" doesn't happen on ${x.date} anyway; this exception does nothing`,
      })
    }
  }
  return issues
}
