import { Badge, Button, Card, SemanticColor, Stack, Text, ToggleSwitch } from '@beezyworks/design'
import type { Scope } from '@beitecha/engine'
import React, { useState } from 'react'

import { confirmAction } from '@/components/confirm'
import { Field } from '@/components/Field'
import { Segments } from '@/components/Segments'
import { Select } from '@/components/Select'
import { API_URL, SITE_URL } from '@/lib/config'
import type { Connection, ConnectionMode, ConnectionPurpose, Levels } from '@/lib/api'
import { copy } from './aiClipboard'
import {
  ALL_SCOPES,
  expiryState,
  expiryText,
  GRANT_AREAS,
  type GrantLevel,
  levelsText,
  MODE_LABELS,
  newConnectionNote,
  newConnectionsByOthers,
  PURPOSE_LABELS,
  relativeTime,
  SCOPE_LABELS,
  scopeList,
  startingLevels,
} from './connect'
import { useConnect } from './connectStore'
import { SectionPage } from './SectionPage'
import { downloadSkill } from './skillZip'
import { useAdmin } from './store'

const MODES: { key: ConnectionMode; label: string }[] = [
  { key: 'review', label: MODE_LABELS.review },
  { key: 'publish', label: MODE_LABELS.publish },
]

const EXPIRIES: { key: '30' | '90' | '180' | '365'; label: string }[] = [
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: '180', label: '6 months' },
  { key: '365', label: '1 year' },
]

const PUBLISH_WARNING =
  'Whatever the assistant writes goes live on the display, the bulletin and the Siddur right away. You can undo it afterwards, but people may see it first. Cancelling or moving a minyan always waits for a gabbai either way.'

function ScopePicker({ value, onChange }: { value: Scope[]; onChange: (s: Scope[]) => void }) {
  return (
    <Stack gap="xs">
      {ALL_SCOPES.map((s) => (
        <Stack key={s} direction="row" align="center" gap="md">
          <Stack grow width={0}>
            <Text variant="body">{SCOPE_LABELS[s]}</Text>
          </Stack>
          <ToggleSwitch
            value={value.includes(s)}
            onValueChange={(on) =>
              onChange(
                on
                  ? ALL_SCOPES.filter((x) => x === s || value.includes(x))
                  : value.filter((x) => x !== s),
              )
            }
            accessibilityLabel={SCOPE_LABELS[s]}
          />
        </Stack>
      ))}
    </Stack>
  )
}

const LEVELS: { value: GrantLevel; label: string }[] = [
  { value: 'none', label: 'Not allowed' },
  { value: 'approval', label: 'After a gabbai approves' },
  { value: 'direct', label: 'Right away' },
]

/** Each area at the lower of the two, as the server cuts a key to its maker's limits. */
const capped = (levels: Levels, limits: Levels): Levels =>
  Object.fromEntries(
    GRANT_AREAS.flatMap(({ scope }) => {
      const a = levels[scope]
      const b = limits[scope]
      if (!a || !b) return []
      return [[scope, a === 'direct' && b === 'direct' ? 'direct' : 'approval']]
    }),
  )

const anyDirect = (levels: Levels) => Object.values(levels).includes('direct')

/** What a key may do, area by area, as Team sets a person's assistant; only as far as its maker may go. */
function LevelPicker({
  value,
  limits,
  onChange,
}: {
  value: Levels
  limits: Levels
  onChange: (l: Levels) => void
}) {
  const areas = GRANT_AREAS.filter((a) => limits[a.scope])
  return (
    <Stack gap="xs">
      {areas.map((a) => (
        <Stack key={a.scope} direction="row" align="center" gap="sm" wrap>
          <Stack grow width={0} gap="none">
            <Text variant="body">{a.label}</Text>
          </Stack>
          <Select
            value={value[a.scope] ?? 'none'}
            options={
              limits[a.scope] === 'direct' ? LEVELS : LEVELS.filter((l) => l.value !== 'direct')
            }
            accessibilityLabel={a.label}
            onChange={(level) => {
              const next = { ...value }
              if (level === 'none') delete next[a.scope]
              else next[a.scope] = level
              onChange(next)
            }}
          />
        </Stack>
      ))}
      {areas.length < GRANT_AREAS.length && (
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          A key can’t do more than the person who made it may, so other areas aren’t offered.
        </Text>
      )}
    </Stack>
  )
}

