import { useEffect } from 'react'
import { Platform } from 'react-native'

const SETTLE_MS = 5000

/** This build's own files the page has loaded: its code and its fonts. */
function loaded(): string[] {
  const urls = [
    ...performance.getEntriesByType('resource').map((r) => r.name),
    ...Array.from(document.scripts, (s) => s.src),
  ]
  const paths = urls
    .filter((u) => u.startsWith(`${window.location.origin}/`))
    .map((u) => new URL(u).pathname)
    .filter((p) => p.startsWith('/_expo/') || p.startsWith('/assets/'))
  return [...new Set(paths)]
}

/**
 * Lets a display start with no internet: after a power cut the screen is often back before the wifi is. The page that
 * is showing is kept on the device (`public/display-sw.js`), for the display's own address and nothing else.
 */
export function useOfflineStart(slug: string) {
  useEffect(() => {
    if (Platform.OS !== 'web' || process.env.NODE_ENV !== 'production') return
    const sw = navigator.serviceWorker
    if (!sw) return
    const timer = setTimeout(async () => {
      try {
        // Asks the browser not to clear it when space runs low.
        navigator.storage?.persist?.().catch(() => {})
        await sw.register('/display-sw.js', { scope: `/${slug}/display` })
        const { active } = await sw.ready
        active?.postMessage({ keep: loaded(), address: window.location.pathname })
      } catch {
        // An old browser, or storage turned off: the display still works while it's online.
      }
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [slug])
}
