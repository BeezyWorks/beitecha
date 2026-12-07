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
      for (const o of q.options) expect([q.id, q.current(o.apply(settings))]).toEqual([q.id, o.key])
  })

  it('changes nothing when unanswered', () => {
    expect(applyZmanAnswers(settings, {})).toBe(settings)
  })

  it('swaps a built-in zman for the minutes view and back', () => {
    const swapped = applyZmanAnswers(settings, { alos: 'alos72' })
    expect(swapped.zmanim?.hidden).toContain('alos')
    const back = applyZmanAnswers(swapped, { alos: 'angle' })
    expect(back.zmanim?.hidden).not.toContain('alos')
    expect(back.zmanim?.custom).toEqual([])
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
    const junk = readAnswers({ zmanim: { candles: '99' }, minyanim: { weekday: [null, {}] } })
    expect([junk.zmanim, junk.minyanim]).toEqual([{}, { weekday: [] }])
  })
})
