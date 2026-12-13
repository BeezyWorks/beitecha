import { describe, expect, it } from 'vitest'

import { unwrap } from '../src/layout'
import { parse } from '../src/parse'
import type { Item } from '../src/pdf'
import { lastDay, overlap } from '../src/plan'

// A made-up bulletin, laid out like the real one. Real ones hold people's names and stay out of the repo.
const at = (
  x: number,
  y: number,
  str: string,
  { bold = false, width = str.length * 4, page = 1 } = {},
): Item => ({
  page,
  x,
  y,
  width,
  height: 10,
  bold,
  str,
})

const items = [
  at(120, 719, 'SATURDAY DECEMBER 5TH 2026 – FRIDAY DECEMBER 11TH 2026', {
    bold: true,
    width: 370,
  }),
  at(227, 652, 'ANNOUNCEMENT SPONSORS', { bold: true, width: 157 }),
  at(186, 638, 'The Aleph family upon a new home.', { width: 240 }),
  at(36, 555, 'Saturday, December 5th', { bold: true }),
  at(36, 443, 'Shacharit ........................'),
  at(256, 443, '9:00 am'),
  at(36, 431, 'Pre-Mincha Shiur ............ no shiur this week'),
  at(36, 419, 'Mincha ............ 4:10 pm, no Maariv'),
  at(36, 362, 'Seudah Shlishit:', { bold: true }),
  at(110, 362, 'Sponsored by the Beis family'),
  at(36, 350, 'in memory of a grandparent.'),
  at(36, 180, 'Weekday Shacharit:', { bold: true }),
  at(36, 161, 'Monday, Tuesday ........................ 6:30 am'),
  at(93, 81, 'UPCOMING YAHRTZEITS', { bold: true }),
  at(42, 63, '25 Kislev Gimmel Daled'),
  at(169, 63, '1 Tevet Hey Vav'),
  at(205, 52, 'Zayin'),
  at(408, 524, 'Refuah Shelaimah', { bold: true }),
  at(390, 510, 'מרים בת שרה', { width: 51 }),
  at(516, 510, 'יהושע בן זהבה', { width: 54 }),
  at(400, 308, 'SHUL NEWS', { bold: true }),
  at(320, 287, 'BOOK CLUB:', { bold: true, width: 60 }),
  at(384, 287, 'Meets monthly. Call 314-'),
  at(320, 275, '555-0100.'),
  at(320, 263, 'THE CHES FAMILY', { bold: true, width: 80 }),
  at(404, 263, 'from out of town is visiting.'),
  at(400, 200, 'SHUL OFFICE & CONTACT INFO', { bold: true }),
  at(320, 188, 'Office hours'),
]

describe('parse', () => {
  const b = parse(items)
  it('reads the week and the schedule', () => {
    expect([b.from, b.to]).toEqual(['2026-12-05', '2026-12-11'])
    expect(b.announcementSponsors).toEqual(['The Aleph family upon a new home.'])
    expect(b.sponsorships).toEqual([
      {
        label: 'Seudah Shlishit',
        text: 'Sponsored by the Beis family in memory of a grandparent.',
      },
    ])
    expect(b.times).toEqual([
      { dates: ['2026-12-05'], label: 'Shacharit', time: '09:00' },
      { dates: ['2026-12-07', '2026-12-08'], label: 'Monday, Tuesday', time: '06:30' },
    ])
    expect(b.cancelled).toEqual([
      { dates: ['2026-12-05'], label: 'Pre-Mincha Shiur', note: 'no shiur this week' },
    ])
  })
  it('reads names from both columns, including a wrapped one', () => {
    expect(b.yahrzeits).toEqual([
      { day: 25, month: 9, name: 'Gimmel Daled' },
      { day: 1, month: 10, name: 'Hey Vav Zayin' },
    ])
    expect(b.cholim).toEqual(['מרים בת שרה', 'יהושע בן זהבה'])
  })
  it('splits news at headings and stops at the office block', () => {
    expect(b.news).toEqual([
      { section: 'shul', title: 'Book Club', text: 'Meets monthly. Call 314-555-0100.' },
      {
        section: 'shul',
        title: 'The Ches Family',
        text: 'The Ches Family from out of town is visiting.',
      },
    ])
  })
})

describe('a Yom Tov week', () => {
  const b = parse([
    at(120, 719, 'FRIDAY MAY 22ND 2026 – FRIDAY MAY 29TH 2026', { bold: true, width: 370 }),
    at(227, 652, 'ANNOUNCEMENT SPONSORS', { bold: true, width: 157 }),
    at(36, 555, 'SHAVUOT DAY I; Friday, May 22nd', { bold: true }),
    at(36, 540, 'Shacharit ........................ 9:00 am'),
    at(36, 500, 'Weekday Shacharit:', { bold: true }),
    at(36, 480, 'Sunday ........................ 8:00 am'),
    at(93, 81, 'UPCOMING YAHRTZEITS', { bold: true }),
    at(36, 63, '6', { width: 5 }),
    at(54, 63, 'Sivan', { width: 22 }),
    at(90, 63, 'Aleph Beis', { width: 40 }),
    at(180, 63, '10', { width: 10 }),
    at(198, 63, 'Sivan', { width: 22 }),
    at(234, 63, 'Gimmel Daled', { width: 50 }),
  ])
  it('opens before Shabbos and dates each day from its heading', () => {
    expect([b.from, b.shabbos, b.to]).toEqual(['2026-05-22', '2026-05-23', '2026-05-29'])
    expect(b.times.map((t) => t.dates)).toEqual([['2026-05-22'], ['2026-05-24']])
  })
  it('reads yahrzeits set at tab stops', () => {
    expect(b.yahrzeits).toEqual([
      { day: 6, month: 3, name: 'Aleph Beis' },
      { day: 10, month: 3, name: 'Gimmel Daled' },
    ])
  })
})

