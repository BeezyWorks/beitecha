import {
  applyOperation,
  computeDays,
  foldName,
  type Notice,
  type Operation,
  type Schedule,
} from '@beitecha/engine'

import type { Bulletin, NewsItem } from './parse'

/** What differs between shuls. Names, not ids, so it reads. */
export const YOUNG_ISRAEL = {
  sponsorships: {
    'hashkama kiddush': 'Hashkama Kiddush',
    'main kiddush': 'Kiddush',
    'seudah shlishit': 'Seudah Shlishit',
    'v’shinantam': 'V’Shinantam',
  } as Record<string, string>,
  categories: {
    community: 'Community News',
    jsu: 'School News',
    school: 'School News',
    womens: "Women's Division",
  } as Partial<Record<NewsItem['section'], string>>,
}

export interface Plan {
  add: { op: Operation; what: string }[]
  /** Already in Beitecha. */
  already: string[]
  /** Needs a person: close to something there, or the API would refuse it. */
  review: string[]
  times: string[]
}

const words = (s: string) =>
  new Set(
    foldName(s)
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  )

/** The share of the shorter text's words that the other one has too. */
export function overlap(a: string, b: string): number {
  const [x, y] = [words(a), words(b)]
  if (!x.size || !y.size) return 0
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size)
}

const SAME = 0.8
const text = (v?: { en?: string; he?: string }) => v?.en || v?.he || ''
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/** The last date a notice mentions ("December 23rd", "March 14, 2027"), else the end of the bulletin's week. */
export function lastDay(body: string, from: string, fallback: string): string {
  const months = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
  ]
  const found = [
    ...body.matchAll(
      new RegExp(
        `\\b(${months.join('|')})\\s+(\\d{1,2})(?:\\s*(?:st|nd|rd|th))?(?:,?\\s+(\\d{4}))?`,
        'gi',
      ),
    ),
  ].map((m) => {
    const month = months.indexOf(m[1].toLowerCase())
    const make = (year: number) =>
      new Date(Date.UTC(year, month, Number(m[2]))).toISOString().slice(0, 10)
    if (m[3]) return make(Number(m[3]))
    const year = Number(from.slice(0, 4))
    return make(year) < shift(from, -30) ? make(year + 1) : make(year)
  })
  const last = found.sort().at(-1)
  if (!last || last < from) return fallback
  return last > shift(from, 90) ? shift(from, 90) : last
}