function ApiCard({ owner }: { owner: boolean }) {
  const { enabled, defaultMode, minyanMode, setEnabled, setDefaultMode, setMinyanMode } =
    useConnect()
  const turn = (on: boolean) => {
    if (!on && !confirmAction('This disconnects every assistant and key. Turn it off?')) return
    void setEnabled(on)
  }
  return (
    <Card gap="md">
      <Stack direction="row" align="center" gap="md">
        <Stack grow width={0} gap="xs">
          <Text variant="sectionHeader">Assistants & API</Text>
          <Text variant="body" color={SemanticColor.TextSecondary}>
            Let an AI assistant, like Claude, or a script help keep the schedule up to date: add a
            sponsorship, post a notice, move a time for one week. Each gabbai connects their own, it
            can only do what you allow below, and every change can be undone.
          </Text>
        </Stack>
        <ToggleSwitch
          value={enabled}
          disabled={!owner}
          onValueChange={turn}
          accessibilityLabel="Assistants and API"
        />
      </Stack>
      {!owner && (
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          {enabled
            ? 'Only an owner can turn this off or change how new connections start.'
            : 'It’s off. Ask an owner to turn it on.'}
        </Text>
      )}
      {enabled && (
        <Stack gap="xs">
          <Text variant="label" color={SemanticColor.TextSecondary}>
            New connections start as
          </Text>
          {owner ? (
            <Segments<ConnectionMode>
              options={MODES}
              value={defaultMode}
              onChange={(m) => void setDefaultMode(m)}
              accessibilityLabel="Default mode"
            />
          ) : (
            <Text variant="bodyStrong">{MODE_LABELS[defaultMode]}</Text>
          )}
          <Text variant="caption" color={SemanticColor.TextSecondary}>
            {defaultMode === 'review'
              ? 'What an assistant writes waits under Pending until a gabbai approves it.'
              : 'What an assistant writes goes live at once.'}
          </Text>
          {defaultMode === 'publish' && (
            <Stack padding="md" radius="md" background={SemanticColor.AccentAlertFaded}>
              <Text variant="body">{PUBLISH_WARNING}</Text>
            </Stack>
          )}
          <Text variant="label" color={SemanticColor.TextSecondary}>
            One-off changes to a minyan’s time, or cancelling one
          </Text>
          {owner ? (
            <Segments<ConnectionMode>
              options={MODES}
              value={minyanMode}
              onChange={(m) => void setMinyanMode(m)}
              accessibilityLabel="Minyan changes"
            />
          ) : (
            <Text variant="bodyStrong">{MODE_LABELS[minyanMode]}</Text>
          )}
          <Text variant="caption" color={SemanticColor.TextSecondary}>
            {minyanMode === 'review'
              ? 'Moving or cancelling a minyan for one day waits for a gabbai, whatever a connection’s own mode.'
              : 'Moving or cancelling a minyan for one day goes live at once, unless the connection asks a gabbai first.'}
          </Text>
        </Stack>
      )}
    </Card>
  )
}

/** Shown once, right after a key is made. */
function KeyReveal({
  secret,
  label,
  onDone,
}: {
  secret: string
  label: string
  onDone: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <Card gap="md">
      <Text variant="sectionHeader">Your new key for “{label}”</Text>
      <Stack padding="md" radius="md" background={SemanticColor.AccentAlertFaded}>
        <Text variant="bodyStrong">
          You won’t see this key again. Copy it now and keep it private.
        </Text>
      </Stack>
      <Stack padding="md" radius="md" background={SemanticColor.SurfaceSelected}>
        <Text variant="bodyStrong" selectable>
          {secret}
        </Text>
      </Stack>
      <Text variant="caption" color={SemanticColor.TextSecondary}>
        Anyone with it can act as you in this shul, within the limits you picked. If it leaks,
        revoke it below.
      </Text>
      <Stack direction="row" gap="sm">
        <Button
          title={copied ? 'Copied' : 'Copy key'}
          onPress={async () => setCopied(await copy(secret))}
        />
        <Button variant="secondary" title="I’ve saved it" onPress={onDone} />
      </Stack>
    </Card>
  )
}

