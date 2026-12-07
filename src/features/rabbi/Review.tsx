import { Button, Card, SemanticColor, Stack, Text } from '@beezyworks/design'
import {
  addDays,
  civilDate,
  clockFull,
  computeDays,
  WEEKDAYS,
  type DateString,
  type Schedule,
} from '@beitecha/engine'
import React, { useState } from 'react'

import { buildMinyanim } from './minyanim'
import { STEPS, answerText, stepTitle, summaryText, type Answers } from './steps'
import { applyZmanAnswers } from './zmanQuestions'

/** The coming week's minyanim as the answers would make them. */
function Week({
  schedule,
  today,
  answers,
}: {
  schedule: Schedule
  today: DateString
  answers: Answers
}) {
  const proposed: Schedule = {
    settings: applyZmanAnswers(schedule.settings, answers.zmanim),
    events: buildMinyanim(answers.minyanim),
    exceptions: [],
    notices: [],
  }
  if (!proposed.events.length) return null
  const { days } = computeDays(proposed, today, addDays(today, 6), {
    lang: 'en',
    names: 'en',
    zmanim: false,
  })
  return (
    <Card gap="md">
      <Text variant="sectionHeader">The coming week would look like this</Text>
      {days.map((d) => (
        <Stack key={d.date} gap="xs">
          <Text variant="bodyStrong">
            {WEEKDAYS[d.weekday].en}, {civilDate(d.date)}
          </Text>
          {d.events.map((e) => (
            <Text key={e.id} variant="body">
              {e.time ? clockFull(e.time.minutes) : ''} {e.name}
            </Text>
          ))}
          {!d.events.length && (
            <Text variant="caption" color={SemanticColor.TextSecondary}>
              No minyanim
            </Text>
          )}
        </Stack>
      ))}
    </Card>
  )
}

export function Review({
  shulName,
  schedule,
  today,
  answers,
  onEdit,
}: {
  shulName: string
  schedule: Schedule
  today: DateString
  answers: Answers
  onEdit: (index: number) => void
}) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = () =>
    navigator.clipboard.writeText(summaryText(shulName, answers)).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  return (
    <Stack gap="lg">
      <Card gap="xs">
        <Text variant="bodyStrong">Draft: nothing is sent or changed yet</Text>
        <Text variant="body">Copy your answers and send them to the gabbai.</Text>
      </Card>
      <Button
        title={copied ? 'Copied' : 'Copy my answers'}
        onPress={copy}
        accessibilityLabel="Copy my answers"
      />
      {copied === false && (
        <Text variant="caption" color={SemanticColor.TextDanger}>
          This browser wouldn’t copy. Select the answers below instead.
        </Text>
      )}
      <Week schedule={schedule} today={today} answers={answers} />
      {STEPS.map((step, i) => {
        if (step.section === 'Review') return null
        const answer = answerText(step, answers)
        return (
          <Card key={step.id} onPress={() => onEdit(i)} accessibilityLabel={stepTitle(step)}>
            <Stack gap="xs">
              <Text variant="label" color={SemanticColor.TextSecondary}>
                {stepTitle(step)}
              </Text>
              <Text
                variant="body"
                color={answer ? SemanticColor.TextPrimary : SemanticColor.TextDanger}
              >
                {answer ?? 'Not answered'}
              </Text>
            </Stack>
          </Card>
        )
      })}
    </Stack>
  )
}
