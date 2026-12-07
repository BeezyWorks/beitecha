/**
 * The bulletin by email: the weekly PDF forwarded to `IMPORT_ADDRESS` has its sponsorships and announcements put up,
 * and a summary goes to `IMPORT_REPORT_TO`. One shul's private tool, off unless those secrets are set.
 *
 * Writes go through an ordinary connection the owner makes in Connect, named `CONNECTION`, so every change is in the
 * admin's activity and can be undone, and revoking the key switches the importer off.
 */
import { EmailMessage } from 'cloudflare:email'
import PostalMime from 'postal-mime'

import { todayIn, type Entry, type Notice } from '@beitecha/engine'
import { parse, plan, readPdf, type Bulletin, type Change } from '@beitecha/importer'

import type { Scope } from '@beitecha/engine'
import type { AuthedConnection, Mode } from './connections'
import type { Env } from './env'
import { shulRecord, type ShulRow } from './shuls'
import { writeOperation } from './v1write'

export const CONNECTION = 'Bulletin import'

export interface Outcome {
  added: string[]
  updated: string[]
  waiting: string[]
  skipped: string[]
  already: string[]
}

async function importerConnection(env: Env, slug: string) {
  const row = await env.DB.prepare(
    `SELECT c.id, c.user_id, c.kind, c.purpose, c.label, c.scopes, c.mode, c.expires_at,
            s.id AS shul_id, s.slug, s.api_default_mode, s.api_minyan_mode
     FROM connections c
     JOIN members m ON m.shul_id = c.shul_id AND m.user_id = c.user_id AND m.role = 'owner'
     JOIN shuls s ON s.id = c.shul_id AND s.api_enabled = 1
     WHERE s.slug = ?1 AND c.label = ?2 AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at > ?3)
     ORDER BY c.created_at DESC`,
  )
    .bind(slug, CONNECTION, Date.now())
    .first<Record<string, string> & { expires_at: number | null }>()
  if (!row)
    throw new Error(
      `There is no live API key named “${CONNECTION}” for ${slug}. In Beitecha > Connect, create one that may change sponsorships and notices and publishes right away.`,
    )
  const authed: Pick<AuthedConnection, 'connection' | 'shul'> = {
    connection: {
      id: row.id,
      userId: row.user_id,
      kind: row.kind as 'key',
      purpose: row.purpose,
      label: row.label,
      scopes: JSON.parse(row.scopes) as Scope[],
      mode: row.mode as Mode,
      expiresAt: row.expires_at,
    },
    shul: {
      id: row.shul_id,
      slug: row.slug,
      defaultMode: row.api_default_mode as Mode,
      minyanMode: row.api_minyan_mode as Mode,
    },
  }
  return authed
}

/** What the connection last wrote to each notice: one that differs now was edited by hand, and is left alone. */
async function lastWritten(env: Env, connectionId: string) {
  const { results } = await env.DB.prepare(
    `SELECT after FROM api_changes WHERE connection_id = ? AND status = 'applied' ORDER BY created_at, rowid`,
  )
    .bind(connectionId)
    .all<{ after: string | null }>()
  const written = new Map<string, string>()
  for (const { after } of results)
    for (const entry of JSON.parse(after ?? '[]') as Entry[])
      if (entry.list === 'notices') {
        const { text } = entry.item as Notice
        written.set(entry.item.id, text?.en || text?.he || '')
      }
  return written
}

/** Puts up one bulletin's sponsorships and announcements. */
export async function publishBulletin(
  env: Env,
  slug: string,
  bulletin: Bulletin,
): Promise<Outcome> {
  const authed = await importerConnection(env, slug)
  const row = await env.DB.prepare('SELECT * FROM shuls WHERE id = ?')
    .bind(authed.shul.id)
    .first<ShulRow>()
  const { schedule } = shulRecord(row!)
  const today = todayIn(schedule.settings.location.timeZone)
  const out: Outcome = { added: [], updated: [], waiting: [], skipped: [], already: [] }
  if (bulletin.to < today) {
    out.skipped.push(`The whole bulletin: its week ended on ${bulletin.to}`)
    return out
  }

  const planned = plan(bulletin, schedule, {
    connectionId: authed.connection.id,
    today,
    written: await lastWritten(env, authed.connection.id),
    announcementsOnly: true,
  })
  out.already = planned.already
  out.skipped = [...planned.review]

  const write = async ({ op, what }: Change, done: string[]) => {
    try {
      const { result } = await writeOperation(env, authed, op, { key: null })
      if (result.status === 'pending') out.waiting.push(`${what}\n      ${result.reason ?? ''}`)
      else done.push(what)
    } catch (e) {
      out.skipped.push(`${what}: ${(e as Error).message}`)
    }
  }
  for (const change of planned.add) await write(change, out.added)
  for (const change of planned.update) await write(change, out.updated)
  return out
}

