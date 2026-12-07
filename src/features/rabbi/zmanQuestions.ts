import {
  Calendar,
  FAST_ENDS_PRESETS,
  addDays,
  weekdayOf,
  type DateString,
  type Schedule,
  type ShulSettings,
  type ZmanKey,
  type ZmanimSettings,
} from '@beitecha/engine'

import { offsetKey, offsetLabel, readOffset } from '@/lib/offset'
import { readShitos, writeShitos, type Shitos } from './shitos'

/** The shitos the rav chooses between. An answer is a short key; a shitah of his own is one too (`a16.9`, `z90`). */

export interface ZmanOption {
  key: string
  label: string
  detail?: string
  /** The zman that shows what this option means, if not the question's. */
  example?: ZmanKey
}

export interface ZmanQuestion {
  id: string
  title: string
  help: string
  /** The example times are this Friday's or Shabbos's, not today's. */
  exampleDay?: 'friday' | 'shabbos'
  example?: ZmanKey
  options: ZmanOption[]
  /** He may give his own: a distance from netz or shkiah, or a number of minutes. */
  own?: 'before netz' | 'after shkiah' | 'day' | 'minutes'
  /** A zmani minute here can only be the GR"A's (these define the other day, or start it). */
  graOnly?: true
  /** The shul with this answer; undefined if the answer can't be read. */
  apply: (s: ShulSettings, key: string) => ShulSettings | undefined
  /** What the shul keeps now. */
  current: (s: ShulSettings) => string | undefined
}

const zmanim = (s: ShulSettings, patch: Partial<ZmanimSettings>): ShulSettings => ({
  ...s,
  zmanim: { ...s.zmanim, ...patch },
})

/** Shows exactly these of `ids`, leaving the shul's other choices alone. */
const show = (s: ShulSettings, ids: ZmanKey[], shown: ZmanKey[]) =>
  zmanim(s, {
    hidden: [
      ...(s.zmanim?.hidden ?? []).filter((h) => !ids.includes(h)),
      ...ids.filter((id) => !shown.includes(id)),
    ],
  })

type Side = 'before netz' | 'after shkiah' | ''

const offsets = (side: Side, keys: string[], details: Record<string, string> = {}, days = false) =>
  keys.map((key) => ({
    key,
    label: offsetLabel(readOffset(key)!, side, days),
    detail: details[key],
  }))

type Name = keyof Shitos

/** An answer that is a distance from netz or shkiah. `mgaDay`: it may be in the M"A's zmani minutes. */
const shitah = (name: Name, mgaDay = true) => ({
  apply: (s: ShulSettings, key: string) => {
    const o = readOffset(key)
    if (!o || (!mgaDay && 'zmaniyos' in o && o.mga)) return undefined
    return writeShitos(s, { ...readShitos(s), [name]: key })
  },
  current: (s: ShulSettings) => readShitos(s)[name],
})

const pick = (options: ZmanOption[], key: string) => options.some((o) => o.key === key)

const candles = [18, 20, 22, 30, 40].map((m) => ({
  key: String(m),
  label: `${m} minutes before shkiah`,
}))