export function plan(
  bulletin: Bulletin,
  start: Schedule,
  connectionId: string,
  config = YOUNG_ISRAEL,
): Plan {
  const out: Plan = { add: [], already: [], review: [], times: [] }
  // The day the bulletin goes out: the Friday before its Shabbos.
  const today = shift(bulletin.from, -1)
  let schedule = start

  /** Dry-runs the operation, so the API's own rules and limits apply. */
  const propose = (op: Operation, what: string) => {
    const result = applyOperation(schedule, op, { today, connectionId })
    if ('error' in result)
      out.review.push(`${what}: Beitecha would refuse it (${result.error.message})`)
    else {
      schedule = result.schedule
      out.add.push({ op, what })
    }
  }

  const notices = () => schedule.notices as Notice[]

  for (const body of bulletin.announcementSponsors) {
    const there = notices().find(
      (n) =>
        n.kind === 'sponsor' &&
        n.sponsors === 'notices' &&
        n.from === bulletin.from &&
        overlap(text(n.text), body) >= SAME,
    )
    if (there) out.already.push(`Announcement sponsor: ${body}`)
    else
      propose(
        {
          op: 'sponsor.create',
          sponsors: 'notices',
          from: bulletin.from,
          to: bulletin.to,
          text: body,
        },
        `Announcement sponsor: ${body}`,
      )
  }

  for (const s of bulletin.sponsorships) {
    const what = `${s.label}: ${s.text}`
    const name = config.sponsorships[foldName(s.label)]
    const event = schedule.events.find((e) => name && foldName(text(e.name)) === foldName(name))
    if (!event) {
      out.review.push(`${what}: no event in Beitecha is set up for "${s.label}"`)
      continue
    }
    const there = notices().find(
      (n) => n.kind === 'sponsor' && n.eventId === event.id && n.from === bulletin.shabbos,
    )
    if (there) {
      const theirs = [text(there.sponsoredBy), text(there.inHonorOf), text(there.text)].join(' ')
      if (overlap(theirs, s.text) >= SAME && words(theirs).size > words(s.text).size / 2)
        out.already.push(what)
      else
        out.review.push(
          `${what}\n      Beitecha already has: ${text(there.sponsoredBy)} / ${text(there.text)}`,
        )
    } else
      propose(
        { op: 'sponsor.create', eventId: event.id, date: bulletin.shabbos, text: s.text },
        what,
      )
  }

  for (const y of bulletin.yahrzeits) {
    const what = `Yahrzeit ${y.day}/${y.month} ${y.name}`
    const same = (schedule.yahrzeits ?? []).find(
      (p) => foldName(text(p.displayName)) === foldName(y.name),
    )
    if (!same)
      propose(
        { op: 'yahrzeit.add', displayName: y.name, hebrew: { day: y.day, month: y.month } },
        what,
      )
    else if (same.hebrew.day === y.day && same.hebrew.month === y.month) out.already.push(what)
    else out.review.push(`${what}: Beitecha has ${same.hebrew.day}/${same.hebrew.month}`)
  }

  const listed = new Set<string>()
  const known = new Set((start.cholim ?? []).map((c) => foldName(c.name.he || c.name.en)))
  for (const name of bulletin.cholim) {
    const key = foldName(name)
    if (listed.has(key)) {
      out.review.push(`Refuah: ${name} is in the bulletin twice`)
      continue
    }
    listed.add(key)
    if (known.has(key)) out.already.push(`Refuah: ${name}`)
    else propose({ op: 'cholim.add', name: { en: '', he: name } }, `Refuah: ${name}`)
  }
  for (const c of start.cholim ?? [])
    if (!listed.has(foldName(c.name.he || c.name.en)))
      out.review.push(`Refuah: ${c.name.he || c.name.en} is in Beitecha but not in this bulletin`)

  const friday = today
  for (const item of bulletin.news) {
    const what = `${item.title || 'Notice'}: ${item.text}`
    const live = notices().filter((n) => n.kind !== 'sponsor')
    const titled =
      item.title && item.section !== 'mazalTov'
        ? live.find((n) => foldName(text(n.title)) === foldName(item.title))
        : undefined
    const there = titled ?? live.find((n) => overlap(text(n.text), item.text) >= 0.6)
    if (there) {
      if (overlap(text(there.text), item.text) >= SAME) out.already.push(what)
      else
        out.review.push(
          `${what}\n      Beitecha has a different "${text(there.title)}": ${text(there.text)}`,
        )
      continue
    }
    const link = item.text.match(/https?:\/\/[^\s,]+[^\s,.)]/)?.[0]
    const category = schedule.settings.noticeCategories?.find(
      (c) => text(c.name) === config.categories[item.section],
    )?.id
    const kind =
      item.section === 'mazalTov'
        ? 'simcha'
        : item.section === 'condolence'
          ? 'condolence'
          : 'announcement'
    propose(
      {
        op: 'notice.create',
        kind,
        ...(item.title && { title: item.title }),
        text: item.text,
        from: friday,
        to: lastDay(item.text, friday, bulletin.to),
        ...(category && kind === 'announcement' && { category }),
        ...(link && { link }),
      },
      what,
    )
  }

  out.times = compareTimes(bulletin, start)
  return out
}

/** Nothing is written for a time: each one is checked against what Beitecha computes. */
export function compareTimes(bulletin: Bulletin, schedule: Schedule): string[] {
  const days = computeDays(schedule, shift(bulletin.from, -1), bulletin.to, { lang: 'en' }).days
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const clock = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`
  return bulletin.times
    .filter(
      (t) =>
        !/zman|netz|\bends\b|\bbegins\b|dawn|not after|no later|^candle lighting/i.test(t.label),
    )
    .flatMap((t) =>
      t.dates.flatMap((date) => {
        const events =
          days.find((d) => d.date === date)?.events.filter((e) => e.time && !e.cancelled) ?? []
        const at = minutes(t.time)
        if (events.some((e) => e.time!.minutes === at)) return []
        const near = [...events].sort(
          (a, b) => Math.abs(a.time!.minutes - at) - Math.abs(b.time!.minutes - at),
        )[0]
        const nearest = near
          ? `nearest is ${near.name} at ${clock(near.time!.minutes)}`
          : 'nothing that day'
        return [`${date} ${t.label}: bulletin ${clock(at)}, ${nearest}`]
      }),
    )
}
