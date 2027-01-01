/** @jest-environment node */
import { GET as getPair } from '@/app/api/v1/graph/evidence/route'
import { GET as getSnapshot } from '@/app/api/v1/graph/evidence/snapshot/route'

jest.mock('@/lib/server-backend-url', () => ({ getServerBackendUrl: () => 'http://backend.test' }))

const request = (query: string, authenticated = true) => new Request('http://frontend.test/?' + query, {
  headers: authenticated ? { Authorization: 'Bearer fixture' } : {},
})

describe('graph evidence same-origin routes', () => {
  const originalFetch = global.fetch
  const fetchMock = jest.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(Response.json({ status: 'AVAILABLE' }))
    global.fetch = fetchMock
  })
  afterAll(() => { global.fetch = originalFetch })

  it.each<[typeof getPair, string, string]>([
    [getPair, 'sourceIngredientId=726&candidateIngredientId=1351', '/api/v1/graph/evidence?sourceIngredientId=726&candidateIngredientId=1351'],
    [getSnapshot, 'centerIngredientId=1&depth=0&limit=1', '/api/v1/graph/evidence/snapshot?centerIngredientId=1&depth=0&limit=1'],
    [getSnapshot, 'centerIngredientId=1', '/api/v1/graph/evidence/snapshot?centerIngredientId=1'],
  ])('forwards the bounded authenticated request', async (handler, query, target) => {
    const response = await handler(request(query))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(fetchMock).toHaveBeenCalledWith('http://backend.test' + target, expect.objectContaining({
      method: 'GET', headers: { Authorization: 'Bearer fixture', Accept: 'application/json' },
      cache: 'no-store', redirect: 'error',
    }))
  })

  it.each<[typeof getPair, string]>([
    [getPair, 'sourceIngredientId=1'],
    [getPair, 'sourceIngredientId=1&candidateIngredientId=2&extra=3'],
    [getPair, 'sourceIngredientId=1&sourceIngredientId=2&candidateIngredientId=3'],
    [getPair, 'sourceIngredientId=../x&candidateIngredientId=2'],
    [getSnapshot, 'centerIngredientId=1&depth=3'],
    [getSnapshot, 'centerIngredientId=1&limit=501'],
    [getSnapshot, 'centerIngredientId=1&limit=0'],
    [getSnapshot, 'centerIngredientId=01'],
  ])('rejects invalid input before forwarding', async (handler, query) => {
    expect((await handler(request(query))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requires authentication and preserves upstream rejection', async () => {
    expect((await getSnapshot(request('centerIngredientId=1', false))).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue(Response.json({ status: 'UNAVAILABLE' }, { status: 503 }))
    expect((await getSnapshot(request('centerIngredientId=1'))).status).toBe(503)
  })

  it('sanitizes backend failures', async () => {
    fetchMock.mockRejectedValue(new Error('private backend detail'))
    const response = await getPair(request('sourceIngredientId=1&candidateIngredientId=2'))
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain('private backend detail')
  })
})
