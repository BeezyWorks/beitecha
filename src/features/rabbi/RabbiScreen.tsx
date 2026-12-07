import { Button, ProgressBar, SemanticColor, Stack, Text } from '@beezyworks/design'
import React, { useState } from 'react'

import { Centered } from '@/components/Centered'
import { Field } from '@/components/Field'
import { Page } from '@/components/Page'
import { usePageTitle } from '@/components/PageTitle'
import { ThemeRoot } from '@/components/ThemeRoot'
import { useShulClock } from '@/features/luach/useShulClock'
import { useShulFeed } from '@/features/luach/useShulFeed'
import type { ShulFeed } from '@/lib/api'
import { storage } from '@/lib/storage'
import { checkKey } from './key'
import { MinyanTimes, ZmanChoices } from './Questions'
import { Review } from './Review'
import { NO_ANSWERS, STEPS, stepTitle, type Answers } from './steps'

const answersKey = (slug: string) => `beitecha.rabbi.${slug}`

function saved(slug: string): Answers {
  try {
    return { ...NO_ANSWERS, ...JSON.parse(storage.get(answersKey(slug)) ?? '{}') }
  } catch {
    return NO_ANSWERS
  }
}

function KeyGate({ slug, name, onOpen }: { slug: string; name: string; onOpen: () => void }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    const problem = await checkKey(slug, key.trim())
    setBusy(false)
    setError(problem)
    if (!problem) onOpen()
  }
  return (
    <Page>
      <Text variant="pageHeader">{name}</Text>
      <Text variant="bodySerifLarge">
        A few questions for the rav about zmanim and davening times. It takes about ten minutes, you
        can skip anything, and your answers are kept on this device.
      </Text>
      <Field
        label="Your key"
        help="The gabbai gives you this. It starts with bk_sec_."
        value={key}
        onChangeText={setKey}
        onSubmitEditing={open}
        autoCapitalize="none"
        secureTextEntry
        error={error}
      />
      <Button title={busy ? 'Checking…' : 'Start'} onPress={open} />
    </Page>
  )
}

function Questionnaire({ slug, feed }: { slug: string; feed: ShulFeed }) {
  const { schedule, profile } = feed
  const { today } = useShulClock(schedule.settings.location.timeZone, 60_000)
  const [answers, setAnswers] = useState(() => saved(slug))
  const [index, setIndex] = useState(0)
  const step = STEPS[index]
  const update = (next: Answers) => {
    setAnswers(next)
    storage.set(answersKey(slug), JSON.stringify(next))
  }
  const answered =
    step.section === 'Zmanim'
      ? !!answers.zmanim[step.id]
      : step.section === 'Minyanim'
        ? !!answers.minyanim[step.occasion.id]
        : !!answers.notes[step.id]?.trim()
  const help =
    step.section === 'Zmanim'
      ? step.zman.help
      : step.section === 'Minyanim'
        ? step.occasion.help
        : step.section === 'More'
          ? step.open.help
          : ''

  return (
    // Keyed by step so each question starts at the top, with its own fields.
    <Page key={step.id}>
      <Stack gap="sm">
        <Text variant="label" color={SemanticColor.TextSecondary}>
          {step.section}
          {step.section !== 'Review' && ` · ${index + 1} of ${STEPS.length - 1}`}
        </Text>
        <ProgressBar progress={index / (STEPS.length - 1)} size="sm" />
      </Stack>
      <Stack gap="xs">
        <Text variant="pageHeader">{stepTitle(step)}</Text>
        {!!help && (
          <Text variant="body" color={SemanticColor.TextSecondary}>
            {help}
          </Text>
        )}
      </Stack>

      {step.section === 'Zmanim' && (
        <ZmanChoices
          question={step.zman}
          settings={schedule.settings}
          today={today}
          value={answers.zmanim[step.id]}
          onChange={(key) => update({ ...answers, zmanim: { ...answers.zmanim, [step.id]: key } })}
        />
      )}
      {step.section === 'Minyanim' && (
        <MinyanTimes
          occasion={step.occasion}
          value={answers.minyanim[step.occasion.id]}
          onChange={(times) =>
            update({ ...answers, minyanim: { ...answers.minyanim, [step.occasion.id]: times } })
          }
        />
      )}
      {step.section === 'Review' ? (
        <Review
          shulName={profile.name.en || profile.name.he || slug}
          schedule={schedule}
          today={today}
          answers={answers}
          onEdit={setIndex}
        />
      ) : (
        <Field
          label={step.section === 'More' ? 'Your answer' : 'Something else, or not sure?'}
          value={answers.notes[step.id] ?? ''}
          multiline
          onChangeText={(text) =>
            update({ ...answers, notes: { ...answers.notes, [step.id]: text } })
          }
        />
      )}

      <Stack direction="row" gap="md" wrap>
        {index > 0 && <Button title="Back" variant="outline" onPress={() => setIndex(index - 1)} />}
        {step.section !== 'Review' && (
          <>
            <Button title={answered ? 'Next' : 'Skip'} onPress={() => setIndex(index + 1)} />
            <Button
              title="See all answers"
              variant="ghost"
              onPress={() => setIndex(STEPS.length - 1)}
            />
          </>
        )}
      </Stack>
    </Page>
  )
}

export function RabbiScreen({ slug }: { slug: string }) {
  const { feed, notFound, error } = useShulFeed(slug)
  const [open, setOpen] = useState(false)
  usePageTitle('Questions for the rav')
  if (notFound) return <Centered title="No such shul" />
  if (!feed) return <Centered loading={!error} title={error ? 'Couldn’t load' : undefined} />
  const name = feed.profile.name.en || feed.profile.name.he || slug
  return (
    <ThemeRoot brandColor={feed.profile.brandColor}>
      {open ? (
        <Questionnaire slug={slug} feed={feed} />
      ) : (
        <KeyGate slug={slug} name={name} onOpen={() => setOpen(true)} />
      )}
    </ThemeRoot>
  )
}
