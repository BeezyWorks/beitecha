/** Latitude, longitude, elevation (meters) and time zone for an address, from free public services. */
export interface Place {
  latitude: number
  longitude: number
  elevation?: number
  timeZone?: string
  /** What the geocoder matched, so the admin can see it found the right place. */
  label: string
}

export async function findPlace(address: string): Promise<Place | null> {
  const q = address.trim()
  if (!q) return null
  const geo = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
    { headers: { Accept: 'application/json' } },
  )
  if (!geo.ok) throw new Error('The address lookup is unavailable right now.')
  const hits = (await geo.json()) as { lat: string; lon: string; display_name: string }[]
  if (!hits.length) return null
  const latitude = Math.round(Number(hits[0].lat) * 1e5) / 1e5
  const longitude = Math.round(Number(hits[0].lon) * 1e5) / 1e5
  const place: Place = { latitude, longitude, label: hits[0].display_name }
  try {
    const r = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&timezone=auto&forecast_days=1`,
    )
    if (r.ok) {
      const j = (await r.json()) as { elevation?: number; timezone?: string }
      if (typeof j.elevation === 'number') place.elevation = Math.round(j.elevation)
      if (j.timezone) place.timeZone = j.timezone
    }
  } catch {
    // Coordinates alone are still useful; elevation and zone stay as they were.
  }
  return place
}
