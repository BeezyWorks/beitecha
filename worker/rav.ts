import { requireUser } from './auth'
import { countBadSecret } from './connections'
import type { Env } from './env'
import { HttpError, json, readJson } from './http'
import { findShul, requireRole } from './shuls'

/** The rav's questionnaire: a gabbai makes a link, the rav answers through it, a gabbai reads the answers. */

const LINK_DAYS = 60
const MAX_ANSWER_BYTES = 16 * 1024

interface LinkRow {
  token: string
  expires_at: number
  answers: string | null
  submitted_at: number | null
}

async function member(request: Request, env: Env, slug: string) {
  const user = await requireUser(request, env)
  const shul = await findShul(env, slug)
  await requireRole(env, shul, user, 'editor')
  return shul
}

const linkOf = (env: Env, shulId: string) =>
  env.DB.prepare('SELECT * FROM rav_links WHERE shul_id = ?').bind(shulId).first<LinkRow>()

/** The shul's link, made (or remade once expired) on asking, and the answers waiting on it. */
export async function ravLink(request: Request, env: Env, slug: string): Promise<Response> {
  const shul = await member(request, env, slug)
  const now = Date.now()
  let row = await linkOf(env, shul.id)
  if (!row || row.expires_at <= now) {
    const bytes = crypto.getRandomValues(new Uint8Array(18))
    const token = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
    await env.DB.prepare(
      `INSERT INTO rav_links (shul_id, token, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (shul_id) DO UPDATE SET token = ?2, created_at = ?3, expires_at = ?4`,
    )
      .bind(shul.id, token, now, now + LINK_DAYS * 86_400_000)
      .run()
    row = (await linkOf(env, shul.id))!
  }
  return json({
    // After the `#`, so the token never reaches a server log by way of the address.
    url: `${env.PUBLIC_URL}/${slug}/rabbi#${row.token}`,
    answers: row.answers ? JSON.parse(row.answers) : null,
    submittedAt: row.submitted_at,
  })
}

/** A gabbai is done with the answers. */
export async function clearRavAnswers(request: Request, env: Env, slug: string): Promise<Response> {
  const shul = await member(request, env, slug)
  await env.DB.prepare('UPDATE rav_links SET answers = NULL, submitted_at = NULL WHERE shul_id = ?')
    .bind(shul.id)
    .run()
  return new Response(null, { status: 204 })
}

async function byToken(request: Request, env: Env, slug: string) {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const row =
    token &&
    (await env.DB.prepare(
      `SELECT r.shul_id FROM rav_links r JOIN shuls s ON s.id = r.shul_id
       WHERE r.token = ? AND s.slug = ? AND r.expires_at > ?`,
    )
      .bind(token, slug, Date.now())
      .first<{ shul_id: string }>())
  if (!row) {
    await countBadSecret(request, env)
    throw new HttpError(401, 'this link no longer works')
  }
  return row.shul_id
}

/** Whether the rav's link still works, asked before he answers anything. */
export async function checkRavLink(request: Request, env: Env, slug: string): Promise<Response> {
  await byToken(request, env, slug)
  return new Response(null, { status: 204 })
}

export async function putRavAnswers(request: Request, env: Env, slug: string): Promise<Response> {
  const shulId = await byToken(request, env, slug)
  const body = await readJson<{ answers?: unknown }>(request, MAX_ANSWER_BYTES)
  if (typeof body?.answers !== 'object' || !body.answers || Array.isArray(body.answers))
    throw new HttpError(400, 'answers are required')
  await env.DB.prepare('UPDATE rav_links SET answers = ?, submitted_at = ? WHERE shul_id = ?')
    .bind(JSON.stringify(body.answers), Date.now(), shulId)
    .run()
  return new Response(null, { status: 204 })
}
