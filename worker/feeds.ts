import { todayIn, type Schedule } from '@beitecha/engine'

import { requireUser, type User } from './auth'
import type { Env } from './env'
import {
  PARTS,
  fieldsOf,
  findEntry,
  mergeFeed,
  resolveItem,
  same,
  type Choice,
  type FeedState,
  type Incoming,
} from './feedMerge'
import { parseFeed, type Fields, type ParsedFeed } from './feedParse'
import { HttpError, json, readJson } from './http'
import { findShul, requireRole, saveSchedule, shulRecord, type ShulRow } from './shuls'

const MAX_FEEDS = 5
const MAX_BYTES = 3 * 1024 * 1024
/** Feeds a scheduled run gets through; the ones waiting longest go first. */
const PER_RUN = 20

interface FeedRow {
  id: string
  shul_id: string
  url: string
  created_by: string
  synced_at: number | null
  error: string | null
  all_day: number
  state: string
}

/** The address as we'll fetch it: calendar apps hand out `webcal:` ones. */
function feedUrl(input: unknown, env: Env): string {
  let url: URL
  try {
    url = new URL(String(input ?? '').trim().replace(/^webcals?:/i, 'https:'))
  } catch {
    throw new HttpError(400, 'that isn’t a web address')
  }
  if (url.protocol !== 'https:') throw new HttpError(400, 'the address must start with https:// or webcal://')
  if (url.host === new URL(env.PUBLIC_URL).host) throw new HttpError(400, 'that is Beitecha’s own calendar')
  return url.toString()
}

async function download(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { accept: 'text/calendar', 'user-agent': 'Beitecha calendar sync' },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null)
  if (!res) throw new Error('the calendar didn’t answer')
  if (!res.ok || !res.body) throw new Error(`the calendar answered with an error (${res.status})`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      throw new Error('the calendar is too large')
    }
    text += decoder.decode(value, { stream: true })
  }
  text += decoder.decode()
  if (!text.includes('BEGIN:VCALENDAR'))
    throw new Error('that address isn’t a calendar file (look for an “iCal” or “.ics” link)')
  return text
}

async function read(url: string, schedule: Schedule): Promise<ParsedFeed> {
  const text = await download(url)
  const zone = schedule.settings.location.timeZone
  try {
    return parseFeed(text, zone, todayIn(zone))
  } catch {
    throw new Error('the calendar file couldn’t be read')
  }
}

