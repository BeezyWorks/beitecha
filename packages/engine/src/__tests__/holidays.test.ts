import { describe, expect, it } from 'vitest'

import { isKnownHoliday } from '../day'
import { Calendar } from '../schedule'
import type { Condition, Rule, Schedule } from '../types'
import { validate } from '../validate'

/** A St. Louis shul (US civil holidays by its zone) with one Shacharis: `rules`, then 5:45 every other day. */
const shul = (rules: Rule[]): Schedule => ({
  settings: { location: { latitude: 38.66, longitude: -90.33, timeZone: 'America/Chicago', israel: false } },
  events: [
    {
      id: 'shacharis',
      name: { en: 'Shacharis' },
      kind: 'tefila',
      tefila: 'shacharis',
      rules: [...rules, { time: { clock: '05:45' } }],
    },
  ],
  exceptions: [],
  notices: [],
})

const at8 = (when: Condition): Rule => ({ when, time: { clock: '08:00' } })
const time = (s: Schedule, date: string) => {
  const m = new Calendar(s).resolve('shacharis', date).minutes
  return m === null ? null : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}
const errors = (s: Schedule) => validate(s, '2026-12-14', 30).filter((i) => i.level === 'error').map((i) => i.message)

describe('holiday names', () => {
  it('takes Ashkenazi and other spellings', () => {
    // 5787: Tzom Gedaliah 14 Sep, Sukkot 26 Sep, Shmini Atzeret 3 Oct, Asara B'Tevet 20 Dec, Shavuot 11 Jun.
    const cases: [string, string][] = [
      ['Tzom Gedalya', '2026-09-14'],
      ['Succos', '2026-09-26'],
      ['Shmini Atzeres', '2026-10-03'],
      ['Simchas Torah', '2026-10-04'],
      ["Asarah B'Teves", '2026-12-20'],
      ['Shavuos', '2027-06-11'],
      ['Tisha Bav', '2027-08-12'],
      ['Rosh Hashanah', '2026-09-12'],
    ]
    for (const [name, date] of cases) {
      expect([name, time(shul([at8({ holiday: name })]), date)]).toEqual([name, '8:00'])
      expect(isKnownHoliday(name)).toBe(true)
    }
  })

  it('keeps a family name off its erev', () => {
    const s = shul([at8({ holiday: 'Yom Kippur' })])
    expect(time(s, '2026-09-20')).toBe('5:45') // Erev Yom Kippur
    expect(time(s, '2026-09-21')).toBe('8:00')
    expect(time(shul([at8({ holiday: 'Erev Yom Kippur' })]), '2026-09-20')).toBe('8:00')
    const pesach = shul([at8({ holiday: 'Pesach' })])
    expect(time(pesach, '2027-04-21')).toBe('5:45') // Erev Pesach
    expect(time(pesach, '2027-04-22')).toBe('8:00')
    expect(time(pesach, '2027-04-25')).toBe('8:00') // Chol Hamoed
  })

  it('knows Hoshana Raba and Chol Hamoed', () => {
    const hr = shul([at8({ holiday: 'Hoshana Rabbah' })])
    expect(time(hr, '2026-10-02')).toBe('8:00')
    expect(time(hr, '2026-10-01')).toBe('5:45')
    const chm = shul([at8({ holiday: 'Chol Hamoed Pesach' })])
    expect(time(chm, '2027-04-24')).toBe('8:00')
    expect(time(chm, '2027-04-22')).toBe('5:45') // Pesach I
    expect(time(shul([at8({ holiday: 'Chol Hamoed Succos' })]), '2026-09-29')).toBe('8:00')
  })
})

describe('validating day conditions', () => {
  it('rejects a holiday name that never matches, pointing at a local holiday when it is one', () => {
    expect(errors(shul([at8({ holiday: 'Christmas' })]))).toEqual([
      'Rule 1 uses unknown holiday "Christmas" (it\'s a local holiday: use { localHoliday: "christmas" })',
    ])
    expect(errors(shul([at8({ holiday: "New Year's Day" })]))[0]).toMatch(/localHoliday: "new-years-day"/)
    expect(errors(shul([at8({ any: [{ holiday: 'Sukos Day 9' }] })]))[0]).toMatch(/unknown holiday "Sukos Day 9" \(use a Hebcal name/)
  })

  it('rejects an unknown day tag', () => {
    expect(errors(shul([at8({ not: { tag: 'christmas' as never } })]))).toEqual([
      'Rule 1 uses unknown day tag "christmas" (it\'s a local holiday: use { localHoliday: "christmas" })',
    ])
    expect(errors(shul([at8({ tag: 'erevShabbos' })]))).toEqual([])
  })

  it('gives Christmas and New Year 8:00 by local holiday, a Friday rule after it notwithstanding', () => {
    const s = shul([
      at8({ any: [{ localHoliday: 'christmas' }, { localHoliday: 'new-years-day' }] }),
      { when: { tag: 'erevShabbos' }, time: { clock: '06:00' } },
    ])
    expect(errors(s)).toEqual([])
    expect([time(s, '2026-12-25'), time(s, '2027-01-01'), time(s, '2027-01-08')]).toEqual(['8:00', '8:00', '6:00'])
  })
})
