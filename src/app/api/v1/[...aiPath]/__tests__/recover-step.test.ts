/** @jest-environment node */
import { NextRequest } from 'next/server'
import { POST } from '../route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'

jest.mock('@/lib/ai-proxy-auth', () => ({
	...jest.requireActual('@/lib/ai-proxy-auth'),
	authenticateAiProxyCaller: jest.fn(),
}))
jest.mock('@/lib/ai-rate-limit-subject', () => ({
	AI_RATE_LIMIT_SUBJECT_HEADER: 'X-ChefKix-Rate-Limit-Subject',
	createAiRateLimitSubject: () => 'opaque-test-subject',
	isAiRateLimitSubjectSecretConfigured: () => true,
}))

const context = {
	params: Promise.resolve({ aiPath: ['pantry', 'recover-step'] }),
}
const body = {
	recipe_id: 'recipe-1',
	session_id: 'session-1',
	current_step_index: 0,
	steps: [
		{ step_index: 0, instruction: 'Cook.' },
		{ step_index: 1, instruction: 'Serve.' },
	],
	ingredients: ['tomato'],
	confirmed_available: ['water'],
	allergen_flags: [],
	dietary_restrictions: [],
	mistake: 'Too thick',
}
const request = (payload: unknown = body) =>
	new NextRequest('http://localhost/api/v1/pantry/recover-step', {
		method: 'POST',
		headers: {
			Authorization: 'Bearer test-token',
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(payload),
	})
const env = { ...process.env }
beforeEach(() => {
	process.env.AI_SERVICE_API_KEY = 'test-server-key'
	process.env.AI_SERVICE_URL = 'http://ai.internal'
	process.env.BACKEND_URL = 'http://backend.internal'
	jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
		authenticated: true,
		userId: 'owner-1',
		allergenFlags: ['milk'],
	})
})
afterEach(() => {
	jest.restoreAllMocks()
	process.env = { ...env }
})

it('forwards the agreed route with server-owned restrictions, not browser claims', async () => {
	const fetch = jest
		.spyOn(global, 'fetch')
		.mockImplementation(async (url, init) => {
			if (
				String(url) === 'http://backend.internal/api/v1/auth/settings/cooking'
			) {
				expect(new Headers(init?.headers).get('Authorization')).toBe(
					'Bearer test-token',
				)
				return Response.json({
					success: true,
					data: { allergies: ['peanuts'], dietaryRestrictions: ['vegan'] },
				})
			}
			expect(String(url)).toBe('http://ai.internal/api/v1/pantry/recover-step')
			expect(JSON.parse(String(init?.body))).toEqual({
				...body,
				allergen_flags: ['milk', 'peanuts'],
				dietary_restrictions: ['vegan'],
			})
			return Response.json({
				success: true,
				data: { status: 'abstain', reason: 'unsafe' },
			})
		})
	const response = await POST(request(), context)
	expect(response.status).toBe(200)
	expect(fetch).toHaveBeenCalledTimes(2)
})

it('preserves intent-only mode through the authenticated recovery proxy', async () => {
	const fetch = jest
		.spyOn(global, 'fetch')
		.mockImplementation(async (url, init) => {
			if (
				String(url) === 'http://backend.internal/api/v1/auth/settings/cooking'
			)
				return Response.json({
					success: true,
					data: { allergies: [], dietaryRestrictions: [] },
				})
			expect(String(url)).toBe('http://ai.internal/api/v1/pantry/recover-step')
			expect(JSON.parse(String(init?.body))).toEqual({
				...body,
				intent_only: true,
				allergen_flags: ['milk'],
			})
			return Response.json({
				success: true,
				data: { status: 'abstain', reason: 'insufficient_context' },
			})
		})
	const response = await POST(request({ ...body, intent_only: true }), context)
	expect(response.status).toBe(200)
	expect(fetch).toHaveBeenCalledTimes(2)
})

it('does not call AI when saved restrictions cannot be verified or caller is denied', async () => {
	const fetch = jest
		.spyOn(global, 'fetch')
		.mockResolvedValue(Response.json({ success: false }, { status: 503 }))
	expect((await POST(request(), context)).status).toBe(503)
	expect(fetch).toHaveBeenCalledTimes(1)
	jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
		authenticated: false,
		status: 401,
		message: 'Sign in',
	})
	expect((await POST(request(), context)).status).toBe(401)
	expect(fetch).toHaveBeenCalledTimes(1)
})

it('withholds a profile exceeding the AI dietary limit rather than truncating it', async () => {
	const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
		Response.json({
			success: true,
			data: { allergies: [], dietaryRestrictions: Array(21).fill('vegan') },
		}),
	)
	expect((await POST(request(), context)).status).toBe(503)
	expect(fetch).toHaveBeenCalledTimes(1)
})

it('preserves stricter current-session flags alongside both saved reads and accepted swaps', async () => {
	const submission = {
		...body,
		allergen_flags: ['eggs', 'MILK'],
		applied_swaps: ['cream -> oat cream'],
		steps: [
			{ step_index: 0, instruction: 'Mix.' },
			{
				step_index: 1,
				instruction:
					'Add oat cream.\nExisting cook choice: use oat cream instead of cream.',
			},
		],
	}
	const fetch = jest
		.spyOn(global, 'fetch')
		.mockImplementation(async (url, init) => {
			if (
				String(url) === 'http://backend.internal/api/v1/auth/settings/cooking'
			)
				return Response.json({
					success: true,
					data: { allergies: ['peanuts'], dietaryRestrictions: ['vegan'] },
				})
			expect(String(url)).toBe('http://ai.internal/api/v1/pantry/recover-step')
			expect(JSON.parse(String(init?.body))).toEqual({
				...submission,
				allergen_flags: ['milk', 'peanuts', 'eggs'],
				dietary_restrictions: ['vegan'],
			})
			return Response.json({
				success: true,
				data: { status: 'abstain', reason: 'unsafe' },
			})
		})
	expect((await POST(request(submission), context)).status).toBe(200)
	expect(fetch).toHaveBeenCalledTimes(2)
})

it('rejects malformed or oversized restriction unions without calling AI', async () => {
	const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
		Response.json({
			success: true,
			data: {
				allergies: Array.from({ length: 99 }, (_, i) => `saved-${i}`),
				dietaryRestrictions: [],
			},
		}),
	)
	expect(
		(await POST(request({ ...body, allergen_flags: [''] }), context)).status,
	).toBe(400)
	expect(fetch).not.toHaveBeenCalled()
	expect(
		(await POST(request({ ...body, allergen_flags: ['eggs'] }), context))
			.status,
	).toBe(503)
	expect(fetch).toHaveBeenCalledTimes(1)
})