describe('lines split by formatting', () => {
  const b = parse([
    at(120, 719, 'SATURDAY DECEMBER 5TH 2026', { bold: true, width: 370 }),
    at(227, 652, 'ANNOUNCEMENT SPONSORS', { bold: true, width: 157 }),
    at(186, 638, 'The family to mark the', { width: 90 }),
    at(278, 638, 'yahrtzeit', { width: 36 }),
    at(316, 638, 'of a parent.', { width: 60 }),
    at(36, 555, 'Saturday, December 5th', { bold: true }),
    at(400, 400, 'SHUL NEWS', { bold: true }),
    at(320, 380, 'KIDDUSH FOR OUR GRADUATES AND', { bold: true, width: 200 }),
    at(320, 368, 'FRIENDS:', { bold: true, width: 50 }),
    at(374, 368, 'June 13th.'),
  ])
  it('keeps a centred sponsor with italics in it', () => {
    expect(b.announcementSponsors).toEqual(['The family to mark the yahrtzeit of a parent.'])
  })
  it('keeps a wrapped heading whole', () => {
    expect(b.news).toEqual([
      { section: 'shul', title: 'Kiddush For Our Graduates And Friends', text: 'June 13th.' },
    ])
  })
})

describe('what half a year of bulletins turned up', () => {
  const header = (str: string) => at(120, 719, str, { bold: true, width: 370 })
  it('reads a misspelled month, and refuses dates that make no sense', () => {
    const b = parse([header('SATURDAY SEPTEMBR 12TH 2026 – FRIDAY SEPTEMBER 18TH 2026')])
    expect([b.from, b.to]).toEqual(['2026-09-12', '2026-09-18'])
    expect(() => parse([header('SATURDAY MAY 30TH 2026 – FRIDAY JUNE 5TH 2025')])).toThrow()
  })
  it('finishes the columns above a rule before those below it', () => {
    const b = parse(
      [
        header('SATURDAY MAY 30TH 2026'),
        at(36, 500, 'Saturday, May 30th', { bold: true }),
        at(320, 500, 'UPCOMING YAHRTZEITS', { bold: true }),
        at(320, 480, '15 Sivan Aleph Beis'),
        at(36, 300, 'MAZAL TOV TO…', { bold: true }),
        at(36, 280, 'The Gimmels', { bold: true }),
        at(100, 280, 'on a new baby'),
        at(320, 300, 'in Chicago.'),
      ],
      [{ page: 1, y: 320 }],
    )
    expect(b.yahrzeits).toHaveLength(1)
    expect(b.news).toEqual([
      { section: 'mazalTov', title: 'Mazal Tov', text: 'The Gimmels on a new baby in Chicago.' },
    ])
    expect(b.warnings).toEqual([])
  })
  it('reads announcement sponsors set in a column', () => {
    const b = parse([
      header('SATURDAY OCTOBER 31ST 2026'),
      at(36, 600, 'ANNOUNCEMENT SPONSORS', { bold: true }),
      at(36, 586, 'The Alephs with thanks'),
      at(36, 575, 'to everyone.'),
      at(36, 561, 'The Beises on a new home.'),
      at(36, 540, 'Saturday, October 31st', { bold: true }),
    ])
    expect(b.announcementSponsors).toEqual([
      'The Alephs with thanks to everyone.',
      'The Beises on a new home.',
    ])
  })
  it('follows a long sponsor list from its centred heading into the columns', () => {
    const b = parse([
      header('SATURDAY OCTOBER 31ST 2026'),
      at(227, 652, 'ANNOUNCEMENT SPONSORS', { bold: true, width: 157 }),
      at(36, 600, 'The Alephs with thanks.'),
      at(36, 560, 'Saturday, October 31st', { bold: true }),
      at(36, 540, 'Shacharit ........................ 9:00 am'),
    ])
    expect(b.announcementSponsors).toEqual(['The Alephs with thanks.'])
    expect(b.times).toHaveLength(1)
  })
  it('goes back to the schedule at a holiday block, and reads a range', () => {
    const b = parse([
      header('SATURDAY JULY 18TH 2026'),
      at(36, 500, 'UPCOMING YAHRTZEITS', { bold: true }),
      at(36, 480, 'TISHA B’AV', { bold: true }),
      at(36, 460, 'Wednesday Evening, July 22nd', { bold: true }),
      at(36, 440, 'Learning ........................ 10:30 – 11:00 pm'),
    ])
    expect(b.times).toEqual([{ dates: ['2026-07-22'], label: 'Learning', time: '22:30' }])
    expect(b.warnings).toEqual([])
  })
})

describe('matching', () => {
  it('sees past a corrected typo', () => {
    expect(
      overlap(
        'for never selling him, dispite favoritism',
        'for never selling him, despite favoritism',
      ),
    ).toBeGreaterThan(0.8)
  })
  it('takes a notice down after the last date it names', () => {
    expect(lastDay('Deadline is December 23rd.', '2026-12-04', '2026-12-11')).toBe('2026-12-23')
    expect(lastDay('Meeting January 3rd.', '2026-12-04', '2026-12-11')).toBe('2027-01-03')
    expect(lastDay('No date here.', '2026-12-04', '2026-12-11')).toBe('2026-12-11')
  })
  it('closes up broken links', () => {
    expect(unwrap(['see https://example.com/a?s', 'i=123 for more'])).toBe(
      'see https://example.com/a?si=123 for more',
    )
  })
})
