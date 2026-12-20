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
