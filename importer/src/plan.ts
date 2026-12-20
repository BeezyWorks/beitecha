import {
  applyOperation,
  computeDays,
  foldName,
  type Notice,
  type Operation,
  type Schedule,
} from '@beitecha/engine'

import type { Bulletin, NewsItem } from './parse'
import { splitSponsor, splitSponsors, type SponsorLine } from './sponsor'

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

export interface Change {
  op: Operation
  what: string
}
export interface Plan {
  add: Change[]
  /** Changes to something an earlier bulletin put up. */
  update: Change[]
  /** Already in Beitecha. */
  already: string[]
  /** Needs a person: close to something there, or the API would refuse it. */
  review: string[]
  times: string[]
}

export interface PlanOptions {
  /** The connection that writes. What it created, and nobody has edited since, it may update. */
  connectionId: string
  /** The shul's today. Default: the day before the bulletin starts, when it goes out. */
  today?: string
  /** What the connection last wrote to each notice, by id: a notice that differs was edited by hand. */
  written?: Map<string, string>
  /** Sponsorships and announcements only: no yahrzeits, refuah names or times. */
  announcementsOnly?: boolean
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

/** A long link breaks the lobby screen's layout: the text names the site, and the notice carries the link. */
export function tidyLinks(body: string): { text: string; link?: string } {
  const url = /\b(?:https?:\/\/|www\.)[^\s,]+[^\s,.;:)]/g
  const first = body.match(url)?.[0]
  const text = body.replace(url, (u) =>
    u.length > 40 ? u.replace(/^(https?:\/\/)?(www\.)?/, '').split(/[/?#]/)[0] : u,
  )
  return { text, ...(first && { link: first.startsWith('http') ? first : `https://${first}` }) }
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

/** All a notice says: a sponsorship with a sponsor named keeps the name apart from its text. */
export const said = (n: Notice) => [text(n.sponsoredBy), text(n.text)].filter(Boolean).join(' ')

const saidBy = (s: SponsorLine) =>
  s.sponsoredBy ? [s.sponsoredBy, s.dedication].filter(Boolean).join(' ') : s.line
const shown = (s: SponsorLine) =>
  s.sponsoredBy ? [s.sponsoredBy, s.dedication].filter(Boolean).join(' / ') : s.line
const fields = (s: SponsorLine) =>
  s.sponsoredBy
    ? { sponsoredBy: s.sponsoredBy, ...(s.dedication && { inHonorOf: s.dedication }) }
    : { text: s.line }

export function plan(
  bulletin: Bulletin,
  start: Schedule,
  options: PlanOptions,
  config = YOUNG_ISRAEL,
): Plan {
  const out: Plan = { add: [], update: [], already: [], review: [], times: [] }
  const { connectionId, written } = options
  const today = options.today ?? shift(bulletin.from, -1)
  let schedule = start

  /** Dry-runs the operation, so the API's own rules and limits apply. */
  const propose = (op: Operation, what: string, list: Change[] = out.add) => {
    const result = applyOperation(schedule, op, { today, connectionId })
    if ('error' in result)
      out.review.push(`${what}: Beitecha would refuse it (${result.error.message})`)
    else {
      schedule = result.schedule
      list.push({ op, what })
    }
  }

  const notices = () => schedule.notices as Notice[]
  const ours = (n: Notice) => {
    if (n.origin?.connectionId !== connectionId) return false
    const last = written?.get(n.id)
    return last === undefined || squash(last) === squash(said(n))
  }
  /** Notices already spoken for, so two items under one heading don't overwrite each other. */
  const taken = new Set<string>()

  for (const raw of bulletin.announcementSponsors) {
    const sponsor = splitSponsor(tidyLinks(raw).text)
    const body = saidBy(sponsor)
    const what = `Announcement sponsor: ${shown(sponsor)}`
    const there = notices().find(
      (n) =>
        !taken.has(n.id) &&
        n.kind === 'sponsor' &&
        n.sponsors === 'notices' &&
        n.from === bulletin.from &&
        overlap(said(n), body) >= SAME,
    )
    if (!there) {
      propose(
        {
          op: 'sponsor.create',
          sponsors: 'notices',
          from: bulletin.from,
          to: bulletin.to,
          ...fields(sponsor),
        },
        what,
      )
      continue
    }
    taken.add(there.id)
    if (ours(there) && squash(said(there)) !== squash(body))
      propose(
        {
          op: 'sponsor.update',
          id: there.id,
          sponsoredBy: null,
          inHonorOf: null,
          ...fields(sponsor),
        },
        what,
        out.update,
      )
    else out.already.push(what)
  }

  for (const s of bulletin.sponsorships) {
    const sponsors = splitSponsors(tidyLinks(s.text).text, true)
    const whole = `${s.label}: ${sponsors.map(shown).join(' + ')}`
    const name = config.sponsorships[foldName(s.label)]
    const event = schedule.events.find((e) => name && foldName(text(e.name)) === foldName(name))
    if (!event) {
      out.review.push(`${whole}: no event in Beitecha is set up for "${s.label}"`)
      continue
    }
    const there = () =>
      notices().filter(
        (n) => n.kind === 'sponsor' && n.eventId === event.id && n.from === bulletin.shabbos,
      )
    // What is already there word for word first, so an update doesn't land on another sponsor's entry.
    const rest = sponsors.filter((sponsor) => {
      const same = there().find(
        (n) => !taken.has(n.id) && squash(said(n)) === squash(saidBy(sponsor)),
      )
      if (same) {
        taken.add(same.id)
        out.already.push(`${s.label}: ${shown(sponsor)}`)
      }
      return !same
    })
    for (const sponsor of rest) {
      const body = saidBy(sponsor)
      const what = `${s.label}: ${shown(sponsor)}`
      const old = there().find((n) => !taken.has(n.id) && ours(n))
      const theirs = there().filter((n) => !taken.has(n.id) && !ours(n))
      if (old) {
        taken.add(old.id)
        propose(
          {
            op: 'sponsor.update',
            id: old.id,
            sponsoredBy: null,
            inHonorOf: null,
            ...fields(sponsor),
          },
          what,
          out.update,
        )
      } else if (theirs.length) {
        const all = theirs.map((n) => [said(n), text(n.inHonorOf)].join(' ')).join(' ')
        if (overlap(all, body) >= SAME && words(all).size > words(body).size / 2)
          out.already.push(what)
        else
          out.review.push(
            `${what}\n      Left alone, Beitecha already has: ${theirs.map((n) => [text(n.sponsoredBy), text(n.text)].filter(Boolean).join(' / ')).join(' + ')}`,
          )
      } else {
        const before = out.add.length
        propose(
          {
            op: 'sponsor.create',
            eventId: event.id,
            date: bulletin.shabbos,
            ...fields(sponsor),
            ...(there().length && { also: true }),
          },
          what,
        )
        if (out.add.length > before) taken.add(schedule.notices.at(-1)!.id)
      }
    }
    for (const n of there())
      if (!taken.has(n.id) && ours(n))
        out.review.push(`${s.label}: ${said(n)} is in Beitecha but no longer in the bulletin`)
  }

  cancellations(bulletin, schedule, out, propose)

  if (!options.announcementsOnly) people(bulletin, start, out, propose)

  for (const item of bulletin.news) {
    const { text: body, link } = tidyLinks(item.text)
    const what = `${item.title || 'Notice'}: ${body}`
    const live = notices().filter((n) => n.kind !== 'sponsor' && !taken.has(n.id))
    // "Mazal Tov" heads many different notices; any other heading names one.
    const named = item.title && item.section !== 'mazalTov' && item.section !== 'condolence'
    const there =
      (named ? live.find((n) => foldName(text(n.title)) === foldName(item.title)) : undefined) ??
      live.find((n) => overlap(text(n.text), body) >= SAME)
    const to = lastDay(item.text, today, bulletin.to < today ? today : bulletin.to)
    if (there) {
      taken.add(there.id)
      const same = squash(text(there.text)) === squash(body)
      const runsOut = (there.to ?? there.from) < to
      if (ours(there) && (!same || runsOut))
        propose(
          { op: 'notice.update', id: there.id, text: body, from: today, to, ...(link && { link }) },
          what,
          out.update,
        )
      else if (same || overlap(text(there.text), body) >= SAME) out.already.push(what)
      else
        out.review.push(
          `${what}\n      Left alone, Beitecha has its own "${text(there.title)}": ${text(there.text)}`,
        )
      continue
    }
    const category = schedule.settings.noticeCategories?.find(
      (c) => text(c.name) === config.categories[item.section],
    )?.id
    const kind =
      item.section === 'mazalTov'
        ? 'simcha'
        : item.section === 'condolence'
          ? 'condolence'
          : 'announcement'
    const before = out.add.length
    propose(
      {
        op: 'notice.create',
        kind,
        ...(item.title && { title: item.title }),
        text: body,
        from: today,
        to,
        ...(category && kind === 'announcement' && { category }),
        ...(link && { link }),
      },
      what,
    )
    if (out.add.length > before) taken.add(schedule.notices.at(-1)!.id)
  }

  if (!options.announcementsOnly) out.times = compareTimes(bulletin, start)
  return out
}

/** Shared words over the longer name's: "Pre-Mincha Shiur" is not "Mincha". */
const likeness = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)]
  if (!x.size || !y.size) return 0
  return [...x].filter((w) => y.has(w)).length / Math.max(x.size, y.size)
}

