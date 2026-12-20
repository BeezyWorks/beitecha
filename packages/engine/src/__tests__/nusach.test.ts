import { describe, expect, it } from 'vitest'

import { Calendar, nusachNotes, starterSchedule, type DateString } from '..'

const calendar = (israel: boolean) => {
  const location = { latitude: 38.6655, longitude: -90.3493, timeZone: 'America/Chicago', israel }
  return new Calendar({ ...starterSchedule({ location } as never), settings: { location } as never })
}
const chul = calendar(false)
const on = (date: DateString) =>
  nusachNotes(chul.range(date, 1)[0], false)
    .map((n) => n.text.en)
    .join(', ')
const ids = (date: DateString, israel = false) =>
  nusachNotes(calendar(israel).range(date, 1)[0], israel).map((n) => n.id)

describe('nusachNotes outside Israel', () => {
  it('says nothing on an ordinary weekday or Shabbos', () => {
    for (const d of ['2027-01-13', '2027-01-14', '2027-01-16', '2027-07-01']) expect(on(d as DateString)).toBe('')
  })
  it('knows the fasts', () => {
    expect(on('2026-12-20')).toBe('Aneinu, V’sen Tal U’Matar')
    expect(ids('2027-08-12')).toEqual(['aneinu', 'nacheim', 'noTachanun'])
    expect(ids('2027-10-11')).toEqual(['yaalehVyavo', 'hamelechHakadosh']) // Yom Kippur
  })
  it('knows Chanukah, Rosh Chodesh in it, and Purim', () => {
    expect(ids('2026-12-04')).not.toContain('alHanisim')
    expect(ids('2026-12-05')).toEqual(['alHanisim', 'fullHallel']) // Shabbos
    expect(ids('2026-12-10')).toEqual(['yaalehVyavo', 'alHanisim', 'fullHallel', 'noTachanun', 'talUmatar'])
    expect(ids('2026-12-11')).toContain('fullHallel')
    expect(ids('2026-12-12')).toEqual(['alHanisim', 'fullHallel'])
    expect(ids('2026-12-13')).not.toContain('alHanisim')
    expect(ids('2027-03-23')).toEqual(['alHanisim', 'noTachanun'])
    expect(ids('2027-03-24')).toEqual(['noTachanun']) // Shushan Purim
  })
  it('has Half Hallel on Rosh Chodesh and the end of Pesach, Full Hallel on its first two days', () => {
    expect(ids('2027-02-08')).toEqual(['yaalehVyavo', 'halfHallel', 'noTachanun'])
    expect(ids('2027-04-22')).toEqual(['yaalehVyavo', 'fullHallel', 'noGeshemFromMusaf'])
    expect(ids('2027-04-23')).toEqual(['yaalehVyavo', 'fullHallel', 'noGeshem'])
    expect(ids('2027-04-25')).toEqual(['yaalehVyavo', 'halfHallel', 'noTachanun', 'noGeshem', 'vsenBracha'])
  })
  it('asks for rain from December 5, or the 6th before a leap year, for 30 days but not on Shabbos', () => {
    const days = (from: string, to: string) => [from, to].map((d) => ids(d as DateString).includes('talUmatar'))
    expect(days('2026-12-04', '2026-12-06')).toEqual([false, true])
    expect(days('2025-12-04', '2025-12-05')).toEqual([false, true])
    expect(days('2027-12-05', '2027-12-06')).toEqual([false, true])
    expect(days('2027-01-03', '2027-01-04')).toEqual([true, false])
    expect(days('2028-01-04', '2028-01-05')).toEqual([true, false])
    expect(ids('2026-12-19')).not.toContain('talUmatar')
  })
  it('has Morid HaGeshem for 30 days from Musaf of Shemini Atzeres', () => {
    expect(ids('2026-10-03')).toContain('geshemFromMusaf')
    expect(ids('2026-10-02')).not.toContain('geshemFromMusaf')
    expect(ids('2026-10-04')).toContain('geshem')
    expect(ids('2026-11-01')).toContain('geshem')
    expect(ids('2026-11-02')).not.toContain('geshem')
  })
  it('has V’sen Bracha for 30 days from Pesach and never mentions Morid HaTal', () => {
    expect(ids('2027-05-21')).toContain('vsenBracha')
    expect(ids('2027-05-22')).not.toContain('noGeshem')
    expect(on('2027-04-26')).not.toMatch(/hatal/i)
  })
  it('knows a Mincha without Tachanun before a day without it, but not every Friday', () => {
    expect(ids('2027-05-24')).toEqual(['noTachanunMincha']) // the day before Lag BaOmer
    expect(ids('2027-05-25')).toEqual(['noTachanun'])
    expect(ids('2027-01-08')).toEqual([])
  })
})

it('asks for rain from 7 Cheshvan in Israel', () => {
  expect(ids('2026-10-18', true)).toContain('talUmatar')
  expect(ids('2026-10-16', true)).not.toContain('talUmatar')
  expect(ids('2026-12-06', true)).not.toContain('talUmatar')
})
