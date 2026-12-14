/** @jest-environment node */

import { POST as postIngredientMatches } from '@/app/api/photo-intelligence/ingredient-recipes/route'
import {
	GET as dishAvailability,
	POST as postDishRetrieval,
} from '@/app/api/photo-intelligence/dish-retrieval/route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'
import { normalizePhotoRecipeMatches } from '@/lib/photo-intelligence-contract'

jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest.fn(),
}))

const dishPhotoForm = () => {
	const form = new FormData()
	form.append('image', new File(['dish'], 'dish.jpg', { type: 'image/jpeg' }))
	return form
}

describe('Epic 8 photo intelligence adapters', () => {
	const originalHgat = process.env.HGAT_RECIPE_MATCH_BACKEND_URL
	const originalClip = process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL
	const originalAiServiceUrl = process.env.AI_SERVICE_URL
	const originalAiServiceKey = process.env.AI_SERVICE_API_KEY

	it('offers search only for a configured internal endpoint without leaking keys', async () => {
		process.env.AI_SERVICE_URL = 'http://ai:8000/'
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL =
			'http://ai:8000/api/v1/cross-modal/search-image'
		delete process.env.AI_SERVICE_API_KEY
		expect(await dishAvailability().json()).toEqual({ enabled: false })
		process.env.AI_SERVICE_API_KEY = 'test-only'
		expect(await dishAvailability().json()).toEqual({ enabled: true })
		delete process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL
		expect(await dishAvailability().json()).toEqual({ enabled: false })
	})

	afterEach(() => {
		if (originalHgat === undefined)
			delete process.env.HGAT_RECIPE_MATCH_BACKEND_URL
		else process.env.HGAT_RECIPE_MATCH_BACKEND_URL = originalHgat
		if (originalClip === undefined)
			delete process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL
		else process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = originalClip
		if (originalAiServiceUrl === undefined) delete process.env.AI_SERVICE_URL
		else process.env.AI_SERVICE_URL = originalAiServiceUrl
		if (originalAiServiceKey === undefined)
			delete process.env.AI_SERVICE_API_KEY
		else process.env.AI_SERVICE_API_KEY = originalAiServiceKey
		jest.restoreAllMocks()
	})

	beforeEach(() => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: true,
			userId: 'test-user',
		})
	})

	it('reports HGAT integration pending instead of returning fabricated matches', async () => {
		delete process.env.HGAT_RECIPE_MATCH_BACKEND_URL
		const response = await postIngredientMatches(
			new Request(
				'http://localhost/api/photo-intelligence/ingredient-recipes',
				{
					method: 'POST',
					body: JSON.stringify({ ingredients: ['tomato'] }),
					headers: {
						'Content-Type': 'application/json',
						Authorization: 'Bearer user-token',
					},
				},
			),
		)

		expect(response.status).toBe(503)
		expect(await response.json()).toEqual(
			expect.objectContaining({ code: 'INTEGRATION_PENDING' }),
		)
	})

	it('normalizes the HGAT match contract and preserves ingredient context', async () => {
		process.env.HGAT_RECIPE_MATCH_BACKEND_URL = 'http://hgat.test/match'
		jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({
				results: [
					{
						recipe_id: 'recipe-1',
						title: 'Tomato Rice',
						match_score: 87,
						matched_ingredients: ['Tomato'],
						missing_ingredients: ['Rice'],
					},
					{
						recipe_id: 'recipe-2',
						title: 'Tomato bowl',
						matched_ingredients: ['Tomato'],
						missing_ingredients: [],
					},
					{
						recipe_id: 'recipe-3',
						title: 'Tomato plate',
						matched_ingredients: ['Tomato'],
					},
				],
			}),
		} as Response)

		const response = await postIngredientMatches(
			new Request(
				'http://localhost/api/photo-intelligence/ingredient-recipes',
				{
					method: 'POST',
					body: JSON.stringify({ ingredients: ['tomato', 'rice'] }),
					headers: { Authorization: 'Bearer user-token' },
				},
			),
		)
		expect(response.status).toBe(200)
		expect(await response.json()).toEqual(
			expect.objectContaining({
				success: true,
				data: expect.objectContaining({
					queryIngredients: ['tomato', 'rice'],
					matches: [
						expect.objectContaining({
							recipeId: 'recipe-1',
							matchScore: 0.87,
							matchedIngredients: ['Tomato'],
							missingIngredients: ['Rice'],
						}),
						expect.objectContaining({
							recipeId: 'recipe-2',
							missingIngredients: [],
						}),
						expect.objectContaining({
							recipeId: 'recipe-3',
							matchedIngredients: ['Tomato'],
							missingIngredients: null,
						}),
					],
				}),
			}),
		)
	})

	it('canonicalizes and deduplicates Unicode identity at the upstream boundary without accent folding', async () => {
		process.env.HGAT_RECIPE_MATCH_BACKEND_URL = 'http://hgat.test/match'
		const nfc = 'cà rốt'
		const nfd = nfc.normalize('NFD')
		jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: async () => ({ matches: [] }),
		} as Response)

		const response = await postIngredientMatches(
			new Request(
				'http://localhost/api/photo-intelligence/ingredient-recipes',
				{
					method: 'POST',
					body: JSON.stringify({ ingredients: [nfd, `  ${nfc}  `, 'cà tím'] }),
					headers: { Authorization: 'Bearer user-token' },
				},
			),
		)

		expect(response.status).toBe(200)
		expect(global.fetch).toHaveBeenCalledWith(
			'http://hgat.test/match',
			expect.objectContaining({
				body: JSON.stringify({ ingredients: [nfc, 'cà tím'] }),
			}),
		)
		expect(await response.json()).toEqual(
			expect.objectContaining({
				data: expect.objectContaining({
					queryIngredients: [nfc, 'cà tím'],
				}),
			}),
		)
	})

	it('reports CLIP integration pending instead of returning fabricated dish matches', async () => {
		delete process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL
		const formData = new FormData()
		formData.append(
			'image',
			new File(['dish'], 'dish.jpg', { type: 'image/jpeg' }),
		)
		const response = await postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: formData,
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		expect(response.status).toBe(503)
		expect(await response.json()).toEqual(
			expect.objectContaining({ code: 'INTEGRATION_PENDING' }),
		)
	})

	it.each([
		['missing recipe title', { matches: [{ recipe_id: 'abc' }] }],
		['explicit failure', { success: false, data: { matches: [] } }],
		['explicit error', { error: 'retrieval failed', matches: [] }],
		['failure status', { status: 'error', matches: [] }],
		['failure detail', { detail: 'retrieval unavailable', matches: [] }],
	])('rejects a dish retrieval %s envelope', async (_name, upstreamPayload) => {
		if (_name === 'missing recipe title') {
			// The normalizer drops malformed entries; the route must not mistake
			// that filtered empty array for a genuine backend no-match.
			expect(normalizePhotoRecipeMatches(upstreamPayload)).toEqual([])
		}
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = 'http://clip.test/search'
		jest
			.spyOn(global, 'fetch')
			.mockResolvedValue(Response.json(upstreamPayload))
		const response = await postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: dishPhotoForm(),
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		expect(response.status).toBe(502)
		expect(await response.json()).toEqual(
			expect.objectContaining({ code: 'INVALID_UPSTREAM_RESPONSE' }),
		)
	})

	it('retains valid dish matches from a mixed upstream list', async () => {
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = 'http://clip.test/search'
		jest.spyOn(global, 'fetch').mockResolvedValue(
			Response.json({
				matches: [
					{ recipe_id: 'abc' },
					{ recipe_id: 'def', recipe_title: 'Valid dish recipe' },
				],
			}),
		)
		const response = await postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: dishPhotoForm(),
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		expect(response.status).toBe(200)
		expect((await response.json()).data.matches).toEqual([
			expect.objectContaining({
				recipeId: 'def',
				recipeTitle: 'Valid dish recipe',
			}),
		])
	})

	it('preserves a genuine empty dish match list as a successful no-match', async () => {
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = 'http://clip.test/search'
		jest
			.spyOn(global, 'fetch')
			.mockResolvedValue(Response.json({ matches: [] }))
		const response = await postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: dishPhotoForm(),
				headers: { Authorization: 'Bearer user-token' },
			}),
		)
		expect(response.status).toBe(200)
		expect((await response.json()).data.matches).toEqual([])
	})

	it('requires an authenticated caller before dish retrieval', async () => {
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = 'http://clip.test/search'
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const fetchMock = jest.spyOn(global, 'fetch')
		const response = await postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: dishPhotoForm(),
			}),
		)

		expect(response.status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('propagates a caller cancellation to the dish retrieval upstream request', async () => {
		process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = 'http://clip.test/search'
		const controller = new AbortController()
		let upstreamSignal: AbortSignal | undefined
		let reachedUpstream!: () => void
		const upstreamStarted = new Promise<void>(resolve => {
			reachedUpstream = resolve
		})
		jest.spyOn(global, 'fetch').mockImplementation((_input, init) => {
			upstreamSignal = init?.signal as AbortSignal
			reachedUpstream()
			return new Promise((_resolve, reject) => {
				upstreamSignal?.addEventListener('abort', () =>
					reject(new DOMException('Request aborted', 'AbortError')),
				)
			})
		})
		const responsePromise = postDishRetrieval(
			new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
				method: 'POST',
				body: dishPhotoForm(),
				signal: controller.signal,
			}),
		)
		await upstreamStarted
		controller.abort()
		const response = await responsePromise

		expect(upstreamSignal?.aborted).toBe(true)
		expect(response.status).toBe(502)
	})

	it.each([true, false])(
		'binds the dish service credential to its exact destination: %s',
		async internal => {
			const endpoint =
				(internal ? 'http://ai.internal' : 'https://elsewhere.invalid') +
				'/api/v1/cross-modal/search-image'
			jest.replaceProperty(process, 'env', {
				...process.env,
				AI_SERVICE_URL: 'http://ai.internal/',
				AI_SERVICE_API_KEY: 'fixture',
				CROSS_MODAL_RETRIEVAL_BACKEND_URL: endpoint,
			})
			const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
				Response.json({
					matches: [
						{
							recipe_id: 'b'.repeat(24),
							recipe_title: 'Public',
							match_score: 0.6,
						},
					],
				}),
			)
			const response = await postDishRetrieval(
				new Request('http://localhost/dish', {
					method: 'POST',
					body: dishPhotoForm(),
					headers: {
						Authorization: 'Bearer test',
						'X-AI-Service-Key': 'untrusted',
					},
				}),
			)
			expect(response.status).toBe(200)
			expect((await response.json()).data.matches[0].recipeTitle).toBe('Public')
			const options = upstream.mock.calls[0][1]
			expect(options?.redirect).toBe('error')
			const headers = new Headers(options?.headers)
			expect(headers.get('X-AI-Service-Key')).toBe(internal ? 'fixture' : null)
			expect(headers.has('Authorization')).toBe(false)
		},
	)

	it('requires an authenticated caller before photo matching', async () => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const fetchMock = jest.spyOn(global, 'fetch')
		const response = await postIngredientMatches(
			new Request(
				'http://localhost/api/photo-intelligence/ingredient-recipes',
				{
					method: 'POST',
					body: JSON.stringify({ ingredients: ['tomato'] }),
				},
			),
		)

		expect(response.status).toBe(401)
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it('rejects invalid ingredient lists instead of forwarding them', async () => {
		process.env.HGAT_RECIPE_MATCH_BACKEND_URL = 'http://hgat.test/match'
		const fetchMock = jest.spyOn(global, 'fetch')
		const response = await postIngredientMatches(
			new Request(
				'http://localhost/api/photo-intelligence/ingredient-recipes',
				{
					method: 'POST',
					body: JSON.stringify({ ingredients: ['   '] }),
					headers: { Authorization: 'Bearer user-token' },
				},
			),
		)

		expect(response.status).toBe(400)
		expect(fetchMock).not.toHaveBeenCalled()
	})
})