/** "No shiur this week": the event of that name, on that day, is cancelled in Beitecha too. */
function cancellations(
  bulletin: Bulletin,
  schedule: Schedule,
  out: Plan,
  propose: (op: Operation, what: string) => void,
) {
  if (!bulletin.cancelled.length) return
  const days = computeDays(schedule, shift(bulletin.from, -1), bulletin.to, { lang: 'en' }).days
  for (const c of bulletin.cancelled)
    for (const date of c.dates) {
      const what = `Cancelled: ${c.label} on ${date} (“${c.note}”)`
      const scored = (days.find((d) => d.date === date)?.events ?? [])
        .map((e) => ({ e, score: likeness(e.name, c.label) }))
        .filter((s) => s.score >= 0.6)
        .sort((a, b) => b.score - a.score)
      if (!scored.length) {
        out.review.push(`${what}: Beitecha has nothing by that name that day`)
        continue
      }
      if (scored[1] && scored[1].score === scored[0].score) {
        out.review.push(
          `${what}: more than one event in Beitecha could be it (${scored.map((s) => s.e.name).join(', ')})`,
        )
        continue
      }
      const { e } = scored[0]
      if (e.cancelled) out.already.push(what)
      else propose({ op: 'change.cancel', ref: e.ref }, what)
    }
}

/** Yahrzeits and refuah names. */
function people(
  bulletin: Bulletin,
  start: Schedule,
  out: Plan,
  propose: (op: Operation, what: string) => void,
) {
  for (const y of bulletin.yahrzeits) {
    const what = `Yahrzeit ${y.day}/${y.month} ${y.name}`
    const same = (start.yahrzeits ?? []).find(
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
