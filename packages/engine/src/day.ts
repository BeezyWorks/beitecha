import {
  HDate,
  HebrewCalendar,
  Locale,
  Location,
  Zmanim,
  flags,
  getSedra,
  months,
  type HolidayEvent,
} from '@hebcal/core'

import { classifyHoliday } from './calendarPrint'
import { customInstants } from './custom'
import { addDays, hostDate, isDst, minutesInZone, startOfWeek, weekdayOf } from './dates'
import {
  SELICHOS_NUSACHIM,
  type DateString,
  type DayTag,
  type LocalHoliday,
  type Localized,
  type SelichosMinhag,
  type SelichosNusach,
  type ShulSettings,
  type Weekday,
  type ZmanId,
  type ZmanTimes,
} from './types'

export interface DayInfo {
  date: DateString
  weekday: Weekday
  hdate: HDate
  holidays: HolidayEvent[]
  /** The shul's own civil holidays on this date. */
  localHolidays: LocalHoliday[]
  tags: Set<DayTag>
  /** The nusachim whose selichos are said this morning (whatever the shul's own `selichos` setting is). */
  selichos: SelichosNusach[]
}

function holidaysOn(hd: HDate, il: boolean): HolidayEvent[] {
  return HebrewCalendar.getHolidaysOnDate(hd, il) ?? []
}

const has = (evs: HolidayEvent[], mask: number) => evs.some((e) => (e.getFlags() & mask) !== 0)

/**
 * A fast day the shul davens differently on. Not Yom Kippur (it's Yom Tov), not Erev
 * Tish'a B'Av (Hebcal flags the fast's eve), not BeHaB, Bechoros or Yom Kippur Katan (individuals' fasts).
 */
export const isPublicFast = (e: HolidayEvent) =>
  (e.getFlags() & (flags.MINOR_FAST | flags.MAJOR_FAST)) !== 0 &&
  (e.getFlags() & (flags.CHAG | flags.EREV | flags.BEHAB)) === 0 &&
  e.getDesc() !== "Ta'anit Bechorot" &&
  !e.getDesc().startsWith('Yom Kippur Katan')

function inChanukah(hd: HDate): boolean {
  // Kislev and Teves share a Hebrew year, so 25 Kislev of this year starts it.
  const start = new HDate(25, months.KISLEV, hd.getFullYear())
  const diff = hd.abs() - start.abs()
  return diff >= 0 && diff < 8
}

function inOmer(hd: HDate): boolean {
  const m = hd.getMonth()
  const d = hd.getDate()
  return (m === months.NISAN && d >= 16) || m === months.IYYAR || (m === months.SIVAN && d <= 5)
}

/** Selichos mornings: Ashkenaz from the Sunday at least four days before Rosh Hashana,
 * Sefard from 2 Elul; both through Erev Yom Kippur, skipping Shabbos and Yom Tov. */
export function isSelichosDay(date: DateString, hd: HDate, minhag: SelichosMinhag, yomTov: boolean): boolean {
  if (minhag === 'none' || yomTov || weekdayOf(date) === 6) return false
  const m = hd.getMonth()
  const d = hd.getDate()
  if (m === months.TISHREI) return d <= 9
  if (m !== months.ELUL) return false
  if (minhag === 'sefard') return d >= 2
  const roshHashana = new HDate(1, months.TISHREI, hd.getFullYear() + 1)
  const daysUntil = roshHashana.abs() - hd.abs()
  const rhDate = addDays(date, daysUntil)
  return date >= startOfWeek(addDays(rhDate, -4))
}

/** The last Shabbos on or before the 29th, except in Elul (Tishrei's Rosh Chodesh is Rosh Hashana). */
function isMevarchim(hd: HDate): boolean {
  const d = hd.getDate()
  return hd.getMonth() !== months.ELUL && d >= 23 && d <= 29
}

