import type { CustomZman, ShulSettings, ZmanId, ZmanimSettings } from '@beitecha/engine'

import { offsetKey, readOffset, type ZmanOffset } from '@/lib/offset'

/**
 * The rav's shitos as the shul's own Custom zmanim: an entry stands in for the built-in (`replaces`) and remembers the
 * answer that made it (`shitah`). Where the shul's existing settings can say it, no entry is made. One reader and one
 * writer for all of them, because the Magen Avraham's day moves everything counted in its zmani minutes.
 */
export interface Shitos {
  alos?: string
  misheyakir?: string
  /** An offset, or `alos`: the day starts at our alos and ends the same after shkiah. */
  mga?: string
  plag?: string
  tzeis?: string
  havdalah?: string
  fasts?: string
  rt?: string
}

const custom = (s: ShulSettings) => s.zmanim?.custom ?? []
const standing = (s: ShulSettings, builtIn: ZmanId) => custom(s).find((c) => c.replaces === builtIn)

/** Undefined where the gabbai made their own entry for it: ours to leave alone unless the rav answers. */
export function readShitos(s: ShulSettings): Shitos {
  const z = s.zmanim ?? {}
  const of = (builtIn: ZmanId, otherwise: string) => {
    const c = standing(s, builtIn)
    return c ? c.shitah : otherwise
  }
  const setting = (v: { angle: number } | { minutes: number }) => offsetKey(v)
  const rt = custom(s).find((c) => c.id === 'rt')
  return {
    alos: of('alos', 'a16.1'),
    misheyakir: of('misheyakir', 'a11.5'),
    mga: of('sofZmanShmaMga', 'm72'),
    plag: of('plag', 'gra'),
    tzeis: of('tzeis', `a${z.tzeisAngle ?? 8.5}`),
    havdalah: of('havdalah', setting(z.havdalah ?? { angle: 8.5 })),
    fasts: of('fastEnds', setting(z.fastEnds ?? { angle: 6.45 })),
    rt: rt ? rt.shitah : 'none',
  }
}

const OURS = [
  'alosShitah',
  'misheyakirShitah',
  'tzeisShitah',
  'havdalahShitah',
  'fastShitah',
  'mgaAlos',
  'mgaTzeis',
  'mgaShma',
  'mgaTefila',
  'mgaPlag',
  'rt',
]

const MGA_DAY = { start: { zman: 'mgaAlos' }, end: { zman: 'mgaTzeis' } }
const GRA_DAY = { start: 'sunrise', end: 'sunset' } as const

/** `offset` before netz or after shkiah as a custom zman's `from`; `mga` is the Magen Avraham's own offset. */
function point(
  offset: ZmanOffset,
  morning: boolean,
  mga: ZmanOffset,
): Pick<CustomZman, 'from' | 'minutes' | 'zmani'> {
  if ('angle' in offset)
    return { from: { degrees: offset.angle, at: morning ? 'morning' : 'evening' } }
  const from = morning ? 'sunrise' : 'sunset'
  const sign = morning ? -1 : 1
  if ('minutes' in offset) return { from, minutes: sign * offset.minutes }
  if (!offset.mga) return { from, minutes: sign * offset.zmaniyos, zmani: GRA_DAY }
  // A day that is itself in zmani minutes can't bound another, but it is a plain multiple of the GR"A's.
  return 'zmaniyos' in mga
    ? {
        from,
        minutes: (sign * offset.zmaniyos * (720 + 2 * mga.zmaniyos)) / 720,
        zmani: GRA_DAY,
      }
    : { from, minutes: sign * offset.zmaniyos, zmani: MGA_DAY }
}

/** `n` shaos zmaniyos into the Magen Avraham's day. */
const mgaHour = (n: number, mga: ZmanOffset): Pick<CustomZman, 'from' | 'minutes' | 'zmani'> =>
  'zmaniyos' in mga
    ? { from: 'sunrise', minutes: 60 * n + mga.zmaniyos * (n / 6 - 1), zmani: GRA_DAY }
    : { from: { zman: 'mgaAlos' }, minutes: 60 * n, zmani: MGA_DAY }

