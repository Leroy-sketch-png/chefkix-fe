/** @jest-environment node */

import { NextRequest } from 'next/server'
import { GET, POST } from '../route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'

jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest.fn(),
}))
jest.mock('@/lib/ai-rate-limit-subject', () => ({
	AI_RATE_LIMIT_SUBJECT_HEADER: 'X-ChefKix-Rate-Limit-Subject',
	createAiRateLimitSubject: jest.fn(() => 'subject-123'),
	isAiRateLimitSubjectSecretConfigured: jest.fn(() => true),
}))

const context = (aiPath: string[]) => ({ params: Promise.resolve({ aiPath }) })
const request = (
	path: string,
	method = 'GET',
	body?: string,
	extraHeaders: Record<string, string> = {},
) =>
	new NextRequest(`http://localhost/api/v1/${path}`, {
		method,
		headers: {
			Authorization: 'Bearer user-token',
			'Content-Type': 'application/json',
			...extraHeaders,
		},
		body,
	})

describe('compound AI proxy routes', () => {
	const originalEnvironment = { ...process.env }

	beforeEach(() => {
		jest.clearAllMocks()
		delete process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED
		delete process.env.IRON_CHEF_RESEARCH_API_KEY
		process.env.AI_SERVICE_API_KEY = 'server-secret'
		process.env.AI_SERVICE_URL = 'http://ai.internal:8000'
		process.env.BACKEND_URL = 'http://backend.internal:8080'
		jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
			authenticated: true,
			userId: 'user-123',
		})
	})

	afterEach(() => jest.restoreAllMocks())
	afterAll(() => {
		process.env = originalEnvironment
	})

	const cookRequest = (token: string) =>
		request(
			'suggest_substitutions',
			'POST',
			JSON.stringify({
				ingredient: 'milk powder',
				reason: 'unavailable',
				confirmed_available: ['sodium caseinate'],
				allergen_flags: ['soy'],
			}),
			{
				Authorization: `Bearer ${token}`,
				'X-ChefKix-Allergen-Flags': '["tree_nuts"]',
			},
		)

	function useActualAuthBoundary() {
		const actual = jest.requireActual<typeof import('@/lib/ai-proxy-auth')>(
			'@/lib/ai-proxy-auth',
		)
		jest
			.mocked(authenticateAiProxyCaller)
			.mockImplementation(actual.authenticateAiProxyCaller)
	}

	it('binds the Cook Now request to the authenticated account profile, not stale browser flags', async () => {
		useActualAuthBoundary()
		const sent: { flags: string[]; header: string | null }[] = []
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockImplementation(async (url, init) => {
				const headers = new Headers(init?.headers)
				if (String(url).endsWith('/auth/me')) {
					const account = headers.get('authorization')
					if (account === 'Bearer first-account') {
						return Response.json({
							data: { userId: 'first', allergenFlags: ['milk'] },
						})
					}
					if (account === 'Bearer second-account') {
						return Response.json({
							data: { userId: 'second', allergenFlags: [] },
						})
					}
					throw new Error('unexpected account')
				}
				sent.push({
					flags: JSON.parse(String(init?.body)).allergen_flags,
					header: headers.get('x-chefkix-allergen-flags'),
				})
				return Response.json({ success: true })
			})
		for (const account of ['first-account', 'second-account']) {
			expect(
				(await POST(cookRequest(account), context(['suggest_substitutions'])))
					.status,
			).toBe(200)
		}
		expect(sent).toEqual([
			{ flags: ['milk'], header: null },
			{ flags: [], header: null },
		])
		expect(upstream).toHaveBeenCalledTimes(4)
	})

	it.each([
		[200, { data: { userId: 'first' } }],
		[200, { data: { userId: 'first', allergenFlags: ['milk', null] } }],
		[503, {}],
	])(
		'does not send an AI request without a valid saved profile (%s)',
		async (status, profile) => {
			useActualAuthBoundary()
			const upstream = jest
				.spyOn(global, 'fetch')
				.mockResolvedValue(Response.json(profile, { status }))
			expect(
				(
					await POST(
						cookRequest('first-account'),
						context(['suggest_substitutions']),
					)
				).status,
			).toBe(503)
			expect(upstream).toHaveBeenCalledTimes(1)
		},
	)

	it('does not send AI work while the authenticated profile lookup is still pending', async () => {
		useActualAuthBoundary()
		let resolveProfile!: (response: Response) => void
		let started!: () => void
		const profileStarted = new Promise<void>(resolve => {
			started = resolve
		})
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockImplementationOnce(() => {
				started()
				return new Promise(resolve => {
					resolveProfile = resolve
				})
			})
			.mockResolvedValueOnce(Response.json({ success: true }))
		const pending = POST(
			cookRequest('first-account'),
			context(['suggest_substitutions']),
		)
		await profileStarted
		expect(upstream).toHaveBeenCalledTimes(1)
		resolveProfile(
			Response.json({ data: { userId: 'first', allergenFlags: [] } }),
		)
		expect((await pending).status).toBe(200)
		expect(upstream).toHaveBeenCalledTimes(2)
	})

	it('rejects other GET paths before authentication', async () => {
		const response = await GET(
			request('copilot/query'),
			context(['copilot', 'query']),
		)
		expect(response.status).toBe(404)
		expect(authenticateAiProxyCaller).not.toHaveBeenCalled()
	})

	it('rejects a profile path that escapes its single ingredient segment', async () => {
		const response = await GET(
			request('compound/profile/butter'),
			context(['compound', 'profile', '../admin']),
		)
		expect(response.status).toBe(404)
		expect(authenticateAiProxyCaller).not.toHaveBeenCalled()
	})

	it('requires caller authentication before proxying compound profiles', async () => {
		jest.mocked(authenticateAiProxyCaller).mockResolvedValueOnce({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const upstream = jest.spyOn(global, 'fetch')
		const response = await GET(
			request('compound/profile/butter'),
			context(['compound', 'profile', 'butter']),
		)
		expect(response.status).toBe(401)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('proxies authenticated compound profiles without leaking the service key', async () => {
		const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
			new Response('{"is_grounded":true,"compounds":[]}', {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}),
		)
		const response = await GET(
			request('compound/profile/coconut%20oil'),
			context(['compound', 'profile', 'coconut oil']),
		)
		expect(response.status).toBe(200)
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/compound/profile/coconut%20oil',
			expect.objectContaining({
				method: 'GET',
				headers: expect.objectContaining({
					'X-AI-Service-Key': 'server-secret',
					'X-ChefKix-Rate-Limit-Subject': 'subject-123',
				}),
			}),
		)
		expect(response.headers.get('X-AI-Service-Key')).toBeNull()
	})

	it('proxies authenticated pair analysis with its request body', async () => {
		const upstream = jest
			.spyOn(global, 'fetch')
			.mockResolvedValue(
				new Response('{"is_compound_grounded":false}', { status: 200 }),
			)
		const body = JSON.stringify({
			original: 'butter',
			substitute: 'coconut oil',
		})
		const response = await POST(
			request('compound/analyze-pair', 'POST', body),
			context(['compound', 'analyze-pair']),
		)
		expect(response.status).toBe(200)
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/compound/analyze-pair',
			expect.objectContaining({ method: 'POST', body }),
		)
	})

	it('keeps the research substitution route disabled without server opt-in', async () => {
		process.env.IRON_CHEF_RESEARCH_API_KEY = 'research-secret'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(503)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('requires the purpose key before proxying an opted-in research request', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(503)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('requires an authenticated caller for the research substitution route', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		jest.mocked(authenticateAiProxyCaller).mockResolvedValueOnce({
			authenticated: false,
			status: 401,
			message: 'Authentication required for AI features.',
		})
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(401)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('forwards only the source ingredient with a server-held research credential', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch').mockResolvedValue(
			new Response(
				JSON.stringify({
					success: true,
					statusCode: 200,
					message: null,
					data: {
						contractVersion: 'graph-preflight-v2',
						sourceIdentityStatus: 'ambiguous',
						sourceIngredientId: null,
						graphStatus: 'not_evaluated',
						disposition: 'abstain',
						abstentionReason: 'source_identity_ambiguous',
					},
				}),
				{
					status: 200,
					headers: { 'content-type': 'application/json' },
				},
			),
		)
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'butter' }),
				{ 'X-ChefKix-Allergen-Flags': 'peanut' },
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(200)
		const responseBody = await response.text()
		expect(JSON.parse(responseBody)).toMatchObject({
			success: true,
			data: { contractVersion: 'graph-preflight-v2' },
		})
		expect(upstream).toHaveBeenCalledWith(
			'http://ai.internal:8000/api/v1/suggest_substitutions',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ ingredient: 'butter', reason: 'unavailable' }),
				headers: expect.objectContaining({
					'X-AI-Service-Key': 'server-secret',
					'X-Iron-Chef-Research-Key':
						'research-secret-that-is-more-than-thirty-two-characters',
					'X-ChefKix-Rate-Limit-Subject': 'subject-123',
				}),
			}),
		)
		expect(upstream.mock.calls[0][1]?.headers).not.toHaveProperty(
			'X-ChefKix-Allergen-Flags',
		)
		expect(response.headers.get('X-Iron-Chef-Research-Key')).toBeNull()
		expect(responseBody).not.toContain(
			'research-secret-that-is-more-than-thirty-two-characters',
		)
	})

	it('rejects research payloads that contain recipe, session, or profile context', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({
					ingredient: 'butter',
					recipeContext: 'private recipe',
					dietaryTags: ['vegan'],
					sessionId: 'session-1',
				}),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(400)
		expect(upstream).not.toHaveBeenCalled()
	})

	it('rejects an overlong research ingredient before calling the AI service', async () => {
		process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED = 'true'
		process.env.IRON_CHEF_RESEARCH_API_KEY =
			'research-secret-that-is-more-than-thirty-two-characters'
		const upstream = jest.spyOn(global, 'fetch')
		const response = await POST(
			request(
				'research/suggest_substitutions',
				'POST',
				JSON.stringify({ ingredient: 'x'.repeat(201) }),
			),
			context(['research', 'suggest_substitutions']),
		)

		expect(response.status).toBe(400)
		expect(upstream).not.toHaveBeenCalled()
	})
})
