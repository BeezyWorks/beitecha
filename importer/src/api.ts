import type { Entry, Operation, Schedule } from '@beitecha/engine'

import { Refused, type Api } from './publish'

export function beitecha(base: string, slug: string, key: string): Api {
  return {
    async schedule() {
      const response = await fetch(`${base}/api/shuls/${slug}`)
      if (!response.ok) throw new Error(`Reading the schedule: ${response.status}`)
      return ((await response.json()) as { schedule: Schedule }).schedule
    },
    async write(op: Operation) {
      const response = await fetch(`${base}/v1/shuls/${slug}/operations`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(op),
      })
      const body = (await response.json().catch(() => ({}))) as {
        status: string
        after: Entry[]
        reason?: string
        error?: { message?: string }
      }
      if (response.ok) return body
      const message = body.error?.message ?? `HTTP ${response.status}`
      // The key can't do this kind of write (a cancellation needs Changes): this one is left out, the rest go on.
      if (response.status === 403 && /\bscope\b/.test(message))
        throw new Refused(`${message}; give the bulletin's API key that scope to have it done`)
      // A bad key, a limit or a server in trouble would fail every write: try the bulletin again later.
      if ([401, 403, 409, 429].includes(response.status) || response.status >= 500)
        throw new Error(`Beitecha: ${message}`)
      throw new Refused(message)
    },
  }
}
