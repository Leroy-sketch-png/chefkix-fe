/** @jest-environment node */

import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { NextRequest } from 'next/server'
import { POST as graphPost } from '@/app/api/photo-intelligence/photo-substitutions/route'
import { POST as recipePost } from '@/app/api/photo-intelligence/ingredient-recipes/route'
import { aiApi } from '@/lib/axios'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'

jest.mock('@/lib/axios', () => ({ aiApi: { post: jest.fn() } }))
jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest
		.fn()
		.mockResolvedValue({ authenticated: true }),
}))

const originalBackend = process.env.BACKEND_URL
const originalMatcher = process.env.HGAT_RECIPE_MATCH_BACKEND_URL
let server: Server
let calls: Array<{ path: string; body: unknown }>
let interrupt: boolean

beforeAll(async () => {
	server = createServer((request, response) => {
		let body = ''
		request.setEncoding('utf8')
		request.on('data', chunk => {
			body += chunk
		})
		request.on('end', () => {
			calls.push({ path: request.url || '', body: JSON.parse(body) })
			if (interrupt) {
				interrupt = false
				request.socket.destroy()
				return
			}
			response.setHeader('Content-Type', 'application/json')
			response.end(
				JSON.stringify(
					request.url === '/match'
						? {
								matches: [{ recipeId: 'local-rice', recipeTitle: 'Rice bowl' }],
							}
						: {
								success: true,
								data: {
									status: 'no_graph_edges',
									dishName: '',
									sourceIngredient: 'rice',
									allergenConstraints: ['soy'],
									candidates: [],
									withheldCount: 0,
									blockedCount: 0,
									graphScope: 'ingredient_level',
								},
							},
				),
			)
		})
	})
	server.listen(0, '127.0.0.1')
	await once(server, 'listening')
	const address = server.address()
	if (!address || typeof address === 'string')
		throw new Error('No loopback port')
	const origin = `http://127.0.0.1:${address.port}`
	process.env.BACKEND_URL = origin
	process.env.HGAT_RECIPE_MATCH_BACKEND_URL = `${origin}/match`
	jest.mocked(aiApi.post).mockImplementation(async (url, body) => {
		const request = new NextRequest(`http://localhost${url}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		})
		const response = await (url ===
		'/api/photo-intelligence/photo-substitutions'
			? graphPost(request)
			: recipePost(request))
		const data = await response.json()
		if (!response.ok)
			throw { isAxiosError: true, response: { status: response.status, data } }
		return { data } as never
	})
})

beforeEach(() => {
	calls = []
	interrupt = true
})

afterAll(async () => {
	if (originalBackend === undefined) delete process.env.BACKEND_URL
	else process.env.BACKEND_URL = originalBackend
	if (originalMatcher === undefined)
		delete process.env.HGAT_RECIPE_MATCH_BACKEND_URL
	else process.env.HGAT_RECIPE_MATCH_BACKEND_URL = originalMatcher
	await new Promise<void>((resolve, reject) => {
		server.close(error => (error ? reject(error) : resolve()))
		server.closeAllConnections()
	})
})

it('recovers graph lookup after a real loopback socket interruption only on explicit retry', async () => {
	const lookup = () =>
		findIngredientGraphSubstitutions('rice', ['rice'], {
			allergenConstraints: ['soy'],
		})
	await expect(lookup()).rejects.toMatchObject({ status: 503 })
	expect(calls).toHaveLength(1)
	await expect(lookup()).resolves.toMatchObject({
		status: 'no_graph_edges',
		sourceIngredient: 'rice',
	})
	expect(calls).toHaveLength(2)
	expect(calls[1]).toEqual(calls[0])
	expect(calls[0].body).toMatchObject({
		ingredientToReplace: 'rice',
		dishIngredients: ['rice'],
		allergenConstraints: ['soy'],
	})
})

it('recovers recipe matching after a real loopback interruption without substituting stored results', async () => {
	await expect(findRecipesFromIngredients(['rice'])).rejects.toMatchObject({
		status: 502,
	})
	expect(calls).toHaveLength(1)
	await expect(findRecipesFromIngredients(['rice'])).resolves.toMatchObject({
		source: 'backend',
		matches: [{ recipeId: 'local-rice', recipeTitle: 'Rice bowl' }],
	})
	expect(calls).toHaveLength(2)
	expect(calls[1]).toEqual(calls[0])
})
