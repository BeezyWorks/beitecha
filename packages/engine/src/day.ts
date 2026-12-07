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
  type ZmanOffset,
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

export function holidayMatches(info: DayInfo, name: string): boolean {
  const n = name.toLowerCase()
  return info.holidays.some(
    (e) => e.getDesc().toLowerCase() === n || e.basename().toLowerCase() === n,
  )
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

/** The day's sun for a shul: its zmanim, the ones shaos zmaniyos are figured by, and its shitos over them. */
function sunFor(date: DateString, settings: ShulSettings) {
  const { latitude, longitude, elevation, timeZone, israel } = settings.location
  const opts = settings.zmanim ?? {}
  const loc = new Location(latitude, longitude, israel, timeZone, undefined, undefined, undefined, elevation ?? 0)
  const hdate = new HDate(hostDate(date))
  const useElevation = opts.useElevation ?? false
  const z = new Zmanim(loc, hdate, useElevation)
  const hours = useElevation && opts.hoursAtSeaLevel ? new Zmanim(loc, hdate, false) : z

  /** The instant `offset` before netz (`morning`) or after shkiah. */
  const point = (offset: ZmanOffset, morning: boolean, day = z): number => {
    if ('angle' in offset) return (morning ? day.timeAtAngle(offset.angle, true) : day.tzeit(offset.angle)).getTime()
    const netz = day.sunrise().getTime()
    const shkiah = day.sunset().getTime()
    const by = 'minutes' in offset ? offset.minutes * 60_000 : (offset.zmaniyos * (shkiah - netz)) / 720
    return morning ? netz - by : shkiah + by
  }
  /** `n` shaos zmaniyos into the Magen Avraham's day. */
  const mgaHour = (n: number) => {
    const offset = opts.mga ?? { minutes: 72 }
    const start = point(offset, true, hours)
    return start + ((point(offset, false, hours) - start) * n) / 12
  }
  return { loc, hdate, z, hours, useElevation, point, mgaHour }
}

export function zmanimFor(date: DateString, settings: ShulSettings): ZmanTimes {
  const { timeZone } = settings.location
  const opts = settings.zmanim ?? {}
  const { loc, hdate, z, hours, useElevation, point, mgaHour } = sunFor(date, settings)
  const tzeis = opts.tzeis ?? { angle: opts.tzeisAngle ?? 8.5 }
  const havdalah = opts.havdalah ?? { angle: 8.5 }
  const fastEnds = opts.fastEnds ?? { angle: 6.45 }
  const candleMinutes = opts.candleLightingMinutes ?? 18

  const raw: Record<ZmanId, () => Date> = {
    alos: () => (opts.alos ? new Date(point(opts.alos, true)) : z.alotHaShachar()),
    misheyakir: () => (opts.misheyakir ? new Date(point(opts.misheyakir, true)) : z.misheyakir()),
    sunrise: () => z.sunrise(),
    sofZmanShmaMga: () => (opts.mga ? new Date(mgaHour(3)) : hours.sofZmanShmaMGA()),
    sofZmanShma: () => hours.sofZmanShma(),
    sofZmanTefilaMga: () => (opts.mga ? new Date(mgaHour(4)) : hours.sofZmanTfillaMGA()),
    sofZmanTefila: () => hours.sofZmanTfilla(),
    chatzos: () => hours.chatzot(),
    minchaGedola: () =>
      opts.minchaGedola30
        ? new Date(Math.max(hours.minchaGedola().getTime(), hours.chatzot().getTime() + 30 * 60_000))
        : hours.minchaGedola(),
    minchaKetana: () => hours.minchaKetana(),
    plag: () => (opts.plag === 'mga' ? new Date(mgaHour(10.75)) : hours.plagHaMincha()),
    candleLighting: () => new Date(z.sunset().getTime() - candleMinutes * 60_000),
    sunset: () => z.sunset(),
    tzeis: () => new Date(point(tzeis, false)),
    havdalah: () => new Date(point(havdalah, false)),
    fastEnds: () => new Date(point(fastEnds, false)),
  }

  const out: ZmanTimes = {}
  const put = (id: string, instant: number, up: boolean) => {
    // Polar days have no sunrise/sunset; hebcal returns an invalid Date.
    if (Number.isNaN(instant)) return
    const exact = minutesInZone(new Date(instant), date, timeZone)
    out[id] = up ? Math.ceil(exact - 1e-9) : Math.floor(exact)
  }
  for (const id of Object.keys(raw) as ZmanId[]) put(id, raw[id]().getTime(), ROUND_UP.has(id))
  const custom = opts.custom ?? []
  // A custom zman may see sunrise and sunset from the other height than the shul's built-ins.
  const other = custom.length ? new Zmanim(loc, hdate, !useElevation) : z
  const instants = customInstants((elevation) => (elevation === useElevation ? z : other), custom, useElevation)
  for (const c of custom) put(c.id, instants.get(c.id)!, !c.deadline)
  return out
}

/**
 * The last times to eat and to burn chametz on Erev Pesach, by the Magen Avraham (`zmanim.mga`, 72 minutes unless set) and the Gra (sunrise to sunset): four and five *shaos zmaniyos* into the day. Both round down.
 */
export function chametzZmanim(date: DateString, settings: ShulSettings) {
  const { timeZone } = settings.location
  const mga = settings.zmanim?.mga
  const { hours, point, mgaHour } = sunFor(date, settings)
  const alos = mga ? point(mga, true, hours) : hours.alotHaShachar72().getTime()
  const eatMga = mga ? mgaHour(4) : hours.sofZmanTfillaMGA().getTime()
  const eatGra = hours.sofZmanTfilla().getTime()
  const sunrise = hours.sunrise().getTime()
  const down = (instant: number) =>
    Number.isNaN(instant) ? undefined : Math.floor(minutesInZone(new Date(instant), date, timeZone))
  return {
    eatMga: down(eatMga),
    eatGra: down(eatGra),
    // A fifth hour is the fourth plus a quarter more of the day's first four.
    burnMga: down(alos + ((eatMga - alos) * 5) / 4),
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
