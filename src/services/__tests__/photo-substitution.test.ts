import { aiApi } from '@/lib/axios'
import { AuthRefreshError } from '@/lib/error-utils'
import {
	findIngredientGraphSubstitutions,
	findPhotoDishSubstitutions,
} from '@/services/photo-substitution'

jest.mock('@/lib/axios', () => ({
	aiApi: { post: jest.fn() },
}))

beforeEach(() => {
	jest.clearAllMocks()
})

it.each([401, 403, 503])(
	'preserves graph HTTP status %i for the retry boundary',
	async status => {
		jest.mocked(aiApi.post).mockRejectedValue({
			response: { status, data: { code: 'GRAPH_ERROR' } },
		})
		await expect(
			findIngredientGraphSubstitutions('rice', ['rice']),
		).rejects.toMatchObject({
			name: 'ApiError',
			status,
			code: 'GRAPH_ERROR',
		})
	},
)

it('preserves auth refresh failures and cancellation instead of marking them retryable', async () => {
	const authError = new AuthRefreshError('CHANGED')
	jest.mocked(aiApi.post).mockRejectedValueOnce(authError)
	await expect(
		findIngredientGraphSubstitutions('rice', ['rice']),
	).rejects.toMatchObject({
		status: 409,
		code: 'AUTH_REFRESH_FAILED',
	})
	const controller = new AbortController()
	controller.abort()
	const cancelled = new Error('cancelled')
	jest.mocked(aiApi.post).mockRejectedValueOnce(cancelled)
	await expect(
		findIngredientGraphSubstitutions('rice', ['rice'], {}, controller.signal),
	).rejects.toBe(cancelled)
})

it('keeps inferred and unresolved photo guesses out of graph inputs', async () => {
	jest
		.mocked(aiApi.post)
		.mockResolvedValue({ data: { success: true, data: {} } })
	await findPhotoDishSubstitutions(
		{
			status: 'identified',
			dishName: 'Soup',
			possibleDishes: [],
			source: 'backend',
			ingredients: [
				{ name: 'carrot', basis: 'visible', evidence_source: 'image' },
				{ name: 'cream', basis: 'inferred' },
				{ name: 'pepper', basis: 'visible', needs_review: true },
				{ name: 'butter', basis: 'visible', evidence_source: 'context' },
			],
			uncertainIngredients: [{ name: 'milk', basis: 'inferred' }],
		},
		{
			ingredientToReplace: 'carrot',
			allergenConstraints: [],
			dietaryConstraints: [],
			needsClarification: false,
		},
	)
	expect(aiApi.post).toHaveBeenCalledWith(
		expect.any(String),
		expect.objectContaining({
			dishIngredients: ['carrot'],
		}),
		expect.any(Object),
	)
})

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

it('maps a photo analysis and parsed intent into the same graph request', async () => {
	const result = {
		status: 'ingredient_not_in_dish' as const,
		dishName: 'Lemon cake',
		sourceIngredient: 'butter',
		allergenConstraints: ['peanuts'],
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
		findPhotoDishSubstitutions(
			{
				status: 'identified',
				dishName: 'Lemon cake',
				possibleDishes: [],
				ingredients: [
					{ name: 'lemon', basis: 'visible' },
					{ name: 'flour', basis: 'visible' },
				],
				source: 'backend',
			},
			{
				ingredientToReplace: 'butter',
				allergenConstraints: ['peanuts'],
				dietaryConstraints: ['vegan'],
				needsClarification: false,
			},
			controller.signal,
		),
	).resolves.toEqual(result)
	expect(aiApi.post).toHaveBeenCalledWith(
		'/api/photo-intelligence/photo-substitutions',
		{
			ingredientToReplace: 'butter',
			dishName: 'Lemon cake',
			dishIngredients: ['lemon', 'flour'],
			allergenConstraints: ['peanuts'],
			dietaryConstraints: ['vegan'],
		},
		{ signal: controller.signal },
	)
})

it('rejects a photo substitution intent without a selected source ingredient', async () => {
	await expect(
		findPhotoDishSubstitutions(
			{
				status: 'identified',
				dishName: 'Lemon cake',
				possibleDishes: [],
				ingredients: [{ name: 'lemon', basis: 'visible' }],
				source: 'backend',
			},
			{
				ingredientToReplace: null,
				allergenConstraints: [],
				dietaryConstraints: [],
				needsClarification: true,
			},
		),
	).rejects.toThrow('Name one ingredient to replace.')
	expect(aiApi.post).not.toHaveBeenCalled()
})

it('rejects an empty confirmed scan list before contacting the graph API', async () => {
	await expect(findIngredientGraphSubstitutions('lemon', [])).rejects.toThrow(
		'Choose an ingredient from the confirmed scan list.',
	)
	expect(aiApi.post).not.toHaveBeenCalled()
})

it('rejects a blank source before contacting the graph API', async () => {
	await expect(
		findIngredientGraphSubstitutions('   ', ['lemon']),
	).rejects.toThrow('Choose an ingredient from the confirmed scan list.')
	expect(aiApi.post).not.toHaveBeenCalled()
})

it('preserves a backend-declared graph error instead of relabeling it as a network error', async () => {
	jest.mocked(aiApi.post).mockResolvedValue({
		data: {
			success: false,
			message: 'Crosswalk review is required.',
			data: null,
		},
	})

	await expect(
		findIngredientGraphSubstitutions('butter', ['butter']),
	).rejects.toThrow('Crosswalk review is required.')
})

it('uses the fallback message when a backend refusal has no message', async () => {
	jest.mocked(aiApi.post).mockResolvedValue({
		data: { success: false, message: '', data: null },
	} as never)

	await expect(
		findIngredientGraphSubstitutions('butter', ['butter']),
	).rejects.toThrow('Knowledge graph lookup failed.')
})

it('rejects a successful envelope that has no substitution payload', async () => {
	jest.mocked(aiApi.post).mockResolvedValue({
		data: { success: true, message: '', data: null },
	} as never)

	await expect(
		findIngredientGraphSubstitutions('butter', ['butter']),
	).rejects.toThrow('Knowledge graph lookup failed.')
})

it('converts an upstream HTTP error into its user-facing backend message', async () => {
	jest.mocked(aiApi.post).mockRejectedValue({
		response: {
			status: 503,
			data: { message: 'Graph provider is unavailable.' },
		},
	})

	await expect(
		findIngredientGraphSubstitutions('butter', ['butter']),
	).rejects.toThrow('Graph provider is unavailable.')
})
