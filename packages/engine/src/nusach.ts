import { HDate, HebrewCalendar, months } from '@hebcal/core'

import { hostDate, parseDate, weekdayOf } from './dates'
import type { DateString, DaySchedule, Localized } from './types'

/** Something said, or left out, in that day's davening that isn't on an ordinary day. */
export interface NusachNote {
  id: string
  text: Localized
  /** Only by day: at Maariv, when the Hebrew date has just begun, it doesn't apply yet. */
  day?: boolean
}

/** How long a seasonal change is worth saying: until then it isn't yet a habit. */
const HABIT_DAYS = 30

const NOTES = {
  yaalehVyavo: { en: 'Yaaleh V’Yavo', he: 'יעלה ויבוא' },
  alHanisim: { en: 'Al HaNisim', he: 'על הניסים' },
  hamelechHakadosh: { en: 'HaMelech HaKadosh', he: 'המלך הקדוש' },
  aneinu: { en: 'Aneinu', he: 'עננו' },
  nacheim: { en: 'Nacheim at Mincha', he: 'נחם במנחה' },
  fullHallel: { en: 'Full Hallel', he: 'הלל שלם' },
  halfHallel: { en: 'Half Hallel', he: 'חצי הלל' },
  noTachanun: { en: 'No Tachanun', he: 'אין תחנון' },
  noTachanunMincha: { en: 'No Tachanun at Mincha', he: 'אין תחנון במנחה' },
  geshemFromMusaf: { en: 'Morid HaGeshem from Musaf', he: 'מוריד הגשם ממוסף' },
  geshem: { en: 'Morid HaGeshem', he: 'מוריד הגשם' },
  noGeshemFromMusaf: { en: 'No Morid HaGeshem from Musaf', he: 'אין מוריד הגשם ממוסף' },
  noGeshem: { en: 'No Morid HaGeshem', he: 'אין מוריד הגשם' },
  talUmatar: { en: 'V’sen Tal U’Matar', he: 'ותן טל ומטר' },
  vsenBracha: { en: 'V’sen Bracha', he: 'ותן ברכה' },
} satisfies Record<string, Localized>

const DAY_ONLY: (keyof typeof NOTES)[] = [
  'aneinu',
  'nacheim',
  'fullHallel',
  'halfHallel',
  'noTachanun',
  'noTachanunMincha',
  'geshemFromMusaf',
  'noGeshemFromMusaf',
]

/** Days from `start` to `date`, when that is within the first 30; else undefined. */
const within = (date: HDate, start: HDate) => {
  const n = date.abs() - start.abs()
  return n >= 0 && n < HABIT_DAYS ? n : undefined
}

/**
 * The day whose Maariv, the evening before, first asks for rain. In Israel 7 Cheshvan; elsewhere December 5, or
 * December 6 in the winter before a civil leap year (so the first Maariv is on the 4th or the 5th). Good until 2100.
 */
function talUmatarStart(date: DateString, hd: HDate, israel: boolean): HDate {
  if (israel) return new HDate(7, months.CHESHVAN, hd.getFullYear())
  const { year, month } = parseDate(date)
  // January belongs to the winter that began the December before.
  const winter = month < 7 ? year - 1 : year
  return new HDate(hostDate(`${winter}-12-0${(winter + 1) % 4 === 0 ? 6 : 5}`))
}

/**
 * What changes in the davening of a Hebrew day, which begins the evening before its civil `date`. The seasonal ones
 * (Morid HaGeshem, Tal U'Matar, and their ends at Pesach) are given for their first 30 days. Outside Israel nothing is
 * said of Morid HaTal. On Shabbos and Yom Tov what belongs to the weekday Amidah, and Tachanun, is left out.
 */
export function nusachNotes(
  { date, tags }: Pick<DaySchedule, 'date' | 'tags'>,
  israel: boolean,
): NusachNote[] {
  const hd = new HDate(hostDate(date))
  const is = (tag: DaySchedule['tags'][number]) => tags.includes(tag)
  const weekday = !is('shabbos') && !is('yomTov')
  const ids: (keyof typeof NOTES)[] = []

  if (is('yomTov') || is('cholHamoed') || is('roshChodesh')) ids.push('yaalehVyavo')
  if (is('chanukah') || is('purim')) ids.push('alHanisim')
  if (is('aseresYemeiTeshuva')) ids.push('hamelechHakadosh')
  if (is('fast')) {
    ids.push('aneinu')
    if (hd.getMonth() === months.AV) ids.push('nacheim')
  }
  // Hebcal has half on Rosh Chodesh Teves, but every day of Chanukah is whole.
  const hallel = is('chanukah') ? 2 : HebrewCalendar.hallel(hd, israel)
  if (hallel) ids.push(hallel === 2 ? 'fullHallel' : 'halfHallel')
  if (weekday) {
    if (is('noTachanun')) ids.push('noTachanun')
    // No Friday says it at Mincha.
    else if (weekdayOf(date) !== 5 && !HebrewCalendar.tachanun(hd, israel).mincha) ids.push('noTachanunMincha')
  }

  const year = hd.getFullYear()
  const geshem = within(hd, new HDate(22, months.TISHREI, year))
  if (geshem !== undefined) ids.push(geshem ? 'geshem' : 'geshemFromMusaf')
  const pesach = within(hd, new HDate(15, months.NISAN, year))
  if (pesach !== undefined) ids.push(pesach ? 'noGeshem' : 'noGeshemFromMusaf')
  if (weekday) {
    if (within(hd, talUmatarStart(date, hd, israel)) !== undefined) ids.push('talUmatar')
    if (pesach !== undefined) ids.push('vsenBracha')
  }
  return ids.map((id) => ({ id, text: NOTES[id], ...(DAY_ONLY.includes(id) && { day: true }) }))
}
