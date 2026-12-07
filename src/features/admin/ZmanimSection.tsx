import { Card, SemanticColor, Stack, Text, ToggleSwitch } from '@beezyworks/design'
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
import { OffsetField } from '@/components/OffsetField'
import { Segments } from '@/components/Segments'
import { Select } from '@/components/Select'
import { CustomZmanimCard } from './CustomZmanimCard'
import { zmanLabel } from './forms'
import { SectionPage } from './SectionPage'
import { useAdmin } from './store'

/** Where the shul is and whose zmanim it keeps; saved from the save bar. */
export function ZmanimSection() {
  const { schedule, setSchedule } = useAdmin()
  if (!schedule) return null
  const { location } = schedule.settings
  const zmanim = schedule.settings.zmanim ?? {}
  const hidden = zmanim.hidden ?? []
  const setSettings = (settings: ShulSettings) => setSchedule({ ...schedule, settings })
  const setLocation = (patch: Partial<ShulSettings['location']>) =>
    setSettings({ ...schedule.settings, location: { ...location, ...patch } })
  const setZmanim = (patch: Partial<NonNullable<ShulSettings['zmanim']>>) =>
    setSettings({ ...schedule.settings, zmanim: { ...zmanim, ...patch } })
  const fastEnds = zmanim.fastEnds ?? { angle: 6.45 }
  const fastEndsKey =
    FAST_ENDS_PRESETS.find((p) => JSON.stringify(p.value) === JSON.stringify(fastEnds))?.key ??
    'custom'
  const havdalah = zmanim.havdalah ?? { angle: 8.5 }
  const tzeis = zmanim.tzeis ?? { angle: zmanim.tzeisAngle ?? 8.5 }

  return (
    <SectionPage
      title="Zmanim"
      intro="Where the shul is, and the opinions every zman and rule is worked out from."
    >
      <Card gap="md">
        <Text variant="sectionHeader">Location</Text>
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
        {(
          [
            ['Alos hashachar (before netz)', zmanim.alos ?? { angle: 16.1 }, 'alos'],
            ['Misheyakir (before netz)', zmanim.misheyakir ?? { angle: 11.5 }, 'misheyakir'],
            ['Magen Avraham’s day (each end)', zmanim.mga ?? { minutes: 72 }, 'mga'],
            ['Tzeis (after shkiah)', tzeis, 'tzeis'],
            ['Motzei Shabbos / Havdalah (after shkiah)', havdalah, 'havdalah'],
          ] as const
        ).map(([label, value, key]) => (
          <Stack key={key} gap="sm">
            <Text variant="label" color={SemanticColor.TextSecondary}>
              {label}
            </Text>
            <OffsetField
              value={value}
              onChange={(o) =>
                setZmanim(
                  key === 'tzeis' && 'angle' in o
                    ? { tzeisAngle: o.angle, tzeis: undefined }
                    : { [key]: o },
                )
              }
            />
          </Stack>
        ))}
        <Stack gap="sm">
          <Text variant="label" color={SemanticColor.TextSecondary}>
            Plag haminchah
          </Text>
          <Segments
            options={[
              { key: 'gra', label: 'GR"A' },
              { key: 'mga', label: 'Magen Avraham' },
            ]}
            value={zmanim.plag ?? 'gra'}
            onChange={(plag) => setZmanim({ plag })}
          />
        </Stack>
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
            <OffsetField value={fastEnds} onChange={(o) => setZmanim({ fastEnds: o })} />
          )}
        </Stack>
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
          {[...ZMAN_IDS, ...(zmanim.custom ?? []).map((c) => c.id)].map((id: ZmanKey) => (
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
          ))}
        </Stack>
        <Stack gap="sm">
          <Text variant="label" color={SemanticColor.TextSecondary}>
            Selichos (for the “Selichos” days in rules)
          </Text>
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
