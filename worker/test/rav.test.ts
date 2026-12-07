import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'

import type { Env } from '../env'
import worker from '../index'

const testEnv = env as unknown as Env

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await worker.fetch(
    new Request(`https://beitecha.test${path}`, {
      method,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    testEnv,
  )
  const text = await res.text()
  return { status: res.status, data: text ? JSON.parse(text) : null }
}

async function newShul(slug: string) {
  const res = await call('POST', '/api/shuls', 'gabbai', {
    slug,
    profile: { name: { en: slug } },
    location: { latitude: 40, longitude: -74, timeZone: 'America/New_York', israel: false },
  })
  expect(res.status).toBe(201)
  return `/api/shuls/${slug}/rav`
}

describe('the rav’s link', () => {
  it('takes his answers to the gabbai and changes nothing else', async () => {
    const path = await newShul('rav-one')
    const { data } = await call('POST', path, 'gabbai')
    const [url, token] = data.url.split('#')
    expect(url).toMatch(/\/rav-one\/rabbi$/)
    expect((await call('POST', path, 'gabbai')).data.url).toBe(data.url)
    const before = (await call('GET', '/api/shuls/rav-one')).data.revision

    expect((await call('GET', `${path}/answers`, token)).status).toBe(204)
    const answers = { note: 'Early Shabbos from May' }
    expect((await call('PUT', `${path}/answers`, token, { answers })).status).toBe(204)
    expect((await call('POST', path, 'gabbai')).data.answers).toEqual(answers)
    expect((await call('GET', '/api/shuls/rav-one')).data.revision).toBe(before)

    expect((await call('DELETE', path, 'gabbai')).status).toBe(204)
    expect((await call('POST', path, 'gabbai')).data.answers).toBeNull()
  })

  it('works only for its shul and is only the team’s to read', async () => {
    const one = await newShul('rav-two')
    const other = await newShul('rav-three')
    const token = (await call('POST', one, 'gabbai')).data.url.split('#')[1]
    expect((await call('GET', `${other}/answers`, token)).status).toBe(401)
    expect((await call('PUT', `${one}/answers`, 'nope', { answers: {} })).status).toBe(401)
    expect((await call('POST', one, token)).status).not.toBe(200)
    expect((await call('POST', one, 'stranger')).status).toBe(403)
    expect((await call('PUT', `${one}/answers`, token, { answers: 'x' })).status).toBe(400)
  })
})
