import { Button, Card, Chip, SemanticColor, Stack, Text } from '@beezyworks/design'
import { clockFull, type DateString, type ShulSettings } from '@beitecha/engine'
import React from 'react'

import { Field } from '@/components/Field'
import { NumberField } from '@/components/NumberField'
import { Segments } from '@/components/Segments'
import { Select } from '@/components/Select'
import {
  ANCHOR_NAMES,
  newTime,
  parseTime,
  type Anchor,
  type MinyanTime,
  type Occasion,
} from './minyanim'
import { exampleDate, exampleTime, type ZmanQuestion } from './zmanQuestions'

const DAY_NAME = { friday: 'this Friday', shabbos: 'this Shabbos' }

export function ZmanChoices({
  question,
  settings,
  today,
  value,
  onChange,
}: {
  question: ZmanQuestion
  settings: ShulSettings
  today: DateString
  value: string | undefined
  onChange: (key: string) => void
}) {
  const date = exampleDate(question, today)
  const when = question.exampleDay ? DAY_NAME[question.exampleDay] : 'today'
  const current = question.current(settings)
  return (
    <Stack gap="sm" accessibilityRole="radiogroup">
      {question.options.map((o) => {
        const selected = o.key === value
        const time = exampleTime(settings, o, date)
        const detail = [o.detail, o.key === current && 'what the schedule uses now']
          .filter(Boolean)
          .join(' · ')
        return (
          <Card
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            borderWidth={2}
            borderColor={selected ? SemanticColor.AccentPrimary : SemanticColor.BorderDefault}
          >
            <Stack direction="row" gap="md" align="center">
              <Stack grow width={0} gap="xs">
                <Text variant="bodyStrong">
                  {selected ? '✓ ' : ''}
                  {o.label}
                </Text>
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
      })}
    </Stack>
  )
}

/** The times of the minyanim on one kind of day. `undefined` is not answered yet; `[]` is answered "none". */
export function MinyanTimes({
  occasion,
  value,
  onChange,
}: {
  occasion: Occasion
  value: MinyanTime[] | undefined
  onChange: (times: MinyanTime[]) => void
}) {
  const times = value ?? []
  const set = (i: number, patch: Partial<MinyanTime>) =>
    onChange(times.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  return (
    <Stack gap="md">
      {times.map((t, i) => (
        <Card key={i} gap="md">
          <Stack direction="row" align="center" gap="md">
            <Stack grow width={0}>
              <Text variant="sectionHeader">Minyan {i + 1}</Text>
            </Stack>
            <Button
              title="Remove"
              variant="destructiveGhost"
              size="sm"
              onPress={() => onChange(times.filter((_, j) => j !== i))}
            />
          </Stack>
          <Segments
            options={[
              { key: 'clock', label: 'A set time' },
              { key: 'zman', label: 'Moves with the sun' },
            ]}
            value={t.mode}
            onChange={(mode) => set(i, { mode })}
          />
          {t.mode === 'clock' ? (
            <Field
              label="Time"
              value={t.clock}
              placeholder={occasion.tefila === 'shacharis' ? '6:30' : '7:45'}
              onChangeText={(clock) => set(i, { clock })}
              error={
                t.clock && parseTime(t.clock, occasion.tefila) === undefined
                  ? 'Write it like 6:30'
                  : null
              }
            />
          ) : (
            <>
              <NumberField
                label="How many minutes?"
                value={t.minutes}
                onChange={(n) => set(i, { minutes: Math.abs(n ?? 0) })}
              />
              <Segments
                options={[
                  { key: 'before', label: 'Before' },
                  { key: 'after', label: 'After' },
                ]}
                value={t.direction}
                onChange={(direction) => set(i, { direction })}
              />
              <Select<Anchor>
                accessibilityLabel="Before or after what"
                value={t.anchor}
                options={occasion.anchors.map((a) => ({ value: a, label: ANCHOR_NAMES[a] }))}
                onChange={(anchor) => set(i, { anchor })}
              />
              {occasion.weekly && (
                <Stack direction="row" gap="sm" wrap>
                  <Chip
                    label="Changes every day"
                    selected={!t.weekly}
                    onPress={() => set(i, { weekly: false })}
                  />
                  <Chip
                    label="One time all week"
                    selected={t.weekly}
                    onPress={() => set(i, { weekly: true })}
                  />
                </Stack>
              )}
            </>
          )}
          {occasion.maarivFollows && (
            <Stack direction="row" gap="sm" wrap>
              <Chip
                label="Maariv right after"
                selected={!!t.maarivFollows}
                onPress={() => set(i, { maarivFollows: !t.maarivFollows })}
              />
            </Stack>
          )}
        </Card>
      ))}
      <Stack direction="row" gap="sm" wrap>
        <Button
          title={times.length ? 'Add another minyan' : 'Add a minyan'}
          variant="outline"
          onPress={() => onChange([...times, newTime(occasion)])}
        />
        {!times.length && (
          <Chip label={occasion.empty} selected={!!value} onPress={() => onChange([])} />
        )}
      </Stack>
    </Stack>
  )
}
