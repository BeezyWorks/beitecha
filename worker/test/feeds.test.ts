import { addDays, todayIn, type Schedule } from '@beitecha/engine'
import { env } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Env } from '../env'
import { mergeFeed, resolveItem, type FeedState, type Incoming } from '../feedMerge'
import { parseFeed, type Fields } from '../feedParse'
import worker from '../index'

const TZ = 'America/New_York'
const TODAY = '2026-03-01'

const ics = (...events: string[][]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join(
    '\r\n',
  )

describe('reading a calendar', () => {
  const parse = (...events: string[][]) => parseFeed(ics(...events), TZ, TODAY)

  it('puts times on the shul’s clock, across a clock change', () => {
    const { items } = parse(
      ['UID:utc', 'SUMMARY:Dinner', 'DTSTART:20260302T000000Z', 'DTEND:20260302T020000Z'],
      ['UID:la', 'SUMMARY:Call', 'DTSTART;TZID=America/Los_Angeles:20260310T170000'],
      ['UID:floating', 'SUMMARY:Class', 'DTSTART:20260311T193000'],
    )
    expect(items.map((i) => [i.fields.date, i.fields.time, i.fields.end])).toEqual([
      ['2026-03-01', '19:00', '21:00'],
      ['2026-03-10', '20:00', null],
      ['2026-03-11', '19:30', null],
    ])
  })

  it('reads a zone the file defines itself', () => {
    const zone = [
      'BEGIN:VTIMEZONE',
      'TZID:Pacific Standard Time',
      'BEGIN:STANDARD',
      'DTSTART:16010101T000000',
      'TZOFFSETFROM:-0800',
      'TZOFFSETTO:-0800',
      'END:STANDARD',
      'END:VTIMEZONE',
    ]
    const text = ics(['UID:a', 'SUMMARY:Call', 'DTSTART;TZID=Pacific Standard Time:20260303T170000']).replace(
      'BEGIN:VEVENT',
      `${zone.join('\r\n')}\r\nBEGIN:VEVENT`,
    )
    expect(parseFeed(text, TZ, TODAY).items[0].fields.time).toBe('20:00')
  })

  it('expands a series with its skipped and moved dates, keyed by day', () => {
    const { items } = parse(
      [
        'UID:w',
        'SUMMARY:Parsha class',
        'DTSTART;TZID=America/New_York:20250105T093000',
        'RRULE:FREQ=WEEKLY;BYDAY=SU',
        'EXDATE;TZID=America/New_York:20260308T093000',
      ],
      [
        'UID:w',
        'SUMMARY:Parsha class',
        'RECURRENCE-ID;TZID=America/New_York:20260315T093000',
        'DTSTART;TZID=America/New_York:20260316T200000',
      ],
    )
    expect(items.slice(0, 3).map((i) => [i.key, i.fields.date, i.fields.time])).toEqual([
      ['w#2026-03-01', '2026-03-01', '09:30'],
      ['w#2026-03-15', '2026-03-16', '20:00'],
      ['w#2026-03-22', '2026-03-22', '09:30'],
    ])
    expect(items.at(-1)!.fields.date <= addDays(TODAY, 90)).toBe(true)
  })

  it('leaves out the past, the cancelled and all-day ones, and tidies text', () => {
    const feed = parse(
      ['UID:old', 'SUMMARY:Old', 'DTSTART:20260101T120000'],
      ['UID:no', 'SUMMARY:Off', 'STATUS:CANCELLED', 'DTSTART:20260305T120000'],
      ['UID:day', 'SUMMARY:Rosh Chodesh', 'DTSTART;VALUE=DATE:20260319'],
      [
        'UID:ok',
        'SUMMARY:Pizza night',
        'DTSTART:20260306T120000',
        'LOCATION:Social Hall',
        'DESCRIPTION:<p>Bring a friend &amp; RSVP https://example.com/rsvp</p>',
        'URL:https://example.com/e',
      ],
    )
    expect(feed.allDay).toBe(1)
    expect(feed.total).toBe(4)
    expect(feed.items.map((i) => i.fields)).toEqual([
      {
        date: '2026-03-06',
        time: '12:00',
        end: null,
        name: 'Pizza night',
        place: 'Social Hall',
        description: 'Bring a friend & RSVP',
        link: 'https://example.com/e',
      },
    ])
  })
})

describe('merging a calendar’s changes', () => {
  const empty = { events: [], exceptions: [], notices: [], settings: {} } as unknown as Schedule
  const fields: Fields = {
    date: '2026-03-10',
    time: '19:00',
    end: null,
    name: 'Dinner',
    place: 'Hall',
    description: '',
    link: '',
  }
  const item = (patch: Partial<Fields> = {}): Incoming => ({
    key: 'a',
    id: 'ics-a',
    recurring: false,
    fields: { ...fields, ...patch },
  })
  const first = () => mergeFeed(empty, {}, [item()], TODAY)
  const entry = (s: Schedule) => s.exceptions.find((x) => x.id === 'ics-a') as any
  const edit = (s: Schedule, patch: object): Schedule => ({
    ...s,
    exceptions: s.exceptions.map((x: any) => (x.id === 'ics-a' ? { ...x, event: { ...x.event, ...patch } } : x)),
  })
  const sync = (from: { schedule: Schedule; state: FeedState }, patch: Partial<Fields> = {}) =>
    mergeFeed(from.schedule, from.state, [item(patch)], TODAY)

  it('adds an event once, and changes nothing the next time', () => {
    const a = first()
    expect(entry(a.schedule)).toMatchObject({
      type: 'add',
      date: '2026-03-10',
      time: { clock: '19:00' },
      event: { id: 'event-ics-a', kind: 'other', name: { en: 'Dinner' }, room: 'Hall' },
    })
    expect(sync(a).schedule).toBe(a.schedule)
  })

  it('takes the calendar’s change to what we haven’t touched, keeping our own', () => {
    const a = first()
    const ours = { schedule: edit(a.schedule, { name: { en: 'Annual Dinner', he: 'x' }, audience: 'men' }), state: a.state }
    const b = sync(ours, { time: '19:30' })
    expect(entry(b.schedule)).toMatchObject({
      time: { clock: '19:30' },
      event: { name: { en: 'Annual Dinner', he: 'x' }, audience: 'men' },
    })
    expect(b.state.a.conflicts).toBeUndefined()
  })

  it('keeps ours and asks when both changed the same part', () => {
    const a = first()
    const b = sync({ schedule: edit(a.schedule, { name: { en: 'Ours' } }), state: a.state }, { name: 'Theirs' })
    expect(entry(b.schedule).event.name.en).toBe('Ours')
    expect(b.state.a.conflicts).toEqual(['name'])
    expect(sync(b, { name: 'Theirs' }).state.a.conflicts).toEqual(['name'])

    expect(entry(resolveItem(b.schedule, b.state, 'a', 'theirs')!.schedule).event.name.en).toBe('Theirs')
    const mine = resolveItem(b.schedule, b.state, 'a', 'mine')!
    expect(sync(mine, { name: 'Theirs' }).state.a.conflicts).toBeUndefined()
    expect(entry(mine.schedule).event.name.en).toBe('Ours')
  })

  it('doesn’t bring back what we deleted, until asked', () => {
    const a = first()
    const b = sync({ schedule: empty, state: a.state }, { time: '20:00' })
    expect(b.schedule.exceptions).toEqual([])
    expect(b.state.a.status).toBe('removed')
    expect(entry(resolveItem(b.schedule, b.state, 'a', 'restore')!.schedule).time).toEqual({ clock: '20:00' })
  })

  it('removes what the calendar dropped, but asks if we had worked on it', () => {
    const a = first()
    expect(mergeFeed(a.schedule, a.state, [], TODAY).schedule.exceptions).toEqual([])

    const sponsored = { ...a.schedule, notices: [{ id: 'n', eventId: 'event-ics-a' }] } as unknown as Schedule
    const b = mergeFeed(sponsored, a.state, [], TODAY)
    expect(entry(b.schedule)).toBeDefined()
    expect(b.state.a.gone).toBe(true)
  })

  it('moves a sponsorship along with its event', () => {
    const a = first()
    const sponsored = {
      ...a.schedule,
      notices: [{ id: 'n', eventId: 'event-ics-a', from: '2026-03-10' }],
    } as unknown as Schedule
    const b = mergeFeed(sponsored, a.state, [item({ date: '2026-03-12' })], TODAY)
    expect(b.schedule.notices[0].from).toBe('2026-03-12')
  })

  it('keeps past events a month, then clears the untouched ones', () => {
    const a = first()
    expect(mergeFeed(a.schedule, a.state, [], '2026-03-20').schedule).toBe(a.schedule)
    expect(mergeFeed(a.schedule, a.state, [], '2026-05-01').schedule.exceptions).toEqual([])
  })

  it('doesn’t list twice an event already typed in', () => {
    const typed = { ...first().schedule }
    typed.exceptions = typed.exceptions.map((x) => ({ ...x, id: 'mine' }))
    const b = mergeFeed(typed, {}, [item()], TODAY)
    expect(b.schedule).toBe(typed)
    expect(b.state.a.status).toBe('detached')
  })
})

describe('connected calendars', () => {
  afterEach(() => vi.restoreAllMocks())
  const testEnv = env as unknown as Env

  async function call(method: string, path: string, body?: unknown, token = 'feedowner') {
    const res = await worker.fetch(
      new Request(`https://beitecha.test${path}`, {
        method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      testEnv,
    )
    return { status: res.status, data: (await res.json()) as any }
  }

  it('connects, syncs, asks and disconnects', async () => {
    const slug = 'feed-shul'
    const location = { latitude: 40, longitude: -74, timeZone: TZ, israel: false }
    await call('POST', '/api/shuls', { slug, profile: { name: { en: 'Feed Shul' } }, location })
    const day = addDays(todayIn(TZ), 7).replaceAll('-', '')
    let summary = 'Dinner'
    const real = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      String(input) === 'https://cal.test/a.ics'
        ? new Response(ics(['UID:a', `SUMMARY:${summary}`, `DTSTART:${day}T190000`]))
        : real(input, init),
    )

    expect((await call('GET', `/api/shuls/${slug}/feeds`, undefined, 'stranger')).status).toBe(403)
    expect((await call('POST', `/api/shuls/${slug}/feeds`, { url: 'http://cal.test/a.ics' })).status).toBe(400)
    const added = await call('POST', `/api/shuls/${slug}/feeds`, { url: 'webcal://cal.test/a.ics' })
    expect(added.data.feeds[0]).toMatchObject({ events: 1, error: null, review: [] })
    const id = added.data.feeds[0].id

    const admin = (await call('GET', `/api/shuls/${slug}/admin`)).data
    const x = admin.schedule.exceptions[0]
    x.event.name.en = 'Annual Dinner'
    await call('PUT', `/api/shuls/${slug}`, { schedule: admin.schedule, baseRevision: admin.revision })
    summary = 'Banquet'
    const synced = await call('POST', `/api/shuls/${slug}/feeds/${id}/sync`)
    expect(synced.data.feeds[0].review).toMatchObject([{ key: 'a', kind: 'conflict', name: 'Annual Dinner' }])

    const settled = await call('POST', `/api/shuls/${slug}/feeds/${id}/resolve`, { key: 'a', choice: 'theirs' })
    expect(settled.data.feeds[0].review).toEqual([])
    const after = (await call('GET', `/api/shuls/${slug}/admin`)).data
    expect(after.schedule.exceptions[0].event.name.en).toBe('Banquet')
    // The address stays out of what the public reads.
    expect(JSON.stringify((await call('GET', `/api/shuls/${slug}`)).data)).not.toContain('cal.test')

    await call('DELETE', `/api/shuls/${slug}/feeds/${id}?events=remove`)
    expect((await call('GET', `/api/shuls/${slug}/admin`)).data.schedule.exceptions).toEqual([])
  })
})
