/** @jest-environment node */

import { GET, POST } from '../[...path]/route'

jest.mock('@/lib/server-backend-url', () => ({
  getServerBackendUrl: () => 'http://backend.test',
}))

const context = (path: string[]) => ({ params: Promise.resolve({ path }) })
const request = (url: string, options: RequestInit = {}) =>
  new Request('http://frontend.test' + url, {
    ...options,
    headers: { Authorization: 'Bearer test-token', ...options.headers },
  })

describe('product graph same-origin routes', () => {
  const originalFetch = global.fetch
  const fetchMock = jest.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(Response.json({ success: true }))
    global.fetch = fetchMock
  })
  afterAll(() => { global.fetch = originalFetch })

  it.each([
    [['foods'], '?q=green%20onion&limit=10', '/foods?q=green+onion&limit=10'],
    [['foods', '54', 'compounds'], '', '/foods/54/compounds'],
    [['food-forms', 'FDF-01a340786f2ce9ce', 'compounds'], '', '/food-forms/FDF-01a340786f2ce9ce/compounds'],
    [['compounds', '12', 'foods'], '?limit=8&excludeFoodId=54', '/compounds/12/foods?limit=8&excludeFoodId=54'],
  ])('forwards only an allowed GET route', async (path, query, target) => {
    const response = await GET(request('/api/v1/knowledge/product' + query), context(path))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(fetchMock).toHaveBeenCalledWith('http://backend.test/api/v1/knowledge/product' + target,
      expect.objectContaining({ method: 'GET', headers: { Authorization: 'Bearer test-token' }, cache: 'no-store', redirect: 'error' }))
  })

  it('forwards a bounded pair lookup and removes unrelated fields', async () => {
    const response = await POST(request('/api/v1/knowledge/product/pair-identities', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ originalIngredient: 'Lemon', candidateIngredients: ['Lime'], extra: true }),
    }), context(['pair-identities']))
    expect(response.status).toBe(200)
    expect(fetchMock.mock.calls[0][1].body).toBe('{"originalIngredient":"Lemon","candidateIngredients":["Lime"]}')
  })

  it.each([
    [['foods'], '?q=x&limit=21'],
    [['foods'], '?q=x&q=y'],
    [['foods'], '?q=x&url=http://evil.test'],
    [['foods', '../', 'compounds'], ''],
    [['food-forms', '../', 'compounds'], ''],
    [['food-forms', 'FDF-01a340786f2ce9ce', 'compounds'], '?extra=true'],
    [['compounds', '12', 'foods'], '?excludeFoodId=0'],
    [['other'], ''],
  ])('rejects invalid routes and queries before forwarding', async (path, query) => {
    const response = await GET(request('/api/v1/knowledge/product' + query), context(path))
    expect(response.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requires bearer authentication and preserves upstream rejection', async () => {
    const missing = await GET(new Request('http://frontend.test/?q=lemon'), context(['foods']))
    expect(missing.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue(Response.json({ success: false }, { status: 403 }))
    expect((await GET(request('/?q=lemon'), context(['foods']))).status).toBe(403)
  })

  it.each(['{', JSON.stringify({ originalIngredient: 'x', candidateIngredients: [] }),
    JSON.stringify({ originalIngredient: 'x'.repeat(9000), candidateIngredients: ['y'] })])(
    'rejects invalid or oversized pair bodies', async body => {
      const response = await POST(request('/pair-identities', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      }), context(['pair-identities']))
      expect(response.status).toBe(400)
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it('returns a sanitized error when the backend is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('private backend detail'))
    const response = await GET(request('/?q=lemon'), context(['foods']))
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain('private backend detail')
  })
})
