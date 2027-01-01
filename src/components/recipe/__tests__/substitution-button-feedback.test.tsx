import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SubstitutionButton } from '../SubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { submitSubstitutionFeedback } from '@/services/cookingSession'
import { getSubstitutions } from '@/services/search'
import {
	getProductFoodPairEvidence,
	resolveProductGraphPairIdentities,
} from '@/features/graph-explorer/services/productGraphService'

const mockedRequireAuth = jest.fn(() => true)

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string, values?: { ingredient?: string }) =>
		values?.ingredient ? `${key}:${values.ingredient}` : key,
}))

jest.mock('@/services/ai', () => ({
	suggestSubstitutions: jest.fn(),
}))

jest.mock('@/services/cookingSession', () => ({
	submitSubstitutionFeedback: jest.fn(),
}))

jest.mock('@/services/search', () => ({
	getSubstitutions: jest.fn(),
}))

jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	getProductFoodPairEvidence: jest.fn(),
	resolveProductGraphPairIdentities: jest.fn(),
}))

jest.mock('@/hooks/useAuthActionGuard', () => ({
	useAuthActionGuard: () => ({ requireAuth: mockedRequireAuth }),
}))

const mockedSuggest = jest.mocked(suggestSubstitutions)
const mockedSubmit = jest.mocked(submitSubstitutionFeedback)
const mockedGetSubstitutions = jest.mocked(getSubstitutions)
const mockedGetPairEvidence = jest.mocked(getProductFoodPairEvidence)
const mockedResolvePairIdentities = jest.mocked(
	resolveProductGraphPairIdentities,
)
const mockUseAuth = jest.fn()

jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => mockUseAuth(),
}))