function CreateKeyForm({
  onCreated,
  onCancel,
}: {
  onCreated: (r: { key: string; label: string }) => void
  onCancel: () => void
}) {
  const { defaultMode, limits, create } = useConnect()
  const [label, setLabel] = useState('')
  const [purpose, setPurpose] = useState<Exclude<ConnectionPurpose, 'skill'>>('script')
  const [levels, setLevels] = useState<Levels>(() => startingLevels(defaultMode, limits))
  const [days, setDays] = useState<'30' | '90' | '180' | '365'>('90')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const res = await create({
      purpose,
      ...(label.trim() && { label: label.trim() }),
      levels,
      expiresInDays: Number(days),
    })
    setBusy(false)
    if (res) onCreated({ key: res.key, label: res.connection.label })
  }
  return (
    <Card gap="md">
      <Text variant="sectionHeader">Create an API key</Text>
      <Text variant="body" color={SemanticColor.TextSecondary}>
        For a script or another tool that writes to the schedule. It acts as you.
      </Text>
      <Segments
        options={[
          { key: 'script', label: 'Script' },
          { key: 'other', label: 'Other' },
        ]}
        value={purpose}
        onChange={setPurpose}
        accessibilityLabel="What it's for"
      />
      <Field
        label="Name"
        value={label}
        onChangeText={(t) => setLabel(t.slice(0, 60))}
        placeholder={purpose === 'script' ? 'Script' : 'Connection'}
        help="So you can tell it apart later."
      />
      <Stack gap="xs">
        <Text variant="label" color={SemanticColor.TextSecondary}>
          What it may change
        </Text>
        <LevelPicker value={levels} limits={limits} onChange={setLevels} />
        {anyDirect(levels) && (
          <Text variant="caption" color={SemanticColor.TextDanger}>
            {PUBLISH_WARNING}
          </Text>
        )}
      </Stack>
      <Stack gap="xs">
        <Text variant="label" color={SemanticColor.TextSecondary}>
          Expires after
        </Text>
        <Segments options={EXPIRIES} value={days} onChange={setDays} />
      </Stack>
      <Stack direction="row" gap="sm">
        <Button
          title="Create key"
          loading={busy}
          disabled={busy || Object.keys(levels).length === 0}
          onPress={go}
        />
        <Button variant="ghost" title="Cancel" onPress={onCancel} />
      </Stack>
    </Card>
  )
}

