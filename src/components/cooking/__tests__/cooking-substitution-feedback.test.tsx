import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { getSubstitutions } from '@/services/search'

jest.mock('next-intl', () => ({
	useTranslations:
		() =>
		(
			key: string,
			values?: { ingredient?: string; count?: number; recipe?: string },
		) => {
			if (values?.ingredient) return `${key}:${values.ingredient}`
			return key
		},
}))

jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({ user: { allergenFlags: [] } }),
}))

jest.mock('@/services/ai', () => ({
	suggestSubstitutions: jest.fn(),
}))

jest.mock('@/services/search', () => ({
	getSubstitutions: jest.fn(),
}))

const mockedSuggest = jest.mocked(suggestSubstitutions)
const mockedGetSubstitutions = jest.mocked(getSubstitutions)

function deferred<T>() {
	let resolve!: (value: T) => void
	let reject!: (reason?: unknown) => void
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise
		reject = rejectPromise
	})
	return { promise, resolve, reject }
}

describe('CookingSubstitutionButton engineering contract', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'olive oil',
					context: 'in saute and roasting',
					ratio: 0.75,
					culinaryUses: ['SAUTEING', 'ROASTING'],
				},
				{
					alternative: 'coconut oil',
					context: 'in baking',
					ratio: 1,
					culinaryUses: ['BAKING'],
				},
				{
					alternative: 'ghee',
					context: 'general, lactose-free alternative',
					ratio: 1,
					culinaryUses: null,
				},
			],
		})
		mockedSuggest.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'coconut oil',
						ratio: '1:1',
						notes: 'Works well for sauteing',
						confidenceScore: 0.88,
						suggestionId: 'sug-456',
						candidateReceipt: 'receipt-sig-789',
					},
				],
			},
		})
	})

	it('shows only exact saved-use tags and records a match as the cook choice, not AI feedback', async () => {
		const onChoice = jest.fn().mockResolvedValue(true)
		const onUserChoice = jest.fn().mockReturnValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Test recipe'
				onChoice={onChoice}
				onUserChoice={onUserChoice}
			/>,
		)

		const savedTrigger = screen.getByRole('button', {
			name: 'browseSavedUsesForIngredient:butter',
		})
		fireEvent.click(savedTrigger)
		expect(await screen.findByText('chooseCulinaryUsePrompt')).toBeTruthy()
		expect(screen.queryByText('coconut oil')).toBeNull()
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'BAKING' },
		})
		expect(await screen.findByText('coconut oil')).toBeTruthy()
		expect(screen.queryByText('olive oil')).toBeNull()
		expect(mockedGetSubstitutions).toHaveBeenCalledWith('butter')
		expect(mockedSuggest).not.toHaveBeenCalled()

		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'SAUTEING' },
		})
		expect(await screen.findByText('olive oil')).toBeTruthy()
		expect(screen.queryByText('coconut oil')).toBeNull()

		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		expect(await screen.findByText('noSavedUseMatch')).toBeTruthy()
		expect(screen.getByText('savedUseUnclassifiedCount')).toBeTruthy()
		expect(screen.getByText('savedUseOtherContextUnknownCount')).toBeTruthy()
		expect(screen.queryByText('ghee')).toBeNull()
	})

	it('records a tagged saved alternative only as the cook-owned step choice', async () => {
		const onChoice = jest.fn().mockResolvedValue(true)
		const onUserChoice = jest.fn().mockReturnValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Test recipe'
				stepNumber={2}
				onChoice={onChoice}
				onUserChoice={onUserChoice}
			/>,
		)
		const savedTrigger = screen.getByRole('button', {
			name: 'browseSavedUsesForIngredient:butter',
		})
		fireEvent.click(savedTrigger)
		fireEvent.change(await screen.findByLabelText('chooseCulinaryUse'), {
			target: { value: 'BAKING' },
		})
		const record = await screen.findByRole('button', {
			name: 'recordAsMyChoice',
		})
		fireEvent.click(record)
		await waitFor(() =>
			expect(onUserChoice).toHaveBeenCalledWith('coconut oil'),
		)
		expect(onChoice).not.toHaveBeenCalled()
		expect(mockedSuggest).not.toHaveBeenCalled()
		await waitFor(() => expect(savedTrigger).toHaveFocus())
	})

	it('passes sessionId to suggestSubstitutions and forwards signed receipt to onChoice on accept', async () => {
		const onChoice = jest.fn().mockResolvedValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				stepContext='Melt the butter in a pan'
				sessionId='sess-xyz'
				onChoice={onChoice}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		expect(await screen.findByText('substitutionSuggestions')).toBeTruthy()

		await waitFor(() => {
			expect(mockedSuggest).toHaveBeenCalledWith(
				'butter',
				'unavailable',
				'Recipe: Weeknight Curry\nCurrent step: Melt the butter in a pan',
				undefined,
				[],
				'sess-xyz',
			)
		})

		const useBtn = await screen.findByRole('button', { name: 'useSubstitute' })
		expect(
			screen.queryByRole('button', { name: 'saveMyStepChoice' }),
		).toBeNull()
		fireEvent.click(useBtn)

		await waitFor(() => {
			expect(onChoice).toHaveBeenCalledWith(
				'accept',
				'coconut oil',
				'receipt-sig-789',
				'sug-456',
			)
		})
	})

	it('does not let a closed cooking request replace the reopened dialog loading state', async () => {
		type SuggestionResponse = Awaited<ReturnType<typeof suggestSubstitutions>>
		const oldRequest = deferred<SuggestionResponse>()
		const currentRequest = deferred<SuggestionResponse>()
		mockedSuggest
			.mockReturnValueOnce(oldRequest.promise)
			.mockReturnValueOnce(currentRequest.promise)
		const onChoice = jest.fn().mockResolvedValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				onChoice={onChoice}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(screen.getByRole('button', { name: 'closeSubstitution' }))
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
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
							ratio: '1:1',
							notes: '',
							confidenceScore: 0.5,
						},
					],
				},
			})
			await oldRequest.promise
		})

		expect(screen.getByText('substitutionLoading')).toBeTruthy()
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

	it('drops a pending choice when the cooking session changes', async () => {
		const pendingChoice = deferred<boolean>()
		const onChoice = jest.fn(() => pendingChoice.promise)
		const { rerender } = render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				sessionId='session-a'
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'useSubstitute' }),
		)
		expect(onChoice).toHaveBeenCalled()

		rerender(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				sessionId='session-b'
				onChoice={onChoice}
			/>,
		)
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

		await act(async () => {
			pendingChoice.resolve(true)
			await pendingChoice.promise
		})
		expect(screen.queryByText('current suggestion')).toBeNull()
		expect(screen.queryByRole('dialog')).toBeNull()
	})

	it('records a cook-owned choice after suggestions are unavailable without candidate feedback', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: false,
			message: 'Suggestions unavailable',
			statusCode: 503,
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		const onUserChoice = jest.fn().mockReturnValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='oil'
				recipeTitle='Chickpea skillet'
				stepNumber={1}
				onChoice={onChoice}
				onUserChoice={onUserChoice}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:oil' }),
		)
		await screen.findByText('Suggestions unavailable')
		fireEvent.change(screen.getByLabelText('usedSomethingElse'), {
			target: { value: 'rice bran oil' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'saveMyStepChoice' }))

		await waitFor(() => {
			expect(onUserChoice).toHaveBeenCalledWith('rice bran oil')
		})
		expect(onChoice).not.toHaveBeenCalled()
	})

	it('offers the cook-owned path after an explicit empty response', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'No candidates',
			statusCode: 200,
			data: {
				originalIngredient: 'oil',
				reason: 'unavailable',
				substitutions: [],
			},
		})
		const onUserChoice = jest.fn().mockReturnValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='oil'
				recipeTitle='Chickpea skillet'
				onChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:oil' }),
		)
		await screen.findByText('substitutionNoSuggestions')
		expect(
			screen.getByRole('button', { name: 'saveMyStepChoice' }),
		).toBeTruthy()
	})
})
