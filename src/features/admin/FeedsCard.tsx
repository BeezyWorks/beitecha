import { Button, Card, SemanticColor, Stack, Text } from '@beezyworks/design'
import { civilDateShort, makeT, WEEKDAYS, weekdayOf } from '@beitecha/engine'
import React, { useCallback, useEffect, useState } from 'react'

import { Field } from '@/components/Field'
import { api, type CalendarFeed, type FeedChoice, type FeedReview, type Feeds } from '@/lib/api'
import { useAdmin } from './store'

const PART_LABELS = {
  when: 'Date and time',
  name: 'Name',
  place: 'Place',
  description: 'Description',
  link: 'Link',
} as const

type Change = NonNullable<FeedReview['changes']>[number]

/** One side of a disagreement, in words. */
function said(part: Change['part'], f: Change['ours'], clock: (hhmm: string) => string): string {
  if (part !== 'when') return f[part] || 'nothing'
  const day = `${WEEKDAYS[weekdayOf(f.date)].en}, ${civilDateShort(f.date)}`
  return `${day}, ${f.time ? clock(f.time) : 'no set time'}${f.end ? `–${clock(f.end)}` : ''}`
}

/** One event the calendar and the shul disagree on, with the ways to settle it. */
function Question({
  item,
  busy,
  onChoose,
}: {
  item: FeedReview
  busy: boolean
  onChoose: (choice: FeedChoice) => void
}) {
  const timeFormat = useAdmin((s) => s.schedule?.settings.timeFormat)
  const t = makeT('en', timeFormat)
  const clock = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number)
    return t.clock(h * 60 + m)
  }
  const choice = (title: string, value: FeedChoice) => (
    <Button
      variant="secondary"
      size="sm"
      title={title}
      disabled={busy}
      onPress={() => onChoose(value)}
    />
  )
  return (
    <Stack gap="xs">
      <Text variant="bodyStrong">
        {item.name} · {civilDateShort(item.date)}
      </Text>
      {item.changes?.map(({ part, ours, theirs }) => (
        <Text key={part} variant="caption" color={SemanticColor.TextSecondary}>
          {PART_LABELS[part]}: yours is “{said(part, ours, clock)}”, the calendar now says “
          {said(part, theirs, clock)}”.
        </Text>
      ))}
      {item.kind === 'gone' && (
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          It’s no longer on the calendar, but you had changed it or added to it here.
        </Text>
      )}
      <Stack direction="row" gap="sm" wrap>
        {item.kind === 'conflict' && (
          <>
            {choice('Keep mine', 'mine')}
            {choice('Use the calendar’s', 'theirs')}
          </>
        )}
        {item.kind === 'gone' && (
          <>
            {choice('Keep it', 'keep')}
            {choice('Remove it', 'remove')}
          </>
        )}
        {item.kind === 'removed' && choice('Bring it back', 'restore')}
      </Stack>
    </Stack>
  )
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function Connected({
  feed,
  busy,
  run,
}: {
  feed: CalendarFeed
  busy: boolean
  run: (action: () => Promise<Feeds>) => void
}) {
  const slug = useAdmin((s) => s.slug)!
  const [leaving, setLeaving] = useState(false)
  const [showRemoved, setShowRemoved] = useState(false)
  const open = feed.review.filter((r) => r.kind !== 'removed')
  const removed = feed.review.filter((r) => r.kind === 'removed')
  const question = (item: FeedReview) => (
    <Question
      key={item.key}
      item={item}
      busy={busy}
      onChoose={(choice) => run(() => api.resolveFeed(slug, feed.id, item.key, choice))}
    />
  )
  return (
    <Stack gap="sm">
      <Stack gap="none">
        <Text variant="bodyStrong" numberOfLines={1}>
          {hostOf(feed.url)}
        </Text>
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          {[
            `${feed.events} event${feed.events === 1 ? '' : 's'}`,
            feed.syncedAt && `checked ${new Date(feed.syncedAt).toLocaleString()}`,
            feed.allDay > 0 && `${feed.allDay} all-day left out (no time to show)`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {!!feed.error && (
          <Text variant="caption" color={SemanticColor.TextDanger}>
            Last check failed: {feed.error}. Your events are as they were.
          </Text>
        )}
      </Stack>
      {open.length > 0 && (
        <Stack gap="md">
          <Text variant="label" color={SemanticColor.TextAccent}>
            Needs your choice ({open.length})
          </Text>
          {open.map(question)}
        </Stack>
      )}
      {showRemoved && <Stack gap="md">{removed.map(question)}</Stack>}
      {leaving ? (
        <Stack gap="xs">
          <Text variant="body">Disconnect this calendar?</Text>
          <Stack direction="row" gap="sm" wrap>
            <Button
              size="sm"
              title="Keep its events"
              disabled={busy}
              onPress={() => run(() => api.removeFeed(slug, feed.id, false))}
            />
            <Button
              variant="secondary"
              size="sm"
              title="Remove its upcoming events"
              disabled={busy}
              onPress={() => run(() => api.removeFeed(slug, feed.id, true))}
            />
            <Button variant="ghost" size="sm" title="Cancel" onPress={() => setLeaving(false)} />
          </Stack>
        </Stack>
      ) : (
        <Stack direction="row" gap="sm" wrap>
          <Button
            variant="ghost"
            size="sm"
            title="Check now"
            disabled={busy}
            onPress={() => run(() => api.syncFeed(slug, feed.id))}
          />
          {removed.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              title={showRemoved ? 'Hide deleted' : `Deleted here (${removed.length})`}
              onPress={() => setShowRemoved(!showRemoved)}
            />
          )}
          <Button variant="ghost" size="sm" title="Disconnect" onPress={() => setLeaving(true)} />
        </Stack>
      )}
    </Stack>
  )
}

/** Calendars (ICS) whose events come into "Dates & events" and stay up to date. */
export function FeedsCard() {
  const slug = useAdmin((s) => s.slug)
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null)
  const [url, setUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Every answer carries the schedule's revision: a sync may have changed the events under us. */
  const run = useCallback(async (action: () => Promise<Feeds>) => {
    setBusy(true)
    setError(null)
    try {
      const result = await action()
      setFeeds(result.feeds)
      const { loaded, reloadFromServer } = useAdmin.getState()
      if (loaded && result.revision > loaded.revision) await reloadFromServer()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (slug) void run(() => api.feeds(slug))
  }, [slug, run])

  if (!slug || !feeds) {
    return error ? (
      <Text variant="caption" color={SemanticColor.TextDanger}>
        Couldn’t load connected calendars: {error}
      </Text>
    ) : null
  }

  return (
    <Card gap="md">
      <Stack gap="xs">
        <Text variant="headline">From your calendar</Text>
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          Events from an iCal (.ics) link are added below and checked every hour. Edit them like any
          other: your changes stay, and you’re asked only when the calendar changes the same thing.
        </Text>
      </Stack>
      {feeds.map((feed) => (
        <Connected key={feed.id} feed={feed} busy={busy} run={run} />
      ))}
      {adding || !feeds.length ? (
        <Stack gap="sm">
          <Field
            label="Calendar link"
            placeholder="https://… .ics or webcal://…"
            value={url}
            onChangeText={setUrl}
          />
          <Stack direction="row" gap="sm">
            <Button
              size="sm"
              title={busy ? 'Reading…' : 'Connect'}
              disabled={busy || !url.trim()}
              onPress={async () => {
                if (await run(() => api.addFeed(slug, url))) {
                  setUrl('')
                  setAdding(false)
                }
              }}
            />
            {adding && (
              <Button variant="ghost" size="sm" title="Cancel" onPress={() => setAdding(false)} />
            )}
          </Stack>
        </Stack>
      ) : (
        <Stack direction="row">
          <Button
            variant="ghost"
            size="sm"
            icon="add"
            title="Connect another"
            onPress={() => setAdding(true)}
          />
        </Stack>
      )}
      {!!error && (
        <Text variant="caption" color={SemanticColor.TextDanger}>
          {error}
        </Text>
      )}
    </Card>
  )
}