export function dayInfo(date: DateString, settings: ShulSettings, localHolidays: LocalHoliday[] = []): DayInfo {
  const { israel, timeZone } = settings.location
  const hdate = new HDate(hostDate(date))
  const weekday = weekdayOf(date)
  const holidays = holidaysOn(hdate, israel)
  const tomorrow = holidaysOn(hdate.next(), israel)
  const yomTov = has(holidays, flags.CHAG)
  const yomTovTomorrow = has(tomorrow, flags.CHAG)

  const tags = new Set<DayTag>()
  if (weekday === 6) tags.add('shabbos')
  if (weekday === 5) tags.add('erevShabbos')
  if (weekday === 6 && !yomTovTomorrow) tags.add('motzeiShabbos')
  if (yomTov) tags.add('yomTov')
  if (yomTovTomorrow && !yomTov) tags.add('erevYomTov')
  if (yomTov && !yomTovTomorrow && weekday !== 5) tags.add('motzeiYomTov')
  if (has(holidays, flags.CHOL_HAMOED)) tags.add('cholHamoed')
  if (has(holidays, flags.ROSH_CHODESH)) tags.add('roshChodesh')
  if (weekday === 6 && isMevarchim(hdate)) tags.add('shabbosMevarchim')
  if (holidays.some(isPublicFast)) tags.add('fast')
  if (inChanukah(hdate)) tags.add('chanukah')
  if (holidays.some((e) => e.getDesc() === 'Purim')) tags.add('purim')
  if (!HebrewCalendar.tachanun(hdate, israel).shacharit) tags.add('noTachanun')
  if (isSelichosDay(date, hdate, settings.selichos ?? 'ashkenaz', yomTov)) tags.add('selichos')
  const selichos = SELICHOS_NUSACHIM.filter((n) => isSelichosDay(date, hdate, n, yomTov))
  if (hdate.getMonth() === months.TISHREI && hdate.getDate() <= 10) tags.add('aseresYemeiTeshuva')
  if (inOmer(hdate)) tags.add('omer')
  if (isDst(date, timeZone)) tags.add('dst')
  if (localHolidays.length) tags.add('legalHoliday')

  return { date, weekday, hdate, holidays, localHolidays, tags, selichos }
}

