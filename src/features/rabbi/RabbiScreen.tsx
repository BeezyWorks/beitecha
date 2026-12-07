import { Button, ProgressBar, SemanticColor, Stack, Text } from '@beezyworks/design'
import React, { useEffect, useState } from 'react'

import { Centered } from '@/components/Centered'
import { Field } from '@/components/Field'
import { NumberField } from '@/components/NumberField'
import { Page } from '@/components/Page'
import { usePageTitle } from '@/components/PageTitle'
import { ThemeRoot } from '@/components/ThemeRoot'
import { useShulClock } from '@/features/luach/useShulClock'
import { useShulFeed } from '@/features/luach/useShulFeed'
import type { ShulFeed } from '@/lib/api'
import { storage } from '@/lib/storage'
import { NO_ANSWERS, readAnswers, type Answers } from './answers'
import { checkLink, sendAnswers } from './link'
import { OCCASIONS } from './minyanim'
import { MinyanChips, ThisWeek, ZmanChoices, ZmanimList } from './Steps'
import { applyZmanAnswers, type ZmanQuestion } from './zmanQuestions'

type Screen = 'hello' | 'zmanim' | 'minyanim' | number | 'more' | 'done'

function Wizard({ slug, token, feed }: { slug: string; token: string; feed: ShulFeed }) {
  const { schedule, profile } = feed
  const { today } = useShulClock(schedule.settings.location.timeZone, 60_000)
  const store = `beitecha.rabbi.${slug}`
  const [answers, setAnswers] = useState<Answers>(() => {
    try {
      return readAnswers(JSON.parse(storage.get(store) ?? 'null'))
    } catch {
      return NO_ANSWERS
    }
  })
  const [screen, setScreen] = useState<Screen>('hello')
  const [zman, setZman] = useState<ZmanQuestion | null>(null)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const update = (patch: Partial<Answers>) => {
    const next = { ...answers, ...patch }
    setAnswers(next)
    storage.set(store, JSON.stringify(next))
  }
  const hasMinyanim = schedule.events.some((e) => e.kind === 'tefila')
  const toMinyanim = () => setScreen(hasMinyanim ? 'minyanim' : 0)

  if (screen === 'done')
    return (
      <Centered
        title="Thank you!"
        body="Your answers went to the gabbai. You can close this page."
      />
    )

  if (screen === 'hello')
    return (
      <Page>
        <Text variant="pageHeader">{profile.name.en || profile.name.he}</Text>
        <Text variant="bodySerifLarge">
          Shalom Rav. The shul’s zmanim and zmanei tefillah, as you pasken them.
        </Text>
        <Button title="Start" size="lg" onPress={() => setScreen('zmanim')} />
      </Page>
    )

  const height = answers.elevation ?? schedule.settings.location.elevation
  // His answers so far, so every time shown is the one he'd get.
  const chosen = applyZmanAnswers(
    { ...schedule.settings, location: { ...schedule.settings.location, elevation: height } },
    answers.zmanim,
  )

  if (zman)
    return (
      <Page key={zman.id}>
        <Stack gap="xs">
          <Text variant="pageHeader">{zman.title}</Text>
          {!!zman.help && (
            <Text variant="body" color={SemanticColor.TextSecondary}>
              {zman.help}
            </Text>
          )}
        </Stack>
        {zman.id === 'elevation' && (
          <NumberField
            label="Height of the shul (meters)"
            value={height ?? 0}
            onChange={(elevation) => update({ elevation })}
          />
        )}
        <ZmanChoices
          question={zman}
          settings={chosen}
          today={today}
          value={answers.zmanim[zman.id]}
          onChange={(key) => {
            update({ zmanim: { ...answers.zmanim, [zman.id]: key } })
            setZman(null)
          }}
        />
        <Button title="Back" variant="outline" onPress={() => setZman(null)} />
      </Page>
    )

  if (screen === 'zmanim')
    return (
      <Page key="zmanim">
        <Stack gap="xs">
          <Text variant="pageHeader">Zmanim</Text>
          <Text variant="body" color={SemanticColor.TextSecondary}>
            What the shul goes by now. Tap any to change the shitah.
          </Text>
        </Stack>
        <ZmanimList settings={chosen} today={today} picked={answers.zmanim} onOpen={setZman} />
        <Button
          title="These are right"
          size="lg"
          onPress={() => {
            update({ zmanimOk: true })
            toMinyanim()
          }}
        />
      </Page>
    )

  if (screen === 'minyanim')
    return (
      <Page key="minyanim">
        <Stack gap="xs">
          <Text variant="pageHeader">Our minyanim</Text>
          <Text variant="body" color={SemanticColor.TextSecondary}>
            This week, as the shul has it now. Is this how we daven?
          </Text>
        </Stack>
        <ThisWeek schedule={schedule} today={today} />
        <Button
          title="Yes, that’s right"
          size="lg"
          onPress={() => {
            update({ minyanimOk: true, minyanim: {} })
            setScreen('more')
          }}
        />
        <Button
          title="No, let me set the times"
          variant="outline"
          size="lg"
          onPress={() => {
            update({ minyanimOk: false })
            setScreen(0)
          }}
        />
        <Button title="Back" variant="ghost" onPress={() => setScreen('zmanim')} />
      </Page>
    )

  if (typeof screen === 'number') {
    const occasion = OCCASIONS[screen]
    const value = answers.minyanim[occasion.id]
    const next = () => setScreen(screen + 1 < OCCASIONS.length ? screen + 1 : 'more')
    const back = () => setScreen(screen ? screen - 1 : hasMinyanim ? 'minyanim' : 'zmanim')
    return (
      <Page key={occasion.id}>
        <ProgressBar progress={screen / OCCASIONS.length} size="sm" />
        <Stack gap="xs">
          <Text variant="pageHeader">{occasion.title}</Text>
          <Text variant="body" color={SemanticColor.TextSecondary}>
            Tap every time there’s a minyan.
          </Text>
        </Stack>
        <MinyanChips
          occasion={occasion}
          value={value}
          onChange={(times) => update({ minyanim: { ...answers.minyanim, [occasion.id]: times } })}
        />
        <Button
          title={value?.length ? 'Next' : occasion.empty}
          size="lg"
          onPress={() => {
            update({ minyanim: { ...answers.minyanim, [occasion.id]: value ?? [] } })
            next()
          }}
        />
        <Stack direction="row" justify="spaceBetween">
          <Button title="Back" variant="ghost" onPress={back} />
          {!value?.length && <Button title="Not sure, skip" variant="ghost" onPress={next} />}
        </Stack>
      </Page>
    )
  }

  const send = async () => {
    setSending(true)
    const status = await sendAnswers(slug, token, answers)
    setSending(false)
    if (status === 204) {
      storage.set(store, null)
      setScreen('done')
    } else
      setProblem(
        status === 401
          ? 'This link no longer works. Ask the gabbai for a new one; your answers are saved here.'
          : 'That didn’t go through. Check your connection and try again.',
      )
  }
  return (
    <Page key="more">
      <Stack gap="xs">
        <Text variant="pageHeader">Anything else?</Text>
        <Text variant="body" color={SemanticColor.TextSecondary}>
          In your own words: early Shabbos, summer and winter changes, Yom Tov and fast days,
          shiurim. You can leave it empty.
        </Text>
      </Stack>
      <Field
        label="Your notes"
        value={answers.note ?? ''}
        multiline
        onChangeText={(note) => update({ note })}
      />
      {!!problem && (
        <Text variant="body" color={SemanticColor.TextDanger}>
          {problem}
        </Text>
      )}
      <Button title="Send to the gabbai" size="lg" loading={sending} onPress={send} />
      <Button
        title="Back"
        variant="ghost"
        onPress={() => setScreen(answers.minyanimOk ? 'minyanim' : OCCASIONS.length - 1)}
      />
    </Page>
  )
}

/** The token from the link (after the `#`), kept so a reload or a return visit still works. */
function useToken(slug: string) {
  const [token] = useState(() => {
    const key = `beitecha.rabbi.${slug}.link`
    const fromLink = typeof window !== 'undefined' ? window.location.hash.slice(1) : ''
    if (fromLink) storage.set(key, fromLink)
    return fromLink || storage.get(key) || ''
  })
  return token
}

export function RabbiScreen({ slug }: { slug: string }) {
  const { feed, notFound, error } = useShulFeed(slug)
  const token = useToken(slug)
  const [status, setStatus] = useState<number | null>(null)
  useEffect(() => {
    checkLink(slug, token).then(setStatus)
  }, [slug, token])
  usePageTitle('Zmanim and davening times')

  if (notFound || status === 401)
    return (
      <Centered
        title="This link doesn’t work"
        body="It may be old. Ask the gabbai to send you a new one."
      />
    )
  if (status === 0 || (!feed && error))
    return <Centered title="Couldn’t load" body="Check your connection and open the link again." />
  if (!feed || status === null) return <Centered loading />
  return (
    <ThemeRoot brandColor={feed.profile.brandColor}>
      <Wizard slug={slug} token={token} feed={feed} />
    </ThemeRoot>
  )
}
