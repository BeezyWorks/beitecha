import { Button, SemanticColor, Stack, Text } from '@beezyworks/design'
import React, { useCallback, useEffect, useState } from 'react'

import { describeAnswers, readAnswers } from '@/features/rabbi/answers'
import { OCCASIONS, buildMinyanim } from '@/features/rabbi/minyanim'
import { applyZmanAnswers } from '@/features/rabbi/zmanQuestions'
import { api, type RavLink } from '@/lib/api'
import { CollapsibleCard } from './CollapsibleCard'
import { useAdmin } from './store'

/** A setup wizard for the zmanim and minyanim: send the rav a link, then put what he answers into the schedule; saved from the save bar. */
export function RavCard({ slug }: { slug: string }) {
  const { schedule, setSchedule } = useAdmin()
  const [link, setLink] = useState<RavLink | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const load = useCallback(() => {
    setError(null)
    api.ravLink(slug).then(setLink, (e: Error) => setError(e.message))
  }, [slug])
  useEffect(load, [load])
  if (!schedule) return null
  // Read here, not with `!` further down: the React compiler reads those while rendering, before the link is in.
  const url = link?.url
  const sent = link?.submittedAt

  const answers = link?.answers ? readAnswers(link.answers) : null
  const zmanim =
    !!answers && (Object.keys(answers.zmanim).length > 0 || answers.elevation !== undefined)
  const minyanim = answers ? buildMinyanim(answers.minyanim) : []
  const skipped = answers ? OCCASIONS.filter((o) => !answers.minyanim[o.id]) : []

  return (
    <CollapsibleCard id="zmanim-rav" title="Set up with your rav">
      <Text variant="body" color={SemanticColor.TextSecondary}>
        Send him this link. He taps through the zmanim and davening times, with no sign-in, and his
        answers come back here. Nothing changes until you use them and save.
      </Text>
      <Stack gap="md">
        {!!url && <Text variant="body">{url}</Text>}
        {!!error && (
          <Text variant="body" color={SemanticColor.TextDanger}>
            {error}
          </Text>
        )}
        <Stack direction="row" gap="sm" wrap>
          <Button
            title={copied ? 'Copied' : 'Copy the link'}
            disabled={!url}
            onPress={() => url && navigator.clipboard.writeText(url).then(() => setCopied(true))}
          />
          <Button title="Check for his answers" variant="outline" onPress={load} />
        </Stack>
      </Stack>

      {answers && (
        <Stack gap="md">
          <Text variant="sectionHeader">
            His answers, {sent ? new Date(sent).toLocaleDateString() : ''}
          </Text>
          {describeAnswers(answers).map((a) => (
            <Stack key={a.title} gap="xs">
              <Text variant="label" color={SemanticColor.TextSecondary}>
                {a.title}
              </Text>
              <Text variant="body">{a.answer}</Text>
            </Stack>
          ))}
          {minyanim.length > 0 && (
            <Text variant="caption" color={SemanticColor.TextSecondary}>
              “Use his minyanim” replaces every minyan but Selichos, including any seasonal rules.
              Check them under Minyanim before saving.
              {skipped.length > 0 && ` He skipped: ${skipped.map((o) => o.title).join('; ')}.`}
            </Text>
          )}
          <Stack direction="row" gap="sm" wrap>
            {zmanim && (
              <Button
                title="Use his zmanim"
                onPress={() =>
                  setSchedule({
                    ...schedule,
                    settings: applyZmanAnswers(
                      {
                        ...schedule.settings,
                        location: {
                          ...schedule.settings.location,
                          elevation: answers.elevation ?? schedule.settings.location.elevation,
                        },
                      },
                      answers.zmanim,
                    ),
                  })
                }
              />
            )}
            {minyanim.length > 0 && (
              <Button
                title="Use his minyanim"
                onPress={() =>
                  setSchedule({
                    ...schedule,
                    events: [
                      ...minyanim,
                      ...schedule.events.filter(
                        (e) => e.kind !== 'tefila' || e.tefila === 'selichos',
                      ),
                    ],
                  })
                }
              />
            )}
            <Button
              title="Done with these"
              variant="destructiveGhost"
              onPress={() =>
                api.clearRavAnswers(slug).then(load, (e: Error) => setError(e.message))
              }
            />
          </Stack>
        </Stack>
      )}
    </CollapsibleCard>
  )
}
