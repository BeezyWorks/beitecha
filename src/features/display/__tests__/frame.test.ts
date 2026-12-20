import { Calendar, starterSchedule, type DateString } from '@beitecha/engine'

import { holyDay, isLocked, LOCK_MARGIN } from '../frame/lock'
import { bodyAt, moonPath, skyAt, starlight } from '../frame/solar'
import { isPast, rowStates, type Row } from '../frame/parts'
import { pageAt } from '../frame/turns'
import { pretendTime } from '../frame/pretend'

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
  it('has the sun on the horizon at sunrise and at shkia, and the moon between', () => {
    expect(bodyAt(z, 435)).toEqual({ sun: true, along: 0 })
    expect(bodyAt(z, 1004)).toEqual({ sun: true, along: 1 })
    expect(bodyAt(z, 1005).sun).toBe(false)
    expect(bodyAt(z, 434).along).toBeGreaterThan(0.99)
  })
  it('has stars only at night, and the same sky either side of midnight', () => {
    expect(starlight(z, 720)).toBe(0)
    expect(starlight(z, 1100)).toBe(1)
    expect(starlight(z, 100)).toBe(1)
    expect(skyAt(z, 1439)).toEqual(skyAt(z, 0))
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