/** Lower case, no apostrophes or quotes, hyphens as spaces: "Tish'a B'Av" and "tisha b’av" are one name. */
const normalizeHoliday = (name: string) =>
  name
    .toLowerCase()
    .replace(/['"‘’`״׳]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Other spellings people (and their assistants) write, by their normalized form, for Hebcal's names. Ashkenazi
 * spellings mostly. Hoshana Raba and Chol Hamoed have no Hebcal name of their own; they're `SPECIAL_HOLIDAYS`.
 */
const HOLIDAY_ALIASES: Record<string, string> = {
  'rosh hashanah': 'rosh hashana',
  'erev rosh hashanah': 'erev rosh hashana',
  'tzom gedalya': 'tzom gedaliah',
  'tzom gedalia': 'tzom gedaliah',
  'tzom gedalyah': 'tzom gedaliah',
  'fast of gedaliah': 'tzom gedaliah',
  succos: 'sukkot',
  sukkos: 'sukkot',
  succot: 'sukkot',
  'erev succos': 'erev sukkot',
  'erev sukkos': 'erev sukkot',
  'shmini atzeres': 'shmini atzeret',
  'shemini atzeres': 'shmini atzeret',
  'shemini atzeret': 'shmini atzeret',
  'simchas torah': 'simchat torah',
  'asarah bteves': 'asara btevet',
  'asara bteves': 'asara btevet',
  'asarah btevet': 'asara btevet',
  'asarah btevais': 'asara btevet',
  'taanis esther': 'taanit esther',
  'taanis bechoros': 'taanit bechorot',
  'taanit bechoros': 'taanit bechorot',
  'pesach sheini': 'pesach sheni',
  'lag bomer': 'lag baomer',
  'shiva asar btammuz': 'tzom tammuz',
  '17 tammuz': 'tzom tammuz',
  'tishah bav': 'tisha bav',
  'erev tishah bav': 'erev tisha bav',
  shavuos: 'shavuot',
  'erev shavuos': 'erev shavuot',
}

/** Days Hebcal has no name of its own for. */
const SPECIAL_HOLIDAYS: Record<string, (e: HolidayEvent) => boolean> = {
  'hoshana raba': (e) => e.getDesc().includes('(Hoshana Raba)'),
  'hoshana rabba': (e) => e.getDesc().includes('(Hoshana Raba)'),
  'hoshana rabbah': (e) => e.getDesc().includes('(Hoshana Raba)'),
  'chol hamoed': (e) => (e.getFlags() & flags.CHOL_HAMOED) !== 0,
  'chol hamoed pesach': (e) => (e.getFlags() & flags.CHOL_HAMOED) !== 0 && e.basename() === 'Pesach',
  'chol hamoed sukkot': (e) => (e.getFlags() & flags.CHOL_HAMOED) !== 0 && e.basename() === 'Sukkot',
  'chol hamoed succos': (e) => (e.getFlags() & flags.CHOL_HAMOED) !== 0 && e.basename() === 'Sukkot',
  'chol hamoed sukkos': (e) => (e.getFlags() & flags.CHOL_HAMOED) !== 0 && e.basename() === 'Sukkot',
}

const holidayKey = (name: string) => {
  const n = normalizeHoliday(name)
  return HOLIDAY_ALIASES[n] ?? n
}

/**
 * Whether a `{ holiday }` condition holds: a day's exact Hebcal name ("Pesach VII", "Erev Yom Kippur"), or a
 * holiday's family name ("Pesach", "Sukkot") for any of its days but not its erev ("Yom Kippur" isn't Erev Yom
 * Kippur, "Chanukah" isn't the day its first candle is lit), or another spelling of either ("Succos", "Shavuos").
 */
export function holidayMatches(info: DayInfo, name: string): boolean {
  const key = holidayKey(name)
  const special = SPECIAL_HOLIDAYS[key]
  if (special) return info.holidays.some(special)
  return info.holidays.some(
    (e) =>
      normalizeHoliday(e.getDesc()) === key ||
      ((e.getFlags() & flags.EREV) === 0 && normalizeHoliday(e.basename()) === key),
  )
}

let knownHolidays: Set<string> | undefined

/**
 * Whether `{ holiday: name }` can ever hold: any spelling `holidayMatches` takes, for a holiday Hebcal knows in
 * Israel or out of it. Checked over a few years, so a name tied to the year ("Rosh Hashana 5787") also passes.
 */
export function isKnownHoliday(name: string): boolean {
  if (!knownHolidays) {
    knownHolidays = new Set(Object.keys(SPECIAL_HOLIDAYS))
    // Day by day through the same lookup `dayInfo` uses, so only names a rule can actually see count.
    const start = new HDate(1, months.TISHREI, new HDate().getFullYear() - 1).abs()
    for (const il of [false, true]) {
      for (let abs = start; abs < start + 4 * 385; abs++) {
        for (const e of holidaysOn(new HDate(abs), il)) {
          knownHolidays.add(normalizeHoliday(e.getDesc()))
          knownHolidays.add(normalizeHoliday(e.basename()))
        }
      }
    }
  }
  return knownHolidays.has(holidayKey(name))
}

/** Holidays worth showing on a luach (no Shabbos Mevarchim/molad noise). */
export function displayHolidays(info: DayInfo): Localized[] {
  const hidden = flags.SHABBAT_MEVARCHIM | flags.MOLAD | flags.USER_EVENT | flags.HEBREW_DATE
  return [
    ...info.holidays
      .filter((e) => (e.getFlags() & hidden) === 0)
      .map((e) => ({ en: e.render('en'), he: e.render('he-x-NoNikud') })),
    ...info.localHolidays.map((h) => h.name),
  ]
}

export function parshaFor(date: DateString, settings: ShulSettings): Localized | undefined {
  const shabbos = new HDate(hostDate(addDays(date, 6 - weekdayOf(date))))
  const result = getSedra(shabbos.getFullYear(), settings.location.israel).lookup(shabbos)
  if (result.chag) return undefined
  return {
    en: result.parsha.join('-'),
    he: result.parsha.map((p) => Locale.gettext(p, 'he-x-NoNikud')).join('-'),
  }
}

export function hebrewDateOf(info: DayInfo) {
  const hd = info.hdate
  return {
    day: hd.getDate(),
    month: hd.getMonthName(),
    year: hd.getFullYear(),
    en: hd.render('en'),
    he: hd.renderGematriya(true),
  }
}

// ---------------------------------------------------------------------------
// Zmanim

/**
 * Zmanim are rounded to whole minutes the safe way: times you must act *before*
 * (sof zman, sunset, candle lighting) round down; times you must wait *for*
 * (alos, sunrise, tzeis, havdalah, chatzos, mincha) round up.
 */
const ROUND_UP: ReadonlySet<ZmanId> = new Set([
  'alos',
  'misheyakir',
  'sunrise',
  'chatzos',
  'minchaGedola',
  'minchaKetana',
  'plag',
  'tzeis',
  'havdalah',
  'fastEnds',
])

/** The day's sun for a shul: its own zmanim, and the ones shaos zmaniyos are figured by. */
function sunFor(date: DateString, settings: ShulSettings) {
  const { latitude, longitude, elevation, timeZone, israel } = settings.location
  const loc = new Location(latitude, longitude, israel, timeZone, undefined, undefined, undefined, elevation ?? 0)
  const hdate = new HDate(hostDate(date))
  const useElevation = settings.zmanim?.useElevation ?? false
  const z = new Zmanim(loc, hdate, useElevation)
  const other = new Zmanim(loc, hdate, !useElevation)
  const hours = useElevation && settings.zmanim?.hoursAtSeaLevel ? other : z
  const custom = settings.zmanim?.custom ?? []
  const instants = customInstants((e) => (e === useElevation ? z : other), custom, useElevation)
  /** The instant of the custom zman standing in for a built-in, if one does (NaN where the sun never gets there). */
  const replaced = (id: ZmanId) => {
    const c = custom.find((x) => x.replaces === id)
    return c && instants.get(c.id)!
  }
  return { z, hours, custom, instants, replaced }
}

export function zmanimFor(date: DateString, settings: ShulSettings): ZmanTimes {
  const { timeZone } = settings.location
  const opts = settings.zmanim ?? {}
  const { z, hours, custom, instants, replaced } = sunFor(date, settings)
  const tzeisAngle = opts.tzeisAngle ?? 8.5
  const havdalah = opts.havdalah ?? { angle: 8.5 }
  const fastEnds = opts.fastEnds ?? { angle: 6.45 }
  const candleMinutes = opts.candleLightingMinutes ?? 18

  const raw: Record<ZmanId, () => Date> = {
    alos: () => z.alotHaShachar(),
    misheyakir: () => z.misheyakir(),
    sunrise: () => z.sunrise(),
    sofZmanShmaMga: () => hours.sofZmanShmaMGA(),
    sofZmanShma: () => hours.sofZmanShma(),
    sofZmanTefilaMga: () => hours.sofZmanTfillaMGA(),
    sofZmanTefila: () => hours.sofZmanTfilla(),
    chatzos: () => hours.chatzot(),
    minchaGedola: () =>
      opts.minchaGedola30
        ? new Date(Math.max(hours.minchaGedola().getTime(), hours.chatzot().getTime() + 30 * 60_000))
        : hours.minchaGedola(),
    minchaKetana: () => hours.minchaKetana(),
    plag: () => hours.plagHaMincha(),
    candleLighting: () => new Date(z.sunset().getTime() - candleMinutes * 60_000),
    sunset: () => z.sunset(),
    tzeis: () => z.tzeit(tzeisAngle),
    havdalah: () =>
      'minutes' in havdalah
        ? new Date(z.sunset().getTime() + havdalah.minutes * 60_000)
        : z.tzeit(havdalah.angle),
    fastEnds: () =>
      'minutes' in fastEnds ? new Date(z.sunset().getTime() + fastEnds.minutes * 60_000) : z.tzeit(fastEnds.angle),
  }

  const out: ZmanTimes = {}
  const put = (id: string, instant: number, up: boolean) => {
    // Polar days have no sunrise/sunset; hebcal returns an invalid Date.
    if (Number.isNaN(instant)) return
    const exact = minutesInZone(new Date(instant), date, timeZone)
    out[id] = up ? Math.ceil(exact - 1e-9) : Math.floor(exact)
  }
  for (const id of Object.keys(raw) as ZmanId[]) put(id, replaced(id) ?? raw[id]().getTime(), ROUND_UP.has(id))
  for (const c of custom) put(c.id, instants.get(c.id)!, c.replaces ? ROUND_UP.has(c.replaces) : !c.deadline)
  return out
}

/**
 * The last times to eat and to burn chametz on Erev Pesach, by the Magen Avraham (the day from alos to tzeis, 72
 * minutes each) and the Gra (sunrise to sunset): four and five *shaos zmaniyos* into the day. Both round down.
 */
export function chametzZmanim(date: DateString, settings: ShulSettings) {
  const { timeZone } = settings.location
  const { hours, replaced } = sunFor(date, settings)
  const shmaMga = replaced('sofZmanShmaMga')
  const tefilaMga = replaced('sofZmanTefilaMga')
  const eatMga = tefilaMga ?? hours.sofZmanTfillaMGA().getTime()
  const eatGra = hours.sofZmanTfilla().getTime()
  const sunrise = hours.sunrise().getTime()
  // The fifth hour is one shaah (sof zman tefila less sof zman Shema) after the fourth.
  const burnMga =
    shmaMga !== undefined && tefilaMga !== undefined
      ? 2 * tefilaMga - shmaMga
      : hours.alotHaShachar72().getTime() + ((eatMga - hours.alotHaShachar72().getTime()) * 5) / 4
  const down = (instant: number) =>
    Number.isNaN(instant) ? undefined : Math.floor(minutesInZone(new Date(instant), date, timeZone))
  return {
    eatMga: down(eatMga),
    eatGra: down(eatGra),
    // A fifth hour is the fourth plus a quarter more of the day's first four.
    burnMga: down(burnMga),
    burnGra: down(sunrise + ((eatGra - sunrise) * 5) / 4),
  }
}

/** The `CalendarHoliday.id` of each of `displayHolidays`, in step with it. */
export function displayHolidayIds(info: DayInfo): string[] {
  const hidden = flags.SHABBAT_MEVARCHIM | flags.MOLAD | flags.USER_EVENT | flags.HEBREW_DATE
  return [
    ...info.holidays
      .filter((e) => (e.getFlags() & hidden) === 0)
      .map((e) => classifyHoliday(e, e.render('en')).id),
    ...info.localHolidays.map((h) => `civil:${h.id ?? h.name.en}`),
  ]
}
