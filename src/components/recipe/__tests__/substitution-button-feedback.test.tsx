import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SubstitutionButton } from '../SubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { submitSubstitutionFeedback } from '@/services/cookingSession'

const mockedRequireAuth = jest.fn(() => true)

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: { ingredient?: string }) =>
		values?.ingredient ? `${key}:${values.ingredient}` : key,
}))

jest.mock('@/services/ai', () => ({
	suggestSubstitutions: jest.fn(),
}))

jest.mock('@/services/cookingSession', () => ({
	submitSubstitutionFeedback: jest.fn(),
}))

jest.mock('@/hooks/useAuthActionGuard', () => ({
	useAuthActionGuard: () => ({ requireAuth: mockedRequireAuth }),
}))

const mockedSuggest = jest.mocked(suggestSubstitutions)
const mockedSubmit = jest.mocked(submitSubstitutionFeedback)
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
		mockedSubmit.mockResolvedValue({
			success: true,
			message: 'recorded',
			statusCode: 200,
			data: 'event-1',
		})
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
				'Recipe: Pasta',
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