/** The shul with these shitos. A name left undefined keeps whatever the gabbai has there. */
export function writeShitos(s: ShulSettings, shitos: Shitos): ShulSettings {
  const z = s.zmanim ?? {}
  const alos = readOffset(shitos.alos ?? '') ?? { angle: 16.1 }
  const mga: ZmanOffset =
    shitos.mga === 'alos' ? alos : (readOffset(shitos.mga ?? '') ?? { minutes: 72 })
  const seaHours = z.hoursAtSeaLevel ? { elevation: false } : {}
  const entries: CustomZman[] = []
  const patch: Partial<ZmanimSettings> = {}
  const taken: ZmanId[] = []
  const add = (
    id: string,
    he: string,
    en: string,
    at: Pick<CustomZman, 'from' | 'minutes' | 'zmani'>,
    more: Partial<CustomZman> = {},
  ) => entries.push({ id, name: { he, en }, ...at, ...more })

  /** One zman by its answer: its entry, unless `plain` says the shul needs none. */
  const zman = (
    builtIn: ZmanId,
    key: string | undefined,
    id: string,
    he: string,
    en: string,
    morning: boolean,
    plain: (o: ZmanOffset) => boolean,
  ) => {
    const o = readOffset(key ?? '')
    if (!o) return
    taken.push(builtIn)
    if (!plain(o)) add(id, he, en, point(o, morning, mga), { replaces: builtIn, shitah: key })
  }
  zman(
    'alos',
    shitos.alos,
    'alosShitah',
    'עלות השחר',
    'Alos',
    true,
    (o) => offsetKey(o) === 'a16.1',
  )
  zman(
    'misheyakir',
    shitos.misheyakir,
    'misheyakirShitah',
    'משיכיר',
    'Misheyakir',
    true,
    (o) => offsetKey(o) === 'a11.5',
  )
  zman('tzeis', shitos.tzeis, 'tzeisShitah', 'צאת הכוכבים', 'Tzeis', false, (o) => {
    if (!('angle' in o)) return false
    patch.tzeisAngle = o.angle
    return true
  })
  zman('havdalah', shitos.havdalah, 'havdalahShitah', 'הבדלה', 'Havdalah', false, (o) => {
    if ('zmaniyos' in o) return false
    patch.havdalah = o
    return true
  })
  zman('fastEnds', shitos.fasts, 'fastShitah', 'סוף התענית', 'Fast ends', false, (o) => {
    if ('zmaniyos' in o) return false
    patch.fastEnds = o
    return true
  })

  const mgaShown = shitos.mga !== undefined && shitos.mga !== 'm72'
  const plagMga = shitos.plag === 'mga'
  if (shitos.mga !== undefined) taken.push('sofZmanShmaMga', 'sofZmanTefilaMga')
  if (shitos.plag !== undefined) taken.push('plag')
  if (mgaShown)
    for (const [id, he, en, builtIn, hour] of [
      ['mgaShma', 'סוף זמן ק״ש מג״א', 'Shema (M"A)', 'sofZmanShmaMga', 3],
      ['mgaTefila', 'סוף זמן תפילה מג״א', 'Tefila (M"A)', 'sofZmanTefilaMga', 4],
    ] as const)
      add(id, he, en, mgaHour(hour, mga), {
        replaces: builtIn,
        shitah: shitos.mga,
        deadline: true,
        ...seaHours,
      })
  if (plagMga)
    add('mgaPlag', 'פלג המנחה מג״א', 'Plag (M"A)', mgaHour(10.75, mga), {
      replaces: 'plag',
      shitah: 'mga',
      ...seaHours,
    })

  const rt = readOffset(shitos.rt ?? '')
  if (rt) add('rt', 'רבנו תם', 'Rabbeinu Tam', point(rt, false, mga), { shitah: shitos.rt })

  // The M"A day's two ends, for whatever counts by it.
  const refers = entries.some((e) => e.zmani && typeof e.zmani.start === 'object')
  if (refers && !('zmaniyos' in mga)) {
    add('mgaAlos', 'עלות (מג״א)', 'Alos (M"A)', point(mga, true, mga), seaHours)
    add('mgaTzeis', 'צאת (מג״א)', 'Tzeis (M"A)', point(mga, false, mga), seaHours)
  }

  // Entries of ours that are no longer answered for are kept only if their zman wasn't written.
  const kept = custom(s)
    .filter((c) => {
      if (entries.some((e) => e.id === c.id)) return false
      if (!OURS.includes(c.id)) return true
      if (c.id === 'rt') return shitos.rt === undefined
      return c.replaces ? !taken.includes(c.replaces) : false
    })
    // The gabbai's own entry stays as a zman, but no longer stands in.
    .map((c) => (c.replaces && taken.includes(c.replaces) ? { ...c, replaces: undefined } : c))
  const helpers = ['mgaAlos', 'mgaTzeis']
  const hidden = (z.hidden ?? []).filter((h) => !helpers.includes(h))
  const all = [...kept, ...entries]
  return {
    ...s,
    zmanim: {
      ...z,
      ...patch,
      custom: all.length ? all : undefined,
      hidden: [...hidden, ...helpers.filter((h) => all.some((c) => c.id === h))],
    },
  }
}
