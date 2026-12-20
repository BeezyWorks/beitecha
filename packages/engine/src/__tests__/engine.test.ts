import { HDate, months } from '@hebcal/core'
import { afterEach, describe, expect, it } from 'vitest'

import { dayInfo, zmanimFor } from '../day'
import { specialZmanim } from '../special'
import { isZmanShown, zmanimForDay } from '../labels'
import { addDays, hostDate } from '../dates'
import {
  CA_HOLIDAYS,
  CIVIL_CALENDARS,
  PUBLIC_HOLIDAY,
  Calendar,
  FR_HOLIDAYS,
  UK_HOLIDAYS,
  US_HOLIDAYS,
  cholehName,
  computeDay,
  formatClock,
  formatTime,
  guessAudience,
  guessCategory,
  guessTefila,
  noticeCategory,
  noticeLastDay,
  noticeTag,
  timeFormatProblem,
  inferCivilCalendar,
  localHolidayDates,
  localize,
  makeT,
  nameStyle,
  nextUp,
  sampleSchedule,
  starterSchedule,
  validate,
  zmanimList,
} from '../index'
import type { CustomZman, EventDef, LocalHoliday, Notice, Schedule, ShulSettings, TimeExpr } from '../types'

const settings = sampleSchedule.settings
const tags = (date: string, s: ShulSettings = settings) => [...dayInfo(date, s).tags]
const timeOf = (schedule: Schedule, eventId: string, date: string) => {
  const o = computeDay(schedule, date).events.find((e) => e.eventId === eventId)
  return o?.minutes == null ? undefined : formatClock(o.minutes)
}
const withEvents = (events: EventDef[], extra: Partial<Schedule> = {}): Schedule => ({
  ...sampleSchedule,
  events,
  exceptions: [],
  notices: [],
  ...extra,
})
const gregOf = (hd: HDate) => {
  const d = hd.greg()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('day tags', () => {
  it('tags Shabbos Mevarchim', () => {
    expect(tags('2026-11-07')).toContain('shabbosMevarchim') // before Rosh Chodesh Kislev
    expect(tags('2026-10-31')).not.toContain('shabbosMevarchim')
    expect(tags('2026-11-06')).not.toContain('shabbosMevarchim')
  })

  it('only counts public fasts', () => {
    expect(tags('2026-10-19')).not.toContain('fast') // BeHaB
    expect(tags('2027-04-21')).not.toContain('fast') // Ta'anis Bechoros
    expect(tags('2027-08-11')).not.toContain('fast') // Erev Tish'a B'Av
    expect(tags('2027-08-12')).toContain('fast') // Tish'a B'Av
    expect(tags('2026-12-20')).toContain('fast') // Asara B'Teves on a Sunday
    expect(tags('2026-09-21')).not.toContain('fast') // Yom Kippur…
    expect(tags('2026-09-21')).toContain('yomTov') // …is Yom Tov
  })

  it('handles Rosh Hashana on Shabbos', () => {
    expect(tags('2027-10-01')).toEqual(expect.arrayContaining(['erevShabbos', 'erevYomTov']))
    const rh1 = tags('2027-10-02')
    expect(rh1).toEqual(expect.arrayContaining(['shabbos', 'yomTov']))
    expect(rh1).not.toContain('motzeiShabbos') // Yom Tov continues
    expect(tags('2027-10-03')).toContain('motzeiYomTov')
  })

  it('runs Chanukah from 25 Kislev for eight days', () => {
    expect(tags('2026-12-04')).not.toContain('chanukah') // 24 Kislev: first candle that night
    expect(tags('2026-12-05')).toContain('chanukah')
    expect(tags('2026-12-12')).toContain('chanukah') // 2 Teves (Kislev had 30 days)
    expect(tags('2026-12-13')).not.toContain('chanukah')
  })

  it('starts Ashkenaz selichos on the Sunday at least four days before Rosh Hashana', () => {
    // Rosh Hashana 5788 is Shabbos 2 Oct 2027.
    expect(tags('2027-09-19')).not.toContain('selichos')
    expect(tags('2027-09-26')).toContain('selichos')
    expect(tags('2027-10-02')).not.toContain('selichos') // Rosh Hashana
    expect(tags('2027-10-04')).toContain('selichos') // Tzom Gedalia
    expect(tags('2027-10-10')).toContain('selichos') // Erev Yom Kippur
    expect(tags('2027-10-11')).not.toContain('selichos')
  })

  it('pushes Ashkenaz selichos back a week when Rosh Hashana is Monday or Tuesday', () => {
    // Rosh Hashana 5790 is Monday 10 Sep 2029: the Sunday before is too close.
    expect(tags('2029-08-26')).not.toContain('selichos')
    expect(tags('2029-09-01')).not.toContain('selichos') // Shabbos
    expect(tags('2029-09-02')).toContain('selichos')
    expect(tags('2029-09-09')).toContain('selichos') // Erev Rosh Hashana
  })

  it('starts Sefard selichos on 2 Elul', () => {
    const sefard = { ...settings, selichos: 'sefard' as const }
    let elul2 = gregOf(new HDate(2, months.ELUL, 5787))
    if (new Date(`${elul2}T12:00:00Z`).getUTCDay() === 6) elul2 = addDays(elul2, 1)
    expect(tags(elul2, sefard)).toContain('selichos')
    expect(tags(addDays(gregOf(new HDate(2, months.ELUL, 5787)), -1), sefard)).not.toContain('selichos')
  })

  it('follows the Israel holiday schedule', () => {
    const il = { ...settings, location: { ...settings.location, israel: true } }
    expect(tags('2027-04-23')).toContain('yomTov') // Pesach II in chutz la'aretz
    expect(tags('2027-04-23', il)).toContain('cholHamoed')
    expect(tags('2027-04-23', il)).not.toContain('yomTov')
  })

  it('tags DST', () => {
    expect(tags('2026-10-31')).toContain('dst')
    expect(tags('2026-11-01')).not.toContain('dst')
  })
})

describe('rules', () => {
  it('uses the first rule that matches', () => {
    expect(timeOf(sampleSchedule, 'shacharis', '2026-10-18')).toBe('07:30') // Sunday
    expect(timeOf(sampleSchedule, 'shacharis', '2026-10-19')).toBe('06:15') // Monday
    expect(timeOf(sampleSchedule, 'shacharis', '2026-10-20')).toBe('06:30') // Tuesday
    expect(timeOf(sampleSchedule, 'shacharis', '2026-12-10')).toBe('06:15') // Rosh Chodesh, Thursday
    expect(timeOf(sampleSchedule, 'shacharis', '2026-10-24')).toBe('09:00') // Shabbos
    expect(timeOf(sampleSchedule, 'shacharis', '2027-09-26')).toBe('06:00') // Selichos
  })

  it('keeps a rule to its start and end dates, inclusive, on top of its days', () => {
    const winter = withEvents([
      {
        id: 'e',
        name: { en: 'E' },
        kind: 'other',
        rules: [
          { from: '2026-11-01', to: '2027-03-15', when: { weekday: [1, 2] }, time: { clock: '06:00' } },
          { from: '2026-11-01', time: { clock: '07:00' } }, // open-ended
          { time: { clock: '08:00' } },
        ],
      },
    ])
    expect(timeOf(winter, 'e', '2026-10-26')).toBe('08:00') // Monday before it starts
    expect(timeOf(winter, 'e', '2026-11-02')).toBe('06:00') // Monday
    expect(timeOf(winter, 'e', '2026-11-04')).toBe('07:00') // Wednesday: not a rule-1 day
    expect(timeOf(winter, 'e', '2027-03-15')).toBe('06:00') // last day
    expect(timeOf(winter, 'e', '2027-03-22')).toBe('07:00') // after it ends
  })

  it('picks a time by comparing two others, and is off when there is nothing to pick', () => {
    const gedola: TimeExpr = { zman: 'minchaGedola' }
    const winter = '2026-12-21'
    const summer = '2026-06-22'
    const mincha = (time: TimeExpr) =>
      withEvents([{ id: 'm', name: { en: 'M' }, kind: 'other', rules: [{ time }] }])
    // 12:45 only when that's at or after gedola; otherwise no minyan
    const early = mincha({ if: { left: { clock: '12:45' }, is: 'atOrAfter', right: gedola }, then: { clock: '12:45' } })
    // 18:00 when gedola is after 13:00, else 12:45
    const late = mincha({
      if: { left: gedola, is: 'after', right: { clock: '13:00' } },
      then: { clock: '18:00' },
      otherwise: { clock: '12:45' },
    })
    expect(timeOf(early, 'm', winter)).toBe('12:45')
    expect(timeOf(early, 'm', summer)).toBeUndefined()
    expect(timeOf(late, 'm', winter)).toBe('12:45')
    expect(timeOf(late, 'm', summer)).toBe('18:00')
  })

  it('reports which rule matched', () => {
    const o = computeDay(sampleSchedule, '2026-10-19').events.find((e) => e.eventId === 'shacharis')
    expect(o?.ruleIndex).toBe(2)
  })

  it('leaves out events with no matching rule or a null rule', () => {
    const ids = computeDay(sampleSchedule, '2026-10-23').events.map((e) => e.eventId) // Friday
    expect(ids).not.toContain('maariv')
    expect(ids).not.toContain('shiur')
  })

  it('takes the earliest of candle lighting, plag and a cap, rounded down', () => {
    // Winter: plag (16:58) is earliest → 16:55.
    expect(timeOf(sampleSchedule, 'mincha', '2026-10-23')).toBe('16:55')
    // Summer: plag 18:57 → 18:55.
    expect(timeOf(sampleSchedule, 'mincha', '2027-06-25')).toBe('18:55')
    const capped = withEvents([
      {
        id: 'mincha',
        name: { en: 'Mincha' },
        kind: 'tefila',
        tefila: 'mincha',
        rules: [{ time: { earliest: [{ zman: 'candleLighting' }, { clock: '19:15' }] } }],
      },
    ])
    expect(timeOf(capped, 'mincha', '2027-06-25')).toBe('19:15') // candle lighting is 20:11
  })

  it('keeps a weekly time steady through the week', () => {
    const week = ['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22']
    expect(new Set(week.map((d) => timeOf(sampleSchedule, 'mincha', d)))).toEqual(new Set(['17:50']))
    // Earliest sunset that week is Thursday's 18:06 → 17:51 → 17:50.
  })

  it('clamps', () => {
    const s = withEvents([
      {
        id: 'e',
        name: { en: 'E' },
        kind: 'other',
        rules: [{ time: { clamp: { zman: 'sunset' }, min: { clock: '18:30' }, max: { clock: '19:00' } } }],
      },
    ])
    expect(timeOf(s, 'e', '2026-12-20')).toBe('18:30') // sunset 16:34
    expect(timeOf(s, 'e', '2027-06-25')).toBe('19:00') // sunset 20:29
  })

  it('rounds with or against the way a time is moving', () => {
    const cal = new Calendar(sampleSchedule)
    const plag = { weekly: { offset: -10, of: { zman: 'plag' } }, pick: 'earliest' } as const
    const at = (date: string, mode: 'withTrend' | 'againstTrend', expr: TimeExpr = plag) =>
      formatClock(cal.evaluate({ round: expr, to: 5, mode }, date)!)
    // Autumn, getting earlier (16:48): down; spring, getting later (16:33): up.
    expect(at('2026-10-18', 'withTrend')).toBe('16:45')
    expect(at('2026-10-21', 'withTrend')).toBe('16:45')
    expect(at('2027-03-07', 'withTrend')).toBe('16:35')
    expect(at('2026-10-18', 'againstTrend')).toBe('16:50')
    expect(at('2027-03-07', 'againstTrend')).toBe('16:30')
    // Clocks going forward aren't "later": sunrise (07:11) is still getting earlier that week.
    const sunrise = { weekly: { zman: 'sunrise' }, pick: 'latest' } as const
    expect(at('2027-03-14', 'withTrend', sunrise)).toBe('07:10')
    // A clock time doesn't move: nearest.
    expect(at('2026-10-18', 'withTrend', { clock: '18:03' })).toBe('18:05')
  })

  it('steps a rule aside on a time test, falling through to the next', () => {
    const sunset15 = { offset: -15, of: { zman: 'sunset' } } as const
    const s = withEvents([
      {
        id: 'mincha',
        name: { en: 'Mincha' },
        kind: 'tefila',
        tefila: 'mincha',
        rules: [
          { when: { not: { time: { left: sunset15, is: 'after', right: { clock: '19:00' } } } }, time: sunset15 },
          { time: { offset: -15, of: { zman: 'plag' } } },
        ],
      },
    ])
    const cal = new Calendar(s)
    expect(timeOf(s, 'mincha', '2026-12-20')).toBe('16:19') // sunset 16:34
    expect(cal.matchingRule(s.events[0], '2026-12-20')).toBe(0)
    expect(cal.matchingRule(s.events[0], '2027-06-25')).toBe(1) // sunset 20:29 − 15 is after 19:00
    expect(timeOf(s, 'mincha', '2027-06-25')).not.toBe('20:14')
    expect(validate(s, '2026-10-18', 400).filter((i) => i.level === 'error')).toEqual([])
  })

  it('reports a cycle through a time test', () => {
    const s = withEvents([
      {
        id: 'a',
        name: { en: 'A' },
        kind: 'other',
        rules: [{ when: { time: { left: { event: 'a' }, is: 'after', right: { clock: '01:00' } } }, time: { clock: '10:00' } }],
      },
    ])
    expect(computeDay(s, '2026-10-20').events.find((e) => e.eventId === 'a')?.error).toMatch(/depends on itself/)
  })

  it('anchors events on other events', () => {
    expect(timeOf(sampleSchedule, 'shiur', '2026-10-24')).toBe('16:50') // mincha 17:20 − 30
  })

  it('reports a cycle instead of throwing', () => {
    const s = withEvents([
      { id: 'a', name: { en: 'A' }, kind: 'other', rules: [{ time: { offset: 5, of: { event: 'b' } } }] },
      { id: 'b', name: { en: 'B' }, kind: 'other', rules: [{ time: { offset: 5, of: { event: 'a' } } }] },
    ])
    const a = computeDay(s, '2026-10-20').events.find((e) => e.eventId === 'a')
    expect(a?.minutes).toBeNull()
    expect(a?.error).toMatch(/depends on itself/)
  })
})

describe('exceptions', () => {
  it('cancels with a note and keeps the occurrence', () => {
    const o = computeDay(sampleSchedule, '2026-10-31').events.find((e) => e.eventId === 'shiur')
    expect(o).toMatchObject({ cancelled: true, source: 'exception', note: { en: 'The Rav is away this week' } })
  })

  it('moves an event and everything anchored on it', () => {
    const s: Schedule = {
      ...sampleSchedule,
      exceptions: [{ id: 'm', date: '2026-10-24', type: 'retime', eventId: 'mincha', time: { clock: '16:00' } }],
    }
    expect(timeOf(s, 'mincha', '2026-10-24')).toBe('16:00')
    expect(timeOf(s, 'shiur', '2026-10-24')).toBe('15:30')
  })

  it('drops events anchored on a cancelled one', () => {
    const s: Schedule = {
      ...sampleSchedule,
      exceptions: [{ id: 'm', date: '2026-10-24', type: 'cancel', eventId: 'mincha' }],
    }
    const ids = computeDay(s, '2026-10-24').events.map((e) => e.eventId)
    expect(ids).toContain('mincha')
    expect(ids).not.toContain('shiur')
  })

  it('adds one-off events', () => {
    const s: Schedule = {
      ...sampleSchedule,
      exceptions: [
        {
          id: 's',
          date: '2026-10-20',
          type: 'add',
          event: { id: 'siyum', name: { en: 'Siyum' }, kind: 'other' },
          time: { offset: 15, of: { event: 'maariv' } },
        },
      ],
    }
    expect(timeOf(s, 'siyum', '2026-10-20')).toBe('21:15')
    expect(timeOf(s, 'siyum', '2026-10-21')).toBeUndefined()
  })
})

describe('notices', () => {
  it('shows a notice from its first to its last day', () => {
    const s: Schedule = {
      ...sampleSchedule,
      notices: [{ id: 'n', kind: 'announcement', from: '2026-10-20', to: '2026-10-22', text: { en: 'Hi' } }],
    }
    const cal = new Calendar(s)
    expect(cal.notices('2026-10-19')).toHaveLength(0)
    expect(cal.notices('2026-10-20')).toHaveLength(1)
    expect(cal.notices('2026-10-22')).toHaveLength(1)
    expect(cal.notices('2026-10-23')).toHaveLength(0)
  })
})

describe('validate', () => {
  it('passes the sample', () => {
    expect(validate(sampleSchedule, '2026-10-01', 400).filter((i) => i.level === 'error')).toEqual([])
  })

  it('flags unknown references and exceptions that do nothing', () => {
    const s: Schedule = {
      ...sampleSchedule,
      events: [
        ...sampleSchedule.events,
        { id: 'x', name: { en: 'X' }, kind: 'other', rules: [{ time: { event: 'nope' } }] },
      ],
      exceptions: [
        { id: 'tue', date: '2026-10-20', type: 'cancel', eventId: 'shiur' }, // shiur is Shabbos only
        { id: 'gone', date: '2026-10-20', type: 'cancel', eventId: 'deleted' },
      ],
    }
    const issues = validate(s, '2026-10-18', 7)
    expect(issues.some((i) => i.eventId === 'x' && /unknown event "nope"/.test(i.message))).toBe(true)
    expect(issues.some((i) => i.exceptionId === 'tue' && /does nothing/.test(i.message))).toBe(true)
    expect(issues.some((i) => i.exceptionId === 'gone' && /deleted event/.test(i.message))).toBe(true)
  })

  it('flags a rule that ends before it starts', () => {
    const s = withEvents([{ id: 'e', name: { en: 'E' }, kind: 'other', rules: [{ from: '2026-12-01', to: '2026-11-01', time: { clock: '06:00' } }] }])
    expect(validate(s, '2026-10-18', 1).some((i) => i.eventId === 'e' && /ends before it starts/.test(i.message))).toBe(true)
  })

  it('wants every minyan to say which tefila it is', () => {
    const s: Schedule = {
      ...sampleSchedule,
      events: [...sampleSchedule.events, { id: 'v', name: { en: 'Vasikin' }, kind: 'tefila', rules: [] }],
    }
    const issues = validate(s, '2026-10-18', 1)
    expect(issues.filter((i) => i.level === 'error').map((i) => i.eventId)).toEqual(['v'])
  })
})

describe('tefila types', () => {
  it('carries the tefila into occurrences', () => {
    const day = computeDay(sampleSchedule, '2026-10-21')
    expect(day.events.find((e) => e.eventId === 'mincha')?.tefila).toBe('mincha')
    expect(day.events.find((e) => e.eventId === 'shiur')).toBeUndefined() // Shabbos only
  })

  it('guesses it for schedules from before minyanim had one', () => {
    const guess = (id: string, en: string, he?: string) => guessTefila({ id, name: { en, he } })
    expect(guess('x1', 'Shacharis')).toBe('shacharis')
    expect(guess('early', 'Early Shachris')).toBe('shacharis')
    expect(guess('mincha-maariv', 'Mincha/Maariv')).toBe('minchaMaariv')
    expect(guess('x2', 'Mincha & Arvit')).toBe('minchaMaariv')
    expect(guess('x3', 'Late', 'ערבית')).toBe('maariv')
    expect(guess('mincha', 'Mincha Gedola')).toBe('mincha')
    expect(guess('x4', 'Daf Yomi')).toBeUndefined()
    expect(guessTefila({ id: 'mincha', name: { en: 'Mincha' }, tefila: 'maariv' })).toBe('maariv')
  })

  it('names Erev Shabbos minyanim for Kabbalas Shabbos', () => {
    const minyan = (id: string, tefila: EventDef['tefila'], en: string): EventDef => ({
      id,
      name: { en },
      kind: 'tefila',
      tefila,
      rules: [{ time: { clock: '18:00' } }],
    })
    const schedule = withEvents([
      minyan('mincha-maariv', 'minchaMaariv', 'Mincha/Maariv'),
      minyan('maariv', 'maariv', 'Maariv'),
      minyan('mincha', 'mincha', 'Mincha'),
      minyan('late', 'maariv', 'Late Maariv'),
    ])
    const names = (date: string) =>
      Object.fromEntries(computeDay(schedule, date).events.map((e) => [e.eventId, e.name.en]))
    expect(names('2026-10-23')).toEqual({ // a Friday
      'mincha-maariv': 'Mincha/Kabbalas Shabbos',
      maariv: 'Kabbalas Shabbos/Maariv',
      mincha: 'Mincha',
      late: 'Late Maariv',
    })
    expect(names('2026-10-22')['mincha-maariv']).toBe('Mincha/Maariv')
  })
})

describe('selichos minyanim', () => {
  const selichos = (id: string, nusach?: 'ashkenaz' | 'sefard'): EventDef => ({
    id,
    name: { en: `Selichos ${id}` },
    kind: 'tefila',
    tefila: 'selichos',
    nusach,
    rules: [{ time: { clock: '06:00' } }],
  })
  const schedule: Schedule = {
    ...sampleSchedule,
    events: [selichos('ash', 'ashkenaz'), selichos('sef', 'sefard'), selichos('none')],
    exceptions: [],
  }
  const on = (date: string) =>
    computeDay(schedule, date).events.filter((e) => e.minutes !== null).map((e) => e.eventId)

  it('happens only on its own nusach\'s selichos days', () => {
    expect(on('2026-01-12')).toEqual([])
    expect(on('2026-08-17')).toEqual(['sef']) // Elul, before Ashkenaz begins
    expect(on('2026-09-07')).toEqual(['ash', 'sef'])
    expect(on('2026-09-12')).toEqual([]) // Rosh Hashana
    expect(on('2026-09-19')).toEqual([]) // Shabbos
  })

  it('carries its nusach, and is invalid without one', () => {
    expect(computeDay(schedule, '2026-09-07').events[0].nusach).toBe('ashkenaz')
    const bad = validate(schedule, '2026-09-07', 1).filter((i) => i.eventId === 'none')
    expect(bad.map((i) => i.level)).toContain('error')
  })

  it('guesses the tefila from the name', () => {
    expect(guessTefila({ id: 'x', name: { en: 'Selichos' } })).toBe('selichos')
    expect(guessTefila({ id: 'x', name: { en: 'x', he: 'סליחות' } })).toBe('selichos')
  })
})

describe('time zones', () => {
  const original = process.env.TZ
  afterEach(() => {
    process.env.TZ = original
  })

  it("gives the shul's local times whatever zone the computer is in", () => {
    const results = ['America/New_York', 'Asia/Tokyo', 'Pacific/Honolulu', 'UTC', 'Asia/Jerusalem'].map((tz) => {
      process.env.TZ = tz
      expect(hostDate('2026-10-20').getDate()).toBe(20)
      return JSON.stringify(new Calendar(sampleSchedule).range('2026-10-18', 14))
    })
    expect(new Set(results).size).toBe(1)
  })

  it('computes zmanim in the shul zone', () => {
    const jerusalem: Schedule = {
      ...sampleSchedule,
      settings: {
        location: { latitude: 31.778, longitude: 35.235, timeZone: 'Asia/Jerusalem', israel: true },
      },
    }
    const z = computeDay(jerusalem, '2026-12-21').zmanim
    // Jerusalem's winter sunset is around 16:40 local.
    expect(z.sunset).toBeGreaterThan(16 * 60 + 30)
    expect(z.sunset).toBeLessThan(16 * 60 + 50)
  })

  it('hides zmanim from the day but still lets rules anchor on them', () => {
    const hidden: Schedule = {
      ...sampleSchedule,
      settings: { ...sampleSchedule.settings, zmanim: { hidden: ['sofZmanShma', 'sunset'] } },
    }
    const day = computeDay(hidden, '2026-10-21')
    expect(day.zmanim.sofZmanShma).toBeUndefined()
    expect(day.zmanim.sunset).toBeUndefined()
    expect(day.zmanim.sunrise).toBeDefined()
    expect(new Calendar(hidden).zmanimOn('2026-10-21').sunset).toBeDefined()
  })

  it('gives a screen every zman to pick from, by its own list or the shul\'s', () => {
    const hidden: Schedule = {
      ...sampleSchedule,
      settings: { ...sampleSchedule.settings, zmanim: { hidden: ['sofZmanShma'] } },
    }
    const day = new Calendar(hidden).day('2026-10-21', { allZmanim: true })
    expect(day.zmanim.sofZmanShma).toBeDefined()
    const ids = (shown?: (id: string) => boolean) => zmanimList(day, shown).map((z) => z.id)
    // Without a list of its own a screen follows what the Siddur's page hides.
    expect(ids(isZmanShown(hidden.settings))).not.toContain('sofZmanShma')
    expect(ids(isZmanShown(hidden.settings))).toContain('sunset')
    // With one, it lists exactly those, hidden or not.
    expect(ids(isZmanShown(hidden.settings, ['sofZmanShma']))).toEqual(['sofZmanShma'])
  })
})

describe('local holidays', () => {
  const withLocal = (holidays: LocalHoliday[], civil: ShulSettings['civilHolidays'] = 'none'): Schedule =>
    withEvents(
      [
        {
          id: 'shacharis',
          name: { en: 'Shacharis' },
          kind: 'tefila',
          tefila: 'shacharis',
          rules: [
            { when: { localHoliday: 'thanksgiving' }, time: { clock: '08:00' } },
            { when: { tag: 'legalHoliday' }, time: { clock: '07:30' } },
            { time: { clock: '06:30' } },
          ],
        },
      ],
      { settings: { ...sampleSchedule.settings, civilHolidays: civil, localHolidays: holidays } },
    )
  const dates = (holidays: LocalHoliday[], year: number) =>
    [...localHolidayDates(holidays, year)].map(([d, hs]) => `${d} ${hs.map((h) => h.id).join('+')}`)

  it('finds Thanksgiving and keys rules, the tag and the heading off it', () => {
    const s = withLocal([], 'us')
    expect(timeOf(s, 'shacharis', '2026-11-26')).toBe('08:00')
    expect(timeOf(s, 'shacharis', '2026-07-03')).toBe('07:30') // Fourth of July observed on Friday
    expect(timeOf(s, 'shacharis', '2026-07-04')).toBe('06:30')
    expect(computeDay(s, '2026-11-26').holidays.map((h) => h.en)).toContain('Thanksgiving')
    expect(computeDay(s, '2026-11-26').tags).toContain('legalHoliday')
    expect(computeDay(s, '2026-11-27').tags).not.toContain('legalHoliday')
  })

  it('applies US observed days across the new year', () => {
    // 1 Jan 2028 is a Saturday, observed Friday 31 Dec 2027.
    expect(timeOf(withLocal([], 'us'), 'shacharis', '2027-12-31')).toBe('07:30')
    expect(timeOf(withLocal([], 'us'), 'shacharis', '2028-01-01')).toBe('06:30')
  })

  it('does UK substitute days and Easter-based ones', () => {
    // Dec 25 2027 is a Saturday, Dec 26 a Sunday.
    expect(dates(UK_HOLIDAYS, 2027).filter((d) => d.includes('christmas') || d.includes('boxing-day'))).toEqual([
      '2027-12-27 christmas',
      '2027-12-28 boxing-day',
    ])
    expect(dates(UK_HOLIDAYS, 2026)).toEqual(expect.arrayContaining(['2026-04-03 good-friday', '2026-04-06 easter-monday']))
    expect(dates(UK_HOLIDAYS, 2026)).toContain('2026-08-31 summer')
  })

  it('takes explicit dates and ignores impossible ones', () => {
    const odd: LocalHoliday[] = [
      { id: 'jubilee', name: { en: 'Jubilee' }, date: { on: ['2026-06-04'] } },
      { id: 'feb30', name: { en: 'Nope' }, date: { month: 2, day: 30 } },
    ]
    expect(dates(odd, 2026)).toEqual(['2026-06-04 jubilee'])
    const issues = validate(withLocal(odd), '2026-01-01', 7)
    expect(issues.map((i) => i.message)).toEqual(
      expect.arrayContaining(['Local holiday "Nope" never lands on a date']),
    )
  })

  it('flags rules naming a local holiday the shul never defined', () => {
    const issues = validate(withLocal([]), '2026-01-01', 7)
    expect(issues.some((i) => i.level === 'error' && i.message.includes('unknown local holiday "thanksgiving"'))).toBe(true)
  })
})

describe('built-in civil calendar', () => {
  const rules: EventDef[] = [
    {
      id: 'shacharis',
      name: { en: 'Shacharis' },
      kind: 'tefila',
      tefila: 'shacharis',
      rules: [{ when: { tag: 'legalHoliday' }, time: { clock: '08:00' } }, { time: { clock: '06:30' } }],
    },
  ]
  const shul = (settings: Partial<ShulSettings>) =>
    withEvents(rules, { settings: { ...sampleSchedule.settings, ...settings } })

  it('knows Thanksgiving without the shul defining anything', () => {
    // sampleSchedule is in New York, so the US calendar applies by time zone.
    expect(timeOf(shul({ civilHolidays: undefined }), 'shacharis', '2026-11-26')).toBe('08:00')
  })

  it('follows the zone, and can be switched off or changed', () => {
    const london = { ...sampleSchedule.settings.location, timeZone: 'Europe/London' }
    expect(timeOf(shul({ location: london, civilHolidays: undefined }), 'shacharis', '2026-12-28')).toBe('08:00') // Dec 26, moved
    expect(timeOf(shul({ location: london, civilHolidays: undefined }), 'shacharis', '2026-11-26')).toBe('06:30')
    expect(timeOf(shul({ civilHolidays: 'none' }), 'shacharis', '2026-11-26')).toBe('06:30')
    expect(timeOf(shul({ civilHolidays: 'uk' }), 'shacharis', '2026-11-26')).toBe('06:30')
  })

  it("lets a shul drop the ones it doesn't count and override others", () => {
    expect(timeOf(shul({ ignoredHolidays: ['thanksgiving'] }), 'shacharis', '2026-11-26')).toBe('06:30')
    const moved = shul({ localHolidays: [{ id: 'thanksgiving', name: { en: 'Thanksgiving' }, date: { on: ['2026-11-27'] } }] })
    expect(timeOf(moved, 'shacharis', '2026-11-26')).toBe('06:30')
    expect(timeOf(moved, 'shacharis', '2026-11-27')).toBe('08:00')
  })
})

describe('Canada and France', () => {
  const dates = (holidays: LocalHoliday[], year: number) =>
    [...localHolidayDates(holidays, year)].map(([d, hs]) => `${d} ${hs.map((h) => h.id).join('+')}`)

  it("finds Victoria Day, the Monday before 25 May, even when 25 May is a Monday", () => {
    expect(dates(CA_HOLIDAYS, 2026)).toContain('2026-05-18 victoria-day')
    expect(dates(CA_HOLIDAYS, 2027)).toContain('2027-05-24 victoria-day')
    expect(dates(CA_HOLIDAYS, 2022)).toContain('2022-05-23 victoria-day') // 25 May 2022 was a Wednesday
    expect(dates(CA_HOLIDAYS, 2021)).toContain('2021-05-24 victoria-day') // 24 May is itself the Monday
  })

  it('has Canadian Thanksgiving in October and Dec 26 moved off a weekend', () => {
    expect(dates(CA_HOLIDAYS, 2026)).toContain('2026-10-12 thanksgiving')
    expect(dates(CA_HOLIDAYS, 2026)).toContain('2026-12-28 boxing-day') // Dec 26 2026 is a Saturday
  })

  it('computes the French Easter-based days', () => {
    expect(dates(FR_HOLIDAYS, 2026)).toEqual(
      expect.arrayContaining(['2026-04-06 easter-monday', '2026-05-14 ascension', '2026-05-25 whit-monday']),
    )
  })

  it('chooses a calendar by time zone', () => {
    expect([ 'America/Toronto', 'Europe/Paris', 'Europe/London', 'America/Chicago', 'Asia/Jerusalem' ].map(inferCivilCalendar)).toEqual(['ca', 'fr', 'uk', 'us', 'none'])
  })
})

describe('religious public holidays', () => {
  it("never name another faith's holy days", () => {
    const names = Object.values(CIVIL_CALENDARS).flatMap((c) => c.holidays.map((h) => `${h.name.en} ${h.name.he ?? ''}`))
    expect(names.filter((n) => /christ|easter|good friday|boxing|ascension|whit|assum|saints|noël|pâques|toussaint|pentec/i.test(n))).toEqual([])
    expect(CIVIL_CALENDARS.us.holidays.find((h) => h.id === 'christmas')?.name.en).toBe(PUBLIC_HOLIDAY)
  })
})

describe('starter schedule', () => {
  const onDate = (schedule: Schedule, date: string) => computeDay(schedule, date).events
  const label = (o: { name: { en: string }; note?: { en: string } }) => o.note?.en ?? o.name.en

  it('davens Mincha/Maariv as one minyan by default, with Maariv alone on Motzei Shabbos', () => {
    const schedule = starterSchedule(settings)
    expect(schedule.events.map((e) => e.name.en)).toEqual(['Shacharis', 'Mincha/Maariv', 'Maariv'])
    expect(schedule.events[1].name.he).toBe('מנחה וערבית')
    expect(validate(schedule, '2026-10-20').filter((i) => i.level === 'error')).toEqual([])
    // Tuesday: one combined minyan.
    expect(onDate(schedule, '2026-10-20').map((o) => o.name.en)).toEqual(['Shacharis', 'Mincha/Maariv'])
    // Friday and Shabbos: Mincha only, plus Maariv at havdalah on Shabbos (its date carries motzeiShabbos).
    expect(onDate(schedule, '2026-10-23').map(label)).toEqual(['Shacharis', 'Mincha'])
    expect(onDate(schedule, '2026-10-24').map(label)).toEqual(['Shacharis', 'Mincha', 'Maariv'])
    expect(timeOf(schedule, 'maariv', '2026-10-24')).toBeDefined()
    expect(timeOf(schedule, 'maariv', '2026-10-20')).toBeUndefined()
  })

  it('can keep Mincha and Maariv apart, with Maariv called Aravis in Hebrew', () => {
    const schedule = starterSchedule(settings, { minchaMaariv: 'separate' })
    expect(schedule.events.map((e) => e.id)).toEqual(['shacharis', 'mincha', 'maariv'])
    expect(schedule.events[2].name.he).toBe('ערבית')
    expect(timeOf(schedule, 'maariv', '2026-10-20')).toBe(timeOf(schedule, 'mincha', '2026-10-20'))
  })
})

describe('localize', () => {
  it('picks Hebrew when asked and present, otherwise English', () => {
    expect(localize({ en: 'Maariv', he: 'ערבית' }, 'he')).toBe('ערבית')
    expect(localize({ en: 'Rav’s Shiur' }, 'he')).toBe('Rav’s Shiur')
    expect(localize({ en: 'Maariv', he: 'ערבית' })).toBe('Maariv')
    expect(localize({ en: 'Maariv', he: 'ערבית' }, 'both')).toBe('Maariv')
  })

  it('shows names by `names`, else by what `language` implies', () => {
    expect(nameStyle({})).toBe('both')
    expect(nameStyle({ language: 'en' })).toBe('both')
    expect(nameStyle({ language: 'he' })).toBe('he')
    // English labels and dates, Hebrew davening names.
    expect(nameStyle({ language: 'en', names: 'he' })).toBe('he')
    expect(nameStyle({ language: 'he', names: 'en' })).toBe('en')
  })
})

describe('formatTime', () => {
  const at = (h: number, m: number) => h * 60 + m
  it('formats the usual styles', () => {
    expect(formatTime(at(15, 5))).toBe('3:05')
    expect(formatTime(at(15, 5), 'h:mm A')).toBe('3:05 PM')
    expect(formatTime(at(15, 5), 'h:mm a')).toBe('3:05 pm')
    expect(formatTime(at(15, 5), 'h:mmAA')).toBe('3:05P')
    expect(formatTime(at(15, 5), 'HH:mm')).toBe('15:05')
    expect(formatTime(at(5, 5), 'HH:mm')).toBe('05:05')
    expect(formatTime(at(5, 5), 'H:mm')).toBe('5:05')
  })
  it('handles midnight, noon, wrapping and [literals]', () => {
    expect(formatTime(0, 'h:mm A')).toBe('12:00 AM')
    expect(formatTime(at(12, 0), 'h:mm a')).toBe('12:00 pm')
    expect(formatTime(0, 'kk:mm')).toBe('24:00')
    expect(formatTime(at(24, 30), 'HH:mm')).toBe('00:30')
    expect(formatTime(at(15, 5), 'h:mm [at night]')).toBe('3:05 at night')
  })
  it('rejects formats without an hour and minutes', () => {
    expect(timeFormatProblem('h:mm A')).toBeNull()
    expect(timeFormatProblem('')).not.toBeNull()
    expect(timeFormatProblem('mm')).not.toBeNull()
    expect(timeFormatProblem('h')).not.toBeNull()
    expect(timeFormatProblem('[h]:[mm]')).not.toBeNull()
  })
})

describe('wording', () => {
  it('writes labels in the shul’s language and names in its names style', () => {
    const t = makeT('en', undefined, 'he')
    expect(t.s.today).toBe('Today')
    expect(t.zman('sunset')).toBe('שקיעה')
    expect(t.dayTitle({ weekday: 6, parsha: { en: 'Noach', he: 'נח' } })).toBe('שבת נח')
    expect(makeT('he').date('2026-10-19')).toBe('19 באוקטובר')
    expect(makeT('en').clock(15 * 60 + 5)).toBe('3:05')
    expect(makeT('en', 'HH:mm').clock(15 * 60 + 5)).toBe('15:05')
  })

  it('finds what’s next, rolling over to tomorrow’s first', () => {
    const day = computeDay(sampleSchedule, '2026-10-19')
    const tomorrow = computeDay(sampleSchedule, '2026-10-20')
    const first = day.events.find((e) => !e.cancelled && e.minutes !== null)!
    expect(nextUp(day, tomorrow, 0)).toMatchObject({ event: { eventId: first.eventId }, today: true })
    expect(nextUp(day, tomorrow, 24 * 60)).toMatchObject({ today: false })
  })
})

describe('notice categories', () => {
  const settings = { noticeCategories: [{ id: 'school', name: { en: 'School' } }] }
  const notice = (extra: Partial<Notice>): Notice => ({ id: 'n', kind: 'announcement', from: '2026-11-01', text: { en: 'x' }, ...extra })

  it('tags an announcement with its category, and everything else with its kind', () => {
    expect(noticeCategory(settings, notice({ category: 'school' }))?.name.en).toBe('School')
    expect(noticeTag(settings, notice({ category: 'school' })).en).toBe('School')
    expect(noticeTag(settings, notice({})).en).toBe('Announcement')
    expect(noticeTag(settings, notice({ category: 'gone' })).en).toBe('Announcement')
    expect(noticeTag(settings, notice({ kind: 'simcha', category: 'school' })).en).toBe('Mazal tov')
  })

  it('warns about a category that does not exist', () => {
    const issues = validate({ ...sampleSchedule, notices: [notice({ category: 'gone' })] }, '2026-11-01')
    expect(issues.some((i) => /category that doesn't exist/.test(i.message))).toBe(true)
  })
})

describe('event details', () => {
  const on = (schedule: Schedule, date: string, id: string) =>
    computeDay(schedule, date).events.find((e) => e.eventId === id)

  it('guesses category and audience from the name, and lets the gabbai say otherwise', () => {
    const other = (en: string, extra: Partial<EventDef> = {}) => ({ name: { en }, kind: 'other' as const, ...extra })
    expect(guessCategory(other('Early Kiddush'))).toBe('meal')
    expect(guessCategory(other('Shalosh Seudos'))).toBe('meal')
    expect(guessCategory(other('Melava Malka'))).toBe('meal')
    expect(guessCategory(other('Chanukah party'))).toBe('program')
    expect(guessCategory(other('Kiddush', { category: 'program' }))).toBe('program')
    expect(guessCategory(other('Kiddush Levana'))).toBe('program')
    expect(guessCategory({ name: { en: 'Kiddush' }, kind: 'shiur' })).toBeUndefined()
    expect(guessAudience(other('Youth groups'))).toBe('kids')
    expect(guessAudience(other('Pirchei'))).toBe('kids')
    expect(guessAudience(other('Avos U’Banim'))).toBe('kids')
    expect(guessAudience({ name: { en: 'Women’s Tehillim' }, kind: 'shiur' })).toBe('women')
    expect(guessAudience({ name: { en: "Men's club" }, kind: 'other' })).toBe('men')
    expect(guessAudience(other('Bochurim Mishmar'))).toBe('teens')
    expect(guessAudience(other('Daf Yomi'))).toBeUndefined()
    expect(guessAudience(other('Youth groups', { audience: 'everyone' }))).toBeUndefined()
  })

  it('carries them into occurrences', () => {
    const kiddush = on(sampleSchedule, '2026-10-31', 'kiddush')!
    expect(kiddush).toMatchObject({ kind: 'other', category: 'meal', room: 'Social hall' })
    expect(on(sampleSchedule, '2026-10-31', 'pirchei')).toMatchObject({ category: 'program', audience: 'kids', ages: { en: 'Boys 1st–5th' } })
    expect(on(sampleSchedule, '2026-10-31', 'womens-shiur')).toMatchObject({ audience: 'women', speaker: { en: 'Mrs. Klein' } })
    expect(on(sampleSchedule, '2026-10-31', 'seudas-shlishis')?.audience).toBe('men')
    expect(on(sampleSchedule, '2026-10-31', 'shacharis')?.category).toBeUndefined()
  })

  it('ends by the rule, else by the event’s duration', () => {
    const youth = on(sampleSchedule, '2026-10-31', 'youth-groups')!
    expect([formatClock(youth.minutes!), formatClock(youth.endMinutes!)]).toEqual(['10:15', '11:30'])
    const mishmar = on(sampleSchedule, '2026-10-30', 'mishmar')!
    expect(mishmar.endMinutes! - mishmar.minutes!).toBe(60)
    const seuda = on(sampleSchedule, '2026-10-31', 'seudas-shlishis')!
    expect(seuda.endMinutes).toBe(computeDay(sampleSchedule, '2026-10-31').zmanim.sunset)
    expect(on(sampleSchedule, '2026-10-31', 'shacharis')?.endMinutes).toBeUndefined()
    // A retimed event keeps its length.
    const moved = { ...sampleSchedule, exceptions: [{ id: 'm', date: '2026-10-30', type: 'retime' as const, eventId: 'mishmar', time: { clock: '20:00' } }] }
    expect(formatClock(on(moved, '2026-10-30', 'mishmar')!.endMinutes!)).toBe('21:00')
  })

  it('finds one-time events beyond the next few days', () => {
    const cal = new Calendar(sampleSchedule)
    const bbq = cal.oneTimeEvents('2026-10-28')
    expect(bbq.map((x) => x.date)).toEqual(['2026-11-08'])
    expect(bbq[0].event).toMatchObject({ name: { en: 'Shul BBQ' }, category: 'meal', location: 'Pine Park pavilion, 200 Pine St', link: 'https://example.org/bbq', source: 'added' })
    expect(formatClock(bbq[0].event.endMinutes!)).toBe('15:00')
    expect(cal.oneTimeEvents('2026-10-28', 7)).toEqual([])
    expect(cal.oneTimeEvents('2026-11-09')).toEqual([])
  })

  it('announces one-time events from their lead time, and recurring ones only when asked', () => {
    const mark = (s: Schedule, id: string, patch: Partial<EventDef>): Schedule => ({
      ...s,
      events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      exceptions: s.exceptions.map((x) => (x.type === 'add' && x.event.id === id ? { ...x, event: { ...x.event, ...patch } } : x)),
    })
    const announced = (s: Schedule, sunday: string) => new Calendar(s).announced(sunday).map((x) => `${x.date} ${x.event.eventId}`)
    // Three weeks by default: from the week of Oct 18 (to Nov 7 + 7 days), not the week before.
    expect(announced(sampleSchedule, '2026-10-25')).toEqual(['2026-11-08 bbq'])
    expect(announced(sampleSchedule, '2026-10-11')).toEqual([])
    expect(announced(sampleSchedule, '2026-10-18')).toEqual(['2026-11-08 bbq'])
    // The shul's lead time moves it.
    const weeks = (announceWeeks: number): Schedule => ({ ...sampleSchedule, settings: { ...sampleSchedule.settings, announceWeeks } })
    expect(announced(weeks(1), '2026-10-25')).toEqual([])
    expect(announced(weeks(1), '2026-11-01')).toEqual(['2026-11-08 bbq'])
    // Always: however far ahead, but not once it has passed. Never: not at all.
    expect(announced(mark(weeks(1), 'bbq', { announce: true }), '2026-09-27')).toEqual(['2026-11-08 bbq'])
    expect(announced(mark(sampleSchedule, 'bbq', { announce: true }), '2026-11-15')).toEqual([])
    expect(announced(mark(sampleSchedule, 'bbq', { announce: false }), '2026-10-25')).toEqual([])
    // A weekly one: not by default; when asked, only its next time, and not a cancelled one.
    expect(announced(sampleSchedule, '2026-10-25')).not.toContain('2026-10-30 mishmar')
    const mishmar = mark(sampleSchedule, 'mishmar', { announce: true })
    expect(announced(mishmar, '2026-10-25')).toContain('2026-10-30 mishmar')
    const cancelled = { ...mishmar, exceptions: [...mishmar.exceptions, { id: 'c', date: '2026-10-30', type: 'cancel' as const, eventId: 'mishmar' }] }
    expect(announced(cancelled, '2026-10-25')).toContain('2026-11-06 mishmar')
    expect(announced(cancelled, '2026-10-25')).not.toContain('2026-10-30 mishmar')
  })
})

describe('cholim', () => {
  it('names a choleh in the asked language, else the one written', () => {
    const both = { id: 'a', added: '2026-11-01', name: { en: 'Yosef Chaim ben Rivka', he: 'יוסף חיים בן רבקה' } }
    const he = { id: 'b', added: '2026-11-01', name: { en: '', he: 'שרה בת לאה' } }
    expect(cholehName(both)).toBe('Yosef Chaim ben Rivka')
    expect(cholehName(both, 'he')).toBe('יוסף חיים בן רבקה')
    expect(cholehName(he, 'en')).toBe('שרה בת לאה')
    expect(cholehName({ ...both, name: { en: 'Dovid ben Chana' } }, 'he')).toBe('Dovid ben Chana')
  })
})

describe('saying times', () => {
  const t = makeT('en')
  const said = (schedule: Schedule, date: string, id: string) => {
    const o = computeDay(schedule, date).events.find((e) => e.eventId === id)
    return o?.relative && t.relative(o.relative)
  }

  it('says a time hung on a minyan by that minyan', () => {
    expect(said(sampleSchedule, '2026-10-29', 'halacha')).toBe('after Maariv')
    expect(said(sampleSchedule, '2026-10-31', 'shiur')).toBe('before Mincha')
    // Two Shacharis minyanim on Shabbos: which one.
    expect(said(sampleSchedule, '2026-10-31', 'daf-yomi')).toBe('before the 9:00 Shacharis')
    expect(said(sampleSchedule, '2026-10-29', 'mishna-berura')).toBe('between Mincha and Maariv')
    expect(said(sampleSchedule, '2026-10-29', 'daf-yomi')).toBeUndefined() // a clock time
    expect(said(sampleSchedule, '2026-10-29', 'maariv')).toBeUndefined()
  })

  it('lists an untimed event just below the minyan it follows', () => {
    const kiddush: EventDef = {
      id: 'kiddush',
      name: { en: 'Kiddush' },
      kind: 'other',
      rules: [{ time: { event: 'maariv' }, relative: { after: 'maariv' }, untimed: true }],
    }
    const day = computeDay({ ...sampleSchedule, events: [...sampleSchedule.events, kiddush] }, '2026-10-29')
    const i = day.events.findIndex((e) => e.eventId === 'maariv')
    expect(day.events[i + 1]).toMatchObject({ eventId: 'kiddush', untimed: true })
    expect(t.relative(day.events[i + 1].relative!)).toBe('after Maariv')
  })

  it('lets a shiur follow an event that has no time itself', () => {
    const follow = (id: string, kind: EventDef['kind'], after: string): EventDef => ({
      id,
      name: { en: id },
      kind,
      rules: [{ time: { event: after }, relative: { after }, untimed: true }],
    })
    // Listed before the Kiddush it follows, so the order can't come from the schedule's.
    const events = [follow('parsha', 'shiur', 'kiddush'), ...sampleSchedule.events, follow('kiddush', 'other', 'maariv')]
    const day = computeDay({ ...sampleSchedule, events }, '2026-10-29')
    const i = day.events.findIndex((e) => e.eventId === 'maariv')
    expect(day.events.slice(i + 1, i + 3).map((e) => e.eventId)).toEqual(['kiddush', 'parsha'])
    expect(t.relative(day.events[i + 2].relative!)).toBe('after kiddush')
  })

  it('in Hebrew', () => {
    const he = makeT('he')
    const day = computeDay(sampleSchedule, '2026-10-29')
    const rel = (id: string) => he.relative(day.events.find((e) => e.eventId === id)!.relative!)
    expect(rel('halacha')).toBe('אחרי ערבית')
    expect(rel('mishna-berura')).toBe('בין מנחה לערבית')
  })

  it('follows the rule’s own word, and drops it when the time moves or an anchor is gone', () => {
    const base: EventDef = {
      id: 'chabura',
      name: { en: 'Chabura' },
      kind: 'shiur',
      rules: [{ time: { round: { offset: 20, of: { event: 'maariv' } }, to: 5, mode: 'up' }, relative: null }],
    }
    const s = (e: EventDef, extra: Partial<Schedule> = {}) => ({ ...sampleSchedule, events: [...sampleSchedule.events, e], ...extra })
    expect(said(s(base), '2026-10-29', 'chabura')).toBeUndefined()
    const rule = { ...base.rules[0], relative: undefined }
    expect(said(s({ ...base, rules: [rule] }), '2026-10-29', 'chabura')).toBe('after Maariv')
    const retimed = s(
      { ...base, rules: [{ ...rule, relative: { between: ['mincha', 'maariv'] } }] },
      { exceptions: [{ id: 'r', date: '2026-10-29', type: 'retime', eventId: 'chabura', time: { clock: '22:00' } }] },
    )
    expect(said(retimed, '2026-10-29', 'chabura')).toBeUndefined()
    expect(said(retimed, '2026-10-28', 'chabura')).toBe('between Mincha and Maariv')
    const noMaariv = s(
      { ...base, rules: [{ time: { clock: '22:00' }, relative: { after: 'maariv' } }] },
      { exceptions: [{ id: 'c', date: '2026-10-29', type: 'cancel', eventId: 'maariv' }] },
    )
    expect(said(noMaariv, '2026-10-29', 'chabura')).toBeUndefined()
    expect(said(noMaariv, '2026-10-28', 'chabura')).toBe('after Maariv')
  })
})

describe('notice kinds', () => {
  it('takes a reminder down after its event', () => {
    const cal = new Calendar(sampleSchedule)
    const reminder = sampleSchedule.notices.find((n) => n.kind === 'reminder')!
    expect(noticeLastDay(reminder, sampleSchedule.exceptions)).toBe('2026-11-08')
    expect(cal.notices('2026-11-08').map((n) => n.id)).toEqual(['n3'])
    expect(cal.notices('2026-11-09')).toEqual([])
    // A sponsorship of a weekly event still lasts one day.
    expect(noticeLastDay(sampleSchedule.notices[0], sampleSchedule.exceptions)).toBe('2026-10-31')
  })

  it('names every kind', () => {
    expect(makeT('en').noticeKind('simcha')).toBe('Mazal tov')
    expect(makeT('he').noticeKind('condolence')).toBe('ניחום אבלים')
  })
})

describe('validate details', () => {
  it('flags bad details, relative words and notices', () => {
    const s: Schedule = {
      ...sampleSchedule,
      events: [
        ...sampleSchedule.events,
        {
          id: 'odd',
          name: { en: 'Odd' },
          kind: 'tefila',
          tefila: 'mincha',
          category: 'meal',
          duration: -5,
          link: 'javascript:alert(1)',
          rules: [{ time: { clock: '12:00' }, end: { clock: '11:00' }, relative: { after: 'nope' } }],
        },
      ],
      notices: [
        ...sampleSchedule.notices,
        { id: 'b', kind: 'bulletin' as never, from: '2026-10-20', text: { en: 'x' } },
        { id: 'r', kind: 'reminder', from: '2026-11-10', eventId: 'bbq', text: { en: 'Too late' } },
        { id: 'a', kind: 'announcement', from: '2026-10-20', sponsors: 'notices', text: { en: 'Hm' } },
      ],
    }
    const messages = validate(s, '2026-10-18', 3).map((i) => `${i.level}: ${i.message}`)
    expect(messages).toEqual(
      expect.arrayContaining([
        'warning: "Odd" is a minyan; its category is ignored',
        'error: "Odd" lasts -5 minutes',
        'warning: "Odd" has a link that isn\'t an https address',
        'error: Rule 1 is said by unknown event "nope"',
        'warning: "Odd" ends before it starts',
        'error: Notice of unknown kind "bulletin"',
        'warning: The reminder "Too late" starts after its event (2026-11-08)',
        'warning: The announcement "Hm" isn\'t a sponsorship',
      ]),
    )
  })
})

describe('custom zmanim', () => {
  const custom: CustomZman[] = [
    { id: 'alos16', name: { he: 'עלות השחר', en: 'Alos 16.1°' }, from: { degrees: 16.1, at: 'morning' } },
    { id: 'alos72', name: { he: 'עלות ע״ב' }, from: 'sunrise', minutes: -72 },
    { id: 'tzeis72', name: { he: 'צאת ע״ב' }, from: 'sunset', minutes: 72 },
    {
      id: 'shmaGra',
      name: { he: 'סוף זמן ק״ש' },
      from: 'sunrise',
      minutes: 180,
      zmani: { start: 'sunrise', end: 'sunset' },
      deadline: true,
    },
    {
      id: 'shma72',
      name: { he: 'סוף זמן ק״ש מג״א' },
      from: { zman: 'alos72' },
      minutes: 180,
      zmani: { start: { zman: 'alos72' }, end: { zman: 'tzeis72' } },
      deadline: true,
    },
    { id: 'plagGra', name: { he: 'פלג' }, from: 'sunset', minutes: -75, zmani: { start: 'sunrise', end: 'sunset' } },
    { id: 'tzeis85', name: { he: 'צאה״כ' }, from: { degrees: 8.5, at: 'evening' } },
    { id: 'sunAbove', name: { he: 'שמש' }, from: { degrees: -2, at: 'evening' } },
  ]
  const withCustom = (extra: Partial<NonNullable<ShulSettings['zmanim']>> = {}): Schedule => ({
    ...sampleSchedule,
    settings: { ...sampleSchedule.settings, zmanim: { ...sampleSchedule.settings.zmanim, custom, ...extra } },
  })

  it.each(['2026-03-20', '2026-06-21', '2026-12-21'])('matches the built-ins they restate (%s)', (date) => {
    const z = computeDay(withCustom(), date).zmanim
    expect(z.alos16).toBe(z.alos)
    expect(z.shmaGra).toBe(z.sofZmanShma)
    expect(z.shma72).toBe(z.sofZmanShmaMga)
    expect(z.plagGra).toBe(z.plag)
    expect(z.tzeis85).toBe(z.tzeis)
    expect(z.alos72).toBe(z.sunrise! - 72)
    expect(z.sunAbove).toBeLessThan(z.sunset!)
  })

  it('rounds deadlines down and the rest up', () => {
    const cal = new Calendar(withCustom())
    const late = { ...custom[3], id: 'shmaUp', deadline: false }
    const up = new Calendar(withCustom({ custom: [...custom, late] })).zmanimOn('2026-10-21')
    expect(up.shmaUp! - cal.zmanimOn('2026-10-21').shmaGra!).toBeLessThanOrEqual(1)
    expect(up.shmaUp).toBeGreaterThanOrEqual(cal.zmanimOn('2026-10-21').shmaGra!)
  })

  it('lets rules anchor on them, hidden or not', () => {
    const schedule: Schedule = {
      ...withCustom({ hidden: ['tzeis72'] }),
      events: [{ id: 'maariv', name: { en: 'Maariv' }, kind: 'tefila', tefila: 'maariv', rules: [{ time: { zman: 'tzeis72' } }] }],
      exceptions: [],
      notices: [],
    }
    const day = computeDay(schedule, '2026-10-21')
    expect(day.zmanim.tzeis72).toBeUndefined()
    expect(day.zmanNames?.tzeis72).toBeUndefined()
    const sunset = new Calendar(schedule).zmanimOn('2026-10-21').sunset!
    expect(day.events[0].minutes! - sunset - 72).toBeOneOf([0, 1])
  })

  it('lists them by time among the built-ins, with their names', () => {
    const day = computeDay(withCustom(), '2026-10-21')
    const list = zmanimList(day)
    const minutes = list.map((z) => z.minutes)
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b))
    const at = (id: string) => list.findIndex((z) => z.id === id)
    expect(at('alos72')).toBeGreaterThan(at('alos'))
    expect(at('alos72')).toBeLessThan(at('sunrise'))
    expect(list.find((z) => z.id === 'alos72')?.name).toEqual({ en: 'עלות ע״ב', he: 'עלות ע״ב' })
    // A tie puts the built-in first.
    expect(list.findIndex((z) => z.id === 'alos')).toBeLessThan(list.findIndex((z) => z.id === 'alos16'))
    expect(makeT('en').zman('alos16', day.zmanNames)).toBe('Alos 16.1°')
    expect(makeT('he', undefined, 'he').zman('alos16', day.zmanNames)).toBe('עלות השחר')
  })

  it('skips them where the sun never gets there', () => {
    const north: Schedule = {
      ...withCustom(),
      settings: { ...withCustom().settings, location: { latitude: 59.9, longitude: 10.75, timeZone: 'Europe/Oslo', israel: false } },
    }
    expect(computeDay(north, '2026-06-21').zmanim.alos16).toBeUndefined()
    expect(computeDay(north, '2026-06-21').zmanim.alos72).toBeDefined()
  })

  it('see sunrise and sunset from the shul’s height, or sea level, as each says', () => {
    const own: CustomZman[] = [
      { id: 'netz', name: { he: 'נץ' }, from: 'sunrise' },
      { id: 'netzHigh', name: { he: 'נץ' }, from: 'sunrise', elevation: true },
      { id: 'shkiaSea', name: { he: 'שקיעה' }, from: 'sunset', elevation: false, deadline: true },
      { id: 'alosSea', name: { he: 'עלות' }, from: 'sunrise', minutes: -72, elevation: false },
      // Counts from a sea-level alos, but its own sunset is from the height.
      { id: 'plagMixed', name: { he: 'פלג' }, from: 'sunset', minutes: -75, zmani: { start: { zman: 'alosSea' }, end: 'sunset' }, elevation: true },
      { id: 'alos16', name: { he: 'עלות' }, from: { degrees: 16.1, at: 'morning' }, elevation: true },
    ]
    const jerusalem = (useElevation: boolean): Schedule => ({
      ...sampleSchedule,
      settings: {
        location: { latitude: 31.778, longitude: 35.235, elevation: 800, timeZone: 'Asia/Jerusalem', israel: true },
        zmanim: { useElevation, custom: own },
      },
    })
    const sea = new Calendar(jerusalem(false)).zmanimOn('2026-06-21')
    const high = new Calendar(jerusalem(true)).zmanimOn('2026-06-21')
    // Absent follows the shul.
    expect(sea.netz).toBe(sea.sunrise)
    expect(high.netz).toBe(high.sunrise)
    expect(high.sunrise).toBeLessThan(sea.sunrise!)
    // Set, it holds either way.
    expect(sea.netzHigh).toBe(high.sunrise)
    expect(high.netzHigh).toBe(high.sunrise)
    expect(high.shkiaSea).toBe(sea.sunset)
    expect(high.alosSea).toBe(sea.sunrise! - 72)
    expect(sea.plagMixed).toBe(high.plagMixed)
    expect(sea.plagMixed).toBeLessThan(sea.plag!) // a longer day, so longer zmani minutes
    // Angles don't move.
    expect(sea.alos16).toBe(sea.alos)
  })

  it('validates them', () => {
    const bad: CustomZman[] = [
      { id: 'sunrise', name: { he: 'נץ' }, from: 'sunrise' },
      { id: 'x1', name: { he: '' }, from: 'sunrise' },
      { id: 'a', name: { he: 'א' }, from: { zman: 'shmaGra' } },
      { id: 'b', name: { he: 'ב' }, from: 'sunrise', zmani: { start: { zman: 'nope' }, end: 'sunset' } },
      { id: 'c', name: { he: 'ג' }, from: { degrees: 95, at: 'morning' } },
    ]
    const schedule: Schedule = {
      ...withCustom({ custom: [...custom, ...bad] }),
      events: [{ id: 'm', name: { en: 'Mincha' }, kind: 'tefila', tefila: 'mincha', rules: [{ time: { zman: 'plagMga' } }] }],
      exceptions: [],
      notices: [],
    }
    const messages = validate(schedule, '2026-10-21', 3).map((i) => i.message)
    expect(messages).toEqual(
      expect.arrayContaining([
        '"sunrise" is a built-in zman\'s id',
        '"x1" needs a Hebrew name',
        '"a" counts from "shmaGra", which needs to be counted straight from the sun in plain minutes',
        '"b" counts from "nope", which isn\'t one of the shul\'s zmanim',
        '"c" puts the sun at 95°, which it doesn\'t reach',
        'Rule 1 uses unknown zman "plagMga"',
      ]),
    )
    expect(validate(withCustom(), '2026-10-21', 3)).toEqual([])
  })
})

describe('fast ends', () => {
  // Tzom Gedalya 5786: the day after Rosh Hashanah's second day.
  const date = '2025-09-25'
  const at = (fastEnds?: NonNullable<ShulSettings['zmanim']>['fastEnds']) =>
    zmanimFor(date, { ...settings, zmanim: { ...settings.zmanim, fastEnds } }).fastEnds!

  it('is shown only on fast days, after sunset and before the Rav Moshe time', () => {
    expect(tags(date)).toContain('fast')
    expect(zmanimForDay(['fast'])).toContain('fastEnds')
    expect(zmanimForDay([])).not.toContain('fastEnds')
    expect(at()).toBeGreaterThan(zmanimFor(date, settings).sunset!)
    expect(at({ angle: 7.12 })).toBeGreaterThan(at())
    expect(at({ angle: 5.95 })).toBeLessThan(at())
  })

  it('counts minutes after sunset', () => {
    // Sunset rounds down and the fast's end up, so they can differ by a minute.
    expect(at({ minutes: 42 }) - zmanimFor(date, settings).sunset!).toBeGreaterThanOrEqual(42)
    expect(at({ minutes: 42 }) - zmanimFor(date, settings).sunset!).toBeLessThanOrEqual(43)
  })
})

describe('special zmanim', () => {
  const week = (sunday: string) => specialZmanim(sunday, settings)
  const asText = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

  it('is empty in an ordinary week and on Yom Kippur', () => {
    expect(week('2025-11-02')).toEqual([])
    expect(week('2025-10-05')).toEqual([]) // Yom Kippur 5786 is Friday 2025-10-03, the week before
    expect(week('2025-09-28')).toEqual([])
  })

  it('gives a minor fast alos and the end of the fast', () => {
    const [g] = week('2025-09-21') // Tzom Gedalya, Thursday 2025-09-25
    expect(g.key).toBe('fast')
    expect(g.rows.map((r) => r.id)).toEqual(['fastBegins', 'fastEnds'])
    expect(g.rows[0].minutes).toBe(zmanimFor('2025-09-25', settings).alos)
    expect(g.rows[1].minutes).toBe(zmanimFor('2025-09-25', settings).fastEnds)
  })

  it('begins Tish’a B’Av at the sunset before and adds chatzos', () => {
    // Tisha B'Av 5785 was Sunday 2025-08-03 (nidche), so it begins in the week before, at Shabbos's sunset.
    expect(week('2025-07-27')[0].rows[0].date).toBe('2025-08-02')
    expect(week('2025-07-20').map((g) => g.title.en)).toEqual([])
    const [n] = week('2025-08-03')
    expect(n.rows.map((r) => r.id)).toEqual(['fastBegins', 'chatzos', 'fastEnds'])
    expect(n.rows[0].date).toBe('2025-08-02')
    expect(n.rows[0].minutes).toBe(zmanimFor('2025-08-02', settings).sunset)
  })

  it('lists the chametz times on Erev Pesach, MGA before GRA', () => {
    const [g] = week('2026-03-29') // Erev Pesach 5786: Wednesday 2026-04-01
    expect(g.key).toBe('pesach')
    const t = Object.fromEntries(g.rows.map((r) => [r.id, r.minutes]))
    expect(t.eatMga).toBeLessThanOrEqual(t.eatGra)
    expect(t.eatGra).toBeLessThan(t.burnGra)
    expect(t.eatMga).toBeLessThan(t.burnMga)
    expect(asText(t.eatGra)).toMatch(/^(9|10):/)
  })
})
