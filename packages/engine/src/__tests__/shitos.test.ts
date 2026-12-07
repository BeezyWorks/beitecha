import { describe, expect, it } from 'vitest'

import { chametzZmanim, zmanimFor } from '../day'
import type { CustomZman, ShulSettings, ZmanimSettings } from '../types'

const location = { latitude: 31.778, longitude: 35.235, timeZone: 'Asia/Jerusalem', israel: true, elevation: 800 }
const on = (zmanim: ZmanimSettings, date = '2026-06-21') => zmanimFor(date, { location, zmanim } as ShulSettings)

const alos90: CustomZman = {
  id: 'alos90',
  name: { he: 'עלות' },
  from: 'sunrise',
  minutes: -90,
  replaces: 'alos',
}

describe('a custom zman in place of a built-in', () => {
  const plain = on({})

  it('is that zman, rounded as that zman is', () => {
    const t = on({ custom: [alos90] })
    expect(t.alos).toBe(t.alos90)
    expect(Math.abs(plain.sunrise! - t.alos! - 90)).toBeLessThanOrEqual(1)
  })

  it('gives the chametz times of the Magen Avraham it stands for', () => {
    const mga = (id: string, replaces: 'sofZmanShmaMga' | 'sofZmanTefilaMga', minutes: number): CustomZman => ({
      id,
      name: { he: id },
      from: 'sunrise',
      minutes,
      zmani: { start: 'sunrise', end: 'sunset' },
      replaces,
    })
    const zmanim = { custom: [mga('shma', 'sofZmanShmaMga', 135), mga('tefila', 'sofZmanTefilaMga', 210)] }
    const c = chametzZmanim('2027-04-21', { location, zmanim } as ShulSettings)
    const t = on(zmanim, '2027-04-21')
    expect(c.eatMga).toBe(t.sofZmanTefilaMga)
    expect(Math.abs(c.burnMga! - (2 * t.sofZmanTefilaMga! - t.sofZmanShmaMga!))).toBeLessThanOrEqual(2)
  })

  it('can count the height for netz and shkiah but not for shaos zmaniyos', () => {
    const all = on({ useElevation: true })
    const split = on({ useElevation: true, hoursAtSeaLevel: true })
    expect(split.sunset).toBe(all.sunset)
    expect(split.sunset!).toBeGreaterThan(plain.sunset!)
    expect(split.sofZmanShma).toBe(plain.sofZmanShma)
    expect(all.sofZmanShma!).toBeLessThan(plain.sofZmanShma!)
  })

  it('holds mincha gedola half an hour after chatzos', () => {
    const t = on({ minchaGedola30: true }, '2026-12-21')
    expect(t.minchaGedola! - t.chatzos!).toBeGreaterThanOrEqual(29)
    expect(t.minchaGedola!).toBeGreaterThan(on({}, '2026-12-21').minchaGedola!)
  })
})
