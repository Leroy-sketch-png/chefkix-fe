import { aiApi } from '@/lib/axios'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'

jest.mock('@/lib/axios', () => ({
	aiApi: { post: jest.fn() },
}))

it('sends confirmed ingredient labels and constraints to the monolith graph route', async () => {
	const result = {
		status: 'recommendations' as const,
		dishName: '',
		sourceIngredient: 'lemon',
		allergenConstraints: [],
		candidates: [],
		withheldCount: 0,
		blockedCount: 0,
		graphScope: 'ingredient_level' as const,
	}
	jest.mocked(aiApi.post).mockResolvedValue({
		data: { success: true, data: result },
	})
	const controller = new AbortController()

	await expect(
		findIngredientGraphSubstitutions(
			'lemon',
			['lemon', 'butter'],
			{ allergenConstraints: ['peanuts'] },
			controller.signal,
		),
	).resolves.toEqual(result)
	expect(aiApi.post).toHaveBeenCalledWith(
		'/api/photo-intelligence/photo-substitutions',
		{
			ingredientToReplace: 'lemon',
			dishName: '',
			dishIngredients: ['lemon', 'butter'],
			allergenConstraints: ['peanuts'],
			dietaryConstraints: [],
		},
		{ signal: controller.signal },
	)
})
