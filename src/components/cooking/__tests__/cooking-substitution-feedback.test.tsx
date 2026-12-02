import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { getSubstitutions } from '@/services/search'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations:
		() =>
		(
			key: string,
			values?: {
				ingredient?: string
				count?: number
				recipe?: string
				context?: string
			},
		) => {
			if (values?.ingredient) return `${key}:${values.ingredient}`
			if (values?.context) return `Saved note: ${values.context}`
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

	it('keeps exact-use matches separate from readable saved source notes', async () => {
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
		expect(screen.getByText('olive oil')).toBeTruthy()
		expect(screen.getByText('savedUseNotClassifiedForSelectedUse')).toBeTruthy()
		expect(screen.getByText('Saved note: in saute and roasting')).toBeTruthy()
		expect(mockedGetSubstitutions).toHaveBeenCalledWith('butter')
		expect(mockedSuggest).not.toHaveBeenCalled()

		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'SAUTEING' },
		})
		expect(await screen.findByText('olive oil')).toBeTruthy()
		expect(screen.getByText('coconut oil')).toBeTruthy()

		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		expect(await screen.findByText('noSavedUseMatch')).toBeTruthy()
		expect(screen.getByText('savedUseSourceNotes')).toBeTruthy()
		expect(screen.getByText('ghee')).toBeTruthy()
		expect(
			screen.getByText('Saved note: general, lactose-free alternative'),
		).toBeTruthy()
	})

	it('renders cooking guidance separately from grounded or unavailable compound evidence', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'ghee',
						ratio: null,
						notes: 'Use less because it is more concentrated.',
						confidenceScore: null,
						compoundExplanation: {
							explanation: 'Presence-only overlap is recorded.',
							overlapPercent: 20,
							sharedCompounds: [],
							source: 'chemistry',
							isGrounded: true,
						},
					},
					{
						name: 'olive oil',
						ratio: null,
						notes: 'Whisk into the dressing gradually.',
						confidenceScore: null,
						compoundExplanation: {
							explanation: 'No compound-grounded assessment is available.',
							isGrounded: false,
							source: 'unknown',
						},
					},
				],
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Test recipe'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:butter' }),
		)

		expect(
			await screen.findByText('Use less because it is more concentrated.'),
		).toBeInTheDocument()
		expect(screen.getByText('Presence-only overlap is recorded.')).toBeInTheDocument()
		expect(
			screen.getByText('Whisk into the dressing gradually.'),
		).toBeInTheDocument()
		expect(
			screen.getByText('No compound-grounded assessment is available.'),
		).toBeInTheDocument()
	})

	it('shows actual untagged source notes and lets the cook deliberately choose one without inferring compatibility', async () => {
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'Ghee',
					context: 'for higher heat',
					ratio: 1,
					culinaryUses: null,
				},
				{
					alternative: 'Coconut oil',
					context: 'vegan baking',
					ratio: 1,
					culinaryUses: null,
				},
			],
		})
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

		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:butter',
			}),
		)
		fireEvent.change(await screen.findByLabelText('chooseCulinaryUse'), {
			target: { value: 'SAUTEING' },
		})

		expect(await screen.findByText('noSavedUseMatch')).toBeTruthy()
		expect(screen.getByText('savedUseSourceNotesDisclosure')).toBeTruthy()
		expect(screen.getByText('Ghee')).toBeTruthy()
		expect(screen.getByText('Coconut oil')).toBeTruthy()
		expect(screen.getByText('Saved note: for higher heat')).toBeTruthy()
		expect(screen.getByText('Saved note: vegan baking')).toBeTruthy()
		expect(
			screen.getAllByText('savedUseUnclassifiedForSelectedUse'),
		).toHaveLength(2)

		fireEvent.click(
			screen.getAllByRole('button', { name: 'recordAsMyChoice' })[0],
		)
		await waitFor(() => expect(onUserChoice).toHaveBeenCalledWith('Ghee'))
		expect(onChoice).not.toHaveBeenCalled()
		expect(mockedSuggest).not.toHaveBeenCalled()
	})

	it('distinguishes an empty saved-note response from notes without a matching use tag', async () => {
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [],
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Test recipe'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:butter',
			}),
		)
		fireEvent.change(await screen.findByLabelText('chooseCulinaryUse'), {
			target: { value: 'SAUTEING' },
		})

		expect(await screen.findByText('noSavedSubstitutionNotes')).toBeTruthy()
		expect(screen.queryByText('noSavedUseMatch')).toBeNull()
		expect(screen.queryByText('savedUseSourceNotes')).toBeNull()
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
		const record = (
			await screen.findAllByRole('button', {
				name: 'recordAsMyChoice',
			})
		)[0]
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
