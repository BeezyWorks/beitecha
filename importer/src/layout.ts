import type { Item, Rule } from './pdf'

export interface Line {
  text: string
  /** The bold words it starts with: how the bulletin marks a heading or a label. */
  lead: string
  items: Item[]
  y: number
  /** Extra space above: a new paragraph. */
  gap: boolean
}

/** The two columns split here on the bulletin's Letter page. */
const MIDDLE = 306

const HEBREW = /[֐-׿]/

const readingOrder = (items: Item[]) => {
  const out: Item[] = []
  let hebrew: Item[] = []
  for (const i of items) {
    if (HEBREW.test(i.str)) hebrew.unshift(i)
    else {
      out.push(...hebrew, i)
      hebrew = []
    }
  }
  return [...out, ...hebrew]
}

const joinRuns = (items: Item[]) => {
  let text = ''
  let end = 0
  for (const i of readingOrder(items)) {
    if (text && Math.abs(i.x - end) > 1.5 && !text.endsWith(' ')) text += ' '
    text += i.str
    end = i.x + i.width
  }
  return text.replace(/\s+/g, ' ').trim()
}

function toLines(items: Item[], paragraphGap: number): Line[] {
  const rows: { y: number; items: Item[] }[] = []
  // Full-size text first, so raised "th" and "st" find the line they belong to.
  for (const item of [...items].sort((a, b) => b.height - a.height || b.y - a.y)) {
    const row = rows.find((r) => Math.abs(r.y - item.y) <= (item.height < 9 ? 5 : 2))
    if (row) row.items.push(item)
    else rows.push({ y: item.y, items: [item] })
  }
  rows.sort((a, b) => b.y - a.y)
  return rows.map((row, n) => {
    const sorted = row.items.sort((a, b) => a.x - b.x)
    const firstPlain = sorted.findIndex((i) => !i.bold && i.height >= 9)
    return {
      text: joinRuns(sorted),
      lead: joinRuns(firstPlain < 0 ? sorted : sorted.slice(0, firstPlain)),
      items: sorted,
      y: row.y,
      gap: n === 0 || rows[n - 1].y - row.y > paragraphGap,
    }
  })
}

/**
 * Reading order: the full-width top of page 1 (header and announcement sponsors, all centred, so each line crosses
 * the middle), then every page band by band (some pages stack two sets of columns, parted by a rule), each band's
 * left column and then its right.
 */
export function layout(items: Item[], rules: Rule[] = []): { top: Line[]; body: Line[] } {
  // A row crosses the middle when no gutter parts it there, even if italics split it into several runs.
  const crossing = toLines(
    items.filter((i) => i.page === 1),
    0,
  ).filter((line) => {
    let start = Infinity
    let end = -Infinity
    return line.items.some((i) => {
      if (i.x - end > 12) start = i.x
      end = i.x + i.width
      return start < MIDDLE - 6 && end > MIDDLE + 6
    })
  })
  const floor = Math.min(...crossing.map((line) => line.y)) - 2
  const isTop = (i: Item) => i.page === 1 && i.y >= floor
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b)
  const body = pages.flatMap((page) => {
    const cuts = rules.filter((r) => r.page === page).map((r) => r.y)
    const band = (i: Item) => cuts.filter((y) => y > i.y).length
    const here = items.filter((i) => i.page === page && !isTop(i))
    return [...new Set(here.map(band))]
      .sort((a, b) => a - b)
      .flatMap((n) =>
        [false, true].flatMap((right) =>
          toLines(
            here.filter((i) => band(i) === n && i.x >= MIDDLE === right),
            15,
          ),
        ),
      )
  })
  return { top: toLines(items.filter(isTop), 12.8), body }
}

/** Joins wrapped lines, closing up words and links broken across them. */
export function unwrap(lines: string[]): string {
  return lines.reduce((all, line) => {
    if (!all) return line
    const last = all.slice(all.lastIndexOf(' ') + 1)
    const brokenWord = /[\p{L}\d]-$/u.test(all)
    const brokenLink =
      /https?:\/\/\S+$/.test(last) && !/[.,]$/.test(last) && /^\S*[=_/&?%-]/.test(line)
    return brokenWord || brokenLink ? all + line : `${all} ${line}`
  }, '')
}
