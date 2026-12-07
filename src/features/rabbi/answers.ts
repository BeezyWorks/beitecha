import { OCCASIONS, describeTime, type MinyanAnswers, type MinyanTime } from './minyanim'
import { ZMAN_QUESTIONS, answerLabel, isAnswer } from './zmanQuestions'

export interface Answers {
  /** Only what the rav picked, by question id. */
  zmanim: Record<string, string>
  /** The shul's height in meters, if he gave it. */
  elevation?: number
  /** He looked over the zmanim and passed the rest as they are. */
  zmanimOk?: boolean
  /** He looked over this week's minyanim and passed them. */
  minyanimOk?: boolean
  minyanim: MinyanAnswers
  note?: string
}

export const NO_ANSWERS: Answers = { zmanim: {}, minyanim: {} }

const object = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** Answers from outside (the link's holder, an old copy in the browser), keeping only what we can read. */
export function readAnswers(value: unknown): Answers {
  const v = object(value)
  const zmanim: Record<string, string> = {}
  for (const q of ZMAN_QUESTIONS) {
    const key = object(v.zmanim)[q.id]
    if (typeof key === 'string' && isAnswer(q, key)) zmanim[q.id] = key
  }
  const minyanim: MinyanAnswers = {}
  for (const o of OCCASIONS) {
    const list = object(v.minyanim)[o.id]
    if (!Array.isArray(list)) continue
    minyanim[o.id] = list.slice(0, 8).filter((t): t is MinyanTime => {
      const x = object(t)
      return x.mode === 'clock'
        ? typeof x.clock === 'string' && x.clock.length < 12
        : x.mode === 'zman' &&
            Number.isFinite(x.minutes) &&
            (x.direction === 'before' || x.direction === 'after') &&
            o.anchors.includes(x.anchor as never)
    })
  }
  return {
    zmanim,
    elevation:
      typeof v.elevation === 'number' && v.elevation >= 0 && v.elevation < 5000
        ? v.elevation
        : undefined,
    minyanim,
    zmanimOk: v.zmanimOk === true,
    minyanimOk: v.minyanimOk === true,
    note: typeof v.note === 'string' ? v.note.slice(0, 4000) : undefined,
  }
}

/** His answers in words, for the gabbai. */
export function describeAnswers(a: Answers): { title: string; answer: string }[] {
  const zmanim = ZMAN_QUESTIONS.flatMap((q) => {
    const key = a.zmanim[q.id]
    return key === undefined ? [] : [{ title: q.title, answer: answerLabel(q, key) }]
  })
  const minyanim = OCCASIONS.flatMap((o) => {
    const times = a.minyanim[o.id]
    if (!times) return []
    const answer = times.length ? times.map((t) => describeTime(t, o.tefila)).join('; ') : o.empty
    return [{ title: o.title, answer }]
  })
  return [
    ...(a.zmanimOk ? [{ title: 'Zmanim', answer: 'Looked over; the rest are right' }] : []),
    ...(a.elevation === undefined
      ? []
      : [{ title: 'Height of the shul', answer: `${a.elevation} meters` }]),
    ...zmanim,
    ...(a.minyanimOk ? [{ title: 'Minyanim', answer: 'Right as they are' }] : []),
    ...minyanim,
    ...(a.note?.trim() ? [{ title: 'In his words', answer: a.note.trim() }] : []),
  ]
}
