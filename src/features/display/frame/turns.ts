/** Which page shows at `step`: all the schedule's pages, then one of the news's, and round again. */
export function pageAt(
  step: number,
  schedulePages: number,
  newsPages: number,
): { news: boolean; page: number } {
  if (!newsPages) return { news: false, page: step % Math.max(schedulePages, 1) }
  const round = schedulePages + 1
  const at = step % round
  return at < schedulePages
    ? { news: false, page: at }
    : { news: true, page: Math.floor(step / round) % newsPages }
}

/**
 * Splits the announcements into pages of `room` px. A heading goes with what it heads, and a page that begins in the
 * middle of a section gives up `again` px to say its heading once more.
 */
export function newsPages(
  blocks: { height: number; heading: boolean }[],
  room: number,
  again: number,
): number[][] {
  const pages: number[][] = []
  let page: number[] = []
  let used = 0
  const open = (from: number[]) => {
    page = from
    used = from.reduce((sum, i) => sum + blocks[i].height, 0)
    if (from.length && !blocks[from[0]].heading) used += again
  }
  blocks.forEach((b, i) => {
    if (page.length && used + b.height > room) {
      const alone = page.every((n) => blocks[n].heading)
      if (!alone) {
        const moved: number[] = []
        while (blocks[page[page.length - 1]].heading) moved.unshift(page.pop()!)
        pages.push(page)
        return open([...moved, i])
      }
    }
    if (page.length) {
      page.push(i)
      used += b.height
    } else open([i])
  })
  if (page.length) pages.push(page)
  return pages
}