export function report(bulletin: Bulletin, outcome: Outcome): { subject: string; body: string } {
  const sections: [string, string[]][] = [
    ['Not added', outcome.skipped],
    ['Waiting for approval', outcome.waiting],
    ['Added', outcome.added],
    ['Updated', outcome.updated],
    ['Already there', outcome.already],
    ["Lines in the PDF that couldn't be read", bulletin.warnings],
  ]
  const counts = [
    `${outcome.added.length} added`,
    `${outcome.updated.length} updated`,
    `${outcome.skipped.length} not added`,
    ...(outcome.waiting.length ? [`${outcome.waiting.length} waiting`] : []),
  ].join(', ')
  return {
    subject: `Bulletin of ${bulletin.shabbos}: ${counts}`,
    body: [
      ...sections
        .filter(([, lines]) => lines.length)
        .map(
          ([title, lines]) =>
            `${title} (${lines.length})\n${lines.map((l) => `  - ${l}`).join('\n')}`,
        ),
      'Yahrzeits, refuah names and times are not imported.',
    ].join('\n\n'),
  }
}

const base64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(''))

export function mail(from: string, to: string, subject: string, body: string): string {
  return [
    `From: Beitecha <${from}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${base64(subject)}?=`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(body).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n')
}

async function send(env: Env, subject: string, body: string) {
  const from = env.IMPORT_FROM!
  const to = env.IMPORT_REPORT_TO!
  await env.REPORT!.send(new EmailMessage(from, to, mail(from, to, subject, body)))
}

const IS_BULLETIN = /announce.*\.pdf$/i

/** The announcements PDFs of an email. Flyers and the other attachments are ignored. */
export async function bulletinsIn(raw: ReadableStream | ArrayBuffer | string) {
  const email = await PostalMime.parse(raw)
  const pdfs = email.attachments
    .filter((a) => IS_BULLETIN.test(a.filename ?? ''))
    .map((a) => new Uint8Array(a.content as ArrayBuffer))
  // The mailing list strips the attachments of a very large email and links to them instead.
  if (!pdfs.length) {
    const links = (email.text ?? '').matchAll(
      /(announce[^\n:]*\.pdf):\s*(https:\/\/groups\.io\/g\/yistl\/sattachment\/\S+)/gi,
    )
    for (const [, , url] of links) {
      const response = await fetch(url)
      if (response.ok) pdfs.push(new Uint8Array(await response.arrayBuffer()))
    }
  }
  return { subject: email.subject ?? '', pdfs }
}

export async function receiveBulletin(message: ForwardableEmailMessage, env: Env): Promise<void> {
  const { IMPORT_ADDRESS, IMPORT_SHUL, IMPORT_REPORT_TO, IMPORT_FROM, REPORT } = env
  const configured = IMPORT_ADDRESS && IMPORT_SHUL && IMPORT_REPORT_TO && IMPORT_FROM && REPORT
  // The address is the secret: whoever knows it can put text on the lobby screen.
  if (!configured || message.to.toLowerCase() !== IMPORT_ADDRESS.toLowerCase()) {
    message.setReject('No such address')
    return
  }
  // Gmail has a new forwarding address confirm itself: that goes to the person setting it up.
  if (/forwarding-noreply@google\.com/i.test(message.headers.get('from') ?? message.from)) {
    await message.forward(IMPORT_REPORT_TO)
    return
  }
  try {
    const { subject, pdfs } = await bulletinsIn(message.raw)
    if (!pdfs.length) {
      // The same list sends other news; only a missing bulletin is worth a word.
      if (/announce/i.test(subject))
        await send(env, `Bulletin not imported: ${subject}`, 'No announcements PDF was attached.')
      return
    }
    for (const pdf of pdfs) {
      const { items, rules } = await readPdf(pdf)
      const bulletin = parse(items, rules)
      const { subject, body } = report(bulletin, await publishBulletin(env, IMPORT_SHUL, bulletin))
      await send(env, subject, body)
    }
  } catch (e) {
    // Thrown back at the sender it would only bounce to a mailbox nobody reads.
    console.error(e)
    await send(env, 'Bulletin import failed', String((e as Error).message ?? e))
  }
}
