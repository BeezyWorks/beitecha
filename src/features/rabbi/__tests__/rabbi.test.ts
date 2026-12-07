import { Calendar, computeDays, validate, type ShulSettings } from '@beitecha/engine'

import { readAnswers } from '../answers'
import { presetsFor } from '../presets'
import { OCCASIONS, buildMinyanim, newTime, parseTime, type MinyanTime } from '../minyanim'
import { ZMAN_QUESTIONS, applyZmanAnswers } from '../zmanQuestions'

const settings: ShulSettings = {
  location: { latitude: 40.09, longitude: -74.21, timeZone: 'America/New_York', israel: false },
}

const time = (id: string, patch: Partial<MinyanTime>): MinyanTime => ({
  ...newTime(OCCASIONS.find((o) => o.id === id)!),
  ...patch,
})

describe('zman questions', () => {
  it('reads each answer back as the current one', () => {
    for (const q of ZMAN_QUESTIONS)
      for (const o of q.options)
        expect([q.id, q.current(q.apply(settings, o.key)!)]).toEqual([q.id, o.key])
  })

  it('takes a shitah of the rav’s own', () => {
    const own = { alos: 'a18', tzeis: 'z24', rt: 'z96', candles: '25' }
    const applied = applyZmanAnswers(settings, own)
    for (const [id, key] of Object.entries(own))
      expect(ZMAN_QUESTIONS.find((q) => q.id === id)!.current(applied)).toBe(key)
    expect(readAnswers({ zmanim: own }).zmanim).toEqual(own)
  })

  const timesOn = (answers: Record<string, string>, date = '2026-12-21') =>
    new Calendar({
      settings: applyZmanAnswers(settings, answers),
      events: [],
      exceptions: [],
      notices: [],
    }).zmanimOn(date)

  it('counts a zmani minute by the day it names', () => {
    const plain = timesOn({})
    // Alos to tzeis 90 fixed minutes each way: a zmani minute of that day is 1/720 of it.
    const day = plain.sunset! - plain.sunrise! + 180
    const t = timesOn({ mga: 'm90', havdalah: 'y72', tzeis: 'z72' })
    expect(Math.abs(t.havdalah! - plain.sunset! - day / 10)).toBeLessThanOrEqual(2)
    expect(t.havdalah!).toBeGreaterThan(t.tzeis!)
    expect(t.sofZmanShmaMga!).toBeLessThan(plain.sofZmanShmaMga!)
    expect(t.sofZmanShma).toBe(plain.sofZmanShma)
  })

  it('moves the M"A day, and what counts by it, with our alos', () => {
    const at = (alos: string) => timesOn({ alos, mga: 'alos', plag: 'mga', havdalah: 'y72' })
    const [early, late] = [at('m90'), at('m72')]
    expect(early.sofZmanShmaMga!).toBeLessThan(late.sofZmanShmaMga!)
    expect(early.plag!).toBeGreaterThan(late.plag!)
    expect(early.havdalah!).toBeGreaterThan(late.havdalah!)
  })

  it('gives the same M"A times by a zmaniyos alos as by the hebcal-checked day', () => {
    const plain = timesOn({})
    const t = timesOn({ mga: 'z72' })
    const hour = (plain.sunset! - plain.sunrise!) * 0.1
    const shma = plain.sunrise! - hour + ((plain.sunset! - plain.sunrise! + 2 * hour) * 3) / 12
    expect(Math.abs(t.sofZmanShmaMga! - shma)).toBeLessThanOrEqual(2)
  })

  it('leaves no entries behind when he goes back', () => {
    const there = applyZmanAnswers(settings, { mga: 'a16.1', plag: 'mga', rt: 'y72' })
    const back = applyZmanAnswers(there, { mga: 'm72', plag: 'gra', rt: 'none' })
    expect(back.zmanim?.custom).toBeUndefined()
    expect(back.zmanim?.hidden).toEqual([])
  })

  it('makes only entries the engine accepts', () => {
    for (const mga of ['alos', 'm90', 'z90', 'a19.8']) {
      const applied = applyZmanAnswers(settings, {
        alos: 'z90',
        misheyakir: 'y50',
        mga,
        plag: 'mga',
        tzeis: 'y13.5',
        havdalah: 'z72',
        fasts: 'y20',
        rt: 'y72',
      })
      const schedule = { settings: applied, events: [], exceptions: [], notices: [] }
      expect(validate(schedule, '2026-12-06')).toEqual([])
    }
  })

  it('changes nothing when unanswered', () => {
    expect(applyZmanAnswers(settings, {})).toBe(settings)
  })
})

describe('minyan answers', () => {
  it('takes a bare time as morning or afternoon by the tefila', () => {
    expect(parseTime('6:30', 'shacharis')).toBe(390)
    expect(parseTime('745', 'maariv')).toBe(19 * 60 + 45)
    expect(parseTime('12:30 am', 'maariv')).toBe(30)
    expect(parseTime('soon', 'mincha')).toBeUndefined()
  })

  it('makes a schedule the engine accepts, with each day its own times', () => {
    const events = buildMinyanim({
      weekday: [time('weekday', { clock: '6:30' })],
      sunday: [time('sunday', { clock: '8:00' })],
      shabbosShacharis: [time('shabbosShacharis', { clock: '9:00' })],
      weekdayMincha: [time('weekdayMincha', { weekly: true, maarivFollows: true })],
      fridayMincha: [time('fridayMincha', {})],
      motzeiMaariv: [time('motzeiMaariv', {})],
    })
    const schedule = { settings, events, exceptions: [], notices: [] }
    expect(validate(schedule, '2026-12-06').filter((i) => i.level === 'error')).toEqual([])
    expect(new Calendar(schedule).schedule.events.map((e) => e.tefila)).toEqual([
      'shacharis',
      'minchaMaariv',
      'maariv',
    ])
    const { days } = computeDays(schedule, '2026-12-20', '2026-12-26', { zmanim: false })
    const shacharis = days.map((d) => d.events.find((e) => e.id === 'shacharis')?.time?.minutes)
    // Sunday, Monday … Shabbos. Friday the 25th is a legal holiday, so it keeps Sunday's time.
    expect(shacharis).toEqual([480, 390, 390, 390, 390, 480, 540])
  })
})

describe('answers from the link', () => {
  it('keeps every tapped time and drops what it cannot read', () => {
    for (const o of OCCASIONS) {
      const minyanim = { [o.id]: presetsFor(o) }
      expect(readAnswers({ minyanim }).minyanim).toEqual(minyanim)
    }
    const junk = readAnswers({
      zmanim: { candles: '999', alos: 'a90', plag: 'x' },
      minyanim: { weekday: [null, {}] },
    })
    expect([junk.zmanim, junk.minyanim]).toEqual([{}, { weekday: [] }])
  })
})