function ConnectionCard({ c, canManage }: { c: Connection; canManage: boolean }) {
  const { patch, revoke, restore } = useConnect()
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(c.label)
  const [scopes, setScopes] = useState<Scope[]>(c.scopes)
  const [levels, setLevels] = useState<Levels>(c.levels)
  const isKey = c.kind === 'key'
  // What it can really do: a key is cut to what its maker may do now.
  const effective = isKey && c.limits ? capped(c.levels, c.limits) : c.levels
  const cut = isKey && levelsText(effective) !== levelsText(c.levels)
  const mixed = isKey && new Set(Object.values(effective)).size > 1
  const now = Date.now()
  const expiry = expiryState(c.expiresAt, now)
  const revoked = c.revokedAt !== null
  const save = async () => {
    await patch(c.id, {
      ...(label.trim() && label.trim() !== c.label && { label: label.trim() }),
      ...(isKey ? { levels } : { scopes }),
    })
    setEditing(false)
  }
  return (
    <Card gap="sm">
      <Stack direction="row" align="center" gap="sm" wrap>
        <Stack grow width={0} gap="none">
          <Text variant="bodyStrong">{c.label}</Text>
          <Text variant="caption" color={SemanticColor.TextSecondary}>
            {c.userName ?? 'A gabbai'}
            {c.mine ? ' (you)' : ''} · {PURPOSE_LABELS[c.purpose] ?? c.purpose}
            {c.kind === 'oauth' ? ' · signed in' : c.prefix ? ` · ${c.prefix}…` : ''}
          </Text>
        </Stack>
        {revoked ? (
          <Badge label="Revoked" tone="neutral" />
        ) : expiry.state === 'expired' ? (
          <Badge label="Expired" tone="neutral" />
        ) : mixed ? (
          <Badge label="Per area" tone="neutral" />
        ) : (
          <Badge label={MODE_LABELS[c.mode]} tone={c.mode === 'publish' ? 'accent' : 'success'} />
        )}
      </Stack>
      <Text variant="body">
        {isKey
          ? levelsText(effective)
          : c.ownerAccess
            ? 'Full owner access: everything an owner can do, live'
            : scopeList(c.scopes)}
      </Text>
      {cut && (
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          Cut to what {c.mine ? 'you' : (c.userName ?? 'its maker')} may do now. Set it as{' '}
          {levelsText(c.levels)}.
        </Text>
      )}
      <Stack direction="row" gap="md" wrap>
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          Last used {relativeTime(c.lastUsedAt, now)}
        </Text>
        {!revoked && (
          <Text
            variant="caption"
            color={
              expiry.state === 'soon' || expiry.state === 'expired'
                ? SemanticColor.TextDanger
                : SemanticColor.TextSecondary
            }
          >
            {expiryText(expiry)}
            {expiry.state === 'soon' && c.purpose === 'skill' ? ' · download the skill again' : ''}
          </Text>
        )}
        <Text variant="caption" color={SemanticColor.TextSecondary}>
          Created {relativeTime(c.createdAt, now)}
        </Text>
      </Stack>
      {revoked && canManage && !isKey && (
        <Stack direction="row" gap="sm" wrap>
          <Button
            size="sm"
            variant="secondary"
            title="Restore"
            onPress={() => void restore(c.id)}
          />
        </Stack>
      )}
      {!revoked && canManage && (
        <Stack gap="sm">
          {!isKey && (
            <Segments<ConnectionMode>
              options={MODES}
              value={c.mode}
              onChange={(mode) => {
                if (mode === 'publish' && !confirmAction(`${PUBLISH_WARNING}\n\nPost right away?`))
                  return
                void patch(c.id, { mode })
              }}
              accessibilityLabel={`Mode of ${c.label}`}
            />
          )}
          {editing ? (
            <Stack gap="sm">
              <Field label="Name" value={label} onChangeText={(t) => setLabel(t.slice(0, 60))} />
              {isKey ? (
                <LevelPicker value={levels} limits={c.limits ?? {}} onChange={setLevels} />
              ) : (
                <ScopePicker value={scopes} onChange={setScopes} />
              )}
              {isKey && anyDirect(levels) && !anyDirect(c.levels) && (
                <Text variant="caption" color={SemanticColor.TextDanger}>
                  {PUBLISH_WARNING}
                </Text>
              )}
              <Stack direction="row" gap="sm">
                <Button
                  size="sm"
                  title="Save"
                  disabled={isKey ? Object.keys(levels).length === 0 : scopes.length === 0}
                  onPress={save}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  title="Cancel"
                  onPress={() => setEditing(false)}
                />
              </Stack>
            </Stack>
          ) : (
            <Stack direction="row" gap="sm" wrap>
              <Button
                size="sm"
                variant="secondary"
                title="Edit name & permissions"
                onPress={() => {
                  setLabel(c.label)
                  setScopes(c.scopes)
                  // Start from what it can really do, so saving doesn't ask for more than its maker may.
                  setLevels(effective)
                  setEditing(true)
                }}
              />
              <Button
                size="sm"
                variant="destructiveGhost"
                title="Revoke"
                onPress={() => {
                  if (confirmAction(`Revoke “${c.label}”? It stops working right away.`))
                    void revoke(c.id)
                }}
              />
            </Stack>
          )}
        </Stack>
      )}
    </Card>
  )
}

