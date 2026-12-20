import { Button, SemanticColor, Stack, Text, ToggleSwitch } from '@beezyworks/design'
import { isZmanShown, type ShulSettings, ZMAN_IDS, type ZmanKey } from '@beitecha/engine'
import React from 'react'

import { zmanLabel } from './forms'

/** Every zman a screen could list: the built-ins, then the shul's own that don't stand in for one. */
export function listableZmanim(settings: ShulSettings): ZmanKey[] {
  const custom = settings.zmanim?.custom ?? []
  return [...ZMAN_IDS, ...custom.filter((c) => !c.replaces).map((c) => c.id)].filter(
    (id) => !['mgaAlos', 'mgaTzeis'].includes(id),
  )
}

/**
 * Which zmanim one screen lists. `own` is its list, or undefined while it follows the Siddur's page (all but
 * `settings.zmanim.hidden`); picking any gives it a list of its own, and "Same as the Siddur page" gives that up.
 */
export function ZmanimPicker({
  settings,
  own,
  onChange,
}: {
  settings: ShulSettings
  own: ZmanKey[] | undefined
  onChange: (own: ZmanKey[] | undefined) => void
}) {
  const custom = settings.zmanim?.custom
  const all = listableZmanim(settings)
  const shown = isZmanShown(settings, own)
  return (
    <Stack gap="sm">
      {all.map((id) => (
        <Stack key={id} direction="row" align="center" gap="md">
          <Stack grow width={0}>
            <Text variant="body">{zmanLabel(id, custom)}</Text>
          </Stack>
          <ToggleSwitch
            value={shown(id)}
            onValueChange={(on) => onChange(all.filter((x) => (x === id ? on : shown(x))))}
            accessibilityLabel={`List ${zmanLabel(id, custom)}`}
          />
        </Stack>
      ))}
      {own && (
        <>
          <Button
            variant="outline"
            size="sm"
            title="Same as the Siddur page"
            onPress={() => onChange(undefined)}
          />
          <Text variant="caption" color={SemanticColor.TextSecondary}>
            This screen has its own list now.
          </Text>
        </>
      )}
    </Stack>
  )
}
