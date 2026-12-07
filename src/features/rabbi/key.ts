import { API_URL } from '@/lib/config'

/**
 * Whether the key opens this shul, by asking for the key's own changes (the cheapest keyed read).
 * Null when it does, else what to tell the rav. The key is never stored or put in an address.
 */
export async function checkKey(slug: string, key: string): Promise<string | null> {
  if (!key) return 'Paste your key first.'
  try {
    const res = await fetch(`${API_URL}/v1/shuls/${encodeURIComponent(slug)}/changes`, {
      headers: { authorization: `Bearer ${key}` },
    })
    if (res.ok) return null
    if (res.status === 401) return 'That key doesn’t work. It may have expired; ask the gabbai.'
    if (res.status === 404) return 'That key isn’t for this shul, or the shul has turned keys off.'
    return 'Something went wrong. Try again in a minute.'
  } catch {
    return 'Couldn’t reach Beitecha. Check your connection.'
  }
}