function ConnectionsList({ owner }: { owner: boolean }) {
  const { connections, revokeAll } = useConnect()
  const [showRevoked, setShowRevoked] = useState(false)
  const now = Date.now()
  const active = connections.filter((c) => c.revokedAt === null)
  const gone = connections.filter((c) => c.revokedAt !== null)
  const fresh = owner ? newConnectionsByOthers(connections, now) : []
  return (
    <Stack gap="sm">
      <Stack direction="row" align="center" gap="md">
        <Stack grow width={0}>
          <Text variant="title">{owner ? 'Connections' : 'Your connections'}</Text>
        </Stack>
        {owner && active.length > 0 && (
          <Button
            size="sm"
            variant="destructiveGhost"
            title="Revoke all"
            onPress={() => {
              if (
                confirmAction(
                  `Revoke all ${active.length} connections? Every assistant and key stops working.`,
                )
              )
                void revokeAll()
            }}
          />
        )}
      </Stack>
      {fresh.map((c) => (
        <Stack key={c.id} padding="md" radius="md" background={SemanticColor.AccentTint}>
          <Text variant="body">
            <Text variant="bodyStrong">New: </Text>
            {newConnectionNote(c, now)}
          </Text>
        </Stack>
      ))}
      {active.length === 0 && (
        <Text variant="body" color={SemanticColor.TextSecondary}>
          Nothing connected yet.
        </Text>
      )}
      {active.map((c) => (
        <ConnectionCard key={c.id} c={c} canManage={owner || c.mine} />
      ))}
      {gone.length > 0 && (
        <Stack gap="sm">
          <Stack direction="row">
            <Button
              variant="ghost"
              size="sm"
              title={showRevoked ? 'Hide revoked' : `Revoked (${gone.length})`}
              onPress={() => setShowRevoked(!showRevoked)}
            />
          </Stack>
          {showRevoked && gone.map((c) => <ConnectionCard key={c.id} c={c} canManage={owner} />)}
        </Stack>
      )}
    </Stack>
  )
}

const MCP_URL = `${SITE_URL}/mcp`

const MCP_STEPS = [
  'Open Claude and go to Customize, then Connectors.',
  'Choose “Add custom connector”.',
  `Paste ${MCP_URL}`,
  'Press Connect and sign in with your Baderech account.',
  'Press Allow.',
]

function McpCard({ enabled }: { enabled: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <Card gap="sm">
      <Text variant="sectionHeader">Connect Claude</Text>
      <Text variant="body" color={SemanticColor.TextSecondary}>
        Nothing to download or copy: add Beitecha to Claude as a connector, sign in, and ask for
        what you need (“kiddush this week is sponsored by the Cohens”).
      </Text>
      {MCP_STEPS.map((step, i) => (
        <Text key={i} variant="body">
          {i + 1}. {step}
        </Text>
      ))}
      <Stack direction="row" gap="sm" wrap>
        <Button
          size="sm"
          variant="secondary"
          title={copied ? 'Copied' : 'Copy the connector address'}
          onPress={async () => setCopied(await copy(MCP_URL))}
        />
      </Stack>
      <Text variant="caption" color={SemanticColor.TextSecondary}>
        {enabled
          ? 'Each person who connects shows up above as a signed-in connection, and you can disconnect it there. An owner can restore a disconnected assistant under Revoked.'
          : 'Assistants are off for this shul. Turn them on above first; until then, Claude will say a gabbai needs to.'}
      </Text>
    </Card>
  )
}

