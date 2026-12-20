import { Calendar, starterSchedule, type DateString } from '@beitecha/engine'

import { headlines } from '../frame/headlines'
import { holyDay, isHeld, isLocked, LOCK_MARGIN } from '../frame/lock'
import { urgentNotices } from '../frame/Banner'
import { dialArc, moonPath, onDial, skyAt } from '../frame/solar'
import { isPast, rowStates, type Row } from '../frame/parts'
import { chanukahDay, hebrewDate, omerDay, sponsorLines } from '../frame/panels'
import { evenPages, newsPages, pageAt } from '../frame/turns'
import { pretendTime } from '../frame/pretend'
import { makeT } from '@/features/luach/language'

const location = {
  latitude: 38.6655,
  longitude: -90.3493,
  timeZone: 'America/Chicago',
  israel: false,
}
const calendar = new Calendar({
  ...starterSchedule({ location } as never),
  settings: { location },
})
const h = (n: number, m = 0) => n * 60 + m
/** Yesterday, then today and the days after. */
const from = (today: DateString) => {
  const [y, m, d] = today.split('-').map(Number)
  return calendar.range(new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10), 10)
}
const locked = (today: DateString, minutes: number) => isLocked(from(today), minutes)

describe('isLocked', () => {
  it('locks shortly before candle lighting and opens at Havdalah', () => {
    const friday = from('2026-12-25')[1]
    const shabbos = from('2026-12-26')[1]
    const candles = friday.zmanim.candleLighting!
    const havdalah = shabbos.zmanim.havdalah!
    expect(locked('2026-12-25', candles - LOCK_MARGIN - 1)).toBe(false)
    expect(locked('2026-12-25', candles - LOCK_MARGIN)).toBe(true)
    expect(locked('2026-12-26', h(0))).toBe(true)
    expect(locked('2026-12-26', havdalah - 1)).toBe(true)
    expect(locked('2026-12-26', havdalah)).toBe(false)
    expect(locked('2026-12-23', h(17))).toBe(false)
  })
  it('keeps two days of Yom Tov, and Yom Tov into Shabbos, as one stretch', () => {
    // Pesach 5787: Thursday and Friday, then Shabbos.
    expect(locked('2027-04-21', h(12))).toBe(false)
    expect(locked('2027-04-21', h(20))).toBe(true)
    for (const day of ['2027-04-22', '2027-04-23']) {
      for (const at of [h(0), h(12), h(20, 45), h(23, 59)]) expect(locked(day, at)).toBe(true)
    }
    expect(locked('2027-04-24', h(12))).toBe(true)
    expect(locked('2027-04-24', h(23))).toBe(false)
  })
  it('keeps the second day of Shavuos and Simchas Torah, as outside Israel', () => {
    expect(locked('2027-06-12', h(12))).toBe(true)
    expect(locked('2027-10-24', h(12))).toBe(true)
  })
  it('covers Yom Kippur but not a fast or Chol Hamoed', () => {
    expect(locked('2027-10-11', h(12))).toBe(true)
    expect(locked('2027-10-06', h(12))).toBe(false)
    expect(locked('2027-10-19', h(12))).toBe(false)
  })
})

describe('holyDay', () => {
  it('is the coming one, the current one until it ends, then the next', () => {
    expect(holyDay(from('2026-12-23'), h(12))?.day.date).toBe('2026-12-26')
    expect(holyDay(from('2026-12-26'), h(12))?.day.date).toBe('2026-12-26')
    expect(holyDay(from('2026-12-26'), h(22))?.day.date).toBe('2027-01-02')
    expect(holyDay(from('2027-04-22'), h(12))?.day.date).toBe('2027-04-22')
    expect(holyDay(from('2027-04-22'), h(22))?.day.date).toBe('2027-04-23')
  })
})

