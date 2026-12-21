import React, { useState } from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'

import { keyStyle } from './look'

/** Without the browser's own wait before a press shows. */
const AT_ONCE = { delayPressIn: 0 } as object

/**
 * A key that lights the moment it's tapped. The frame is slow to draw a page, so what the tap does waits until the lit
 * key is on the screen.
 */
export function Key({
  on = false,
  toggles,
  onPress,
  style,
  children,
  ...props
}: Omit<PressableProps, 'children' | 'style' | 'onPress'> & {
  on?: boolean
  /** A second tap turns it off again. */
  toggles?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
  children: (lit: boolean) => React.ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const lit = (pressed: boolean) => (busy ? !(toggles && on) : on || pressed)
  const tap = () => {
    setBusy(true)
    // The frame after next: the lit key has been painted by then.
    requestAnimationFrame(() =>
      setTimeout(() => {
        onPress()
        setBusy(false)
      }),
    )
  }
  return (
    <Pressable
      {...AT_ONCE}
      {...props}
      onPress={tap}
      style={({ pressed }) => [style, ...keyStyle(lit(pressed), pressed || busy)]}
    >
      {({ pressed }) => children(lit(pressed))}
    </Pressable>
  )
}
