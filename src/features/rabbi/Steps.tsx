import { Button, Card, Chip, SemanticColor, Stack, Text, ToggleSwitch } from '@beezyworks/design'
import {
  WEEKDAYS,
  addDays,
  clockFull,
  computeDays,
  type DateString,
  type Schedule,
  type ShulSettings,
} from '@beitecha/engine'
import React, { useState } from 'react'

import { Field } from '@/components/Field'
import { NumberField } from '@/components/NumberField'
import { OffsetField } from '@/components/OffsetField'
import { offsetKey, readOffset, type ZmanOffset } from '@/lib/offset'
import type { Answers } from './answers'
import { parseTime, type MinyanTime, type Occasion } from './minyanim'
import { chipLabel, presetsFor, sameTime } from './presets'
import {
  ZMAN_QUESTIONS,
  answerLabel,
  applyZmanAnswers,
  exampleDate,
  exampleTime,
  isAnswer,
  type ZmanQuestion,
} from './zmanQuestions'

const DAY_NAME = { friday: 'this Friday', shabbos: 'this Shabbos' }

/** All the zmanim on one page: what the shul goes by now, each a tap to change. */
export function ZmanimList({
  settings,
  today,
  picked,
  onOpen,
}: {
  settings: ShulSettings
  today: DateString
  picked: Answers['zmanim']
  onOpen: (q: ZmanQuestion) => void
}) {
  const chosen = applyZmanAnswers(settings, picked)
  return (
    <Stack gap="sm">
      {ZMAN_QUESTIONS.map((q) => {
        const key = picked[q.id] ?? q.current(settings)
        const time =
          key === undefined ? undefined : exampleTime(chosen, q, key, exampleDate(q, today))
        return (
          <Card key={q.id} onPress={() => onOpen(q)} accessibilityLabel={q.title}>
            <Stack direction="row" gap="md" align="center">
              <Stack grow width={0} gap="xs">
                <Text variant="label" color={SemanticColor.TextSecondary}>
                  {q.title}
                </Text>
                <Text variant="bodyStrong">
                  {picked[q.id] ? '✓ ' : ''}
                  {answerLabel(q, key)}
                </Text>
              </Stack>
              {time !== undefined && <Text variant="body">{clockFull(time)}</Text>}
              <Text variant="body" color={SemanticColor.TextAccent}>
                Change
              </Text>
            </Stack>
          </Card>
        )
      })}
    </Stack>
  )
}

function Choice({
  label,
  detail,
  selected,
  time,
  when,
  onPress,
}: {
  label: string
  detail?: string
  selected: boolean
  time?: number
  when: string
  onPress: () => void
}) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      borderWidth={2}
      borderColor={selected ? SemanticColor.AccentPrimary : SemanticColor.BorderDefault}
    >
      <Stack direction="row" gap="md" align="center">
        <Stack grow width={0} gap="xs">
          <Text variant="bodyStrong">{label}</Text>
          {!!detail && (
            <Text variant="caption" color={SemanticColor.TextSecondary}>
              {detail}
            </Text>
          )}
        </Stack>
        {time !== undefined && (
          <Stack align="end">
            <Text variant="bodyStrong">{clockFull(time)}</Text>
            <Text variant="caption" color={SemanticColor.TextSecondary}>
              {when}
            </Text>
          </Stack>
        )}
      </Stack>
    </Card>
  )
}

/** A shitah that isn't listed: any angle or minutes, with the time it gives. */
function OwnShitah({
  question,
  start,
  timeOf,
  when,
  onChange,
}: {
  question: ZmanQuestion
  start: string
  timeOf: (key: string) => number | undefined
  when: string
  onChange: (key: string) => void
}) {
  const [offset, setOffset] = useState<ZmanOffset>(() => readOffset(start) ?? { minutes: 72 })
  const [minutes, setMinutes] = useState<number | undefined>(Number(start) || 18)
  const key = question.own === 'minutes' ? String(minutes ?? '') : offsetKey(offset)
  const valid = isAnswer(question, key)
  const time = valid ? timeOf(key) : undefined
  return (
    <Card gap="md">
      <Text variant="bodyStrong">Another shitah</Text>
      {question.own === 'minutes' ? (
        <NumberField label="Minutes before shkiah" value={minutes} onChange={setMinutes} />
      ) : (
        <OffsetField value={offset} onChange={setOffset} mgaDay={!question.graOnly} />
      )}
      {time !== undefined && (
        <Text variant="body">
          {clockFull(time)} {when}
        </Text>
      )}
      <Button title="Use this" variant="outline" disabled={!valid} onPress={() => onChange(key)} />
    </Card>
  )
}

