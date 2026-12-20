/** Parts a sponsorship's line into who sponsors it and why. */
export interface SponsorLine {
  /** "Tamar and Giela Cohen". Unset when the line can't be parted safely: then `line` goes up as written. */
  sponsoredBy?: string
  /** "To commemorate the yahrtzeit of …". */
  dedication?: string
  line: string
}

// The words that open a dedication. The first one in the line ends the sponsor's name.
const DEDICATION = new RegExp(
  '(?:^|[\\s,;–-]+)(' +
    [
      'to (?:commemorate|mark|thank|celebrate|honou?r|remember|wish|congratulate|express|acknowledge|recognize|welcome|show)\\b',
      'in (?:(?:the|loving|blessed|everlasting|deep|sincere|special) )*(?:honou?r|memory|appreciation|gratitude|recognition|celebration|commemoration|observance|tribute|thanks|merit|zechu[ts])\\b',
      'on (?:the|their|his|her|our|becoming)\\b',
      'upon\\b',
      'with (?:(?:much|many|deep|great|sincere|heartfelt|special) )*(?:thanks|gratitude|appreciation|hakarat|hakaras)\\b',
      'as an? (?:zechu[ts]|merit)\\b',
      'for (?:an?|the) (?:refuah|speedy|complete|zechu[ts]|merit)\\b',
      '(?:commemorating|honou?ring|celebrating|marking|thanking)\\b',
      "l[’']?(?:ilui|iluy|zecher|kavod|refuat|refuas)\\b",
      '(?:לעילוי|לע["״]נ|לזכר|לכבוד|לזכות|לרפואת)',
    ].join('|') +
    ')',
  'iu',
)

// One line for two sponsors ("… her father, and by the Levys"): the second is not part of the dedication.
const SECOND_SPONSOR = /(?:\band|&)\s+(?:also\s+)?by\b|\bsponsored\b/i

/** Beitecha's limit on a name; longer than this is not one anyway. */
const NAME_MAX = 100

/** `labelled`: the line follows a label ("Main Kiddush:"), so only "Sponsored …" says that a name comes next. */
export function splitSponsor(line: string, labelled = false): SponsorLine {
  const whole = { line }
  const opening = line.match(/^\s*sponsored(?:\s+by)?\b[\s:]*/i)
  if (labelled && !opening) return whole
  const rest = line.slice(opening?.[0].length ?? 0).trim()
  const found = rest.match(DEDICATION)
  // Without a dedication, only "Sponsored by …" makes it a name, and only if nothing follows it.
  if (!found && (!opening || /[.!?]\s/.test(rest))) return whole
  const name = (found ? rest.slice(0, found.index) : rest.replace(/[.!]$/, '')).trim()
  const dedication = found ? rest.slice(found.index! + found[0].length - found[1].length) : ''
  if (!name || name.length > NAME_MAX || SECOND_SPONSOR.test(rest)) return whole
  return {
    sponsoredBy: name,
    ...(dedication && { dedication: dedication[0].toUpperCase() + dedication.slice(1) }),
    line,
  }
}
