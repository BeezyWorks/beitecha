import { OCCASIONS, describeTime, type MinyanAnswers, type Occasion } from './minyanim'
import { ZMAN_QUESTIONS, type ZmanQuestion } from './zmanQuestions'

export interface Answers {
  zmanim: Record<string, string>
  minyanim: MinyanAnswers
  /** What the rav wants to add in his own words, by step id. */
  notes: Record<string, string>
}

export const NO_ANSWERS: Answers = { zmanim: {}, minyanim: {}, notes: {} }

/** Things the questions don't cover yet, asked in the rav's own words. */
export const OPEN_QUESTIONS = [
  {
    id: 'early-shabbos',
    title: 'Do we make an early Shabbos in the summer?',
    help: 'From when to when, and what time are Mincha and Kabbalas Shabbos?',
  },
  {
    id: 'seasons',
    title: 'Do any times change for the summer or the winter?',
    help: 'For example, a later Maariv once the clocks move.',
  },
  {
    id: 'yamim-tovim',
    title: 'What is different on Yom Tov, Rosh Hashanah, Yom Kippur and fast days?',
    help: 'Anything that isn’t the same as a Shabbos or a regular weekday.',
  },
  {
    id: 'shiurim',
    title: 'What shiurim and other programs do we have?',
    help: 'Who gives it, which days and when: “Daf Yomi, 45 minutes before Mincha”.',
  },
  {
    id: 'else',
    title: 'Anything else the gabbai should know?',
    help: '',
  },
] as const

export type Step =
  | { id: string; section: 'Zmanim'; zman: ZmanQuestion }
  | { id: string; section: 'Minyanim'; occasion: Occasion }
  | { id: string; section: 'More'; open: (typeof OPEN_QUESTIONS)[number] }
  | { id: 'review'; section: 'Review' }

export const STEPS: Step[] = [
  ...ZMAN_QUESTIONS.map((zman): Step => ({ id: zman.id, section: 'Zmanim', zman })),
  ...OCCASIONS.map((occasion): Step => ({ id: occasion.id, section: 'Minyanim', occasion })),
  ...OPEN_QUESTIONS.map((open): Step => ({ id: open.id, section: 'More', open })),
  { id: 'review', section: 'Review' },
]

export const stepTitle = (step: Step) =>
  step.section === 'Zmanim'
    ? step.zman.title
    : step.section === 'Minyanim'
      ? step.occasion.title
      : step.section === 'More'
        ? step.open.title
        : 'Check your answers'

/** The answer in words, or null when there is none. */
export function answerText(step: Step, answers: Answers): string | null {
  const note = answers.notes[step.id]?.trim()
  let chosen: string | undefined
  if (step.section === 'Zmanim')
    chosen = step.zman.options.find((o) => o.key === answers.zmanim[step.id])?.label
  if (step.section === 'Minyanim') {
    const times = answers.minyanim[step.occasion.id]
    if (times)
      chosen = times.length
        ? times.map((t) => describeTime(t, step.occasion.tefila)).join('; ')
        : step.occasion.empty
  }
  return [chosen, note && `Note: ${note}`].filter(Boolean).join('\n') || null
}

/** Everything as plain text, to send to the gabbai. */
export function summaryText(shulName: string, answers: Answers): string {
  const lines = [`${shulName}: the rav’s answers`]
  let section = ''
  for (const step of STEPS) {
    if (step.section === 'Review') continue
    if (step.section !== section) {
      section = step.section
      lines.push('', section.toUpperCase())
    }
    lines.push(
      stepTitle(step),
      `  ${(answerText(step, answers) ?? 'Not answered').replace(/\n/g, '\n  ')}`,
    )
  }
  return lines.join('\n')
}
