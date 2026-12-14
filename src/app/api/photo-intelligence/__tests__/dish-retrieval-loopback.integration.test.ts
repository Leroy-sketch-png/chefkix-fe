/** @jest-environment node */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { POST as postDishRetrieval } from '@/app/api/photo-intelligence/dish-retrieval/route'
import { authenticateAiProxyCaller } from '@/lib/ai-proxy-auth'

jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest.fn(),
}))

const env = process.env
const isConfigured = [
	env.CHEFKIX_CLIP_LOOPBACK,
	env.CHEFKIX_CLIP_QUERY,
	env.CHEFKIX_CLIP_EXPECTED,
].some(Boolean)
const loopbackTest = isConfigured ? it : it.skip

describe('opt-in real dish retrieval loopback integration', () => {
	const original = {
		aiServiceUrl: process.env.AI_SERVICE_URL,
		aiServiceKey: process.env.AI_SERVICE_API_KEY,
		retrievalUrl: process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL,
	}

	afterAll(() => {
		if (original.aiServiceUrl === undefined) delete process.env.AI_SERVICE_URL
		else process.env.AI_SERVICE_URL = original.aiServiceUrl
		if (original.aiServiceKey === undefined)
			delete process.env.AI_SERVICE_API_KEY
		else process.env.AI_SERVICE_API_KEY = original.aiServiceKey
		if (original.retrievalUrl === undefined)
			delete process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL
		else process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL = original.retrievalUrl
	})

	loopbackTest(
		'posts a local JPEG through the actual FE route and returns the expected first recipe',
		async () => {
			const baseValue = process.env.CHEFKIX_CLIP_LOOPBACK
			const queryPath = process.env.CHEFKIX_CLIP_QUERY
			const expectedTitle = process.env.CHEFKIX_CLIP_EXPECTED?.trim()
			expect(baseValue).toBeTruthy()
			expect(queryPath && path.isAbsolute(queryPath)).toBe(true)
			expect(expectedTitle).toBeTruthy()
			if (!baseValue || !queryPath || !expectedTitle)
				throw new Error(
					'All CHEFKIX_CLIP_* integration variables are required.',
				)

			let base: URL
			try {
				base = new URL(baseValue)
			} catch {
				throw new Error('CHEFKIX_CLIP_LOOPBACK must be an absolute URL.')
			}
			if (
				base.protocol !== 'http:' ||
				base.hostname !== '127.0.0.1' ||
				!base.port ||
				base.pathname !== '/' ||
				base.search ||
				base.hash ||
				base.username ||
				base.password
			) {
				throw new Error(
					'Only http://127.0.0.1:<port> is permitted for this opt-in test.',
				)
			}

			const imageBytes = await readFile(queryPath)
			expect(imageBytes.subarray(0, 3).toString('hex')).toBe('ffd8ff')
			jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
				authenticated: true,
				userId: 'local-loopback-test',
			})

			process.env.AI_SERVICE_URL = base.origin
			process.env.AI_SERVICE_API_KEY = 'local-test-only'
			process.env.CROSS_MODAL_RETRIEVAL_BACKEND_URL =
				base.origin + '/api/v1/cross-modal/search-image'
			const form = new FormData()
			form.append(
				'image',
				new File([new Uint8Array(imageBytes)], 'upload.jpg', {
					type: 'image/jpeg',
				}),
			)
			const response = await postDishRetrieval(
				new Request('http://localhost/api/photo-intelligence/dish-retrieval', {
					method: 'POST',
					body: form,
				}),
			)

			expect(response.status).toBe(200)
			const payload = (await response.json()) as {
				success?: boolean
				data?: { matches?: Array<{ recipeId?: string; recipeTitle?: string }> }
			}
			expect(payload.success).toBe(true)
			expect(payload.data?.matches?.[0]?.recipeId).toBeTruthy()
			if (process.env.CHEFKIX_CLIP_EXPECTED_ID) {
				expect(payload.data?.matches?.[0]?.recipeId).toBe(
					process.env.CHEFKIX_CLIP_EXPECTED_ID,
				)
			}
			expect(payload.data?.matches?.[0]?.recipeTitle).toBe(expectedTitle)
		},
		60_000,
	)
})