describe('the sky', () => {
  const z = { alos: 350, sunrise: 435, chatzos: 715, sunset: 1004, tzeis: 1050 }
  it('has the same sky either side of midnight', () => {
    expect(skyAt(z, 1439)).toEqual(skyAt(z, 0))
  })
  it('has noon at the top of the dial, midnight at the bottom and the morning on the left', () => {
    expect(onDial(h(12), 0, 0, 10).y).toBeCloseTo(-10)
    expect(onDial(0, 0, 0, 10).y).toBeCloseTo(10)
    expect(onDial(h(6), 0, 0, 10).x).toBeCloseTo(-10)
    expect(dialArc(h(5), h(20), 0, 0, 10)).toContain('A10 10 0 1 1')
    expect(dialArc(h(8), h(17), 0, 0, 10)).toContain('A10 10 0 0 1')
  })
  it('lights the right of the moon early in the month and the left late', () => {
    expect(moonPath(5, 10)).toContain('0 0 1 0 10')
    expect(moonPath(24, 10)).toContain('0 0 0 0 10')
  })
})

describe('rows', () => {
  const row = (minutes: number, untimed = false): Row => ({
    key: String(minutes),
    name: '',
    time: '',
    minutes,
    untimed,
  })
  it('keeps the kiddush after Shacharis ahead while Shacharis goes on, without calling it next', () => {
    const rows = [row(h(9)), row(h(9), true), row(h(16))]
    expect(rowStates(rows, h(10, 30))).toEqual(['past', 'ahead', 'next'])
    expect(rowStates(rows, h(12, 30))).toEqual(['past', 'past', 'next'])
    expect(isPast(rows[0], h(10), 90)).toBe(false)
  })
})

it('reads a pretend time from the address', () => {
  expect(pretendTime('?at=2026-12-25T16:30')).toEqual({ today: '2026-12-25', minutes: h(16, 30) })
  expect(pretendTime('')).toBeUndefined()
})

it('comes back to the schedule after every page of announcements', () => {
  const said = (schedule: number, news: number, steps: number) =>
    Array.from({ length: steps }, (_, i) => {
      const { news: n, page } = pageAt(i, schedule, news)
      return `${n ? 'n' : 's'}${page}`
    }).join(' ')
  expect(said(1, 2, 5)).toBe('s0 n0 s0 n1 s0')
  expect(said(2, 2, 7)).toBe('s0 s1 n0 s0 s1 n1 s0')
  expect(said(1, 0, 2)).toBe('s0 s0')
})

it('takes a sponsor and the dedication from their own fields, and leaves an unnamed one as written', () => {
  const t = makeT('en', undefined, undefined) as never
  const n = { id: 'a', kind: 'sponsor' as const, from: '2026-12-26' }
  expect(
    sponsorLines(t, {
      ...n,
      sponsoredBy: { en: 'The Cohen family' },
      inHonorOf: { en: 'To celebrate a bas mitzvah' },
      text: { en: 'To celebrate a bas mitzvah' },
    }),
  ).toEqual({ name: 'The Cohen family', why: 'To celebrate a bas mitzvah' })
  expect(
    sponsorLines(t, { ...n, text: { en: 'Sponsored by the Cohens in honor of Dov' } }),
  ).toEqual({
    name: '',
    written: 'Sponsored by the Cohens in honor of Dov',
  })
})

it('keeps a heading with its items and leaves room to repeat it on the next page', () => {
  const h1 = { height: 20, heading: true }
  const item = (height: number, again = 20) => ({ height, heading: false, again })
  expect(newsPages([h1, item(50), h1, item(50)], 100)).toEqual([
    [0, 1],
    [2, 3],
  ])
  expect(newsPages([h1, item(70), item(70), item(20)], 100)).toEqual([[0, 1], [2], [3]])
  // Nothing to repeat for a section without a name.
  expect(newsPages([h1, item(70), item(70, 0), item(20)], 100)).toEqual([
    [0, 1],
    [2, 3],
  ])
  // Taller than a page: it stays with its heading, and rolls.
  expect(newsPages([h1, item(300), h1, item(10)], 100)).toEqual([
    [0, 1],
    [2, 3],
  ])
  expect(newsPages([], 100)).toEqual([])
})

