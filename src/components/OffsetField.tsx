import { Stack } from '@beezyworks/design'
import React from 'react'

import { NumberField } from '@/components/NumberField'
import { Segments } from '@/components/Segments'
import { makeOffset, offsetKind, offsetValue, type OffsetKind, type ZmanOffset } from '@/lib/offset'

const STARTS: Record<OffsetKind, number> = { angle: 8.5, minutes: 72, zmaniyos: 72 }

/** A shitah's distance from netz or shkiah: degrees, fixed minutes or minutes zmaniyos. */
export function OffsetField({
  value,
  onChange,
  mgaDay,
}: {
  value: ZmanOffset
  /** A zmani minute may be of the Magen Avraham's day, not only the GR"A's. */
  mgaDay?: boolean
  onChange: (o: ZmanOffset) => void
}) {
  const kind = offsetKind(value)
  return (
    <Stack gap="sm">
      <Segments<OffsetKind>
        options={[
          { key: 'angle', label: 'Degrees' },
          { key: 'minutes', label: 'Minutes' },
          { key: 'zmaniyos', label: 'Zmaniyos' },
        ]}
        value={kind}
        onChange={(k) => onChange(makeOffset(k, STARTS[k]))}
      />
      <NumberField
        key={kind}
        label={kind === 'angle' ? 'Degrees below the horizon' : 'Minutes'}
        value={offsetValue(value)}
        onChange={(n) =>
          n !== undefined &&
          onChange('zmaniyos' in value ? { ...value, zmaniyos: n } : makeOffset(kind, n))
        }
      />
      {mgaDay && 'zmaniyos' in value && (
        <Segments<'gra' | 'mga'>
          options={[
            { key: 'gra', label: 'GR"A day' },
            { key: 'mga', label: 'M"A day' },
          ]}
          value={value.mga ? 'mga' : 'gra'}
          onChange={(d) =>
            onChange({ zmaniyos: value.zmaniyos, ...(d === 'mga' && { mga: true }) })
          }
        />
      )}
    </Stack>
  )
}
