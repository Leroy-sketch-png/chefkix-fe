import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { suggestSubstitutions } from '@/services/ai'
import { getSubstitutions } from '@/services/search'

let mockCookingLocale = 'en'

jest.mock('next-intl', () => ({
	useLocale: () => mockCookingLocale,
	useTranslations:
		() =>
		(
			key: string,
			values?: {
				ingredient?: string
				count?: number
				max?: number
				recipe?: string
				context?: string
			},
		) => {
			const contextMessages =
				mockCookingLocale === 'vi'
					? {
							substitutionContextTooLong:
								'Phần công thức và bước nấu vượt quá 500 ký tự. Hãy chỉnh sửa bên dưới; chưa gửi yêu cầu gợi ý nào.',
							substitutionContextUnsupported:
								'AI không đưa ra gợi ý thay thế nào cho bối cảnh nấu này. Hãy giữ nguyên nguyên liệu gốc hoặc tham khảo nguồn đáng tin cậy. Đây không phải kiểm tra an toàn thực phẩm.',
							substitutionEmptyResponse:
								'Yêu cầu này không trả về lựa chọn thay thế nào.',
							substitutionWithheld: jest.requireActual(
								'../../../../messages/vi.json',
							).cooking.substitutionWithheld,
							substitutionMethodFitUnverifiedInStep:
								'Các lựa chọn AI này chưa được xác minh phù hợp với kỹ thuật của bước nấu. Chọn một lựa chọn sẽ ghi nhận cho bước này; hướng dẫn gốc và hẹn giờ vẫn giữ nguyên.',
							substitutionContextEditorLabel: 'Ngữ cảnh công thức và bước nấu',
							substitutionContextCharacterCount: `${values?.count}/${values?.max} ký tự`,
							retryWithEditedContext: 'Thử với ngữ cảnh này',
							retryWithoutContext: 'Thử không dùng ngữ cảnh công thức',
						}
					: {
							substitutionContextTooLong:
								'This recipe and step text is over 500 characters. Edit it below; no suggestion was sent.',
							substitutionContextUnsupported:
								'The AI returned no suggestion for this cooking context. Keep the original ingredient or check a trusted source. This is not a food-safety check.',
							substitutionEmptyResponse:
								'No alternative suggestions were returned for this request.',
							substitutionMethodFitUnverifiedInStep:
								"These AI options are not independently verified for this step's technique. Choosing one records your choice for this step; the original instruction and timer stay unchanged.",
							substitutionContextEditorLabel: 'Recipe and step context',
							substitutionContextCharacterCount: `${values?.count}/${values?.max} characters`,
							retryWithEditedContext: 'Try with this context',
							retryWithoutContext: 'Try without recipe context',
						}
			if (key in contextMessages)
				return contextMessages[key as keyof typeof contextMessages]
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
		mockCookingLocale = 'en'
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

	it('sends an exactly 500-character recipe and step context', async () => {
		const prefix = 'Recipe: Cake\nCurrent step: '
		const context = `${prefix}${'x'.repeat(500 - prefix.length)}`
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				stepContext={'x'.repeat(500 - prefix.length)}
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		await screen.findByText('coconut oil')

		expect(context).toHaveLength(500)
		expect(mockedSuggest.mock.calls[0][2]).toBe(context)
		expect(screen.queryByRole('textbox')).toBeNull()
	})

	it('lets a Vietnamese cook edit a 501-character context without losing the step', async () => {
		mockCookingLocale = 'vi'
		const prefix = 'Recipe: Cake\nCurrent step: '
		const step = 'x'.repeat(501 - prefix.length)
		const fullContext = `${prefix}${step}`
		const editedContext = `Current step: ${step}`
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				stepContext={step}
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		expect(
			await screen.findByText(
				'Phần công thức và bước nấu vượt quá 500 ký tự. Hãy chỉnh sửa bên dưới; chưa gửi yêu cầu gợi ý nào.',
			),
		).toBeInTheDocument()
		expect(mockedSuggest).not.toHaveBeenCalled()
		expect(screen.getByText('501/500 ký tự')).toBeInTheDocument()
		expect(
			screen.getByRole('button', {
				name: 'Thử không dùng ngữ cảnh công thức',
			}),
		).toBeInTheDocument()

		const editor = screen.getByRole('textbox', {
			name: 'Ngữ cảnh công thức và bước nấu',
		})
		expect(editor).toHaveValue(fullContext)
		fireEvent.change(editor, { target: { value: editedContext } })
		fireEvent.click(
			screen.getByRole('button', { name: 'Thử với ngữ cảnh này' }),
		)

		await screen.findByText('coconut oil')
		expect(mockedSuggest.mock.calls[0][2]).toBe(editedContext)
		expect(editedContext).toContain(step)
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
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		expect(
			await screen.findByText('Use less because it is more concentrated.'),
		).toBeInTheDocument()
		expect(
			screen.getByText('Presence-only overlap is recorded.'),
		).toBeInTheDocument()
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
				'Works well for sauteing',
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
		expect(screen.getByRole('alert')).toHaveTextContent(
			'Suggestions unavailable',
		)
		expect(screen.queryByText('substitutionContextUnsupported')).toBeNull()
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
		await screen.findByText(
			'No alternative suggestions were returned for this request.',
		)
		expect(
			screen.getByRole('button', { name: 'saveMyStepChoice' }),
		).toBeTruthy()
	})

	it.each([
		['abstain', 'AI không đưa ra gợi ý thay thế nào cho bối cảnh nấu này.'],
		[
			'withheld',
			'AI đã đề xuất phương án thay thế, nhưng ChefKix không hiển thị',
		],
	] as const)(
		'renders %s in Vietnamese without leaking the API message',
		async (disposition, visibleText) => {
			mockCookingLocale = 'vi'
			mockedSuggest.mockResolvedValueOnce({
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'bơ',
					reason: 'unavailable',
					substitutions: [],
					suggestionDisposition: disposition,
					suggestionMessage:
						'No context-supported suggestion was returned. Keep the original ingredient or consult a trusted source.',
				},
			})
			render(
				<CookingSubstitutionButton
					ingredientName='bơ'
					recipeTitle='Bánh quy'
					stepContext='Đánh bông bơ mềm với đường.'
					onChoice={jest.fn().mockResolvedValue(true)}
					onUserChoice={jest.fn().mockReturnValue(true)}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'findSubstituteForIngredient:bơ' }),
			)

			expect(
				await screen.findByText(text => text.startsWith(visibleText)),
			).toBeInTheDocument()
			expect(screen.queryByText(/No context-supported suggestion/)).toBeNull()
			expect(
				screen.queryByText('Yêu cầu này không trả về lựa chọn thay thế nào.'),
			).toBeNull()
			expect(screen.queryByRole('alert')).toBeNull()
		},
	)

	it('labels model candidates as unverified for the step and waits for an explicit cook choice', async () => {
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: {
				originalIngredient: 'bơ',
				reason: 'unavailable',
				substitutions: [
					{
						name: 'dầu ăn',
						ratio: null,
						notes: 'May change dough texture.',
						confidenceScore: null,
						source: 'llm',
					},
				],
			},
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		const onUserChoice = jest.fn().mockReturnValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='bơ'
				recipeTitle='Bánh quy'
				stepNumber={2}
				stepContext='Đánh bông bơ mềm với đường.'
				onChoice={onChoice}
				onUserChoice={onUserChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:bơ' }),
		)

		await screen.findByText('dầu ăn')
		expect(
			screen.getByText(
				"These AI options are not independently verified for this step's technique. Choosing one records your choice for this step; the original instruction and timer stay unchanged.",
			),
		).toBeInTheDocument()
		expect(onChoice).not.toHaveBeenCalled()
		fireEvent.click(screen.getByRole('button', { name: 'useSubstitute' }))
		await waitFor(() =>
			expect(onChoice).toHaveBeenCalledWith(
				'accept',
				'dầu ăn',
				undefined,
				undefined,
				'May change dough texture.',
			),
		)
		expect(onUserChoice).not.toHaveBeenCalled()
	})
})
