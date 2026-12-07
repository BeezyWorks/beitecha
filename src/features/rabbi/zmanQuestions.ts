import {
  Calendar,
  FAST_ENDS_PRESETS,
  addDays,
  weekdayOf,
  type CustomZman,
  type DateString,
  type Schedule,
  type ShulSettings,
  type ZmanKey,
  type ZmanimSettings,
} from '@beitecha/engine'

/** The questions about zmanim, worded for a rav. Each option says what it does to the shul's settings. */

export interface ZmanOption {
  key: string
  label: string
  detail?: string
  apply: (s: ShulSettings) => ShulSettings
  /** The zman whose time shows what this option would mean. */
  example?: ZmanKey
}

export interface ZmanQuestion {
  id: string
  title: string
  help: string
  /** The example times are this Shabbos's or Friday's, not today's. */
  exampleDay?: 'friday' | 'shabbos'
  options: ZmanOption[]
  /** Which option the shul keeps now, if any. */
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

/** A built-in zman replaced (or not) by one of our own: `custom` is the replacement, `all` every replacement. */
const replace = (
  s: ShulSettings,
  builtIn: ZmanKey,
  all: CustomZman[],
  custom?: CustomZman,
): ShulSettings => {
  const ids = all.map((c) => c.id)
  const kept = (s.zmanim?.custom ?? []).filter((c) => !ids.includes(c.id))
  return show(
    zmanim(s, { custom: custom ? [...kept, custom] : kept }),
    [builtIn],
    custom ? [] : [builtIn],
  )
}

const ALOS: CustomZman[] = [72, 90].map((m) => ({
  id: `alos${m}`,
  name: { en: `Alos (${m} minutes)`, he: 'עלות השחר' },
  from: 'sunrise',
  minutes: -m,
}))

const MISHEYAKIR: CustomZman[] = [
  {
    id: 'misheyakir102',
    name: { en: 'Misheyakir', he: 'משיכיר' },
    from: { degrees: 10.2, at: 'morning' },
  },
]

const chosenReplacement = (s: ShulSettings, all: CustomZman[]) =>
  s.zmanim?.custom?.find((c) => all.some((a) => a.id === c.id))?.id

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const HAVDALAH = [
  { key: 'a85', label: 'Three medium stars', detail: 'Sun 8.5° below', value: { angle: 8.5 } },
  { key: 'm42', label: '42 minutes after shkia', value: { minutes: 42 } },
  { key: 'm50', label: '50 minutes after shkia', value: { minutes: 50 } },
  { key: 'm72', label: '72 minutes after shkia', detail: 'Rabbeinu Tam', value: { minutes: 72 } },
]

export const ZMAN_QUESTIONS: ZmanQuestion[] = [
  {
    id: 'candles',
    title: 'When do we light Shabbos candles?',
    help: 'Minutes before shkia.',
    exampleDay: 'friday',
    options: [18, 20, 30, 40].map((m) => ({
      key: String(m),
      label: `${m} minutes before shkia`,
      example: 'candleLighting',
      apply: (s) => zmanim(s, { candleLightingMinutes: m }),
    })),
    current: (s) => String(s.zmanim?.candleLightingMinutes ?? 18),
  },
  {
    id: 'havdalah',
    title: 'When is Shabbos over?',
    help: 'Used for havdalah and for Maariv on Motzei Shabbos and Yom Tov.',
    exampleDay: 'shabbos',
    options: HAVDALAH.map(({ value, ...o }) => ({
      ...o,
      example: 'havdalah',
      apply: (s: ShulSettings) => zmanim(s, { havdalah: value }),
    })),
    current: (s) => HAVDALAH.find((o) => same(o.value, s.zmanim?.havdalah ?? { angle: 8.5 }))?.key,
  },
  {
    id: 'tzeis',
    title: 'On a regular weeknight, when is it night?',
    help: 'Tzeis hakochavim, for a weeknight Maariv and Krias Shema.',
    options: [
      { angle: 5.95, label: 'Three small stars', detail: 'Sun 5.95° below' },
      { angle: 7.083, label: 'Three medium stars, close together', detail: 'Sun 7.083° below' },
      { angle: 8.5, label: 'Three medium stars', detail: 'Sun 8.5° below, the later view' },
    ].map(({ angle, ...o }) => ({
      ...o,
      key: String(angle),
      example: 'tzeis',
      apply: (s) => zmanim(s, { tzeisAngle: angle }),
    })),
    current: (s) => String(s.zmanim?.tzeisAngle ?? 8.5),
  },
  {
    id: 'fasts',
    title: 'When does a minor fast end?',
    help: 'Tzom Gedalia, Asarah b’Teves, Taanis Esther and 17 Tammuz.',
    options: FAST_ENDS_PRESETS.map((p) => ({
      key: p.key,
      label: p.label,
      example: 'fastEnds',
      apply: (s) => zmanim(s, { fastEnds: p.value }),
    })),
    current: (s) =>
      FAST_ENDS_PRESETS.find((p) => same(p.value, s.zmanim?.fastEnds ?? { angle: 6.45 }))?.key,
  },
  {
    id: 'alos',
    title: 'When is alos hashachar?',
    help: 'Dawn.',
    options: [
      {
        key: 'angle',
        label: 'By how dark the sky is',
        detail: 'Sun 16.1° below. Moves with the season.',
        example: 'alos',
        apply: (s) => replace(s, 'alos', ALOS),
      },
      ...ALOS.map((c) => ({
        key: c.id,
        label: `${-c.minutes!} minutes before netz`,
        example: c.id,
        apply: (s: ShulSettings) => replace(s, 'alos', ALOS, c),
      })),
    ],
    current: (s) => chosenReplacement(s, ALOS) ?? 'angle',
  },
  {
    id: 'misheyakir',
    title: 'What is the earliest time for tallis and tefillin?',
    help: 'Misheyakir.',
    options: [
      {
        key: 'standard',
        label: 'The earlier view',
        detail: 'Sun 11.5° below',
        example: 'misheyakir',
        apply: (s) => replace(s, 'misheyakir', MISHEYAKIR),
      },
      {
        key: 'misheyakir102',
        label: 'The later view',
        detail: 'Sun 10.2° below',
        example: 'misheyakir102',
        apply: (s) => replace(s, 'misheyakir', MISHEYAKIR, MISHEYAKIR[0]),
      },
    ],
    current: (s) => chosenReplacement(s, MISHEYAKIR) ?? 'standard',
  },
  {
    id: 'shema',
    title: 'Which sof zman Krias Shema and Tefillah do we publish?',
    help: 'The Magen Avraham here counts the day from 72 minutes before netz to 72 after shkia.',
    options: (
      [
        ['both', 'Both', 'sofZmanShma'],
        ['gra', 'The Gra only', 'sofZmanShma'],
        ['mga', 'The Magen Avraham only', 'sofZmanShmaMga'],
      ] as const
    ).map(([key, label, example]) => ({
      key,
      label,
      example,
      apply: (s) => {
        const gra = ['sofZmanShma', 'sofZmanTefila']
        const mga = ['sofZmanShmaMga', 'sofZmanTefilaMga']
        return show(
          s,
          [...gra, ...mga],
          key === 'both' ? [...gra, ...mga] : key === 'gra' ? gra : mga,
        )
      },
    })),
    current: (s) => {
      const hidden = s.zmanim?.hidden ?? []
      const gra = !hidden.includes('sofZmanShma')
      const mga = !hidden.includes('sofZmanShmaMga')
      return gra && mga ? 'both' : gra ? 'gra' : mga ? 'mga' : undefined
    },
  },
  {
    id: 'netz',
    title: 'Do netz and shkia count the height of our location?',
    help: 'From a hill, the sun rises earlier and sets later than at sea level.',
    options: [
      {
        key: 'sea',
        label: 'No, figure them at sea level',
        example: 'sunset',
        apply: (s) => zmanim(s, { useElevation: false }),
      },
      {
        key: 'height',
        label: 'Yes, from our height',
        example: 'sunset',
        apply: (s) => zmanim(s, { useElevation: true }),
      },
    ],
    current: (s) => (s.zmanim?.useElevation ? 'height' : 'sea'),
  },
  {
    id: 'selichos',
    title: 'When do we start Selichos?',
    help: '',
    options: (
      [
        ['ashkenaz', 'Ashkenaz: the Motzei Shabbos before Rosh Hashanah'],
        ['sefard', 'Sefard: from Rosh Chodesh Elul'],
        ['none', 'We don’t have a Selichos minyan'],
      ] as const
    ).map(([key, label]) => ({ key, label, apply: (s) => ({ ...s, selichos: key }) })),
    current: (s) => s.selichos ?? 'ashkenaz',
  },
]

/** The shul's settings with the chosen answers on top; an unanswered question changes nothing. */
export function applyZmanAnswers(
  settings: ShulSettings,
  answers: Record<string, string>,
): ShulSettings {
  return ZMAN_QUESTIONS.reduce((s, q) => {
    const option = q.options.find((o) => o.key === answers[q.id])
    return option ? option.apply(s) : s
  }, settings)
}

export function exampleDate(question: ZmanQuestion, today: DateString): DateString {
  if (!question.exampleDay) return today
  const target = question.exampleDay === 'friday' ? 5 : 6
  return addDays(today, (target - weekdayOf(today) + 7) % 7)
}

export function exampleTime(settings: ShulSettings, option: ZmanOption, date: DateString) {
  if (!option.example) return undefined
  const empty: Schedule = {
    settings: option.apply(settings),
    events: [],
    exceptions: [],
    notices: [],
  }
  return new Calendar(empty).zmanimOn(date)[option.example]
}
