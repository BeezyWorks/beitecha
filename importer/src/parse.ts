import { layout, unwrap, type Line } from './layout'
import type { Item } from './pdf'

export interface Timed {
  /** The civil dates the line is about. */
  dates: string[]
  label: string
  /** `HH:MM`, 24-hour. */
  time: string
}
export interface NewsItem {
  section: 'shul' | 'jsu' | 'school' | 'community' | 'mazalTov' | 'condolence'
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

const SECTION_HEADINGS: [RegExp, NewsItem['section'] | 'yahrzeits' | 'cholim' | 'end'][] = [
  [/^upcoming yahr/i, 'yahrzeits'],
  [/^refuah/i, 'cholim'],
  [/^mazal tov to\b(?!.*:)/i, 'mazalTov'],
  [/^shul news$/i, 'shul'],
  [/^jsu news$/i, 'jsu'],
  [/^community news$/i, 'community'],
  [/^school news$/i, 'school'],
  [/^(baruch dayan|condolences)/i, 'condolence'],
  [/^shul office/i, 'end'],
]

const DAY_HEADING = new RegExp(
  `(?:${WEEKDAYS.join('|')}),\\s+(${MONTHS.join('|')})\\s+(\\d{1,2})`,
  'i',
)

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

export function parse(items: Item[]): Bulletin {
  const { top, body } = layout(items)
  const warnings: string[] = []

  const range = [
    ...top
      .map((l) => l.text)
      .join(' ')
      .matchAll(/DAY\s+([A-Z]+)\s+(\d+)\s*(?:ST|ND|RD|TH)?\s+(\d{4})/gi),
  ].map((m) => iso(Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2])))
  if (!range.length) throw new Error('This does not look like the bulletin: no dates in its header')
  const from = range[0]
  const to = range[1] ?? shift(from, 6)
  const shabbos = shift(from, (6 - weekdayOf(from) + 7) % 7)

  const announcementSponsors: string[] = []
  const start = top.findIndex((l) => /^announcement sponsors/i.test(l.text))
  if (start >= 0) {
    let current: string[] = []
    for (const line of top.slice(start + 1)) {
      if (line.gap && current.length) announcementSponsors.push(unwrap(current.splice(0)))
      current.push(line.text)
    }
    if (current.length) announcementSponsors.push(unwrap(current))
  }

  const sections: Record<string, Line[]> = { schedule: [] }
  const news: { section: NewsItem['section']; lines: Line[] }[] = []
  let section = 'schedule'
  for (const line of body) {
    const heading = line.items[0].bold && SECTION_HEADINGS.find(([re]) => re.test(line.text))
    if (heading) {
      section = heading[1]
      continue
    }
    if (section === 'end') continue
    if (['shul', 'jsu', 'school', 'community', 'mazalTov', 'condolence'].includes(section)) {
      const last = news.at(-1)
      // A long heading wraps: all bold on one line, its colon on the next.
      const wrapped = last?.lines.length === 1 && !line.gap && isWrappedHeading(last.lines[0], line)
      const starts =
        !last ||
        last.section !== section ||
        isHeading(line) ||
        (section === 'mazalTov' && line.gap && line.items[0].bold)
      if (starts && !wrapped) news.push({ section: section as NewsItem['section'], lines: [line] })
      else last!.lines.push(line)
    } else (sections[section] ??= []).push(line)
  }

  return {
    from,
    to,
    shabbos,
    announcementSponsors,
    ...parseSchedule(sections.schedule, shabbos, warnings),
    yahrzeits: parseYahrzeits(sections.yahrzeits ?? [], warnings),
    cholim: parseCholim(sections.cholim ?? []),
    news: news.map(({ section, lines }) => parseNews(section, lines)),
    warnings,
  }
}

function parseSchedule(lines: Line[], shabbos: string, warnings: string[]) {
  const sponsorships: { label: string; lines: string[] }[] = []
  const times: Timed[] = []
  let dates: string[] = []
  let weekday = false
  let sponsor: { label: string; lines: string[] } | null = null
  for (const line of lines) {
    const { text } = line
    // "Saturday, December 5th", or "SHAVUOT DAY I; Friday, May 22nd".
    const day = line.items[0].bold && text.match(DAY_HEADING)
    if (day) {
      const year = Number(shabbos.slice(0, 4))
      const month = MONTHS.indexOf(day[1].toLowerCase())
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
    const label = line.items[0].bold && text.match(SPONSOR_LABEL)
    if (label) {
      sponsorships.push((sponsor = { label: label[1], lines: label[2] ? [label[2]] : [] }))
      continue
    }
    if (sponsor) {
      sponsor.lines.push(text)
      continue
    }
    const timed = text.match(/^(.*?)\s*\.{3,}\s*(\d{1,2}):(\d{2})\s*(am|pm)$/i)
    if (!timed) {
      if (/\d:\d\d/.test(text)) warnings.push(`A line with a time that was not understood: ${text}`)
      continue
    }
    const [, name, h, m, half] = timed
    const time = `${String((Number(h) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0)).padStart(2, '0')}:${m}`
    let on = dates
    if (weekday) {
      // The week after that Shabbos: Sunday is the next day.
      const named = WEEKDAYS.flatMap((w, i) =>
        name.toLowerCase().includes(w) ? [shift(shabbos, i + 1)] : [],
      )
      on = named.length ? named : [1, 2, 3, 4, 5].map((i) => shift(shabbos, i))
    }
    times.push({ dates: on, label: name.replace(/\s*[-–]\s*$/, ''), time })
  }
  return {
    sponsorships: sponsorships.map((s) => ({ label: s.label, text: unwrap(s.lines) })),
    times,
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
