import { api } from '@/lib/axios'
import { API_ENDPOINTS } from '@/constants'
import { getSubstitutions } from '@/services/search'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn() } }))

describe('saved ingredient graph lookups', () => {
	const get = api.get as jest.Mock
	const key = 'five spice powder (1/4 tsp per star)'
	const edge = { alternative: 'garam masala', ratio: null, context: 'aromatics' }
	const exact = { canonicalName: key, aliases: ['blend'], substitutions: [edge] }
	const ok = (data: unknown) => ({ data: { success: true, statusCode: 200, data } })

	beforeEach(() => { get.mockReset() })

	it('uses the normal edge endpoint for plain names', async () => {
		get.mockResolvedValueOnce(ok([edge]))
		expect((await getSubstitutions('butter')).data).toEqual([edge])
		expect(get).toHaveBeenCalledWith(API_ENDPOINTS.KNOWLEDGE.SUBSTITUTIONS('butter'))
	})

	it('sends a supplied CKI to the resolver and never retries a conflict by name', async () => {
		get.mockResolvedValueOnce({ data: { success: false, statusCode: 400, message: 'CKI conflict' } })
		expect(await getSubstitutions('chicken', 'CKI-0058')).toMatchObject({ success: false, statusCode: 400 })
		expect(get).toHaveBeenCalledTimes(1)
		expect(get).toHaveBeenCalledWith(API_ENDPOINTS.KNOWLEDGE.RESOLVE_SUBSTITUTIONS, {
			params: { name: 'chicken', ckiId: 'CKI-0058' },
		})
	})

	it('keeps fractional names out of the path and rejects aliases, self edges and partial matches', async () => {
		get.mockResolvedValueOnce(ok([
			{ canonicalName: 'other', substitutions: [{ alternative: 'salt' }] },
			{ ...exact, substitutions: [edge, { alternative: 'BLEND' }, { alternative: key }] },
		]))
		expect((await getSubstitutions(key.toUpperCase())).data).toEqual([edge])
		expect(get).toHaveBeenCalledWith(API_ENDPOINTS.KNOWLEDGE.INGREDIENTS, { params: { q: key, category: undefined } })
	})

	it('does not silently choose between conflicting matches', async () => {
		get.mockResolvedValueOnce(ok([exact, exact]))
		expect((await getSubstitutions(key)).data).toEqual([])
	})

	it('keeps a failed lookup distinct from an empty ingredient', async () => {
		get.mockResolvedValueOnce({ data: { success: false, statusCode: 503 } })
		expect(await getSubstitutions(key)).toMatchObject({ success: false, statusCode: 503, data: [] })
	})
})
