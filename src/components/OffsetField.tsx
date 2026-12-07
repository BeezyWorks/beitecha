import { Stack } from '@beezyworks/design'
import type { ZmanOffset } from '@beitecha/engine'
import React from 'react'

import { NumberField } from '@/components/NumberField'
import { Segments } from '@/components/Segments'
import { makeOffset, offsetKind, offsetValue, type OffsetKind } from '@/lib/offset'

const STARTS: Record<OffsetKind, number> = { angle: 8.5, minutes: 72, zmaniyos: 72 }

/** A shitah's distance from netz or shkiah: degrees, fixed minutes or minutes zmaniyos. */
export function OffsetField({
  value,
  onChange,
}: {
  value: ZmanOffset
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
        onChange={(n) => n !== undefined && onChange(makeOffset(kind, n))}
      />
    </Stack>
  )
}
