import { Button, Card, SemanticColor, Stack, Text, ToggleSwitch } from '@beezyworks/design'
import {
  FAST_ENDS_PRESETS,
  type SelichosMinhag,
  type ShulSettings,
  ZMAN_IDS,
  type ZmanKey,
} from '@beitecha/engine'
import React from 'react'

import { Field } from '@/components/Field'
import { NumberField } from '@/components/NumberField'
import { Segments } from '@/components/Segments'
import { Select } from '@/components/Select'
import { findPlace } from '@/lib/geocode'
import { CustomZmanimCard } from './CustomZmanimCard'
import { RavCard } from './RavCard'
import { zmanLabel } from './forms'
import { SectionPage } from './SectionPage'
import { useAdmin } from './store'

/** Where the shul is and whose zmanim it keeps; saved from the save bar. */
export function ZmanimSection({ slug }: { slug: string }) {
  const { schedule, setSchedule, profile } = useAdmin()
  const [lookup, setLookup] = React.useState<{ busy?: boolean; note?: string }>({})
  if (!schedule) return null
  const { location } = schedule.settings
  const zmanim = schedule.settings.zmanim ?? {}
  const hidden = zmanim.hidden ?? []
  // A custom zman standing in for a built-in makes that zman's own field here mean nothing.
  const replaced = (id: ZmanKey) => !!zmanim.custom?.some((c) => c.replaces === id)
  const underCustom = (name: string) => (
    <Text variant="body">{name}: set under Custom zmanim, below.</Text>
  )
  const setSettings = (settings: ShulSettings) => setSchedule({ ...schedule, settings })
  const setLocation = (patch: Partial<ShulSettings['location']>) =>
    setSettings({ ...schedule.settings, location: { ...location, ...patch } })
  const setZmanim = (patch: Partial<NonNullable<ShulSettings['zmanim']>>) =>
    setSettings({ ...schedule.settings, zmanim: { ...zmanim, ...patch } })
  const address = [profile?.address, profile?.city].filter(Boolean).join(', ')
  const fillFromAddress = async () => {
    setLookup({ busy: true })
    try {
      const place = await findPlace(address)
      if (!place)
        return setLookup({ note: 'No place found for that address. Check it under Shul settings.' })
      setSettings({
        ...schedule.settings,
        location: {
          ...location,
          latitude: place.latitude,
          longitude: place.longitude,
          ...(place.elevation !== undefined && { elevation: place.elevation }),
          ...(place.timeZone && { timeZone: place.timeZone }),
        },
      })
      setLookup({ note: `Filled in from: ${place.label}. Check it, then save.` })
    } catch (e) {
      setLookup({ note: e instanceof Error ? e.message : 'The lookup failed.' })
    }
  }
  const fastEnds = zmanim.fastEnds ?? { angle: 6.45 }
  const fastEndsKey =
    FAST_ENDS_PRESETS.find((p) => JSON.stringify(p.value) === JSON.stringify(fastEnds))?.key ??
    'custom'
  const havdalahMode = zmanim.havdalah && 'minutes' in zmanim.havdalah ? 'minutes' : 'angle'

  return (
    <SectionPage
      title="Zmanim"
      intro="Where the shul is, and the opinions every zman and rule is worked out from."
    >
      <Card gap="md">
        <Text variant="sectionHeader">Location</Text>
        <Stack gap="sm">
          <Button
            size="sm"
            title={lookup.busy ? 'Looking…' : 'Fill in from the shul’s address'}
            disabled={!address || lookup.busy}
            onPress={fillFromAddress}
          />
          <Text variant="body" color={SemanticColor.TextSecondary}>
            {lookup.note ??
              (address
                ? `Looks up latitude, longitude, elevation and time zone for ${address}.`
                : 'Add the shul’s street address under Shul settings to look these up.')}
          </Text>
        </Stack>
        <Stack direction="row" gap="md">
          <Stack grow width={0}>
            <NumberField
              label="Latitude"
              value={location.latitude}
              onChange={(latitude) => latitude !== undefined && setLocation({ latitude })}
            />
          </Stack>
          <Stack grow width={0}>
            <NumberField
              label="Longitude"
              value={location.longitude}
              onChange={(longitude) => longitude !== undefined && setLocation({ longitude })}
            />
          </Stack>
        </Stack>
        <Field
          label="Time zone"
          value={location.timeZone}
          autoCapitalize="none"
          onChangeText={(timeZone) => setLocation({ timeZone })}
          help="Every time is shown in the shul’s zone, wherever the viewer is."
        />
        <Stack direction="row" align="center" gap="md">
          <Text variant="body">In Eretz Yisrael (one day Yom Tov)</Text>
          <Stack grow width={0} />
          <ToggleSwitch
            value={location.israel}
            onValueChange={(israel) => setLocation({ israel })}
            accessibilityLabel="In Eretz Yisrael"
          />
        </Stack>
      </Card>

      <Card gap="md">
        <Text variant="sectionHeader">Zmanim</Text>
        <NumberField
          label="Candle lighting: minutes before sunset"
          value={zmanim.candleLightingMinutes ?? 18}
          onChange={(candleLightingMinutes) => setZmanim({ candleLightingMinutes })}
        />
        {replaced('tzeis') ? (
          underCustom('Tzeis')
        ) : (
          <NumberField
            label="Tzeis: degrees below the horizon"
            value={zmanim.tzeisAngle ?? 8.5}
            onChange={(tzeisAngle) => setZmanim({ tzeisAngle })}
          />
        )}
        {replaced('havdalah') ? (
          underCustom('Havdalah')
        ) : (
          <Stack gap="sm">
            <Text variant="label" color={SemanticColor.TextSecondary}>
              Motzei Shabbos / Havdalah
            </Text>
            <Segments
              options={[
                { key: 'angle', label: 'Sun angle' },
                { key: 'minutes', label: 'Fixed minutes after sunset' },
              ]}
              value={havdalahMode}
              onChange={(k) =>
                setZmanim({ havdalah: k === 'minutes' ? { minutes: 50 } : { angle: 8.5 } })
              }
            />
            <NumberField
              label={
                havdalahMode === 'minutes' ? 'Minutes after sunset' : 'Degrees below the horizon'
              }
              value={
                zmanim.havdalah
                  ? 'minutes' in zmanim.havdalah
                    ? zmanim.havdalah.minutes
                    : zmanim.havdalah.angle
                  : 8.5
              }
              onChange={(n) =>
                n !== undefined &&
                setZmanim({ havdalah: havdalahMode === 'minutes' ? { minutes: n } : { angle: n } })
              }
            />
          </Stack>
        )}
        {replaced('fastEnds') ? (
          underCustom('Fast ends')
        ) : (
          <Stack gap="sm">
            <Text variant="label" color={SemanticColor.TextSecondary}>
              Fast ends (siyum hatzom)
            </Text>
            <Select
              accessibilityLabel="Fast ends"
              value={fastEndsKey}
              options={[
                ...FAST_ENDS_PRESETS.map((p) => ({ value: p.key, label: p.label })),
                { value: 'custom', label: 'Other…' },
              ]}
              onChange={(key) => {
                const preset = FAST_ENDS_PRESETS.find((p) => p.key === key)
                setZmanim({
                  fastEnds: preset?.value ?? { angle: 'angle' in fastEnds ? fastEnds.angle : 6 },
                })
              }}
            />
            {fastEndsKey === 'custom' && (
              <>
                <Segments
                  options={[
                    { key: 'angle', label: 'Sun angle' },
                    { key: 'minutes', label: 'Minutes after sunset' },
                  ]}
                  value={'minutes' in fastEnds ? 'minutes' : 'angle'}
                  onChange={(k) =>
                    setZmanim({ fastEnds: k === 'minutes' ? { minutes: 50 } : { angle: 6.45 } })
                  }
                />
                <NumberField
                  label={
                    'minutes' in fastEnds ? 'Minutes after sunset' : 'Degrees below the horizon'
                  }
                  value={'minutes' in fastEnds ? fastEnds.minutes : fastEnds.angle}
                  onChange={(n) =>
                    n !== undefined &&
                    setZmanim({ fastEnds: 'minutes' in fastEnds ? { minutes: n } : { angle: n } })
                  }
                />
              </>
            )}
          </Stack>
        )}
        <Stack direction="row" align="center" gap="md">
          <Stack grow width={0}>
            <Text variant="body">Use elevation</Text>
            <Text variant="caption" color={SemanticColor.TextSecondary}>
              Sunrise and sunset as seen from the shul’s height, not sea level.
            </Text>
          </Stack>
          <ToggleSwitch
            value={!!zmanim.useElevation}
            onValueChange={(useElevation) => setZmanim({ useElevation })}
            accessibilityLabel="Use elevation"
          />
        </Stack>
        {zmanim.useElevation && (
          <Stack direction="row" align="center" gap="md">
            <Stack grow width={0}>
              <Text variant="body">Shaos zmaniyos at sea level</Text>
              <Text variant="caption" color={SemanticColor.TextSecondary}>
                Elevation for netz and shkiah only.
              </Text>
            </Stack>
            <ToggleSwitch
              value={!!zmanim.hoursAtSeaLevel}
              onValueChange={(hoursAtSeaLevel) => setZmanim({ hoursAtSeaLevel })}
              accessibilityLabel="Shaos zmaniyos at sea level"
            />
          </Stack>
        )}
        <Stack direction="row" align="center" gap="md">
          <Stack grow width={0}>
            <Text variant="body">Mincha gedolah at least 30 minutes after chatzos</Text>
          </Stack>
          <ToggleSwitch
            value={!!zmanim.minchaGedola30}
            onValueChange={(minchaGedola30) => setZmanim({ minchaGedola30 })}
            accessibilityLabel="Mincha gedolah at least 30 minutes after chatzos"
          />
        </Stack>
        {/* A custom zman can see sunrise and sunset from the shul's height on its own. */}
        {(zmanim.useElevation || zmanim.custom?.some((c) => c.elevation)) && (
          <NumberField
            label="Elevation (meters)"
            value={location.elevation ?? 0}
            onChange={(elevation) => setLocation({ elevation })}
          />
        )}
        <Stack gap="sm">
          <Text variant="label" color={SemanticColor.TextSecondary}>
            Show these zmanim
          </Text>
          {[...ZMAN_IDS, ...(zmanim.custom ?? []).filter((c) => !c.replaces).map((c) => c.id)].map(
            (id: ZmanKey) => (
              <Stack key={id} direction="row" align="center" gap="md">
                <Stack grow width={0}>
                  <Text variant="body">{zmanLabel(id, zmanim.custom)}</Text>
                </Stack>
                <ToggleSwitch
                  value={!hidden.includes(id)}
                  onValueChange={(on) =>
                    setZmanim({ hidden: on ? hidden.filter((h) => h !== id) : [...hidden, id] })
                  }
                  accessibilityLabel={`Show ${zmanLabel(id, zmanim.custom)}`}
                />
              </Stack>
            ),
          )}
        </Stack>
      </Card>

      <Card gap="md">
        <Text variant="sectionHeader">Selichos</Text>
        <Text variant="body" color={SemanticColor.TextSecondary}>
          Which days count as “Selichos” days in rules.
        </Text>
        <Stack gap="sm">
          <Segments<SelichosMinhag>
            options={[
              { key: 'ashkenaz', label: 'Ashkenaz' },
              { key: 'sefard', label: 'From Rosh Chodesh Elul' },
              { key: 'none', label: 'None' },
            ]}
            value={schedule.settings.selichos ?? 'ashkenaz'}
            onChange={(selichos) => setSettings({ ...schedule.settings, selichos })}
          />
        </Stack>
      </Card>

      <CustomZmanimCard schedule={schedule} onChange={setSettings} />
    </SectionPage>
  )
}
