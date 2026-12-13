import { layout, unwrap, type Line } from './layout'
import type { Item, Rule } from './pdf'

export interface Timed {
  /** The civil dates the line is about. */
  dates: string[]
  label: string
  /** `HH:MM`, 24-hour. */
  time: string
}
export interface NewsItem {
  section: 'shul' | 'jsu' | 'school' | 'womens' | 'community' | 'mazalTov' | 'condolence'
  title: string
  text: string
}
export interface Bulletin {
  /** Its first and last day, as the header says (a Yom Tov week can open before Shabbos). */
  from: string
  to: string
  shabbos: string
  announcementSponsors: string[]
  sponsorships: { label: string; text: string }[]
  times: Timed[]
  /** "Pre-Mincha Shiur …… no shiur this week": what the bulletin says won't happen. */
  cancelled: { dates: string[]; label: string; note: string }[]
  yahrzeits: { day: number; month: number; name: string }[]
  cholim: string[]
  news: NewsItem[]
  /** Anything that did not fit what the parser knows. */
  warnings: string[]
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const HEBREW_MONTHS: Record<string, number> = {
  nisan: 1,
  iyar: 2,
  sivan: 3,
  tammuz: 4,
  tamuz: 4,
  av: 5,
  elul: 6,
  tishrei: 7,
  cheshvan: 8,
  marcheshvan: 8,
  kislev: 9,
  tevet: 10,
  teves: 10,
  shevat: 11,
  shvat: 11,
  adar: 12,
  'adar i': 12,
  'adar ii': 13,
}
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()

const SECTION_HEADINGS: [
  RegExp,
  NewsItem['section'] | 'sponsors' | 'yahrzeits' | 'cholim' | 'end',
][] = [
  [/^announcement sponsors$/i, 'sponsors'],
  [/^upcoming yahr/i, 'yahrzeits'],
  [/^refuah/i, 'cholim'],
  [/^mazal tov to\b(?!.*:)/i, 'mazalTov'],
  [/^shul news$/i, 'shul'],
  [/^jsu news$/i, 'jsu'],
  [/^community news$/i, 'community'],
  [/^school news$/i, 'school'],
  [/^(baruch dayan|(our )?condolences)/i, 'condolence'],
  [/^women[’']s division$/i, 'womens'],
  [/^shul office/i, 'end'],
]

/** "May", "SEPT" or a misspelled "SEPTEMBR": the first three letters say which. */
const monthIndex = (name: string) =>
  MONTHS.findIndex((m) => m.startsWith(name.slice(0, 3).toLowerCase()))

// "Saturday, December 5th", "SHAVUOT DAY I; Friday, May 22nd", "Monday, September 21st – Yom Kippur". It ends
// there: "Tuesday, July 7th, to ensure…" in running text is not a heading.
const DAY_HEADING = new RegExp(
  `^(?:[^:.]*[;,–-]\\s*)?(?:${WEEKDAYS.join('|')})(?:\\s+(?:evening|night|morning))?,?\\s+([a-z]+)\\s+(\\d{1,2})\\s*(?:st|nd|rd|th|h)?(?:\\s*[–-][^:]*)?$`,
  'i',
)
const dayHeading = (line: Line) => {
  const m = line.items[0].bold && line.text.match(DAY_HEADING)
  return m && monthIndex(m[1]) >= 0 ? m : null
}

const SPONSOR_LABEL = /^((?:[\p{L}’' ]+ )?(?:Kiddush|Shlishit)|V’shinantam)\s*:\s*(.*)$/iu

/** A news heading is bold and either all capitals or ends in a colon. Bold words inside a paragraph are neither. */
const isHeading = (line: Line) => {
  const lead = line.lead.replace(/\d+\s?(TH|ST|ND|RD)\b/gi, '')
  const letters = lead.replace(/[^\p{L}]/gu, '')
  return letters.length > 3 && (/[:!]$/.test(line.lead) || letters === letters.toUpperCase())
}

const isWrappedHeading = (first: Line, next?: Line) =>
  !!next &&
  isHeading(first) &&
  first.lead === first.text &&
  !/[:!]$/.test(first.lead) &&
  isHeading(next) &&
  next.lead.endsWith(':')

const titleCase = (s: string) =>
  s === s.toUpperCase() || /\p{Lu}{4}/u.test(s)
    ? s
        .toLowerCase()
        .replace(/(^|[\s\-(/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
        .replace(/\b(Yi|Jsu|Yistl|Ncsy|Nscy|Eha)\b/g, (w) => w.toUpperCase())
    : s

export function parse(items: Item[], rules: Rule[] = []): Bulletin {
  const { top, body } = layout(items, rules)
  const warnings: string[] = []

  const range = [
    ...top
      .map((l) => l.text)
      .join(' ')
      .matchAll(/\b([A-Z]{3,})\s+(\d{1,2})\s*(?:ST|ND|RD|TH)?,?\s+(\d{4})/gi),
  ]
    .filter((m) => monthIndex(m[1]) >= 0)
    .map((m) => iso(Number(m[3]), monthIndex(m[1]), Number(m[2])))
  if (!range.length) throw new Error('This does not look like the bulletin: no dates in its header')
  const from = range[0]
  const to = range[1] ?? shift(from, 6)
  // A wrong month would put a week's changes on another date: stop instead.
  if (to <= from || to > shift(from, 16))
    throw new Error(`The header's dates make no sense: ${from} to ${to}`)
  const shabbos = shift(from, (6 - weekdayOf(from) + 7) % 7)

  // Across the top as a rule; some weeks it is a section within a column instead.
  const start = top.findIndex((l) => /^announcement sponsors/i.test(l.text))
  const sponsorsAtTop = start >= 0 ? top.slice(start + 1) : []

  const sections: Record<string, Line[]> = { schedule: [] }
  const news: { section: NewsItem['section']; lines: Line[] }[] = []
  // A long list of sponsors runs on into the columns, until the first day's heading.
  let section = start >= 0 ? 'sponsors' : 'schedule'
  for (const line of body) {
    const heading = line.items[0].bold && SECTION_HEADINGS.find(([re]) => re.test(line.text))
    if (heading) {
      section = heading[1]
      continue
    }
    if (section === 'end') continue
    // A holiday's own times can be printed anywhere: a day heading, or its title over one, is the schedule again.
    const title =
      ['sponsors', 'yahrzeits', 'cholim'].includes(section) &&
      line.items[0].bold &&
      /[A-Z]{3}/.test(line.text) &&
      line.text === line.text.toUpperCase()
    if (title || dayHeading(line)) section = 'schedule'
    if (
      ['shul', 'jsu', 'school', 'womens', 'community', 'mazalTov', 'condolence'].includes(section)
    ) {
      const last = news.at(-1)
      // A long heading wraps: all bold on one line, its colon on the next.
      const wrapped = last?.lines.length === 1 && !line.gap && isWrappedHeading(last.lines[0], line)
      const starts =
        !last ||
        last.section !== section ||
        (isHeading(line) && (line.gap || !last.lines.at(-1)!.text.startsWith('•'))) ||
        (section === 'mazalTov' && line.gap && line.items[0].bold) ||
        (section === 'condolence' && line.gap && !/^may the/i.test(line.text))
      if (starts && !wrapped) news.push({ section: section as NewsItem['section'], lines: [line] })
      else last!.lines.push(line)
    } else (sections[section] ??= []).push(line)
  }

  return {
    from,
    to,
    shabbos,
    announcementSponsors: paragraphs([...sponsorsAtTop, ...(sections.sponsors ?? [])]),
    ...parseSchedule(sections.schedule, shabbos, warnings),
    yahrzeits: parseYahrzeits(sections.yahrzeits ?? [], warnings),
    cholim: parseCholim(sections.cholim ?? []),
    news: news.map(({ section, lines }) => parseNews(section, lines)),
    warnings,
  }
}

/**
 * One sponsor to a paragraph, which has a little more space above it than a line does. Where it has none, the
 * paragraph before ends in a short centred line.
 */
function paragraphs(lines: Line[]): string[] {
  const width = (l: Line) => l.items.at(-1)!.x + l.items.at(-1)!.width - l.items[0].x
  const full = Math.max(...lines.map(width))
  const out: string[][] = []
  lines.forEach((line, i) => {
    const last = lines[i - 1]
    const above = last ? last.y - line.y : Infinity
    const ended = last && /[.!]$/.test(last.text) && width(last) < full * 0.8
    if (above > 12.8 || above < 0 || ended) out.push([line.text])
    else out.at(-1)!.push(line.text)
  })
  return out.map(unwrap)
}

function parseSchedule(lines: Line[], shabbos: string, warnings: string[]) {
  const sponsorships: { label: string; lines: string[] }[] = []
  const times: Timed[] = []
  const cancelled: Bulletin['cancelled'] = []
  let dates: string[] = []
  let weekday = false
  let sponsor: { label: string; lines: string[] } | null = null
  for (const line of lines) {
    const { text } = line
    // "Saturday, December 5th", or "SHAVUOT DAY I; Friday, May 22nd".
    const day = dayHeading(line)
    if (day) {
      const year = Number(shabbos.slice(0, 4))
      const month = monthIndex(day[1])
      const dated = [year - 1, year, year + 1].map((y) => iso(y, month, Number(day[2])))
      dates = [dated.find((d) => Math.abs(Date.parse(d) - Date.parse(shabbos)) < 8 * 86_400_000)!]
      weekday = false
      sponsor = null
      continue
    }
    if (/^weekday /i.test(text)) {
      weekday = true
      sponsor = null
      continue
    }
    // A banner in capitals ("TURN CLOCKS BACK 1 HOUR") ends the dedication above it.
    if (line.lead === text && text === text.toUpperCase() && /[A-Z]{4}/.test(text)) sponsor = null
    const label = line.items[0].bold && text.match(SPONSOR_LABEL)
    if (label) {
      sponsorships.push((sponsor = { label: label[1], lines: label[2] ? [label[2]] : [] }))
      continue
    }
    if (sponsor) {
      sponsor.lines.push(text)
      continue
    }
    /** A weekday line counts for the days it names, else the whole week after that Shabbos. */
    const on = (name: string) => {
      if (!weekday) return dates
      const named = WEEKDAYS.flatMap((w, i) =>
        name.toLowerCase().includes(w) ? [shift(shabbos, i + 1)] : [],
      )
      return named.length ? named : [1, 2, 3, 4, 5].map((i) => shift(shabbos, i))
    }
    // "Pre-Mincha Shiur ...... no shiur this week", "Daf Yomi ..... cancelled".
    const off = text.match(
      /^(.*?)\s*\.{3,}\s*(.*\b(?:no|none|cancell?ed|not meet|will not|won[’']t)\b.*)$/i,
    )
    // A time after the dots ("4:10 pm, no Maariv") is the time, not a cancellation.
    if (off && off[1] && !/\d:\d\d/.test(off[2])) {
      cancelled.push({ dates: on(off[1]), label: off[1].replace(/\s*[-–]\s*$/, ''), note: off[2] })
      continue
    }
    // "4:21 pm", or a range ("11:30 pm – 5:00 am", "10:30 – 11:00 am"), which counts from its start.
    const timed = text.match(
      /^(.*?)\s*\.{3,}\s*(\d{1,2}):(\d{2})\s*(am|pm)?(?:\s*[-–]\s*\d{1,2}:\d{2}\s*(am|pm))?$/i,
    )
    const half = timed?.[4] ?? timed?.[5]
    if (!timed || !half || !timed[1]) {
      if (/\d:\d\d/.test(text)) warnings.push(`A line with a time that was not understood: ${text}`)
      continue
    }
    const [, name, h, m] = timed
    const time = `${String((Number(h) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0)).padStart(2, '0')}:${m}`
    times.push({ dates: on(name), label: name.replace(/\s*[-–]\s*$/, ''), time })
  }
  return {
    sponsorships: sponsorships.map((s) => ({ label: s.label, text: unwrap(s.lines) })),
    times,
    cancelled,
  }
}

/** "25 Kislev Charles Bresler", two to a row, a long name wrapping under itself. */
function parseYahrzeits(lines: Line[], warnings: string[]) {
  const entries: { x: number; y: number; line: Line; day: number; month: number; name: string }[] =
    []
  const months = Object.keys(HEBREW_MONTHS)
    .sort((a, b) => b.length - a.length)
    .join('|')
  const start = new RegExp(`^(\\d{1,2})\\s+(${months})\\b\\s*(.*)$`, 'i')
  for (const line of lines) {
    // A day number starts an entry; its month and name may sit at tab stops after it.
    const cells: Item[][] = []
    for (const item of line.items) {
      const cell = cells.at(-1)
      const numbered = /^\d{1,2}(\s|$)/.test(item.str.trim())
      const gap = cell ? item.x - (cell.at(-1)!.x + cell.at(-1)!.width) : 0
      const open = cell && /^\d/.test(cell[0].str.trim())
      if (cell && !numbered && gap < (open ? 40 : 12)) cell.push(item)
      else cells.push([item])
    }
    for (const cell of cells) {
      const text = cell
        .map((i) => i.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      const m = text.match(start)
      if (m) {
        entries.push({
          x: cell[0].x,
          y: line.y,
          line,
          day: Number(m[1]),
          month: HEBREW_MONTHS[m[2].toLowerCase()],
          name: m[3],
        })
        continue
      }
      const above = entries.findLast(
        (e) => Math.abs(e.x - cell[0].x) < 60 && e.y > line.y && e.y - line.y < 15,
      )
      if (above) {
        above.name = `${above.name} ${text}`.trim()
        above.y = line.y
      } else warnings.push(`In the yahrzeits, not understood: ${text}`)
    }
  }
  return entries.map(({ day, month, name }) => ({ day, month, name }))
}

/** Each Hebrew name is its own run; two columns of them share rows. */
function parseCholim(lines: Line[]): string[] {
  return lines.flatMap((line) => {
    const names: Item[][] = []
    for (const item of line.items) {
      const last = names.at(-1)
      if (last && item.x - (last.at(-1)!.x + last.at(-1)!.width) < 8) last.push(item)
      else names.push([item])
    }
    // Right to left: the rightmost run is read first.
    return names.map((n) =>
      [...n]
        .reverse()
        .map((i) => i.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
  })
}

function parseNews(section: NewsItem['section'], lines: Line[]): NewsItem {
  const text = unwrap(lines.map((l) => l.text))
  const first = lines[0]
  if (section === 'mazalTov') {
    if (!/:$/.test(first.lead)) return { section, title: 'Mazal Tov', text }
    return parseNews('shul', lines)
  }
  if (section === 'condolence') return { section, title: 'Condolences', text }
  if (!isHeading(first)) return { section, title: '', text }
  // "THANK YOU TO:" and the like head a list; everything else is "HEADING: body".
  const heading = isWrappedHeading(first, lines[1]) ? `${first.lead} ${lines[1].lead}` : first.lead
  const lead = heading.replace(/[:!]$/, '').replace(/\s+(?=(TH|ST|ND|RD)\b)/g, '')
  const rest = text.slice(heading.length)
  // Without that punctuation the capitals open a sentence ("THE X FAMILY from Israel is…"), which stays whole.
  const closed = /[:!]$/.test(heading) || /^\s*[:!]/.test(rest)
  const body = closed ? rest.replace(/^[\s:!]+/, '') : titleCase(lead) + rest
  return {
    section,
    title: titleCase(lead).replace(/^Thank You To$/, 'Thank You'),
    text: body || text,
  }
}
