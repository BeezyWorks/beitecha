import {
  STANDARD_TEFILOS as T,
  clockFull,
  formatClock,
  type Condition,
  type EventDef,
  type Rule,
  type TimeExpr,
  type ZmanId,
} from '@beitecha/engine'

/** The minyan questions, and how their answers become rules. */

export type Anchor = Extract<
  ZmanId,
  'sunrise' | 'plag' | 'candleLighting' | 'sunset' | 'tzeis' | 'havdalah'
>

export const ANCHOR_NAMES: Record<Anchor, string> = {
  sunrise: 'netz',
  plag: 'plag hamincha',
  candleLighting: 'candle lighting',
  sunset: 'shkia',
  tzeis: 'nightfall',
  havdalah: 'Shabbos is over',
}

export interface MinyanTime {
  mode: 'clock' | 'zman'
  /** What was typed for a set time: "6:30". */
  clock: string
  minutes: number
  direction: 'before' | 'after'
  anchor: Anchor
  /** One time for the whole week, rounded to 5 minutes. */
  weekly: boolean
  /** Mincha with Maariv straight after it. */
  maarivFollows?: boolean
}

export type Tefila = 'shacharis' | 'mincha' | 'maariv'

export interface Occasion {
  id: OccasionId
  tefila: Tefila
  title: string
  help: string
  anchors: Anchor[]
  /** What leaving it empty means. */
  empty: string
  /** Offer "one time for the whole week". */
  weekly?: boolean
  /** Offer "Maariv follows straight after". */
  maarivFollows?: boolean
}

export type OccasionId =
  | 'weekday'
  | 'monThu'
  | 'special'
  | 'sunday'
  | 'shabbosShacharis'
  | 'weekdayMincha'
  | 'weekdayMaariv'
  | 'fridayMincha'
  | 'shabbosMincha'
  | 'motzeiMaariv'

const SAME = 'Same as a regular weekday'
const NONE = 'No minyan'

export const OCCASIONS: Occasion[] = [
  {
    id: 'weekday',
    tefila: 'shacharis',
    title: 'Shacharis on a regular weekday',
    help: 'Add one time for each minyan.',
    anchors: ['sunrise'],
    empty: NONE,
  },
  {
    id: 'monThu',
    tefila: 'shacharis',
    title: 'Shacharis on Monday and Thursday',
    help: 'Only if you start earlier for Krias HaTorah.',
    anchors: ['sunrise'],
    empty: SAME,
  },
  {
    id: 'special',
    tefila: 'shacharis',
    title: 'Shacharis on Rosh Chodesh, fasts, Chol HaMoed, Chanukah and Purim',
    help: 'Only if you start earlier on these days.',
    anchors: ['sunrise'],
    empty: 'Same as that day of the week',
  },
  {
    id: 'sunday',
    tefila: 'shacharis',
    title: 'Shacharis on Sunday and legal holidays',
    help: '',
    anchors: ['sunrise'],
    empty: SAME,
  },
  {
    id: 'shabbosShacharis',
    tefila: 'shacharis',
    title: 'Shacharis on Shabbos and Yom Tov',
    help: '',
    anchors: ['sunrise'],
    empty: NONE,
  },
  {
    id: 'weekdayMincha',
    tefila: 'mincha',
    title: 'Mincha, Sunday to Thursday',
    help: '',
    anchors: ['sunset', 'plag'],
    empty: NONE,
    weekly: true,
    maarivFollows: true,
  },
  {
    id: 'weekdayMaariv',
    tefila: 'maariv',
    title: 'Maariv, Sunday to Thursday',
    help: 'Leave out a Maariv that follows straight after Mincha.',
    anchors: ['tzeis', 'sunset'],
    empty: 'No separate Maariv',
    weekly: true,
  },
  {
    id: 'fridayMincha',
    tefila: 'mincha',
    title: 'Mincha on Erev Shabbos and Erev Yom Tov',
    help: '',
    anchors: ['candleLighting', 'sunset', 'plag'],
    empty: NONE,
    maarivFollows: true,
  },
  {
    id: 'shabbosMincha',
    tefila: 'mincha',
    title: 'Mincha on Shabbos and Yom Tov',
    help: '',
    anchors: ['sunset', 'candleLighting'],
    empty: NONE,
  },
  {
    id: 'motzeiMaariv',
    tefila: 'maariv',
    title: 'Maariv on Motzei Shabbos and Yom Tov',
    help: '',
    anchors: ['havdalah', 'sunset'],
    empty: NONE,
  },
]

export type MinyanAnswers = Partial<Record<OccasionId, MinyanTime[]>>

export function newTime(occasion: Occasion): MinyanTime {
  const anchor = occasion.anchors[0]
  const afterwards = anchor === 'tzeis' || anchor === 'havdalah'
  return {
    mode: occasion.tefila === 'shacharis' ? 'clock' : 'zman',
    clock: '',
    minutes: afterwards ? 0 : anchor === 'sunset' ? 15 : 0,
    direction: afterwards ? 'after' : 'before',
    anchor,
    weekly: false,
  }
}