function deferred<T>() {
	let resolve!: (value: T) => void
	let reject!: (reason?: unknown) => void
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

describe('SubstitutionButton feedback evidence', () => {
	beforeEach(() => {
		jest.resetAllMocks()
		mockUseAuth.mockReturnValue({
			user: { userId: 'test-user', allergenFlags: [] },
		})
		mockedRequireAuth.mockReturnValue(true)
		mockedResolvePairIdentities.mockResolvedValue([
			{
				status: 'unresolved',
				originalFoodId: '667',
				candidateFoodId: null,
				sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
				sourceFoodJsonSha256:
					'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
			},
		])
		mockedGetPairEvidence.mockImplementation(async identity => ({
			status: identity?.status === 'unresolved' ? 'unresolved' : 'unavailable',
			originalFoodId: identity?.originalFoodId ?? null,
			candidateFoodId: identity?.candidateFoodId ?? null,
			sharedCompounds: [],
		}))
		mockedSuggest.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: '3:4',
						notes: 'Reduce other liquids.',
						confidenceScore: 0.82,
						suggestionId: 'suggestion-1',
						candidateReceipt: 'signed-receipt-1',
					},
				],
			},
		})
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [],
		})
		mockedSubmit.mockResolvedValue({
			success: true,
			message: 'recorded',
			statusCode: 200,
			data: 'event-1',
		})
	})

	it('attaches exact FooDB IDs to the live proposal and leaves unmapped candidates unresolved', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'Butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'Coconut Oil',
						ratio: '1:1',
						notes: 'Melt before mixing.',
						confidenceScore: 0.8,
					},
					{
						name: 'Vegetable Oil',
						ratio: '1:1',
						notes: 'Use a neutral oil.',
						confidenceScore: 0.7,
					},
				],
			},
		})
		mockedResolvePairIdentities.mockResolvedValueOnce([
			{
				status: 'resolved',
				originalFoodId: '667',
				candidateFoodId: '973',
				originalFoodName: 'Butter',
				candidateFoodName: 'Coconut oil',
				sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
				sourceFoodJsonSha256:
					'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
			},
			{
				status: 'unresolved',
				originalFoodId: '667',
				candidateFoodId: null,
				sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
				sourceFoodJsonSha256:
					'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
			},
		])
		mockedGetPairEvidence.mockImplementation(async identity =>
			identity?.status === 'resolved'
				? ({
						status: 'available',
						originalFoodId: '667',
						candidateFoodId: '973',
						originalName: 'Butter',
						candidateName: 'Coconut oil',
						originalCompoundCount: 18,
						candidateCompoundCount: 24,
						sharedCompounds: [
							{ id: 'compound:17', name: 'Example listed compound' },
						],
						provenance: {
							source: 'FooDB 1.0',
							releaseDate: '2020-04-07',
							license: 'CC BY-NC 4.0',
							scope: 'Top-255 profile scope; export-eligible edges only',
							interpretation:
								'Missing relations are unknown; presence is not quantity or substitution evidence.',
							manifestSha256:
								'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
							nodesSha256:
								'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
							edgesSha256:
								'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
						},
					} as never)
				: ({
						status: 'unresolved',
						originalFoodId: identity?.originalFoodId ?? null,
						candidateFoodId: identity?.candidateFoodId ?? null,
						sharedCompounds: [],
					} as never),
		)

		render(
			<SubstitutionButton ingredientName='Butter' recipeTitle='Banana Bread' />,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:Butter' }),
		)

		await waitFor(() =>
			expect(mockedResolvePairIdentities).toHaveBeenCalledWith('Butter', [
				'Coconut Oil',
				'Vegetable Oil',
			]),
		)
		for (const summary of await screen.findAllByText('compoundComparisonTitle')) {
			fireEvent.click(summary)
		}
		await waitFor(() =>
			expect(
				[...document.querySelectorAll('p')].some(
					p =>
						p.textContent?.includes('foodb:1.0:food-id:667') &&
						p.textContent.includes('foodb:1.0:food-id:973'),
				),
			).toBe(true),
		)
		expect(
			await screen.findByText('pairIdentityUnresolved'),
		).toBeInTheDocument()
		expect(screen.queryByText(/food-id:null/)).toBeNull()
	})

	it('withholds exact-pair evidence when the identity resolver is unavailable', async () => {
		mockedResolvePairIdentities.mockRejectedValueOnce(
			new Error('identity service unavailable'),
		)
		render(<SubstitutionButton ingredientName='Butter' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:Butter' }),
		)
		fireEvent.click((await screen.findAllByText('compoundComparisonTitle'))[0])

		expect(
			await screen.findByText('pairEvidenceUnavailable'),
		).toBeInTheDocument()
		expect(
			screen.queryByText(/foodb:1\.0:food-id:667.*foodb:1\.0:food-id:973/),
		).toBeNull()
	})

	it('shows exact FooDB evidence for saved alternatives without reviving withheld AI options', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'withheld',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				suggestionDisposition: 'withheld',
				substitutions: [],
			},
		})
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'saved',
			statusCode: 200,
			data: [
				{ alternative: 'Ghee', ratio: 1, context: 'Saved source note.' },
				{ alternative: 'Coconut oil', ratio: 0, context: 'Another note.' },
			],
		})
		mockedResolvePairIdentities.mockResolvedValueOnce([
			{
				status: 'resolved',
				originalFoodId: 'butter-id',
				candidateFoodId: 'ghee-id',
			},
			{
				status: 'unresolved',
				originalFoodId: 'butter-id',
				candidateFoodId: null,
			},
		])

		render(<SubstitutionButton ingredientName='butter' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)

		await screen.findByText('withheldSavedEvidenceTitle')
		expect(screen.getByText('Ghee')).toBeInTheDocument()
		expect(screen.getByText('Coconut oil')).toBeInTheDocument()
		expect(screen.getAllByTestId('compound-explanation')).toHaveLength(2)
		expect(
			screen.queryByRole('button', { name: 'substitutionWorks' }),
		).toBeNull()
		expect(
			screen.queryByRole('button', { name: 'substitutionDoesNotWork' }),
		).toBeNull()
		expect(mockedGetSubstitutions).toHaveBeenCalledWith('butter')
	})

	it('opens the auth gate instead of calling the credentialed proxy for a guest', () => {
		mockedRequireAuth.mockReturnValue(false)
		render(<SubstitutionButton ingredientName='butter' />)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)

		expect(mockedRequireAuth).toHaveBeenCalledWith('findSubstituteFor:butter')
		expect(mockedSuggest).not.toHaveBeenCalled()
		expect(screen.queryByRole('dialog')).toBeNull()
	})

	it('binds the request and accepted feedback to the active session and issued receipt', async () => {
		render(
			<SubstitutionButton
				ingredientName='butter'
				recipeTitle='Pasta'
				recipeIngredients={['butter', 'pasta', 'garlic']}
				stepContext='Warm the butter in a pan'
				sessionId='session-1'
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)

		await waitFor(() =>
			expect(mockedSuggest).toHaveBeenCalledWith(
				'butter',
				'unavailable',
				'Recipe: Pasta\nRecipe ingredients: butter, pasta, garlic\nCurrent step: Warm the butter in a pan',
				undefined,
				undefined,
				'session-1',
			),
		)
		expect(screen.queryByRole('button', { name: 'reasonDietary' })).toBeNull()
		fireEvent.click(
			await screen.findByRole('button', { name: 'substitutionWorks' }),
		)

		await waitFor(() =>
			expect(mockedSubmit).toHaveBeenCalledWith('session-1', {
				clientFeedbackId: 'sub:suggestion-1:accepted',
				originalIngredient: 'butter',
				substituteIngredient: 'olive oil',
				candidateReceipt: 'signed-receipt-1',
				accepted: true,
			}),
		)
		expect(
			screen
				.getByRole('button', { name: 'feedbackRecorded' })
				.getAttribute('disabled'),
		).not.toBeNull()
	})

	it('offers a context-free retry instead of sending context over the API limit', async () => {
		render(
			<SubstitutionButton
				ingredientName='butter'
				recipeTitle='Pasta'
				recipeIngredients={['x'.repeat(500)]}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		expect(await screen.findByText('substitutionContextTooLong')).toBeTruthy()
		expect(mockedSuggest).not.toHaveBeenCalled()

		fireEvent.click(
			screen.getByRole('button', { name: 'retryWithoutRecipeContext' }),
		)
		await waitFor(() =>
			expect(mockedSuggest).toHaveBeenCalledWith(
				'butter',
				'unavailable',
				undefined,
				undefined,
				undefined,
				undefined,
			),
		)
	})

	it('lets the user shorten an over-limit recipe context before retrying', async () => {
		render(
			<SubstitutionButton
				ingredientName='butter'
				recipeTitle='Pasta'
				recipeIngredients={['x'.repeat(500)]}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		expect(await screen.findByText('substitutionContextTooLong')).toBeTruthy()
		expect(mockedSuggest).not.toHaveBeenCalled()

		fireEvent.change(
			screen.getByRole('textbox', { name: 'substitutionContextEditorLabel' }),
			{ target: { value: 'Recipe: Pasta\nCurrent step: Melt butter gently' } },
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'retryWithEditedContext' }),
		)

		await waitFor(() =>
			expect(mockedSuggest).toHaveBeenCalledWith(
				'butter',
				'unavailable',
				'Recipe: Pasta\nCurrent step: Melt butter gently',
				undefined,
				undefined,
				undefined,
			),
		)
	})

	it('does not show results returned for an older recipe context', async () => {
		const oldRequest =
			deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
		mockedSuggest.mockReturnValueOnce(oldRequest.promise)
		const { rerender } = render(
			<SubstitutionButton
				ingredientName='butter'
				recipeTitle='Pasta'
				recipeIngredients={['butter', 'pasta']}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		rerender(
			<SubstitutionButton
				ingredientName='butter'
				recipeTitle='Pasta'
				recipeIngredients={['butter', 'pasta', 'cream']}
			/>,
		)

		await act(async () => {
			oldRequest.resolve({
				success: true,
				message: 'stale',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					substitutions: [
						{
							name: 'stale suggestion',
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
					],
				},
			})
			await oldRequest.promise
		})
		expect(screen.queryByText('stale suggestion')).toBeNull()
	})

	it('does not let an old product-suggestion response replace the reopened dialog request', async () => {
		type SuggestionResponse = Awaited<ReturnType<typeof suggestSubstitutions>>
		const oldRequest = deferred<SuggestionResponse>()
		const currentRequest = deferred<SuggestionResponse>()
		mockedSuggest
			.mockReturnValueOnce(oldRequest.promise)
			.mockReturnValueOnce(currentRequest.promise)
		render(<SubstitutionButton ingredientName='butter' />)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(2))

		await act(async () => {
			oldRequest.resolve({
				success: true,
				message: 'stale',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					substitutions: [
						{
							name: 'stale suggestion',
							ratio: '1:1',
							notes: '',
							confidenceScore: 0.5,
						},
					],
				},
			})
			await oldRequest.promise
		})

		expect(
			screen.getByRole('dialog').querySelector('.animate-spin'),
		).not.toBeNull()
		expect(screen.queryByText('stale suggestion')).toBeNull()

		await act(async () => {
			currentRequest.resolve({
				success: true,
				message: 'current',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					substitutions: [
						{
							name: 'current suggestion',
							ratio: '1:1',
							notes: '',
							confidenceScore: 0.5,
						},
					],
				},
			})
			await currentRequest.promise
		})
		expect(await screen.findByText('current suggestion')).toBeTruthy()
	})

	it('reuses only a recent safe result on reopen and offers an explicit refresh', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: null,
						notes: 'Option only.',
						confidenceScore: null,
					},
				],
			},
		})
		render(<SubstitutionButton ingredientName='butter' recipeTitle='Sauté' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('olive oil')
		expect(mockedSuggest).toHaveBeenCalledTimes(1)

		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('olive oil')
		expect(mockedSuggest).toHaveBeenCalledTimes(1)
		fireEvent.click(screen.getByRole('button', { name: 'substitutionRefresh' }))
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(2))
	})

	it('retries a failed request on reopen', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: false,
			message: 'failed',
			statusCode: 502,
		})
		render(<SubstitutionButton ingredientName='butter' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('failed')
		expect(mockedSuggest).toHaveBeenCalledTimes(1)

		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(2))
	})

	it('does not retain session receipts or allergy results across close and reopen', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: null,
						notes: '',
						confidenceScore: null,
						suggestionId: 'session-option',
						candidateReceipt: 'session-receipt',
					},
				],
			},
		})
		render(<SubstitutionButton ingredientName='butter' sessionId='session-1' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('olive oil')
		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(2))
		await screen.findByText('olive oil')
		expect(mockedSuggest).toHaveBeenCalledTimes(2)
	})

	it('does not retain allergy results across close and reopen', async () => {
		mockedSuggest
			.mockResolvedValueOnce({
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					substitutions: [
						{
							name: 'olive oil',
							ratio: null,
							notes: 'Option only.',
							confidenceScore: null,
						},
					],
				},
			})
			.mockResolvedValueOnce({
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'allergy',
					substitutions: [
						{
							name: 'allergy-only result',
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
					],
				},
			})
		render(<SubstitutionButton ingredientName='butter' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('olive oil')
		fireEvent.click(screen.getByRole('button', { name: 'reasonAllergy' }))
		await screen.findByText('allergy-only result')
		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(3))
		expect(screen.queryByText('allergy-only result')).toBeNull()
	})

	it('clears the completed result when the recipe context changes', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: null,
						notes: 'Option only.',
						confidenceScore: null,
					},
				],
			},
		})
		const { rerender } = render(
			<SubstitutionButton ingredientName='butter' recipeTitle='Sauté' />,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await screen.findByText('olive oil')
		fireEvent.click(screen.getByRole('button', { name: 'subClose' }))

		rerender(
			<SubstitutionButton ingredientName='butter' recipeTitle='Cookie dough' />,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		await waitFor(() => expect(mockedSuggest).toHaveBeenCalledTimes(2))
		expect(mockedSuggest.mock.calls[1][2]).toBe('Recipe: Cookie dough')
	})

	it('does not expose feedback controls for an unreceipted candidate', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: '3:4',
						notes: '',
						confidenceScore: 0.82,
					},
				],
			},
		})

		render(<SubstitutionButton ingredientName='butter' sessionId='session-1' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)

		await screen.findByText('olive oil')
		expect(
			screen.queryByRole('button', { name: 'substitutionWorks' }),
		).toBeNull()
		expect(mockedSubmit).not.toHaveBeenCalled()
	})

	it('hides unsupported ratio and confidence when the API returns null', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'olive oil',
						ratio: null,
						notes: 'Reduce other liquids.',
						confidenceScore: null,
					},
				],
			},
		})

		render(<SubstitutionButton ingredientName='butter' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)

		await screen.findByText('olive oil')
		expect(screen.queryByText('3:4')).toBeNull()
		expect(screen.queryByText('82%')).toBeNull()
	})

	it('excludes a blocked candidate from the positive feedback action', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'peanut oil',
						ratio: '1:1',
						notes: '',
						confidenceScore: 0.9,
						suggestionId: 'blocked-1',
						candidateReceipt: 'receipt',
						allergenSafety: { status: 'BLOCKED' },
					},
				],
			},
		})
		render(<SubstitutionButton ingredientName='butter' sessionId='session-1' />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteFor:butter' }),
		)
		const accept = await screen.findByRole('button', {
			name: 'substitutionWorks',
		})
		expect(accept).toBeDisabled()
		expect(
			screen.getByRole('button', { name: 'substitutionDoesNotWork' }),
		).not.toBeDisabled()
	})
})
