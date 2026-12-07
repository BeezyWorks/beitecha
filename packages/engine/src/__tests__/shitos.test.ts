import { describe, expect, it } from 'vitest'

import { zmanimFor } from '../day'
import type { ShulSettings, ZmanimSettings } from '../types'

const location = { latitude: 31.778, longitude: 35.235, timeZone: 'Asia/Jerusalem', israel: true, elevation: 800 }
const on = (zmanim: ZmanimSettings) => zmanimFor('2026-06-21', { location, zmanim } as ShulSettings)

describe('shitos', () => {
  const plain = on({})
  const day = plain.sunset! - plain.sunrise!

  it('takes alos, tzeis and havdalah by fixed or zmaniyos minutes', () => {
    const t = on({ alos: { minutes: 90 }, tzeis: { zmaniyos: 72 }, havdalah: { zmaniyos: 72 } })
    expect(Math.abs(plain.sunrise! - t.alos! - 90)).toBeLessThanOrEqual(1)
    expect(Math.abs(t.tzeis! - plain.sunset! - day / 10)).toBeLessThanOrEqual(2)
    expect(t.havdalah).toBe(t.tzeis)
  })

  it('stretches the Magen Avraham’s day, for sof zman and (if chosen) plag', () => {
    const t = on({ mga: { zmaniyos: 90 }, plag: 'mga' })
    expect(t.sofZmanShmaMga!).toBeLessThan(plain.sofZmanShmaMga!)
    expect(t.plag!).toBeGreaterThan(plain.plag!)
    expect(t.sofZmanShma).toBe(plain.sofZmanShma)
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
    const winter = (zmanim: ZmanimSettings) => zmanimFor('2026-12-21', { location, zmanim } as ShulSettings)
    const t = winter({ minchaGedola30: true })
    expect(t.minchaGedola! - t.chatzos!).toBeGreaterThanOrEqual(29)
    expect(t.minchaGedola!).toBeGreaterThan(winter({}).minchaGedola!)
  })
})