export const ZMAN_QUESTIONS: ZmanQuestion[] = [
  {
    id: 'elevation',
    title: 'Netz and shkiah: elevation',
    help: 'Whether the height of the shul counts.',
    example: 'sunset',
    options: [
      { key: 'sea', label: 'Sea level for everything' },
      {
        key: 'netz',
        label: 'Height for netz and shkiah only',
        detail: 'And minutes counted from them. Shaos zmaniyos stay at sea level.',
      },
      { key: 'all', label: 'Height for everything', detail: 'Sof zman, chatzos and mincha too' },
    ],
    apply: (s, key) =>
      ['sea', 'netz', 'all'].includes(key)
        ? writeShitos(
            zmanim(s, { useElevation: key !== 'sea', hoursAtSeaLevel: key === 'netz' }),
            readShitos(s),
          )
        : undefined,
    current: (s) => (!s.zmanim?.useElevation ? 'sea' : s.zmanim.hoursAtSeaLevel ? 'netz' : 'all'),
  },
  {
    id: 'alos',
    title: 'Alos hashachar',
    help: '',
    example: 'alos',
    own: 'before netz',
    graOnly: true,
    options: offsets('before netz', ['a16.1', 'a19.8', 'm72', 'z72', 'm90', 'z90']),
    ...shitah('alos', false),
  },
  {
    id: 'misheyakir',
    title: 'Misheyakir',
    help: 'Earliest tallis and tefillin.',
    example: 'misheyakir',
    own: 'before netz',
    options: offsets('before netz', ['a11.5', 'a11', 'a10.2', 'm60', 'm52']),
    ...shitah('misheyakir'),
  },
  {
    id: 'shema',
    title: 'Sof zman K"S and tefillah: which we publish',
    help: '',
    options: [
      { key: 'both', label: 'Both GR"A and M"A', example: 'sofZmanShma' },
      { key: 'gra', label: 'GR"A only', example: 'sofZmanShma' },
      { key: 'mga', label: 'M"A only', example: 'sofZmanShmaMga' },
    ],
    apply: (s, key) => {
      const gra = ['sofZmanShma', 'sofZmanTefila']
      const mga = ['sofZmanShmaMga', 'sofZmanTefilaMga']
      const shown = key === 'both' ? [...gra, ...mga] : key === 'gra' ? gra : mga
      return ['both', 'gra', 'mga'].includes(key) ? show(s, [...gra, ...mga], shown) : undefined
    },
    current: (s) => {
      const hidden = s.zmanim?.hidden ?? []
      const gra = !hidden.includes('sofZmanShma')
      const mga = !hidden.includes('sofZmanShmaMga')
      return gra && mga ? 'both' : gra ? 'gra' : mga ? 'mga' : undefined
    },
  },
  {
    id: 'mga',
    title: 'The Magen Avraham’s day',
    help: 'From alos to tzeis, the same before netz and after shkiah. Its zmani minutes are 1/720 of this.',
    example: 'sofZmanShmaMga',
    own: 'day',
    graOnly: true,
    options: [
      { key: 'alos', label: 'From our alos', detail: 'Moves when alos does' },
      ...offsets('', ['m72', 'z72', 'm90', 'z90', 'a16.1', 'a19.8']),
    ],
    apply: (s, key) =>
      key === 'alos'
        ? writeShitos(s, { ...readShitos(s), mga: key })
        : shitah('mga', false).apply(s, key),
    current: (s) => readShitos(s).mga,
  },
  {
    id: 'minchaGedola',
    title: 'Mincha gedolah',
    help: '',
    example: 'minchaGedola',
    options: [
      { key: 'zmanis', label: 'Half a shaah zmanis after chatzos' },
      { key: 'half', label: 'Never less than 30 fixed minutes after chatzos' },
    ],
    apply: (s, key) =>
      ['zmanis', 'half'].includes(key) ? zmanim(s, { minchaGedola30: key === 'half' }) : undefined,
    current: (s) => (s.zmanim?.minchaGedola30 ? 'half' : 'zmanis'),
  },
  {
    id: 'plag',
    title: 'Plag haminchah',
    help: '',
    example: 'plag',
    options: [
      { key: 'gra', label: 'GR"A: the day from netz to shkiah' },
      { key: 'mga', label: 'M"A: by the Magen Avraham’s day above' },
    ],
    apply: (s, key) =>
      key === 'gra' || key === 'mga' ? writeShitos(s, { ...readShitos(s), plag: key }) : undefined,
    current: (s) => readShitos(s).plag,
  },
  {
    id: 'candles',
    title: 'Hadlakas neiros',
    help: '',
    exampleDay: 'friday',
    example: 'candleLighting',
    own: 'minutes',
    options: candles,
    apply: (s, key) =>
      /^\d{1,2}$/.test(key) ? zmanim(s, { candleLightingMinutes: Number(key) }) : undefined,
    current: (s) => String(s.zmanim?.candleLightingMinutes ?? 18),
  },
  {
    id: 'tzeis',
    title: 'Tzeis on a weeknight',
    help: 'For Maariv and Krias Shema.',
    example: 'tzeis',
    own: 'after shkiah',
    options: offsets(
      'after shkiah',
      ['a8.5', 'a7.083', 'a5.95', 'm13.5', 'z13.5', 'y13.5', 'm18', 'm72'],
      {},
      true,
    ),
    ...shitah('tzeis'),
  },
  {
    id: 'fasts',
    title: 'End of a taanis',
    help: 'The minor fasts.',
    example: 'fastEnds',
    own: 'after shkiah',
    options: offsets(
      'after shkiah',
      FAST_ENDS_PRESETS.map((p) => offsetKey(p.value)),
      { 'a7.12': 'Rav Moshe', m72: 'Rabbeinu Tam' },
    ),
    ...shitah('fasts'),
  },
  {
    id: 'havdalah',
    title: 'Motzei Shabbos and Yom Tov',
    help: 'Havdalah, and Maariv that follows it.',
    exampleDay: 'shabbos',
    example: 'havdalah',
    own: 'after shkiah',
    options: offsets(
      'after shkiah',
      ['a8.5', 'm42', 'm50', 'm60', 'm72', 'z72', 'y72'],
      { m72: 'Rabbeinu Tam', z72: 'Rabbeinu Tam', y72: 'Rabbeinu Tam' },
      true,
    ),
    ...shitah('havdalah'),
  },
  {
    id: 'rt',
    title: 'Rabbeinu Tam',
    help: 'Listed as its own zman.',
    exampleDay: 'shabbos',
    example: 'rt',
    own: 'after shkiah',
    options: [
      { key: 'none', label: 'We don’t list it' },
      ...offsets('after shkiah', ['m72', 'z72', 'y72', 'm90', 'z90', 'a16.1'], {}, true),
    ],
    apply: (s, key) =>
      key === 'none' ? writeShitos(s, { ...readShitos(s), rt: key }) : shitah('rt').apply(s, key),
    current: (s) => readShitos(s).rt,
  },
  {
    id: 'selichos',
    title: 'Selichos',
    help: '',
    options: [
      { key: 'ashkenaz', label: 'Ashkenaz' },
      { key: 'sefard', label: 'Sephardi' },
      { key: 'none', label: 'No Selichos minyan' },
    ],
    apply: (s, key) =>
      key === 'ashkenaz' || key === 'sefard' || key === 'none'
        ? { ...s, selichos: key }
        : undefined,
    current: (s) => s.selichos ?? 'ashkenaz',
  },
]

