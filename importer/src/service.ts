/**
 * Watches a Gmail mailbox for the shul's bulletin, publishes it and mails a summary. Runs for good, in a container on
 * a machine at home (`deploy/`).
 *
 *   node service.mjs           check every CHECK_MINUTES
 *   node service.mjs --check   say which emails it can see, and change nothing
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { ImapFlow } from 'imapflow'
import nodemailer from 'nodemailer'

import { beitecha } from './api'
import { bulletinsIn } from './email'
import { parse } from './parse'
import { readPdf } from './pdf'
import { publish, report, type Memory } from './publish'

const env = (name: string, fallback?: string) => {
  const value = process.env[name] || fallback
  if (value === undefined) throw new Error(`${name} is not set`)
  return value
}

const user = env('SMTP_USER')
const pass = env('SMTP_PASS')
const to = env('REPORT_TO', user)
/** Only mail from these is read: whoever can send a bulletin can put text on the lobby screen. */
const senders = env('BULLETIN_FROM')
  .split(/[\s,]+/)
  .filter(Boolean)
const slug = env('SHUL', 'young-israel-of-st-louis')
const base = env('BEITECHA_URL', 'https://beitecha.baderech.app')
const key = process.env.BULLETIN_API_KEY
const stateFile = env('STATE_FILE', '/data/state.json')
const every = Number(env('CHECK_MINUTES', '10')) * 60_000

interface State extends Memory {
  /** Mail that arrived before this is not the importer's business. */
  since: string
  done: string[]
  /** Emails whose failure has been reported, so it is said once while retrying goes on. */
  warned: string[]
}

function load(): State {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    return {
      since: process.env.SINCE ?? new Date().toISOString(),
      done: [],
      warned: [],
      written: {},
    }
  }
}

function save(state: State) {
  state.done = state.done.slice(-200)
  state.warned = state.warned.slice(-50)
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state))
  renameSync(`${stateFile}.tmp`, stateFile)
}

const send = (subject: string, text: string) =>
  nodemailer
    .createTransport({
      host: env('SMTP_HOST', 'smtp.gmail.com'),
      port: 465,
      secure: true,
      auth: { user, pass },
    })
    .sendMail({ from: `Beitecha bulletin <${user}>`, to, subject, text })

/** The last week's mail from the senders, oldest first, leaving out what `skip` says. */
async function inbox(skip: (id: string, date: Date) => boolean) {
  const client = new ImapFlow({
    host: env('IMAP_HOST', 'imap.gmail.com'),
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
  })
  await client.connect()
  try {
    // All Mail, so a filter that archives the bulletin doesn't hide it. Spam is not in it.
    const all = (await client.list()).find((m) => m.specialUse === '\\All')?.path ?? 'INBOX'
    const lock = await client.getMailboxLock(all, { readOnly: true })
    try {
      const found = await client.search(
        { gmraw: `newer_than:7d from:(${senders.join(' OR ')})` },
        { uid: true },
      )
      const wanted: { uid: number; id: string; date: Date; subject: string }[] = []
      if (found && found.length)
        for await (const m of client.fetch(
          found,
          { envelope: true, internalDate: true },
          { uid: true },
        )) {
          const id = m.envelope?.messageId ?? `uid-${m.uid}`
          const date = new Date(m.internalDate ?? 0)
          if (!skip(id, date))
            wanted.push({ uid: m.uid, id, date, subject: m.envelope?.subject ?? '' })
        }
      const out = []
      for (const m of wanted.sort((a, b) => +a.date - +b.date)) {
        const full = await client.fetchOne(String(m.uid), { source: true }, { uid: true })
        if (full && full.source) out.push({ ...m, source: full.source })
      }
      return out
    } finally {
      lock.release()
    }
  } finally {
    await client.logout()
  }
}

async function check() {
  const state = load()
  save(state)
  if (!key) return console.log('Waiting for BULLETIN_API_KEY')
  const done = new Set(state.done)
  for (const mail of await inbox((id, date) => done.has(id) || date < new Date(state.since))) {
    try {
      const { subject, pdfs } = await bulletinsIn(mail.source)
      for (const pdf of pdfs) {
        const { items, rules } = await readPdf(pdf)
        const bulletin = parse(items, rules)
        const outcome = await publish(beitecha(base, slug, key), bulletin, state)
        save(state)
        const summary = report(bulletin, outcome)
        await send(summary.subject, summary.body)
        console.log(summary.subject)
      }
      // The same list sends other news; only a missing bulletin is worth a word.
      if (!pdfs.length && /announce/i.test(subject))
        await send(`Bulletin not imported: ${subject}`, 'No announcements PDF was attached.')
      state.done.push(mail.id)
    } catch (e) {
      console.error(e)
      if (!state.warned.includes(mail.id)) {
        await send(
          `Bulletin import failed: ${mail.subject}`,
          `${(e as Error).message}\n\nIt will keep trying every ${every / 60_000} minutes.`,
        )
        state.warned.push(mail.id)
      }
    }
    save(state)
  }
}

if (process.argv.includes('--check')) {
  const seen = await inbox(() => false)
  for (const mail of seen) {
    const { pdfs } = await bulletinsIn(mail.source)
    console.log(`${mail.date.toISOString()}  ${pdfs.length} bulletin PDF(s)  ${mail.subject}`)
    for (const pdf of pdfs) {
      const { items, rules } = await readPdf(pdf)
      const b = parse(items, rules)
      console.log(
        `    reads as ${b.shabbos}: ${b.sponsorships.length} sponsorships, ${b.announcementSponsors.length} announcement sponsors, ${b.news.length} announcements`,
      )
    }
  }
  console.log(
    `${seen.length} email(s) from the bulletin's senders in the last week. API key ${key ? 'set' : 'not set'}.`,
  )
} else {
  for (;;) {
    await check().catch((e) => console.error(new Date().toISOString(), e.message))
    await new Promise((resolve) => setTimeout(resolve, every))
  }
}