export function ZmanChoices({
  question,
  settings,
  today,
  value,
  onChange,
}: {
  question: ZmanQuestion
  /** The shul's settings with his other answers on top, so each time shown is what he'd get. */
  settings: ShulSettings
  today: DateString
  value: string | undefined
  onChange: (key: string) => void
}) {
  const date = exampleDate(question, today)
  const when = question.exampleDay ? DAY_NAME[question.exampleDay] : 'today'
  const timeOf = (key: string) => exampleTime(settings, question, key, date)
  const picked = value ?? question.current(settings)
  const listed = question.options.some((o) => o.key === picked)
  return (
    <Stack gap="sm" accessibilityRole="radiogroup">
      {!listed && picked !== undefined && (
        <Choice
          label={answerLabel(question, picked)}
          selected
          time={timeOf(picked)}
          when={when}
          onPress={() => onChange(picked)}
        />
      )}
      {question.options.map((o) => (
        <Choice
          key={o.key}
          label={o.label}
          detail={o.detail}
          selected={o.key === picked}
          time={timeOf(o.key)}
          when={when}
          onPress={() => onChange(o.key)}
        />
      ))}
      {question.own && (
        <OwnShitah
          question={question}
          start={picked ?? ''}
          timeOf={timeOf}
          when={when}
          onChange={onChange}
        />
      )}
    </Stack>
  )
}

/** This week's minyanim as they stand. */
export function ThisWeek({ schedule, today }: { schedule: Schedule; today: DateString }) {
  const { days } = computeDays(schedule, today, addDays(today, 6), {
    lang: 'en',
    names: 'en',
    zmanim: false,
  })
  return (
    <Card gap="md">
      {days.map((d) => (
        <Stack key={d.date} gap="xs">
          <Text variant="bodyStrong">{WEEKDAYS[d.weekday].en}</Text>
          <Text variant="body" color={SemanticColor.TextSecondary}>
            {d.events
              .filter((e) => e.kind === 'tefila' && e.time && !e.cancelled)
              .map((e) => `${e.name} ${clockFull(e.time!.minutes)}`)
              .join(' · ') || 'No minyanim'}
          </Text>
        </Stack>
      ))}
    </Card>
  )
}

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <Stack direction="row" align="center" gap="md">
      <Stack grow width={0}>
        <Text variant="body">{label}</Text>
      </Stack>
      <ToggleSwitch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </Stack>
  )
}

/** Tap every time there is a minyan. Each tapped time is one minyan. */
export function MinyanChips({
  occasion,
  value = [],
  onChange,
}: {
  occasion: Occasion
  value: MinyanTime[] | undefined
  onChange: (times: MinyanTime[]) => void
}) {
  const [other, setOther] = useState('')
  const presets = presetsFor(occasion)
  const own = value.filter((t) => !presets.some((p) => sameTime(p, t, occasion)))
  const weekly = value.length ? value.some((t) => t.weekly) : !!occasion.weekly
  const maariv = value.some((t) => t.maarivFollows)
  const flags = { weekly: !!occasion.weekly && weekly, maarivFollows: maariv }
  const toggle = (t: MinyanTime) =>
    onChange(
      value.some((v) => sameTime(v, t, occasion))
        ? value.filter((v) => !sameTime(v, t, occasion))
        : [...value, { ...t, ...flags }],
    )
  const valid = parseTime(other, occasion.tefila) !== undefined
  const add = () => {
    if (!valid) return
    const t: MinyanTime = { ...presets[0], mode: 'clock', clock: other }
    if (!value.some((v) => sameTime(v, t, occasion))) toggle(t)
    setOther('')
  }
  return (
    <Stack gap="lg">
      <Stack direction="row" gap="sm" wrap>
        {[...presets, ...own].map((t) => (
          <Chip
            key={chipLabel(t, occasion)}
            label={chipLabel(t, occasion)}
            selected={value.some((v) => sameTime(v, t, occasion))}
            onPress={() => toggle(t)}
          />
        ))}
      </Stack>
      <Stack direction="row" gap="sm" align="end">
        <Stack grow width={0}>
          <Field
            label="Another time"
            value={other}
            placeholder="Like 7:10"
            onChangeText={setOther}
            onSubmitEditing={add}
          />
        </Stack>
        <Button title="Add" variant="outline" disabled={!valid} onPress={add} />
      </Stack>
      {occasion.weekly && value.some((t) => t.mode === 'zman') && (
        <Toggle
          label="Keep the same time all week"
          value={weekly}
          onChange={(w) => onChange(value.map((t) => ({ ...t, weekly: w })))}
        />
      )}
      {occasion.maarivFollows && value.length > 0 && (
        <Toggle
          label="Maariv right after Mincha"
          value={maariv}
          onChange={(m) => onChange(value.map((t) => ({ ...t, maarivFollows: m })))}
        />
      )}
    </Stack>
  )
}