/** Ids come from the feed and the event, so the same one never comes in twice. */
async function withIds(feedId: string, parsed: ParsedFeed): Promise<Incoming[]> {
  return Promise.all(
    parsed.items.map(async (item) => {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${feedId} ${item.key}`))
      const hex = [...new Uint8Array(hash).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
      return { ...item, id: `ics-${hex}` }
    }),
  )
}

/** Saves `change` to the schedule, unless it changes nothing; returns the state that goes with what was saved. */
async function apply(
  env: Env,
  feed: FeedRow,
  userId: string,
  change: (schedule: Schedule) => { schedule: Schedule; state: FeedState },
): Promise<FeedState> {
  let state: FeedState = {}
  const outcome = await saveSchedule<null, 'same'>(
    env,
    feed.shul_id,
    (schedule) => {
      const merged = change(schedule)
      state = merged.state
      return merged.schedule === schedule ? { rejected: 'same' } : { schedule: merged.schedule, result: null }
    },
    { userId },
  )
  if (outcome.status === 'invalid') throw new Error(outcome.message)
  if (outcome.status === 'conflict') throw new Error('the schedule was being edited; try again')
  return state
}

/** Brings a feed up to date. A failure is recorded on the feed and changes nothing else. */
export async function syncFeed(env: Env, feed: FeedRow): Promise<void> {
  try {
    const shul = await env.DB.prepare('SELECT * FROM shuls WHERE id = ?').bind(feed.shul_id).first<ShulRow>()
    if (!shul) return
    const { schedule } = shulRecord(shul)
    const before = JSON.parse(feed.state) as FeedState
    const parsed = await read(feed.url, schedule)
    // A file with nothing in it at all is more likely broken than a shul that cancelled everything.
    if (!parsed.total && Object.keys(before).length) throw new Error('the calendar came back empty')
    const items = await withIds(feed.id, parsed)
    const today = todayIn(schedule.settings.location.timeZone)
    const state = await apply(env, feed, feed.created_by, (s) => mergeFeed(s, before, items, today))
    await env.DB.prepare(
      'UPDATE calendar_feeds SET state = ?, synced_at = ?, error = NULL, all_day = ? WHERE id = ?',
    )
      .bind(JSON.stringify(state), Date.now(), parsed.allDay, feed.id)
      .run()
  } catch (e) {
    await env.DB.prepare('UPDATE calendar_feeds SET synced_at = ?, error = ? WHERE id = ?')
      .bind(Date.now(), e instanceof Error ? e.message : String(e), feed.id)
      .run()
  }
}

/** The scheduled run. */
export async function syncDueFeeds(env: Env): Promise<void> {
  const { results } = await env.DB.prepare('SELECT * FROM calendar_feeds ORDER BY synced_at LIMIT ?')
    .bind(PER_RUN)
    .all<FeedRow>()
  for (const feed of results) await syncFeed(env, feed)
}

// ---------------------------------------------------------------------------
// What the admin sees

export interface ReviewItem {
  key: string
  /** `conflict`: both changed it. `gone`: dropped by the calendar after we changed it. `removed`: deleted here. */
  kind: 'conflict' | 'gone' | 'removed'
  name: string
  date: string
  /** For a conflict, what differs. */
  changes?: { part: (typeof PARTS)[number]; ours: Fields; theirs: Fields }[]
}

/** The questions a feed has for the gabbai, judged against the schedule as it is now. */
function review(state: FeedState, schedule: Schedule): ReviewItem[] {
  const today = todayIn(schedule.settings.location.timeZone)
  const out: ReviewItem[] = []
  for (const [key, item] of Object.entries(state)) {
    const entry = findEntry(schedule, item.id)
    const ours = entry && fieldsOf(entry)
    const named = { key, name: ours?.name ?? item.base.name, date: ours?.date ?? item.base.date }
    if (named.date < today) continue
    if (item.status === 'removed') out.push({ ...named, kind: 'removed' })
    else if (!ours) continue
    else if (item.gone) out.push({ ...named, kind: 'gone' })
    else {
      const changes = (item.conflicts ?? [])
        .filter((part) => !same(part, ours, item.base))
        .map((part) => ({ part, ours, theirs: item.base }))
      if (changes.length) out.push({ ...named, kind: 'conflict', changes })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

async function listed(env: Env, shulId: string): Promise<Response> {
  const shul = await env.DB.prepare('SELECT * FROM shuls WHERE id = ?').bind(shulId).first<ShulRow>()
  const { results } = await env.DB.prepare('SELECT * FROM calendar_feeds WHERE shul_id = ? ORDER BY created_at')
    .bind(shulId)
    .all<FeedRow>()
  const { schedule, revision } = shulRecord(shul!)
  return json({
    revision,
    feeds: results.map((f) => {
      const state = JSON.parse(f.state) as FeedState
      return {
        id: f.id,
        url: f.url,
        syncedAt: f.synced_at,
        error: f.error,
        allDay: f.all_day,
        events: Object.values(state).filter((i) => !i.status && findEntry(schedule, i.id)).length,
        review: review(state, schedule),
      }
    }),
  })
}

// ---------------------------------------------------------------------------
// Handlers

async function member(request: Request, env: Env, slug: string): Promise<{ shul: ShulRow; user: User }> {
  const user = await requireUser(request, env)
  const shul = await findShul(env, slug)
  await requireRole(env, shul, user, 'editor')
  return { shul, user }
}

async function findFeed(env: Env, shulId: string, id: string): Promise<FeedRow> {
  const feed = await env.DB.prepare('SELECT * FROM calendar_feeds WHERE id = ? AND shul_id = ?')
    .bind(id, shulId)
    .first<FeedRow>()
  if (!feed) throw new HttpError(404, 'no such calendar')
  return feed
}

export async function listFeeds(request: Request, env: Env, slug: string): Promise<Response> {
  const { shul } = await member(request, env, slug)
  return listed(env, shul.id)
}

export async function addFeed(request: Request, env: Env, slug: string): Promise<Response> {
  const { shul, user } = await member(request, env, slug)
  const body = await readJson<{ url?: string }>(request, 4096)
  const url = feedUrl(body.url, env)
  const { results } = await env.DB.prepare('SELECT url FROM calendar_feeds WHERE shul_id = ?')
    .bind(shul.id)
    .all<{ url: string }>()
  if (results.some((f) => f.url === url)) throw new HttpError(409, 'that calendar is already connected')
  if (results.length >= MAX_FEEDS) throw new HttpError(400, `at most ${MAX_FEEDS} calendars`)
  // Read it once before keeping it, so a wrong address is said at once.
  await read(url, shulRecord(shul).schedule).catch((e: Error) => {
    throw new HttpError(400, e.message)
  })
  const id = crypto.randomUUID()
  await env.DB.prepare(
    'INSERT INTO calendar_feeds (id, shul_id, url, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(id, shul.id, url, user.id, Date.now())
    .run()
  await syncFeed(env, await findFeed(env, shul.id, id))
  return listed(env, shul.id)
}

export async function syncNow(request: Request, env: Env, slug: string, id: string): Promise<Response> {
  const { shul } = await member(request, env, slug)
  await syncFeed(env, await findFeed(env, shul.id, id))
  return listed(env, shul.id)
}

export async function resolveFeedItem(request: Request, env: Env, slug: string, id: string): Promise<Response> {
  const { shul, user } = await member(request, env, slug)
  const feed = await findFeed(env, shul.id, id)
  const { key, choice } = await readJson<{ key?: string; choice?: Choice }>(request, 4096)
  if (typeof key !== 'string' || !['theirs', 'mine', 'remove', 'keep', 'restore'].includes(choice!))
    throw new HttpError(400, 'key and choice are required')
  const before = JSON.parse(feed.state) as FeedState
  const state = await apply(env, feed, user.id, (schedule) => {
    const resolved = resolveItem(schedule, before, key, choice!)
    if (!resolved) throw new HttpError(409, 'that has already been settled')
    return resolved
  })
  await env.DB.prepare('UPDATE calendar_feeds SET state = ? WHERE id = ?').bind(JSON.stringify(state), id).run()
  return listed(env, shul.id)
}

/** Disconnects. `?events=remove` takes its upcoming events with it; otherwise they stay as ordinary ones. */
export async function removeFeed(request: Request, env: Env, slug: string, id: string, url: URL): Promise<Response> {
  const { shul, user } = await member(request, env, slug)
  const feed = await findFeed(env, shul.id, id)
  if (url.searchParams.get('events') === 'remove') {
    const ids = new Set(Object.values(JSON.parse(feed.state) as FeedState).filter((i) => !i.status).map((i) => i.id))
    await apply(env, feed, user.id, (schedule) => {
      const today = todayIn(schedule.settings.location.timeZone)
      const exceptions = schedule.exceptions.filter((x) => !(ids.has(x.id) && x.date >= today))
      return {
        schedule: exceptions.length === schedule.exceptions.length ? schedule : { ...schedule, exceptions },
        state: {},
      }
    })
  }
  await env.DB.prepare('DELETE FROM calendar_feeds WHERE id = ?').bind(id).run()
  return listed(env, shul.id)
}