/** "6:30", "630", "8:15 pm". Without am/pm, Shacharis is the morning and Mincha and Maariv the afternoon. */
export function parseTime(text: string, tefila: Tefila): number | undefined {
  const m = /^\s*(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?(?:m\.?)?\s*$/i.exec(text)
  if (!m) return undefined
  let hour = Number(m[1])
  const minute = Number(m[2] ?? 0)
  if (hour > 23 || minute > 59) return undefined
  const half = m[3]?.toLowerCase()
  if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0)
  else if (tefila !== 'shacharis' && hour < 12) hour += 12
  return hour * 60 + minute
}

export function timeExpr(t: MinyanTime, tefila: Tefila): TimeExpr | null {
  if (t.mode === 'clock') {
    const minutes = parseTime(t.clock, tefila)
    return minutes === undefined ? null : { clock: formatClock(minutes) }
  }
  const offset = t.direction === 'before' ? -t.minutes : t.minutes
  const base: TimeExpr = { zman: t.anchor }
  const expr: TimeExpr = offset ? { offset, of: base } : base
  if (!t.weekly) return expr
  const before = t.direction === 'before'
  return {
    round: { weekly: expr, pick: before ? 'earliest' : 'latest', days: [0, 1, 2, 3, 4] },
    to: 5,
    mode: before ? 'down' : 'up',
  }
}

export function describeTime(t: MinyanTime, tefila: Tefila): string {
  let text: string
  if (t.mode === 'clock') {
    const minutes = parseTime(t.clock, tefila)
    text = minutes === undefined ? '(no time filled in)' : clockFull(minutes)
  } else {
    text = t.minutes
      ? `${t.minutes} minutes ${t.direction} ${ANCHOR_NAMES[t.anchor]}`
      : `at ${ANCHOR_NAMES[t.anchor]}`
    if (t.weekly) text += ', one time all week'
  }
  return t.maarivFollows ? `${text}, with Maariv right after` : text
}

const SHABBOS: Condition = { any: [{ tag: 'shabbos' }, { tag: 'yomTov' }] }
const EREV: Condition = { any: [{ tag: 'erevShabbos' }, { tag: 'erevYomTov' }] }
const MOTZEI: Condition = { any: [{ tag: 'motzeiShabbos' }, { tag: 'motzeiYomTov' }] }
const SUNDAY: Condition = { any: [{ weekday: [0] }, { tag: 'legalHoliday' }] }
const SPECIAL: Condition = {
  any: (['roshChodesh', 'fast', 'cholHamoed', 'chanukah', 'purim'] as const).map((tag) => ({
    tag,
  })),
}

/** One event per "first minyan", "second minyan"…, each with a rule for every kind of day. */
export function buildMinyanim(answers: MinyanAnswers): EventDef[] {
  const list = (id: OccasionId) => answers[id] ?? []
  const count = (ids: OccasionId[]) => Math.max(0, ...ids.map((id) => list(id).length))
  const at = (id: OccasionId, i: number) => {
    const t = list(id)[i]
    return t ? timeExpr(t, OCCASIONS.find((o) => o.id === id)!.tefila) : null
  }
  const numbered = (def: (typeof T)[keyof typeof T], i: number, rules: Rule[]): EventDef => ({
    ...def,
    id: i ? `${def.id}-${i + 1}` : def.id,
    ...(i && { adminName: `${def.name.en} ${i + 1}` }),
    rules,
  })

  const shacharis = Array.from(
    { length: count(['weekday', 'monThu', 'special', 'sunday', 'shabbosShacharis']) },
    (_, i) => {
      const rules: Rule[] = [{ when: SHABBOS, time: at('shabbosShacharis', i) }]
      if (list('sunday').length) rules.push({ when: SUNDAY, time: at('sunday', i) })
      if (list('special').length) rules.push({ when: SPECIAL, time: at('special', i) })
      if (list('monThu').length) rules.push({ when: { weekday: [1, 4] }, time: at('monThu', i) })
      rules.push({ time: at('weekday', i) })
      return numbered(T.shacharis, i, rules)
    },
  )

  const mincha = Array.from(
    { length: count(['weekdayMincha', 'fridayMincha', 'shabbosMincha']) },
    (_, i) => {
      const combined = !!(
        list('weekdayMincha')[i]?.maarivFollows || list('fridayMincha')[i]?.maarivFollows
      )
      return numbered(combined ? T.minchaMaariv : T.mincha, i, [
        { when: EREV, time: at('fridayMincha', i) },
        { when: SHABBOS, time: at('shabbosMincha', i) },
        { time: at('weekdayMincha', i) },
      ])
    },
  )

  const maariv = Array.from({ length: count(['weekdayMaariv', 'motzeiMaariv']) }, (_, i) =>
    numbered(T.maariv, i, [
      { when: MOTZEI, time: at('motzeiMaariv', i) },
      { when: { any: [SHABBOS, EREV] }, time: null },
      { time: at('weekdayMaariv', i) },
    ]),
  )

  return [...shacharis, ...mincha, ...maariv]
}