it('gives a long schedule as many pages as it needs, about as full as each other', () => {
  const rows = (n: number) => [
    { height: 10, heading: true },
    ...Array.from({ length: n }, () => ({ height: 10, heading: false, again: 10 })),
  ]
  expect(evenPages(rows(9), 100)).toHaveLength(1)
  expect(evenPages(rows(11), 100).map((p) => p.length)).toEqual([7, 5])
  const many = evenPages(rows(40), 100)
  expect(many.flat()).toHaveLength(41)
  expect(Math.min(...many.map((p) => p.length))).toBeGreaterThan(5)
})

describe('headlines', () => {
  const event = (kind: string, minutes: number | null, more = {}) => ({
    eventId: `${kind}${minutes}`,
    name: { en: kind },
    kind,
    minutes,
    cancelled: false,
    source: 'rule',
    ...more,
  })
  const with_ = (date: DateString, events: object[]) => {
    const [, day, after] = from(date)
    return headlines({ ...day, events: events as never }, after)
  }
  it('are the shiur before Mincha, Mincha and Havdalah', () => {
    const shabbos = from('2026-12-26')[1]
    const list = with_('2026-12-26', [
      event('shiur', h(8, 15)),
      event('shiur', h(15, 20)),
      event('tefila', h(16, 20), { tefila: 'mincha' }),
      event('tefila', h(13), { tefila: 'mincha' }),
    ])
    expect(list.map((x) => [x.key, x.minutes])).toEqual([
      ['shiur', h(15, 20)],
      ['mincha', h(16, 20)],
      ['tzeis', shabbos.zmanim.havdalah],
    ])
  })
  it('leave out what is cancelled or far from Mincha, and end a first day at tzeis', () => {
    const list = with_('2027-04-22', [
      event('shiur', h(9)),
      event('shiur', h(18), { cancelled: true }),
      event('tefila', h(19), { tefila: 'mincha' }),
    ])
    expect(list.map((x) => x.key)).toEqual(['mincha', 'tzeis'])
    expect(list[1].minutes).toBe(from('2027-04-22')[1].zmanim.tzeis)
  })
})

it('counts the days of Chanukah and of the Omer', () => {
  expect(
    ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-12', '2026-12-13'].map(chanukahDay),
  ).toEqual([undefined, 0, 1, 8, undefined])
  // A year whose Kislev has only 29 days.
  expect(['2027-12-25', '2028-01-01', '2028-01-02'].map(chanukahDay)).toEqual([1, 8, undefined])
  expect(['2027-04-22', '2027-04-23', '2027-06-10', '2027-06-11'].map(omerDay)).toEqual([
    undefined,
    1,
    49,
    undefined,
  ])
})

it('writes the Hebrew date without geresh or gershayim', () => {
  expect(hebrewDate(from('2026-12-20')[1])).toBe('י טבת תשפז')
  expect(hebrewDate(from('2026-12-21')[1])).toBe('יא טבת תשפז')
})

it('takes new notices until shkia on Friday, then holds what it has until Havdalah', () => {
  const friday = from('2026-12-25')
  const { sunset } = friday[1].zmanim
  expect(isLocked(friday, sunset! - 5)).toBe(true)
  expect(isHeld(friday, sunset! - 5)).toBe(false)
  expect(isHeld(friday, sunset!)).toBe(true)
  const shabbos = from('2026-12-26')
  expect(isHeld(shabbos, 10 * 60)).toBe(true)
  expect(isHeld(shabbos, 22 * 60)).toBe(false)
})

it("puts only urgent notices in the banner, each once, with tonight's from shkia", () => {
  const n = (id: string, urgent?: boolean) => ({
    id,
    urgent,
    kind: 'announcement',
    from: '',
    text: { en: id },
  })
  const day = (...notices: unknown[]) => ({ notices }) as never
  const friday = day(n('eruv', true), n('swap'))
  const ids = (a: never, b: never) => urgentNotices(a, b).map((x) => x.id)
  expect(ids(friday, friday)).toEqual(['eruv'])
  expect(ids(friday, day(n('eruv', true), n('water', true)))).toEqual(['eruv', 'water'])
})