/** Whether this answer is one of the question's, or a readable one of the rav's own. */
export const isAnswer = (q: ZmanQuestion, key: string) =>
  pick(q.options, key) || (!!q.own && !!q.apply({} as ShulSettings, key))

export function answerLabel(q: ZmanQuestion, key: string | undefined) {
  if (key === undefined) return 'Something else'
  const option = q.options.find((o) => o.key === key)
  if (option) return option.label
  if (q.own === 'minutes') return `${key} minutes before shkiah`
  const o = readOffset(key)
  return o ? offsetLabel(o, q.own === 'day' ? '' : q.own, !q.graOnly) : key
}

/** The shul's settings with the chosen answers on top; an unanswered question changes nothing. */
export function applyZmanAnswers(
  settings: ShulSettings,
  answers: Record<string, string>,
): ShulSettings {
  return ZMAN_QUESTIONS.reduce((s, q) => {
    const key = answers[q.id]
    return (key !== undefined && q.apply(s, key)) || s
  }, settings)
}

export function exampleDate(question: ZmanQuestion, today: DateString): DateString {
  if (!question.exampleDay) return today
  const target = question.exampleDay === 'friday' ? 5 : 6
  return addDays(today, (target - weekdayOf(today) + 7) % 7)
}

/** The time this answer gives, on top of the shul's other settings. */
export function exampleTime(
  settings: ShulSettings,
  question: ZmanQuestion,
  key: string,
  date: DateString,
) {
  const zman = question.options.find((o) => o.key === key)?.example ?? question.example
  const applied = zman && question.apply(settings, key)
  if (!applied) return undefined
  const empty: Schedule = { settings: applied, events: [], exceptions: [], notices: [] }
  return new Calendar(empty).zmanimOn(date)[zman]
}
