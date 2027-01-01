import { aiApi } from '@/lib/axios'
import { API_ENDPOINTS } from '@/constants/api'
import { discoverCookSwap } from '../cook-discovery'

jest.mock('@/lib/axios', () => ({
	aiApi: { post: jest.fn() },
}))

const post = aiApi.post as jest.Mock

describe('discoverCookSwap', () => {
	beforeEach(() => {
		post.mockReset()
	})

	it('sends the recipe-grounded candidate slate without accepting client allergy flags', async () => {
		post.mockResolvedValueOnce({
			data: {
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'egg',
					reason: 'unavailable',
					substitutions: [
						{
							candidateId: 'cand-applesauce',
							name: 'applesauce',
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
					],
					discoveryMode: 'recipe_grounded',
					discoveryDisposition: 'ranked',
					discoveryAvailability: 'not_verified',
				},
			},
		})

		const result = await discoverCookSwap({
			ingredient: 'egg',
			reason: 'unavailable',
			recipeContext: 'Banana bread',
			currentStep: 'Whisk the wet ingredients.',
			candidateSlate: [
				{ candidateId: 'cand-applesauce', name: 'applesauce' },
				{ candidateId: 'cand-flax', name: 'ground flaxseed' },
			],
			pantryContext: 'The cook mentioned applesauce.',
			recipeTitle: 'Banana bread',
		})

		expect(post).toHaveBeenCalledWith(
			API_ENDPOINTS.AI.SUGGEST_SUBSTITUTIONS,
			expect.objectContaining({
				ingredient: 'egg',
				reason: 'unavailable',
				discovery_mode: 'recipe_grounded',
				candidate_slate: [
					{ candidateId: 'cand-applesauce', name: 'applesauce' },
					{ candidateId: 'cand-flax', name: 'ground flaxseed' },
				],
			}),
			{ headers: { 'X-ChefKix-Cook-Graph-Fallback': 'v1' }, timeout: 12000 },
		)
		const payload = post.mock.calls[0][1] as Record<string, unknown>
		expect(payload).not.toHaveProperty('allergen_flags')
		expect(payload).not.toHaveProperty('allergenFlags')
		expect(result.data?.substitutions[0].candidateId).toBe('cand-applesauce')
	})

	it('returns a bounded failure envelope without exposing a provider error', async () => {
		post.mockRejectedValueOnce({
			response: {
				status: 503,
				data: {
					success: false,
					statusCode: 503,
					message: 'AI proxy request failed',
				},
			},
		})

		const result = await discoverCookSwap({
			ingredient: 'milk',
			reason: 'unavailable',
			recipeContext: 'Pancakes',
			currentStep: 'Stir the batter.',
			candidateSlate: [{ candidateId: 'cand-oat', name: 'oat milk' }],
		})

		expect(result).toEqual({
			success: false,
			statusCode: 503,
			message: 'AI proxy request failed',
		})
		expect(result.message).not.toMatch(/openrouter|trace|stack|provider/i)
	})
})