export function ConnectSection() {
  const slug = useAdmin((s) => s.slug)
  const loaded = useAdmin((s) => s.loaded)
  const profile = useAdmin((s) => s.profile)
  const { ready, enabled, defaultMode, connections, error, notice, clearNotice, create, revoke } =
    useConnect()
  const [form, setForm] = useState(false)
  const [reveal, setReveal] = useState<{ key: string; label: string } | null>(null)
  const [skillBusy, setSkillBusy] = useState(false)
  const [skillDone, setSkillDone] = useState<string | null>(null)
  const [skillError, setSkillError] = useState<string | null>(null)
  if (!slug || !loaded || !profile) return null
  const owner = loaded.role === 'owner'

  const skill = async () => {
    setSkillBusy(true)
    setSkillError(null)
    setSkillDone(null)
    const res = await create({ purpose: 'skill' })
    if (res) {
      try {
        await downloadSkill({
          key: res.key,
          slug,
          shulName: profile.name.en,
          apiBase: API_URL || window.location.origin,
        })
        setSkillDone(res.connection.label)
      } catch (e) {
        // The key was never seen by anyone: don't leave it behind.
        await revoke(res.connection.id)
        setSkillError(`Couldn’t make the download: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setSkillBusy(false)
  }

  return (
    <SectionPage
      title="Assistants & API"
      intro="Connect Claude or a script so it can add sponsorships, notices and one-time changes for you."
    >
      <ApiCard owner={owner} />
      {!!error && (
        <Stack
          direction="row"
          gap="md"
          padding="md"
          radius="md"
          background={SemanticColor.AccentAlertFaded}
        >
          <Stack grow width={0}>
            <Text variant="body">{error}</Text>
          </Stack>
          <Button size="sm" variant="ghost" title="Dismiss" onPress={clearNotice} />
        </Stack>
      )}
      {!!notice && (
        <Stack
          direction="row"
          gap="md"
          padding="md"
          radius="md"
          background={SemanticColor.AccentTint}
        >
          <Stack grow width={0}>
            <Text variant="body">{notice}</Text>
          </Stack>
          <Button size="sm" variant="ghost" title="Dismiss" onPress={clearNotice} />
        </Stack>
      )}

      {reveal && (
        <KeyReveal secret={reveal.key} label={reveal.label} onDone={() => setReveal(null)} />
      )}

      {enabled && (
        <Card gap="md">
          <Text variant="sectionHeader">Connect something</Text>
          <Stack gap="xs">
            <Text variant="bodyStrong">Claude skill</Text>
            <Text variant="body" color={SemanticColor.TextSecondary}>
              Downloads a skill with its own key inside. Add it to Claude (Customize, then Skills)
              and ask Claude to update the schedule. It starts as{' '}
              {MODE_LABELS[defaultMode].toLowerCase()}.
            </Text>
            <Stack direction="row">
              <Button
                title="Download Claude skill"
                icon="download"
                loading={skillBusy}
                disabled={skillBusy}
                onPress={skill}
              />
            </Stack>
            {!!skillDone && (
              <Text variant="caption" color={SemanticColor.TextSecondary}>
                Downloaded “{skillDone}”. The key is inside the file and can’t be shown again.
              </Text>
            )}
            {!!skillError && (
              <Text variant="caption" color={SemanticColor.TextDanger}>
                {skillError}
              </Text>
            )}
          </Stack>
          <Stack gap="xs">
            <Text variant="bodyStrong">API key</Text>
            <Text variant="body" color={SemanticColor.TextSecondary}>
              For a script or any other tool. You choose what it may change and when it expires.
            </Text>
            <Stack direction="row">
              <Button
                variant="secondary"
                title="Create API key"
                onPress={() => setForm(true)}
                disabled={form}
              />
            </Stack>
          </Stack>
        </Card>
      )}
      {enabled && form && (
        <CreateKeyForm
          onCancel={() => setForm(false)}
          onCreated={(r) => {
            setForm(false)
            setReveal(r)
          }}
        />
      )}

      {ready && (enabled || connections.length > 0) && <ConnectionsList owner={owner} />}

      <McpCard enabled={enabled} />
    </SectionPage>
  )
}
