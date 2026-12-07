import { API_URL } from '@/lib/config'
import type { Answers } from './answers'

/**
 * The rav's side of the link. Its token, not an account, is what he sends, so these don't go through `lib/api`,
 * which would put a signed-in visitor's session in its place.
 */
async function call(slug: string, token: string, answers?: Answers): Promise<number> {
  try {
    const res = await fetch(`${API_URL}/api/shuls/${encodeURIComponent(slug)}/rav/answers`, {
      method: answers ? 'PUT' : 'GET',
      headers: { authorization: `Bearer ${token}` },
      body: answers && JSON.stringify({ answers }),
    })
    return res.status
  } catch {
    return 0
  }
}

export const checkLink = (slug: string, token: string) => call(slug, token)
export const sendAnswers = (slug: string, token: string, answers: Answers) =>
  call(slug, token, answers)
