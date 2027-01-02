import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
	waitFor,
} from '@testing-library/react'
import type { IngredientPolicyResult } from '@/components/recipe/BackendIngredientPolicy'
import { readFileSync } from 'node:fs'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { FullIngredientListDialog } from '../FullIngredientListDialog'
import { getExplicitStepOption } from '@/lib/explicit-recipe-option'
import { suggestSubstitutions } from '@/services/ai'
import { discoverCookSwap } from '@/services/cook-discovery'
import { api } from '@/lib/axios'
import { getSubstitutions } from '@/services/search'
import { getCookingPreferences } from '@/services/settings'
import { DEFAULT_COOKING_PREFERENCES } from '@/lib/types/settings'
import {
	getProductFoodPairEvidence,
	resolveProductGraphPairIdentities,
} from '@/features/graph-explorer/services/productGraphService'

let mockCookingLocale = 'en'
let mockCookingUserId = 'cook-1'
let mockCookingAllergenFlags: string[] = []

jest.mock('next-intl', () => ({
	useLocale: () => mockCookingLocale,
	useTranslations:
		() =>
		(
			key: string,
			values?: {
				ingredient?: string
				stepNumber?: number
				count?: number
				max?: number
				recipe?: string
				context?: string
				job?: string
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
							techniqueEvidenceStepJobSelector: 'Chọn việc nấu cho bước này',
							techniqueEvidenceChooseStepJob: `Ở bước ${values?.stepNumber}, bạn đang làm gì với ${values?.ingredient}?`,
							techniqueEvidenceAiThinksStep: `AI cho rằng bước này có thể là: ${values?.job}.`,
							techniqueEvidenceProvisionalHypothesis:
								'Đây là giả thuyết tạm thời của mô hình, không phải bằng chứng về công thức này.',
							techniqueEvidenceConfirmAiStepJob:
								'Xác nhận thao tác của bước để xem ví dụ có nguồn',
							techniqueEvidenceJobPlaceholder:
								'Hãy chọn rõ ràng; hệ thống không tự suy đoán',
							techniqueEvidenceJobAromaticsBeforeTomato:
								'Làm nóng nhóm thơm trước khi cho cà chua',
							techniqueEvidenceJobSauceFinishing: 'Hoàn thiện sốt',
							techniqueEvidenceJobOther: 'Việc khác / chưa chắc',
							techniqueEvidenceNoActiveStep:
								'Chưa chọn bước nấu nên ví dụ này không được hiển thị như hướng dẫn cho một bước.',
							techniqueEvidenceNoJobSelected:
								'Không suy ra thao tác từ nội dung công thức. Hãy chọn thao tác của bước này để kiểm tra có ví dụ được dẫn nguồn hay không.',
							techniqueEvidenceNoJobMatch:
								'Không có ví dụ được dẫn nguồn khớp với thao tác bạn chọn. Điều này không có nghĩa là cách thay thế không phù hợp.',
							techniqueEvidenceScopedLimit: `Bạn đã chọn thao tác này cho bước ${values?.stepNumber}. Nguồn từ công thức khác không xác nhận công thức này, cách thay thế, tỉ lệ hay độ an toàn.`,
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
							techniqueEvidenceStepJobSelector:
								'Choose a cooking task for this step',
							techniqueEvidenceChooseStepJob: `For step ${values?.stepNumber}, what are you doing with ${values?.ingredient}?`,
							techniqueEvidenceAiThinksStep: `AI thinks this step may be: ${values?.job}.`,
							techniqueEvidenceProvisionalHypothesis:
								'This is a provisional model hypothesis, not evidence about this recipe.',
							techniqueEvidenceConfirmAiStepJob:
								'Confirm this step task to view the cited example',
							techniqueEvidenceJobPlaceholder:
								'Choose explicitly; nothing is inferred',
							techniqueEvidenceJobAromaticsBeforeTomato:
								'Heating aromatics before tomato',
							techniqueEvidenceJobSauceFinishing: 'Finishing the sauce',
							techniqueEvidenceJobOther: 'Other / not sure',
							techniqueEvidenceNoActiveStep:
								'No cooking step is selected, so this source example is not shown as step guidance.',
							techniqueEvidenceNoJobSelected:
								'No task is inferred from the recipe text. Choose the task for this step to check for a cited example.',
							techniqueEvidenceNoJobMatch:
								'No cited source example matches the task you chose. This does not mean the substitution is unsuitable.',
							techniqueEvidenceScopedLimit: `You selected this task for step ${values?.stepNumber}. The separate recipe source does not validate this recipe, substitution, ratio, or safety.`,
							substitutionContextEditorLabel: 'Recipe and step context',
							substitutionContextCharacterCount: `${values?.count}/${values?.max} characters`,
							retryWithEditedContext: 'Try with this context',
							retryWithoutContext: 'Try without recipe context',
						}
			if (key in contextMessages)
				return contextMessages[key as keyof typeof contextMessages]
			if (
				key.startsWith('cookResult') ||
				key.startsWith('cookError') ||
				key === 'cookRecordChoice'
			) {
				return jest
					.requireActual(
						mockCookingLocale === 'vi'
							? '../../../../messages/vi.json'
							: '../../../../messages/en.json',
					)
					.cooking[
						key
					].replace(/\{(\w+)\}/gu, (_match: string, token: string) => String((values as Record<string, unknown> | undefined)?.[token] ?? ''))
			}
			if (
				key === 'recipeListedOptionLabel' ||
				key === 'recipeListedOptionFullAmount' ||
				key === 'askAiForOtherOptions' ||
				key.startsWith('recipeStepAlternative') ||
				key === 'substitutionSavedDietUnverified' ||
				key === 'cookBowlEmptyShortcut' ||
				key.startsWith('namedOilOrigin')
			) {
				return jest
					.requireActual(
						mockCookingLocale === 'vi'
							? '../../../../messages/vi.json'
							: '../../../../messages/en.json',
					)
					.cooking[key].replace('{ingredient}', values?.ingredient ?? '')
			}
			if (
				key.startsWith('cookWithheld') ||
				key === 'substitutionWithheld' ||
				key === 'cookOptionsNotRanked' ||
				key.startsWith('techniquePantryFat')
			) {
				return (
					mockCookingLocale === 'vi'
						? jest.requireActual('../../../../messages/vi.json')
						: jest.requireActual('../../../../messages/en.json')
				).cooking[key]
			}
			if (values?.ingredient) return `${key}:${values.ingredient}`
			if (values?.context) return `Saved note: ${values.context}`
			return key
		},
}))

jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({
		user: {
			userId: mockCookingUserId,
			allergenFlags: mockCookingAllergenFlags,
		},
	}),
}))

// These component tests drive the drawer and save callbacks. Only supply
// fixture decisions for the candidates in this suite. The live audit uses HTTP.
jest.mock('@/components/recipe/BackendIngredientPolicy', () => {
	const actual = jest.requireActual(
		'@/components/recipe/BackendIngredientPolicy',
	)
	const { assessment } = jest.requireActual<
		typeof import('@/components/recipe/test-fixtures/backend-allergen-contract')
	>('@/components/recipe/test-fixtures/backend-allergen-contract')
	const candidates = new Map<string, string[]>([
		['ghee', ['milk']],
        ['oat milk', []],
		['sour cream', ['milk']],
		['soy milk', ['soybeans']],
		['tofu', ['soybeans']],
		['chicken thigh', []],
		...[
			'Lemon',
			'olive oil',
			'coconut oil',
			'Plain Greek yogurt',
			'pure vanilla extract',
			'canola oil',
			'current suggestion',
			'Virgin coconut oil',
			'dầu ăn',
			'vinegar',
			'lemon juice',
		].map((name): [string, string[]] => [name.toLowerCase(), []]),
	])
	return {
		...actual,
		useIngredientPolicies(input?: {
			original: string
			candidates: string[]
			quantity?: string | number | null
			unit?: string | null
			recipeTitle?: string
			step?: string
		}) {
			const results: Record<string, IngredientPolicyResult> = {}
			const flags = mockCookingAllergenFlags
			for (const name of input?.candidates ?? []) {
				const present = candidates.get(name.toLowerCase())
				if (!input || !present) continue
				const matched = present.filter(group => flags.includes(group))
				const value = assessment(
					matched.length
						? 'blocked'
						: flags.includes('custom:maple') || name.toLowerCase()==='oat milk'
							? 'unknown'
							: 'allow_bounded',
				)
				value.presentGroups = present
				value.profileAllergenFlags = value.requestedGroups = flags
				value.matchedAllergens = matched
				for (const group of value.groupEvidence) {
					group.matched = matched.includes(group.id)
					group.requested = flags.includes(group.id)
					group.status = present.includes(group.id)
						? 'present'
						: 'not_indicated'
				}
				const result: IngredientPolicyResult = {
					original: input.original,
					candidate: name,
					allergenAssessment: value,
				}
				if (
					input.original.toLowerCase() === 'butter' &&
					name === 'coconut oil' &&
					input.recipeTitle === 'Cake'
				) {
					const amount = new Map([
						['1 cup', '1 cup'],
						['1/4 cup', '0.25 cup'],
						['2 tablespoons', '0.125 cup'],
					]).get(`${input.quantity} ${input.unit}`)
					if (amount)
						result.guidance = {
							status: 'verified_applied',
							ratioStatus: 'verified_reference',
							methodStatus: 'verified_reference',
							amountStatus: 'calculated_from_verified_reference',
							amount,
							canAutoApply: false,
							method:
								mockCookingLocale === 'vi'
									? 'Dùng dầu dừa thay phần bơ trong các ứng dụng bánh mì, vỏ bánh hoặc bánh ngọt đã nêu.'
									: 'Use coconut oil for the butter in the listed bread, pastry or cake applications.',
							sources: [
								{
									title: 'King Arthur Baking — How to bake dairy-free',
									url: 'https://www.kingarthurbaking.com/blog/2018/05/10/how-to-bake-dairy-free',
								},
							],
							notes: [],
						}
				}
				if (name === 'Chicken thigh' && input.original === 'Chicken breast') {
					value.selectionPolicy = { mode: 'eligible', reason: 'screened' }
					const measured = input.quantity === '400'
					result.guidance = {
						status: 'estimate', ratioStatus: 'not_established',
						amountStatus: measured ? 'calculated_estimate' : 'needs_evidence',
						amount: measured ? '400 g phần ăn được' : null,
						method: 'Nấu chicken thigh đến 74°C.',
						methodStatus: 'sourced_safety_endpoint', canAutoApply: false,
						inputTrace: { confirmed: measured ? { edibleMass: 'yes' } : {} },
						sources: [], notes: [],
					}
				}
				results[name] = result
			}
			return {
				results,
				loading: false,
				unavailable: false,
				answers: {},
				scope: mockCookingUserId,
				recheck: async (name: string) =>
					results[name]?.allergenAssessment.decision === 'allow_bounded',
			}
		},
	}
})

jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))
jest.mock('@/services/ai', () => ({
	suggestSubstitutions: jest.fn(),
}))
jest.mock('@/services/cook-discovery', () => ({
	discoverCookSwap: jest.fn(),
}))

jest.mock('@/services/search', () => ({
	getSubstitutions: jest.fn(),
}))
jest.mock('@/services/settings', () => ({ getCookingPreferences: jest.fn() }))

jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	getProductFoodPairEvidence: jest.fn(),
	resolveProductGraphPairIdentities: jest.fn(),
}))

const mockedSuggest = jest.mocked(suggestSubstitutions)
const mockedDiscoverCookSwap = jest.mocked(discoverCookSwap)
const mockedGetSubstitutions = jest.mocked(getSubstitutions)
const mockedResolvePairIdentities = jest.mocked(
	resolveProductGraphPairIdentities,
)
const mockedPairEvidence = jest.mocked(getProductFoodPairEvidence)
const substitutionActionName =
	/^(?:useSubstitute|Record this choice|Ghi nhận lựa chọn)$/u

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
	it.each(['accept', 'skip', 'future', 'changed', 'failed', 'stale'] as const)(
		'returns to the player only for a recorded active choice: %s',
		async scenario => {
			const step = 'Stir in the lime.'
			const onReturnToStep = jest.fn()
			const pending = deferred<boolean>()
			const onChoice = jest
				.fn()
				.mockImplementation(() =>
					scenario === 'stale'
						? pending.promise
						: Promise.resolve(scenario !== 'failed'),
				)
			mockedSuggest.mockReset().mockResolvedValue({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'lime',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{ name: 'Lemon', notes: '', ratio: '1:1', confidenceScore: null },
					],
				},
			})
			const props = {
				ingredientName: 'lime',
				recipeTitle: 'Dressing',
				stepNumber: 2,
				activeStepNumber: scenario === 'future' ? 1 : 2,
				stepContext: step,
				activeStepContext: scenario === 'changed' ? 'Wash herbs.' : step,
				confirmCookInputs: true,
				sessionId: 'session-a',
				onChoice,
				onReturnToStep,
			}
			const { rerender } = render(<CookingSubstitutionButton {...props} />)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:lime',
				}),
			)
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			if (scenario === 'skip') {
				fireEvent.click(
					screen.getByRole('button', { name: 'cookedWithoutSubstitute' }),
				)
			} else {
				fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
					target: { value: 'Lemon' },
				})
				fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
					target: { value: 'Only herbs.' },
				})
				fireEvent.click(
					screen.getByRole('button', { name: 'cookFindUsingInputs' }),
				)
				fireEvent.click(
					await screen.findByRole('button', { name: substitutionActionName }),
				)
			}
			await waitFor(() => expect(onChoice).toHaveBeenCalledTimes(1))
			if (scenario === 'stale') {
				rerender(<CookingSubstitutionButton {...props} sessionId='session-b' />)
				await act(async () => {
					pending.resolve(true)
					await pending.promise
				})
			}
			if (scenario === 'accept' || scenario === 'skip') {
				await waitFor(() => expect(onReturnToStep).toHaveBeenCalledTimes(1))
			} else {
				await act(async () => {})
				expect(onReturnToStep).not.toHaveBeenCalled()
			}
			if (scenario === 'failed')
				expect(
					screen.getByRole('button', { name: substitutionActionName }),
				).toBeEnabled()
		},
	)
	const preferences = jest.mocked(getCookingPreferences)
	const emptyPreferences = {
		success: true,
		statusCode: 200,
		data: DEFAULT_COOKING_PREFERENCES,
	}
	beforeEach(() => {
		preferences.mockReset().mockImplementation(async () => ({
			...emptyPreferences,
			data: { ...emptyPreferences.data, allergies: mockCookingAllergenFlags },
		}))
		mockCookingUserId = 'cook-1'
	})
	afterEach(() => {
		cleanup()
		mockCookingLocale = 'en'
		mockCookingUserId = 'cook-1'
		mockCookingAllergenFlags = []
		mockedSuggest.mockReset()
		mockedDiscoverCookSwap.mockReset()
		mockedGetSubstitutions.mockReset()
		mockedResolvePairIdentities.mockReset()
		mockedPairEvidence.mockReset()
	})

	it.each([
		['vegetarian', 'active'],
		['no_pork', 'active'],
		['custom:maple', 'active'],
		['custom:maple syrup', 'active'],
		['profile-only', 'active'],
		['removed', 'active'],
		['custom:maple', 'ingredient'],
		['custom:maple syrup', 'reference'],
		['milk', 'ingredient'],
	] as const)(
		'checks saved %s with stale auth flags in the %s view',
		async (setting, mode) => {
			mockCookingLocale = 'en'
			if (setting === 'removed') mockCookingAllergenFlags = ['custom:maple']
			const envelopePath = process.env.COOK_NOW_PERSISTED_PREFERENCES
			const imported =
				envelopePath && setting !== 'milk'
					? (JSON.parse(readFileSync(envelopePath, 'utf8'))[setting] as Awaited<
							ReturnType<typeof getCookingPreferences>
						>)
					: undefined
			if (envelopePath && setting !== 'milk')
				expect(imported?.success).toBe(true)
			const diet = setting === 'vegetarian' || setting === 'no_pork'
			const result = imported ?? {
				...emptyPreferences,
				data: {
					...emptyPreferences.data,
					dietaryRestrictions: diet ? [setting] : [],
					allergies:
						diet || setting === 'removed'
							? []
							: [setting === 'profile-only' ? 'custom:maple' : setting],
				},
			}
			const pending =
				deferred<Awaited<ReturnType<typeof getCookingPreferences>>>()
			preferences.mockReturnValueOnce(pending.promise)
			const quote = 'Honey or maple syrup to taste'
			const ingredient =
				mode !== 'ingredient'
					? 'Honey'
					: setting === 'milk'
						? 'Oil or butter'
						: 'Honey or maple syrup'
			const step = mode === 'active' ? quote : 'Mix the ingredients.'
			render(
				<CookingSubstitutionButton
					ingredientName={ingredient}
					recipeIngredients={[ingredient]}
					recipeTitle='Overnight Oats'
					stepNumber={2}
					activeStepNumber={2}
					stepContext={step}
					activeStepContext={step}
					confirmCookInputs
					authoredReference={
						mode === 'reference' ? { stepNumber: 1, quote } : undefined
					}
					onReturnToStep={jest.fn()}
					onChoice={jest.fn()}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: `findSubstituteForIngredient:${ingredient}`,
				}),
			)
			if (mode === 'reference')
				fireEvent.click(screen.getByText('otherStepOptionOpen'))
			expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
			expect(screen.queryByText(quote)).toBeNull()
			await act(async () => pending.resolve(result))
			expect(preferences).toHaveBeenCalledTimes(1)
			if (setting === 'removed') {
				expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
					quote,
				)
				expect(screen.getByText('haveOtherStepOption')).toBeVisible()
				expect(mockedSuggest).not.toHaveBeenCalled()
				return
			}
			if (diet) {
				expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
					quote,
				)
				fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
				fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
					target: { value: 'Maple syrup' },
				})
				expect(screen.queryByText(/You listed maple syrup/i)).toBeNull()
				expect(
					screen.queryByText('recipeListedOptionProfileUnverified'),
				).toBeNull()
			} else {
				expect(
					screen.getByText('recipeListedOptionProfileUnverified'),
				).toBeVisible()
				expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
				expect(screen.queryByText(quote)).toBeNull()
			}
			expect(screen.queryByText('haveOtherStepOption')).toBeNull()
			expect(mockedSuggest).not.toHaveBeenCalled()
		},
	)

	it.each(['vegetarian', 'no_pork'])(
		'rechecks %s settings on return without treating maple syrup as a conflict',
		async restriction => {
			const refresh =
				deferred<Awaited<ReturnType<typeof getCookingPreferences>>>()
			preferences
				.mockResolvedValueOnce(emptyPreferences)
				.mockReturnValueOnce(refresh.promise)
			const step = 'Honey or maple syrup to taste'
			render(
				<CookingSubstitutionButton
					ingredientName='Honey'
					recipeIngredients={['Honey']}
					recipeTitle='Overnight Oats'
					stepNumber={1}
					activeStepNumber={1}
					stepContext={step}
					activeStepContext={step}
					confirmCookInputs
					onReturnToStep={jest.fn()}
					onChoice={jest.fn()}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:Honey',
				}),
			)
			expect(await screen.findByText('haveOtherStepOption')).toBeVisible()
			fireEvent(window, new Event('focus'))
			expect(screen.queryByText('haveOtherStepOption')).toBeNull()
			await act(async () =>
				refresh.resolve({
					...emptyPreferences,
					data: {
						...emptyPreferences.data,
						dietaryRestrictions: [restriction],
					},
				}),
			)
			expect(preferences).toHaveBeenCalledTimes(2)
			expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(step)
			expect(
				screen.getByText('recipeStepActionsProfileUnverified'),
			).toBeVisible()
			expect(
				screen.queryByText('recipeListedOptionProfileUnverified'),
			).toBeNull()
			expect(screen.queryByText('haveOtherStepOption')).toBeNull()
		},
	)

	it.each(['vegetarian', 'no_pork', 'unavailable'] as const)(
		'keeps authored text reference-only when cooking settings are %s and discards the prior account reply',
		async restriction => {
			const old = deferred<Awaited<ReturnType<typeof getCookingPreferences>>>()
			preferences.mockReturnValueOnce(old.promise).mockResolvedValueOnce(
				restriction === 'unavailable'
					? { success: false, statusCode: 503 }
					: {
							...emptyPreferences,
							data: {
								...emptyPreferences.data,
								dietaryRestrictions: [restriction],
							},
						},
			)
			const step = 'Oil or lard to taste'
			const props = {
				ingredientName: 'Oil',
				recipeIngredients: ['Oil'],
				recipeTitle: 'Test recipe',
				stepNumber: 1,
				activeStepNumber: 1,
				stepContext: step,
				activeStepContext: step,
				confirmCookInputs: true,
				onReturnToStep: jest.fn(),
				onChoice: jest.fn(),
			}
			const view = render(<CookingSubstitutionButton {...props} />)
			const enter = () => {
				fireEvent.click(
					screen.getByRole('button', {
						name: 'findSubstituteForIngredient:Oil',
					}),
				)
				fireEvent.click(
					screen.getByRole('radio', { name: 'cookActionUnfinished' }),
				)
				fireEvent.change(
					screen.getByRole('textbox', { name: 'cookAvailableLabel' }),
					{
						target: { value: 'Lard' },
					},
				)
			}
			enter()
			await waitFor(() => expect(preferences).toHaveBeenCalledTimes(1))
			expect(screen.queryByText('haveOtherStepOption')).toBeNull()
			mockCookingUserId = 'new-cook'
			view.rerender(<CookingSubstitutionButton {...props} />)
			enter()
			await act(async () => old.resolve(emptyPreferences))
			expect(preferences).toHaveBeenCalledTimes(2)
			if (restriction === 'unavailable') {
				expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
				expect(screen.queryByText(/You listed lard/i)).toBeNull()
			} else {
				expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
					step,
				)
				expect(screen.queryByText(/You listed lard/i)).toBeNull()
			}
			expect(
				screen.getByText('recipeStepActionsProfileUnverified'),
			).toBeVisible()
			expect(screen.queryByText('haveOtherStepOption')).toBeNull()
			expect(mockedSuggest).not.toHaveBeenCalled()
			expect(props.onChoice).not.toHaveBeenCalled()
		},
	)

	it('returns the scrolling dialog to its heading when recommendations arrive', async () => {
		const pending = deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
		mockedSuggest.mockReturnValueOnce(pending.promise)
		mockedResolvePairIdentities.mockResolvedValue([])
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={['butter']}
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Melt butter into the cake batter.'
				activeStepContext='Melt butter into the cake batter.'
				stepQuantity={1}
				stepUnit='cup'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Nothing added.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		const dialog = screen.getByRole('dialog')
		dialog.scrollTop = 500
		await act(async () => {
			pending.resolve({
				success: true,
				statusCode: 200,
				message: 'ok',
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{
							name: 'coconut oil',
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
					],
				},
			})
		})
		expect(
			await screen.findByRole('button', { name: substitutionActionName }),
		).toBeVisible()
		expect(dialog.scrollTop).toBe(0)
		expect(
			screen.getByRole('heading', { name: 'substitutionChoiceTitle:butter' }),
		).toHaveFocus()
	})

	it.each(['en', 'vi'])(
		'keeps a source quote separate from pantry and hides the repeat when finished or restricted in %s',
		async locale => {
			mockCookingLocale = locale
			const quote = 'Honey or maple syrup to taste'
			const onChoice = jest.fn()
			const renderDrawer = () => (
				<FullIngredientListDialog
					open
					onOpenChange={jest.fn()}
					stepNumber={2}
					recipeTitle='Overnight Oats'
					ingredients={[{ name: 'Honey', quantity: '1', unit: 'tbsp' }]}
					steps={[
						{ stepNumber: 2, title: 'Add sweetener', description: quote },
					]}
					onSubstitutionChoice={onChoice}
				/>
			)
			const view = render(renderDrawer())
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:Honey',
				}),
			)
			expect(
				await screen.findByTestId('recipe-listed-option'),
			).toHaveTextContent(quote)
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			const pantry = screen.getByRole('textbox', { name: 'cookAvailableLabel' })
			await screen.findByRole('button', { name: 'haveOtherStepOption' })
			expect(pantry.closest('label')?.nextElementSibling).not.toHaveAttribute(
				'role',
				'status',
			)
			const listed =
				locale === 'vi' ? 'Bạn đã nhập maple syrup' : 'You listed maple syrup'
			const notListed =
				locale === 'vi'
					? 'chưa nhập nguyên liệu đó'
					: 'not in the list you entered'
			for (const [value, wording] of [
				['  Maple   syrup  ', listed],
				['Plain yogurt', notListed],
				['Maple syrup blend', notListed],
				['Maple syrup', listed],
			]) {
				fireEvent.change(pantry, { target: { value } })
				const note = screen.getByText(wording, { exact: false })
				expect(note).toHaveAttribute('role', 'status')
				expect(note).toHaveTextContent(wording)
				expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
					'recipeListedOptionNotPersonalized',
				)
				expect(screen.getAllByText(quote)).toHaveLength(1)
			}
			fireEvent.change(pantry, { target: { value: '' } })
			expect(screen.queryByText(listed, { exact: false })).toBeNull()
			expect(screen.queryByText(notListed, { exact: false })).toBeNull()
			fireEvent.change(pantry, { target: { value: 'Maple syrup' } })
			fireEvent.click(screen.getByRole('radio', { name: 'cookActionFinished' }))
			expect(screen.getByText('cookActionFinishedHelp')).toBeVisible()
			expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
			expect(screen.queryByText(quote)).toBeNull()
			expect(screen.queryByText(listed, { exact: false })).toBeNull()
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookIngredientFullyAdded:Honey' }),
			)
			expect(screen.getByText('cookIngredientFullyAddedHelp')).toBeVisible()
			expect(screen.queryByText(quote)).toBeNull()
			expect(screen.queryByText(listed, { exact: false })).toBeNull()
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
				quote,
			)
			expect(screen.getByText(listed, { exact: false })).toBeVisible()
			mockCookingAllergenFlags = ['custom:maple syrup']
			view.rerender(renderDrawer())
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:Honey',
				}),
			)
			expect(
				screen.getByText('recipeListedOptionProfileUnverified'),
			).toBeVisible()
			expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
			expect(screen.queryByText(quote)).toBeNull()
			expect(screen.queryByText(listed, { exact: false })).toBeNull()
			expect(mockedSuggest).not.toHaveBeenCalled()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it.each(['explicit', 'multiple', 'profile'] as const)(
		'keeps the other-step reference scoped with %s control',
		control => {
			mockCookingLocale = 'en'
			mockCookingAllergenFlags = control === 'profile' ? ['milk'] : []
			const quote =
				control === 'profile'
					? 'Honey or milk to taste'
					: 'Honey or maple syrup to taste'
			render(
				<FullIngredientListDialog
					open
					onOpenChange={jest.fn()}
					stepNumber={3}
					recipeTitle='Overnight Oats'
					ingredients={[{ name: 'Honey', quantity: '1', unit: 'tbsp' }]}
					steps={[
						{ stepNumber: 2, title: 'Add sweetener', description: quote },
						{
							stepNumber: 3,
							title: 'Refrigerate',
							description: 'Cover and refrigerate overnight (8+ hours)',
						},
						...(control === 'multiple'
							? [{ stepNumber: 4, title: 'Serve', description: quote }]
							: []),
					]}
					onSubstitutionChoice={jest.fn()}
				/>,
			)
			if (control === 'explicit') {
				fireEvent.change(screen.getByRole('combobox'), {
					target: { value: '2' },
				})
			}
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:Honey',
				}),
			)
			if (control === 'profile') {
				fireEvent.click(screen.getByText('otherStepOptionOpen'))
				expect(
					screen.getByText('recipeListedOptionProfileUnverified'),
				).toBeInTheDocument()
				expect(screen.queryByText(quote)).not.toBeInTheDocument()
			} else {
				expect(
					screen.queryByText('otherStepOptionOpen'),
				).not.toBeInTheDocument()
				expect(screen.getByText('cookActionFinished')).toBeInTheDocument()
			}
			expect(mockedSuggest).not.toHaveBeenCalled()
		},
	)

	it.each([
		['Milk or oat milk', 'Stir the base.', ['milk'], false],
		['Honey', 'Honey or milk to taste', ['milk'], false],
		['Honey', 'Honey or maple syrup to taste', ['milk'], true],
	] as const)(
		'checks recipe option tokens for %s / %s',
		async (ingredient, step, flags, visible) => {
			mockCookingAllergenFlags = [...flags]
			render(
				<CookingSubstitutionButton
					ingredientName={ingredient}
					recipeTitle='Profile conflict fixture'
					recipeIngredients={[ingredient]}
					stepNumber={2}
					activeStepNumber={2}
					stepContext={step}
					activeStepContext={step}
					confirmCookInputs
					onChoice={jest.fn()}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: `findSubstituteForIngredient:${ingredient}`,
				}),
			)
			if (visible) await screen.findByTestId('recipe-listed-option')
			const card = screen.queryByTestId('recipe-listed-option')
			if (visible) {
				expect(card).toHaveTextContent('recipeListedOptionNotPersonalized')
			} else {
				expect(card).not.toBeInTheDocument()
				expect(
					screen.getByText('recipeListedOptionProfileUnverified'),
				).toBeVisible()
				expect(
					screen.queryByText('Recipe-listed option'),
				).not.toBeInTheDocument()
			}
			expect(mockedSuggest).not.toHaveBeenCalled()
		},
	)
	it('supports a narrow Vietnamese step quote and refuses omit or same-name choices', () => {
		const vi = 'Mật ong hoặc siro cây phong tùy khẩu vị'
		expect(getExplicitStepOption(vi, 'Mật ong')).toBe(vi)
		for (const [step, ingredient] of [
			['Honey or omit to taste', 'Honey'],
			['Honey or sweeten later to taste', 'Honey'],
			['Mật ong hoặc nêm sau tùy khẩu vị', 'Mật ong'],
			['Mật ong hoặc bỏ qua tùy khẩu vị', 'Mật ong'],
			['Honey or honey to taste', 'Honey'],
		]) {
			expect(getExplicitStepOption(step, ingredient)).toBeUndefined()
		}
	})
	it.each([
		['en', 2, 'Honey or maple syrup to taste', true],
		['vi', 2, 'Honey or maple syrup to taste', true],
		// Adversarial author inputs, not catalog records or translations of the seed recipe.
		['en', 2, 'Honey or do not use maple syrup to taste', false],
		['vi', 2, 'Honey hoặc không dùng siro cây phong tùy khẩu vị', false],
		['en', 3, 'Cover and refrigerate overnight (8+ hours)', false],
		['en', 2, 'Stir or wait to taste', false],
		['en', 2, '', false],
	] as const)(
		'keeps an authored step option scoped to the actual ingredient and step (%s %s %s)',
		async (locale, stepNumber, description, showsOption) => {
			mockCookingLocale = locale
			const onChoice = jest.fn()
			const onOpenChange = jest.fn()
			render(
				<FullIngredientListDialog
					open
					onOpenChange={onOpenChange}
					stepNumber={stepNumber}
					recipeTitle='Overnight Oats'
					ingredients={[{ name: 'Honey', quantity: '1', unit: 'tbsp' }]}
					steps={[
						...(stepNumber === 3
							? [
									{
										stepNumber: 2,
										title: 'Add sweetener',
										description: 'Honey or maple syrup to taste',
									},
								]
							: []),
						{
							stepNumber,
							title: stepNumber === 2 ? 'Add sweetener' : 'Refrigerate',
							description,
						},
					]}
					onSubstitutionChoice={onChoice}
				/>,
			)
			await act(async () => {
				fireEvent.click(
					screen.getByRole('button', {
						name: 'findSubstituteForIngredient:Honey',
					}),
				)
			})
			if (showsOption) await screen.findByTestId('recipe-listed-option')
			const card = screen.queryByTestId('recipe-listed-option')
			if (showsOption) {
				expect(card).toHaveTextContent(description)
				expect(card).not.toHaveTextContent('1 tbsp')
				fireEvent.click(
					await screen.findByRole('button', { name: 'haveOtherStepOption' }),
				)
				expect(onOpenChange).toHaveBeenCalledWith(false)
			} else {
				expect(card).not.toBeInTheDocument()
				expect(screen.queryByText('haveOtherStepOption')).toBeNull()
			}
			if (stepNumber === 3) {
				const link = screen.getByText('otherStepOptionOpen')
				expect(link.closest('details')).not.toHaveAttribute('open')
				fireEvent.click(link)
				expect(
					await screen.findByText('Honey or maple syrup to taste'),
				).toBeInTheDocument()
				expect(screen.queryByText('cookActionFinished')).not.toBeInTheDocument()
				expect(
					screen.queryByText('substitutionSuggestions'),
				).not.toBeInTheDocument()
			} else {
				expect(
					screen.queryByText('otherStepOptionOpen'),
				).not.toBeInTheDocument()
			}
			expect(mockedSuggest).not.toHaveBeenCalled()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)
	it.each(['en', 'vi'])(
		'does not label the genuine Tiramisu no-soak instruction in %s',
		async locale => {
			mockCookingLocale = locale
			const description = "Quick dip in espresso, don't soak"
			render(
				<CookingSubstitutionButton
					ingredientName='Espresso'
					recipeTitle='Tiramisu'
					recipeIngredients={['Espresso', 'Ladyfingers']}
					stepNumber={5}
					stepContext={description}
					activeStepNumber={5}
					activeStepContext={description}
					confirmCookInputs
					onChoice={jest.fn().mockResolvedValue(true)}
				/>,
			)
			await act(async () => {
				fireEvent.click(
					screen.getByRole('button', {
						name: 'findSubstituteForIngredient:Espresso',
					}),
				)
			})
			expect(
				screen.queryByTestId('recipe-listed-option'),
			).not.toBeInTheDocument()
			expect(screen.queryByText('haveOtherStepOption')).not.toBeInTheDocument()
			expect(mockedSuggest).not.toHaveBeenCalled()
		},
	)
	it.each(['en', 'vi'])(
		'shows the exact recipe-listed alternative before any request in %s',
		async locale => {
			mockCookingLocale = locale
			const view = render(
				<CookingSubstitutionButton
					ingredientName='Tonnarelli or spaghetti'
					recipeAmount='200 g'
					recipeTitle='Cacio e Pepe'
					recipeIngredients={['Tonnarelli or spaghetti']}
					stepNumber={2}
					stepContext='Less water than usual (for starchier water). Cook to 1 min under al dente.'
					activeStepNumber={2}
					activeStepContext='Less water than usual (for starchier water). Cook to 1 min under al dente.'
					confirmCookInputs
					onChoice={jest.fn()}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:Tonnarelli or spaghetti',
				}),
			)

			expect(
				await screen.findByTestId('recipe-listed-option'),
			).toHaveTextContent('Tonnarelli or spaghetti')
			expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
				'200 g',
			)
			expect(
				screen.getByText(
					locale === 'en'
						? 'This is the amount for the full recipe, not the amount remaining. Nothing has been substituted.'
						: 'Đây là lượng cho toàn bộ công thức, không phải lượng còn cần thêm. Chưa có nguyên liệu nào được thay thế.',
				),
			).toBeInTheDocument()
			expect(mockedSuggest).not.toHaveBeenCalled()
			fireEvent.click(
				screen.getByLabelText(
					'cookIngredientFullyAdded:Tonnarelli or spaghetti',
				),
			)
			expect(
				screen.queryByTestId('recipe-listed-option'),
			).not.toBeInTheDocument()
			expect(mockedSuggest).not.toHaveBeenCalled()
			view.unmount()
		},
	)

	it('keeps search available and drops the return shortcut on fully added or changed account', async () => {
		const step = 'Sugar or honey to taste'
		const props = {
			ingredientName: 'Sugar',
			recipeTitle: 'Tea',
			recipeIngredients: ['Sugar'],
			stepNumber: 1,
			activeStepNumber: 1,
			stepContext: step,
			activeStepContext: step,
			confirmCookInputs: true,
			onReturnToStep: jest.fn(),
			onChoice: jest.fn(),
		}
		const view = render(<CookingSubstitutionButton {...props} />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:Sugar' }),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		expect(screen.getByText('cookFindUsingInputs')).toBeInTheDocument()
		expect(await screen.findByText('haveOtherStepOption')).toBeInTheDocument()
		fireEvent.click(screen.getByLabelText('cookIngredientFullyAdded:Sugar'))
		expect(screen.queryByText('haveOtherStepOption')).toBeNull()
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		mockCookingUserId = 'another-cook'
		view.rerender(<CookingSubstitutionButton {...props} />)
		expect(screen.queryByText('haveOtherStepOption')).toBeNull()
		expect(mockedSuggest).not.toHaveBeenCalled()
		expect(props.onChoice).not.toHaveBeenCalled()
	})

	it('does not label plain or ambiguous recipe ingredient lines as alternatives', () => {
		mockCookingLocale = 'en'
		const view = render(
			<CookingSubstitutionButton
				ingredientName='salt or pepper to taste'
				recipeAmount='1 tsp'
				recipeTitle='Test recipe'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:salt or pepper to taste',
			}),
		)
		expect(screen.queryByTestId('recipe-listed-option')).toBeNull()
		expect(mockedSuggest).not.toHaveBeenCalled()
		view.unmount()
	})

	it.each([
		[
			'en',
			/Ghee or coconut oil for the aromatics/,
			/refined coconut oil tastes more neutral/,
		],
		[
			'vi',
			/Phi tỏi gừng bằng ghee hay dầu dừa/,
			/dầu dừa tinh luyện có vị nhẹ hơn/,
		],
	])(
		'shows cited fat form differences only at a matching unfinished step in %s',
		async (locale, heading, detail) => {
			mockCookingLocale = locale
			const step3 =
				locale === 'vi'
					? 'Phi tỏi và gừng với bơ. Thêm cà chua xay.'
					: 'Butter + ginger garlic paste. Add tomato puree, simmer 20 min until oil separates. Add cream, sugar, garam masala.'
			const step5 =
				'Stir in extra butter, cream, and crushed kasuri methi. Serve with naan or rice.'
			const onChoice = jest.fn()
			mockedGetSubstitutions.mockResolvedValue({
				success: true,
				message: 'ok',
				statusCode: 200,
				data: [
					{
						alternative: 'Ghee',
						context: '',
						ratio: 1,
						techniqueEvidence: {
							sourceIngredientCanonicalName: 'butter',
							alternativeCanonicalName: 'ghee',
							kind: 'SOURCE_EXAMPLE',
							job: 'AROMATICS_BEFORE_TOMATO',
							sourceTitle: 'Indian Cooking at Home — Sur La Table',
							sourceUrl:
								'https://www.surlatable.com/on/demandware.static/-/Sites/default/dw88a917fc/images/slt_at_home/Indian_Cooking_at_Home_FEB_2021.pdf#page=6',
							sourceLocation: 'Classic Butter Chicken, page 6, step 2',
							sourceExample:
								'A separate recipe cooks ginger and garlic in ghee.',
							limitations: 'Not a test of this recipe.',
						},
					},
				],
			})
			const response = {
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable' as const,
					currentStepGrounded: true,
					substitutions: ['Ghee', 'Coconut oil'].map(name => ({
						name,
						notes: '',
						ratio: '1:1',
						confidenceScore: null,
					})),
				},
			}
			mockedSuggest.mockResolvedValue(response)
			const view = (stepNumber: number, stepContext: string) => (
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Renamed recipe'
					stepNumber={stepNumber}
					stepContext={stepContext}
					activeStepNumber={stepNumber}
					activeStepContext={stepContext}
					confirmCookInputs
					onChoice={onChoice}
				/>
			)
			const submit = async (pantry = 'Ghee, Coconut oil') => {
				fireEvent.click(
					screen.getByRole('button', {
						name: `findSubstituteForIngredient:${locale === 'vi' ? 'bơ' : 'butter'}`,
					}),
				)
				fireEvent.click(
					screen.getByRole('radio', { name: 'cookActionUnfinished' }),
				)
				fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
					target: { value: pantry },
				})
				fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
					target: { value: 'No fat has been added.' },
				})
				fireEvent.click(
					screen.getByRole('button', { name: 'cookFindUsingInputs' }),
				)
				const details = (
					await screen.findAllByText('cookSwapDetails')
				)[0].closest('details')!
				if (!details.open) fireEvent.click(details.querySelector('summary')!)
			}
			const rendered = render(view(3, step3))
			await submit()
			const task = await screen.findByRole('combobox', {
				name: locale === 'vi' ? /Ở bước 3/ : /For step 3/,
			})
			expect(
				screen.queryByRole('heading', { name: heading }),
			).not.toBeInTheDocument()
			fireEvent.change(task, { target: { value: 'AROMATICS_BEFORE_TOMATO' } })
			expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
			expect(screen.getByText(detail)).toBeInTheDocument()
			expect(screen.queryByText('1:1')).not.toBeInTheDocument()
			rendered.rerender(
				view(
					4,
					'Butter, cumin, ginger-garlic, onions, tomato puree. Cook until oil separates.',
				),
			)
			await submit()
			const stage = await screen.findByRole('combobox', {
				name: 'techniquePanQuestion',
			})
			expect(stage).toHaveValue('')
			for (const answer of ['fried', 'tomato', 'unsure', 'before', 'tomato']) {
				fireEvent.change(stage, { target: { value: answer } })
				expect(Boolean(screen.queryByRole('heading', { name: heading }))).toBe(
					answer === 'before',
				)
				const pastFatChoice = answer === 'fried' || answer === 'tomato'
				expect(
					screen.queryAllByRole('button', { name: substitutionActionName }),
				).toHaveLength(pastFatChoice ? 0 : 1)
				expect(
					Boolean(
						screen.queryByRole('button', { name: 'techniquePanBackToStep' }),
					),
				).toBe(pastFatChoice)
			}
			fireEvent.click(
				screen.getByRole('button', { name: 'techniquePanBackToStep' }),
			)
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
			expect(onChoice).not.toHaveBeenCalled()
			rendered.rerender(view(5, step5))
			await submit()
			await screen.findAllByRole('button', { name: substitutionActionName })
			expect(
				screen.queryByRole('heading', { name: heading }),
			).not.toBeInTheDocument()
			rendered.rerender(view(3, step3))
			await submit('Ghee')
			await screen.findByRole('button', { name: substitutionActionName })
			expect(screen.queryByText('Coconut oil')).not.toBeInTheDocument()
			expect(
				screen.queryByRole('heading', { name: heading }),
			).not.toBeInTheDocument()
			rendered.rerender(
				view(
					3,
					locale === 'vi'
						? 'Đã phi tỏi và gừng với bơ. Thêm cà chua xay.'
						: 'The butter, ginger and garlic are already cooked. Add tomato puree.',
				),
			)
			await submit()
			await screen.findAllByRole('button', { name: substitutionActionName })
			expect(
				screen.queryByRole('heading', { name: heading }),
			).not.toBeInTheDocument()
			expect(
				screen.queryByRole('combobox', {
					name: locale === 'vi' ? /Ở bước 3/ : /For step 3/,
				}),
			).not.toBeInTheDocument()
			expect(onChoice).not.toHaveBeenCalled()
		},
		30000,
	)

	it.each([
		['en', /can’t tell which option works better/],
		['vi', /Chưa đủ thông tin để biết lựa chọn nào hợp hơn/],
	])(
		'preserves server order for tied pantry choices in %s',
		async (locale, noRanking) => {
			mockCookingLocale = locale
			mockedSuggest.mockClear()
			mockedResolvePairIdentities.mockResolvedValue([])
			const step = 'Mix chicken with yogurt and spices to marinate.'
			const onChoice = jest.fn()
			const options = [
				{
					name: 'Sour cream',
					notes: 'Fixture: prefer this at the end of simmering.',
				},
				{
					name: 'Plain Greek yogurt',
					notes: 'Fixture: prefer this for marinating.',
				},
			].map(candidate => ({
				...candidate,
				ratio: '1:1',
				confidenceScore: null,
			}))
			const reply = {
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'yogurt',
					reason: 'unavailable' as const,
					currentStepGrounded: true,
					substitutions: options,
				},
			}
			mockedSuggest.mockResolvedValueOnce(reply).mockResolvedValueOnce(reply)
			render(
				<CookingSubstitutionButton
					ingredientName='yogurt'
					recipeTitle='Butter Chicken'
					stepNumber={1}
					stepContext={step}
					activeStepContext={step}
					onChoice={onChoice}
					confirmCookInputs
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:yogurt',
				}),
			)
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'Plain Greek yogurt, Sour cream' },
			})
			for (const bowlState of [
				'The chicken and spices are separate; no dairy added.',
				'The chicken and spices are mixed; no dairy added.',
			]) {
				fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
					target: { value: bowlState },
				})
				fireEvent.click(
					screen.getByRole('button', { name: 'cookFindUsingInputs' }),
				)
				await screen.findAllByRole('button', { name: substitutionActionName })
				fireEvent.click(
					screen.getByRole('button', {
						name: 'substitutionAlternativesDisclosure',
					}),
				)
				const actions = screen.getAllByRole('button', {
					name: substitutionActionName,
				})
				expect(actions).toHaveLength(2)
				const yogurt =
					locale === 'vi' ? 'sữa chua Hy Lạp nguyên vị' : 'Plain Greek yogurt'
				const cream = locale === 'vi' ? 'kem chua' : 'Sour cream'
				expect(actions[0].closest('li')).toHaveTextContent(cream)
				expect(actions[1].closest('li')).toHaveTextContent(yogurt)
				expect(screen.getByText(yogurt)).toBeInTheDocument()
				expect(screen.getByText(cream)).toBeInTheDocument()
				expect(
					screen.queryByText(/Fixture: prefer this|1:1/),
				).not.toBeInTheDocument()
				expect(screen.queryByText(noRanking)).toBeNull()
			}
			expect(mockedSuggest.mock.calls.map(call => call[2])).toEqual([
				expect.stringContaining(
					'The chicken and spices are separate; no dairy added.',
				),
				expect.stringContaining(
					'The chicken and spices are mixed; no dairy added.',
				),
			])
			expect(mockedSuggest.mock.calls.map(call => call[7])).toEqual([
				['Plain Greek yogurt', 'Sour cream'],
				['Plain Greek yogurt', 'Sour cream'],
			])
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	function openWhipping(
		step = 'Whip the egg whites to stiff peaks.',
		pantry = 'butter',
		ingredient = 'egg whites',
	) {
		render(
			<CookingSubstitutionButton
				ingredientName={ingredient}
				recipeTitle='Meringue'
				stepNumber={2}
				activeStepContext={step}
				onChoice={jest.fn()}
				confirmCookInputs
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name:
					'findSubstituteForIngredient:' +
					(mockCookingLocale === 'vi'
						? ({ sugar: 'đường', butter: 'bơ' }[ingredient] ?? ingredient)
						: ingredient),
			}),
		)
		fireEvent.click(screen.getByRole('radio', { name: 'cookActionUnfinished' }))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: pantry },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Clean bowl' },
		})
		return screen.getByRole('button', { name: 'cookFindUsingInputs' })
	}

	function withheld(reasons?: string[], originalIngredient = 'egg whites') {
		return {
			success: true,
			statusCode: 200,
			message: 'ok',
			data: {
				originalIngredient,
				reason: 'unavailable' as const,
				currentStepGrounded: true,
				suggestionDisposition: 'withheld' as const,
				suggestionWithheldReasons: reasons,
				substitutions: [
					{ name: 'butter', ratio: null, notes: '', confidenceScore: 1 },
				],
			},
		}
	}

	it('keeps a restored extract note as history in All ingredients, not an instruction', () => {
		render(
			<FullIngredientListDialog
				open
				onOpenChange={jest.fn()}
				recipeTitle='Fixture'
				ingredients={[{ name: 'milk', quantity: '120', unit: 'ml' }]}
				stepNumber={3}
				steps={[
					{
						stepNumber: 2,
						title: 'Batter',
						description: 'Pour 120 ml milk into the batter.',
					},
					{
						stepNumber: 3,
						title: 'Flavor',
						description: 'Add the vanilla to perfume the batter.',
					},
				]}
				cookChoiceNotes={[
					{
						ownerId: 'cook-1',
						sessionId: 'session-1',
						recipeId: 'recipe-1',
						stepNumber: 2,
						originalIngredient: 'milk',
						substituteIngredient: 'pure vanilla extract',
						savedUseContext: 'Old instruction',
					},
				]}
			/>,
		)
		expect(screen.getByText(/^recordedBatterChoiceTitle/)).toBeVisible()
		expect(screen.getByText('batterChoiceConflict')).toBeVisible()
		expect(screen.queryByText('Old instruction')).toBeNull()
		expect(mockedSuggest).not.toHaveBeenCalled()
	})

	it('does not offer extract from an older grounded AI response for the current milk step', async () => {
		const search = openWhipping(
			'Sift the flour. Whisk 1.5 cups of milk into the pancake batter.',
			'pure vanilla extract, soy milk',
			'milk',
		)
		const legacy = withheld(undefined, 'milk')
		mockedSuggest.mockResolvedValueOnce({
			...legacy,
			data: {
				...legacy.data,
				suggestionDisposition: undefined,
				substitutions: ['pure vanilla extract', 'soy milk'].map(name => ({
					name,
					ratio: null,
					notes: 'Bake in the oven.',
					confidenceScore: 1,
				})),
			},
		})
		fireEvent.click(search)
		await screen.findByText('soy milk', { selector: 'h3' })
		expect(resolveProductGraphPairIdentities).toHaveBeenCalledWith('milk', [
			'soy milk',
		])
		expect(screen.queryByText('pure vanilla extract')).toBeNull()
		expect(
			screen.getAllByRole('button', { name: substitutionActionName }),
		).toHaveLength(1)
	})

	it.each(['step', 'account'])(
		'does not revive an old flavor suggestion after a %s switch and drawer reopen',
		async change => {
			const props = {
				ingredientName: 'vanilla',
				recipeTitle: 'Fixture',
				stepNumber: 1,
				stepContext: 'Add the vanilla to perfume the batter.',
				confirmCookInputs: true,
				onChoice: jest.fn(),
			}
			const old = deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
			mockedSuggest.mockReturnValueOnce(old.promise)
			const view = render(<CookingSubstitutionButton {...props} />)
			function request(ingredient: string) {
				fireEvent.click(
					screen.getByRole('button', {
						name: 'findSubstituteForIngredient:' + ingredient,
					}),
				)
				fireEvent.click(
					screen.getByRole('radio', { name: 'cookActionUnfinished' }),
				)
				fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
					target: { value: 'pure vanilla extract' },
				})
				fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
					target: { value: 'Clean bowl' },
				})
				fireEvent.click(
					screen.getByRole('button', { name: 'cookFindUsingInputs' }),
				)
			}
			const response = (ingredient: string) => ({
				...withheld(undefined, ingredient),
				data: {
					...withheld(undefined, ingredient).data,
					suggestionDisposition: undefined,
					substitutions: [
						{
							name: 'pure vanilla extract',
							ratio: null,
							notes: '',
							confidenceScore: 1,
						},
					],
				},
			})
			request('vanilla')
			expect(mockedSuggest).toHaveBeenCalledTimes(1)
			if (change === 'account') mockCookingUserId = 'cook-2'
			const next =
				change === 'step'
					? {
							...props,
							ingredientName: 'milk',
							stepNumber: 2,
							stepContext: 'Sift the flour. Pour 120 ml milk into the batter.',
						}
					: props
			view.rerender(<CookingSubstitutionButton {...next} />)
			await act(async () => old.resolve(response('vanilla')))
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).toBeNull()
			mockedSuggest.mockResolvedValueOnce(response(next.ingredientName))
			request(next.ingredientName)
			if (change === 'step') {
				await screen.findByText(
					jest.requireActual('../../../../messages/en.json').cooking
						.substitutionWithheld,
				)
				expect(
					screen.queryByRole('button', { name: substitutionActionName }),
				).toBeNull()
			} else {
				expect(
					await screen.findByRole('button', { name: substitutionActionName }),
				).toBeEnabled()
			}
			expect(props.onChoice).not.toHaveBeenCalled()
		},
	)
	;(process.env.LIQUID_WIRE
		? it.each(['en', 'vi'])
		: it.skip.each(['en', 'vi']))(
		'fresh liquid role drawer in %s',
		async locale => {
			mockCookingLocale = locale
			const messages = (
				locale === 'vi'
					? jest.requireActual('../../../../messages/vi.json')
					: jest.requireActual('../../../../messages/en.json')
			).cooking
			const rows = JSON.parse(
				readFileSync(process.env.LIQUID_WIRE!, 'utf8'),
			) as {
				ingredient: string
				step: string
				pantry: string[]
				expected: string[]
				response: Awaited<ReturnType<typeof suggestSubstitutions>>
			}[]
			expect(rows).toHaveLength(6)
			for (const { ingredient, step, pantry, expected, response } of rows) {
				mockedSuggest.mockResolvedValueOnce(response)
				const search = openWhipping(step, pantry.join(', '), ingredient)
				fireEvent.click(search)
				if (!expected.length) {
					await screen.findByText(messages.substitutionWithheld)
					expect(screen.queryByLabelText('usedSomethingElse')).toBeNull()
					expect(
						screen.queryByRole('button', { name: 'saveMyStepChoice' }),
					).toBeNull()
					expect(
						screen.getByRole('button', { name: 'cookedWithoutSubstitute' }),
					).toBeEnabled()
				}
				expect(mockedSuggest).toHaveBeenLastCalledWith(
					ingredient,
					'unavailable',
					expect.any(String),
					undefined,
					[],
					undefined,
					step,
					pantry,
					'unfinished',
				)
				for (const candidate of expected) await screen.findByText(candidate)
				for (const candidate of pantry.filter(
					name => !expected.includes(name),
				)) {
					expect(screen.queryByText(candidate)).toBeNull()
				}
				expect(
					screen.queryAllByRole('button', { name: substitutionActionName }),
				).toHaveLength(expected.length)
				expect(screen.queryByText(messages.cookWithheldWhipping)).toBeNull()
				expect(screen.queryByText(messages.cookWithheldIngredient)).toBeNull()
				cleanup()
			}
		},
	)

	const conflict = 'source_defined_technique_conflict'
	it.each(['en', 'vi'])(
		'explains missing allergy evidence in %s',
		async locale => {
			mockCookingLocale = locale
			mockCookingAllergenFlags = ['soy']
			const messages = (
				locale === 'vi'
					? jest.requireActual('../../../../messages/vi.json')
					: jest.requireActual('../../../../messages/en.json')
			).cooking
			const response = withheld(['bounded_ingredient_policy'], 'butter')
			response.data.substitutions = []
			mockedSuggest.mockResolvedValueOnce(response)
			fireEvent.click(
				openWhipping('Mix butter into the filling.', 'seasoning mix', 'butter'),
			)
			await screen.findByText(messages.cookWithheldAllergy)
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).toBeNull()
			expect(screen.queryByText(messages.cookWithheldIngredient)).toBeNull()
		},
	)
	it.each(['en', 'vi'])(
		'shows only the latest grounded withholding guidance in %s',
		async locale => {
			mockCookingLocale = locale
			const messages = (
				locale === 'vi'
					? jest.requireActual('../../../../messages/vi.json')
					: jest.requireActual('../../../../messages/en.json')
			).cooking
			const search = openWhipping(undefined, 'butter, sugar')
			for (const [reason, key] of [
				[conflict, 'cookWithheldWhipping'],
				['current_step_grounding', 'cookWithheldStep'],
				['unsupported_quantitative_guidance', 'cookWithheldAmount'],
				['bounded_ingredient_policy', 'cookWithheldIngredient'],
			]) {
				mockedSuggest.mockResolvedValueOnce(withheld([reason]))
				fireEvent.click(search)
				await screen.findByText(messages[key])
				expect(
					screen.queryByRole('button', { name: substitutionActionName }),
				).toBeNull()
				expect(screen.queryByText('butter')).toBeNull()
			}
			const pending =
				deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
			mockedSuggest.mockReturnValueOnce(pending.promise)
			fireEvent.click(search)
			expect(screen.queryByText(messages.cookWithheldIngredient)).toBeNull()
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'sugar' },
			})
			mockedSuggest.mockResolvedValueOnce(withheld())
			fireEvent.click(search)
			await screen.findByText(messages.substitutionWithheld)
			await act(async () => pending.resolve(withheld([conflict])))
			expect(
				screen.getByText(messages.substitutionWithheld),
			).toBeInTheDocument()
			expect(screen.queryByText(messages.cookWithheldWhipping)).toBeNull()
		},
		30000,
	)

	it.each([
		{ reasons: ['future'] },
		{ reasons: [] },
		{ reasons: [conflict, 'bounded_ingredient_policy'] },
		{ reasons: [conflict], step: 'Do not whip egg whites to stiff peaks.' },
		{ reasons: [conflict], step: 'Fold the egg whites into the batter.' },
		{ reasons: [conflict], ingredient: 'sugar' },
	])(
		'keeps ambiguous withholding generic: %j',
		async ({ reasons, step, ingredient }) => {
			mockCookingLocale = 'vi'
			mockedSuggest.mockResolvedValueOnce(withheld(reasons, ingredient))
			fireEvent.click(openWhipping(step, undefined, ingredient))
			await screen.findByText(
				jest.requireActual('../../../../messages/vi.json').cooking
					.substitutionWithheld,
			)
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).toBeNull()
		},
	)

	it.each(['matched', 'withheld', 'unavailable'] as const)(
		'renders the curated pantry %s response without treating it as a recorded swap',
		async status => {
			const post = jest.mocked(api.post)
			post.mockResolvedValueOnce({
				data: {
					success: true,
					data:
						status === 'matched'
							? {
									status,
									candidate: 'Lard',
									changesVegetarian: true,
									sourceUrl: 'https://findmerecipe.com/recipe/sinangag/',
								}
							: { status },
				},
			})
			const onChoice = jest.fn()
			const step =
				'Thinly sliced garlic in oil on medium heat until golden and crispy. Remove half for topping.'
			render(
				<CookingSubstitutionButton
					ingredientName='Oil'
					recipeIngredients={['Oil']}
					recipeTitle='Garlic Fried Rice'
					recipeId='fixture-recipe'
					stepNumber={1}
					activeStepNumber={1}
					stepContext={step}
					activeStepContext={step}
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'findSubstituteForIngredient:Oil' }),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'Lard' },
			})
			fireEvent.click(screen.getByText('pantryCheck'))
			await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled())
			fireEvent.change(screen.getByRole('combobox'), {
				target: { value: 'pork_allowed' },
			})
			fireEvent.click(screen.getByText('pantrySubmit'))
			expect(post.mock.calls[0][1]).toEqual({
				recipeId: 'fixture-recipe',
				ingredient: 'Oil',
				stepNumber: 1,
				available: ['Lard'],
				actionState: 'unfinished',
				diet: 'pork_allowed',
			})
			if (status === 'matched') {
				expect(await screen.findByText('pantryChangesVegetarian')).toBeVisible()
				expect(
					screen.getByRole('link', { name: 'pantrySource' }),
				).toHaveAttribute('href', 'https://findmerecipe.com/recipe/sinangag/')
			} else {
				expect(
					await screen.findByText(
						status === 'withheld' ? 'pantryWithheld' : 'pantryUnavailable',
					),
				).toBeVisible()
				expect(screen.queryByText(/^pantryListed/)).toBeNull()
				expect(screen.queryByRole('link', { name: 'pantrySource' })).toBeNull()
			}
			expect(mockedSuggest).not.toHaveBeenCalled()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it.each([
		'diet',
		'account',
		'step',
		'available',
		'closed',
		'finished',
		'profile',
		'focus-return',
	])('drops delayed pantry results on changed %s', async change => {
		const pending = deferred<{
			data: {
				success: boolean
				data: { status: string; candidate: string; changesVegetarian: boolean }
			}
		}>()
		const post = jest.mocked(api.post)
		post.mockReturnValueOnce(pending.promise)
		const props = {
			ingredientName: 'Salt',
			recipeIngredients: ['Salt'],
			recipeTitle: 'Soup',
			recipeId: 'soup-1',
			stepNumber: 2,
			activeStepNumber: 2,
			stepContext: 'Season.',
			activeStepContext: 'Season.',
			confirmCookInputs: true,
			onChoice: jest.fn(),
		}
		const view = render(<CookingSubstitutionButton {...props} />)
		fireEvent.click(
			screen.getByRole('button', { name: 'findSubstituteForIngredient:Salt' }),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'Fixture' },
		})
		fireEvent.click(screen.getByText('pantryCheck'))
		await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled())
		const diet = screen.getByRole('combobox')
		fireEvent.change(diet, { target: { value: 'pork_allowed' } })
		fireEvent.click(screen.getByText('pantrySubmit'))
		expect(post).toHaveBeenCalledTimes(1)
		const signal = post.mock.calls[0][2]?.signal
		if (change === 'diet')
			fireEvent.change(diet, { target: { value: 'vegetarian' } })
		if (change === 'account') mockCookingUserId = 'new-cook'
		if (change === 'profile') mockCookingAllergenFlags = ['milk']
		if (change === 'focus-return') fireEvent(window, new Event('focus'))
		if (change === 'available')
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'Another' },
			})
		if (change === 'closed') fireEvent.click(screen.getByText('pantryCheck'))
		if (change === 'finished')
			fireEvent.click(screen.getByLabelText('cookActionFinished'))
		view.rerender(
			<CookingSubstitutionButton
				{...props}
				activeStepNumber={change === 'step' ? 3 : 2}
			/>,
		)
		expect(signal?.aborted).toBe(true)
		await act(async () =>
			pending.resolve({
				data: {
					success: true,
					data: {
						status: 'matched',
						candidate: 'Fixture',
						changesVegetarian: true,
					},
				},
			}),
		)
		expect(screen.queryByText('pantryListed')).toBeNull()
		expect(mockedSuggest).not.toHaveBeenCalled()
		expect(props.onChoice).not.toHaveBeenCalled()
	})

	it('sends the current step and confirmed kitchen facts, then filters the returned options', async () => {
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Garlic sauce'
				stepNumber={2}
				activeStepContext='Soften garlic in butter.'
				onChoice={jest.fn()}
				confirmCookInputs
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		expect(mockedSuggest).not.toHaveBeenCalled()
		fireEvent.click(screen.getByText('packageRecallTitle'))
		fireEvent.click(screen.getByRole('button', { name: 'packageRecallCheck' }))
		expect(screen.getByText('packageRecallInsufficient')).toHaveTextContent(
			'packageRecallInsufficient',
		)
		expect(mockedSuggest).not.toHaveBeenCalled()
		fireEvent.click(screen.getByText('packageRecallTitle'))
		fireEvent.click(screen.getByRole('radio', { name: 'cookActionUnfinished' }))
		const available = screen.getByLabelText('cookAvailableLabel')
		fireEvent.change(available, { target: { value: 'coconut oil, olive oil' } })
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Garlic is chopped; no fat added' },
		})
		const search = screen.getByRole('button', { name: 'cookFindUsingInputs' })
		fireEvent.click(search)
		expect(
			await screen.findByText('coconut oil', { selector: 'h3' }),
		).toBeInTheDocument()
		expect(screen.getByTestId('cook-pantry-scope')).toHaveTextContent(
			'cookPantryScope coconut oil, olive oil',
		)
		expect(screen.queryByText('olive oil')).not.toBeInTheDocument()
		expect(mockedSuggest).toHaveBeenCalledWith(
			'butter',
			'unavailable',
			expect.stringContaining(
				'Recipe: Garlic sauce\nCook-reported bowl or pan state: Garlic is chopped; no fat added',
			),
			undefined,
			[],
			undefined,
			'Soften garlic in butter.',
			['coconut oil', 'olive oil'],
			'unfinished',
			true,
			'Garlic sauce',
		)
		expect(screen.queryByText('1:1')).not.toBeInTheDocument()
		expect(
			screen.queryByText('Works well for sauteing'),
		).not.toBeInTheDocument()
		fireEvent.change(available, { target: { value: 'olive oil' } })
		expect(screen.queryByText('coconut oil')).not.toBeInTheDocument()
		expect(screen.queryByTestId('cook-pantry-scope')).not.toBeInTheDocument()
		fireEvent.click(search)
		expect(await screen.findByText('cookNoAvailableMatch')).toBeInTheDocument()
		expect(mockedSuggest).toHaveBeenCalledTimes(2)
		expect(mockedSuggest.mock.calls[1][7]).toEqual(['olive oil'])
		expect(mockedResolvePairIdentities).toHaveBeenCalledTimes(1)
	})

	it.each([
		['cookActionFinished', 'cookActionFinishedHelp'],
		['cookIngredientFullyAdded:butter', 'cookIngredientFullyAddedHelp'],
	])(
		'refuses requests and recording for %s, including a reply already in flight',
		async (state, help) => {
			const onChoice = jest.fn()
			const pending =
				deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
			mockedSuggest.mockReturnValueOnce(pending.promise)
			render(
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Garlic sauce'
					stepNumber={2}
					activeStepContext='Soften garlic in butter.'
					onChoice={onChoice}
					confirmCookInputs
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: 'findSubstituteForIngredient:butter',
				}),
			)
			const finished = screen.getByRole('radio', { name: state })
			fireEvent.click(finished)
			expect(screen.getByRole('status')).toHaveTextContent(help)
			expect(
				screen.queryByRole('button', { name: 'cookFindUsingInputs' }),
			).not.toBeInTheDocument()
			expect(
				screen.queryByRole('button', { name: 'cookedWithoutSubstitute' }),
			).not.toBeInTheDocument()
			expect(mockedSuggest).not.toHaveBeenCalled()
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'coconut oil' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'Garlic is chopped' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			expect(mockedSuggest).toHaveBeenCalledTimes(1)
			fireEvent.click(finished)
			await act(async () =>
				pending.resolve({
					success: true,
					message: 'ok',
					statusCode: 200,
					data: {
						originalIngredient: 'butter',
						reason: 'unavailable',
						currentStepGrounded: true,
						substitutions: [
							{
								name: 'coconut oil',
								ratio: null,
								notes: '',
								confidenceScore: null,
							},
						],
					},
				}),
			)
			expect(screen.queryByText('coconut oil')).not.toBeInTheDocument()
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).not.toBeInTheDocument()
			expect(mockedResolvePairIdentities).not.toHaveBeenCalled()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	beforeEach(() => {
		mockCookingLocale = 'en'
		mockCookingUserId = 'cook-1'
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
				currentStepGrounded: true,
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
		mockedResolvePairIdentities.mockResolvedValue([])
		mockedPairEvidence.mockResolvedValue({
			status: 'unresolved',
			originalFoodId: null,
			candidateFoodId: null,
			sharedCompounds: [],
		})
	})

	async function openResultForStateChecks() {
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValue({
			success: false,
			statusCode: 503,
		})
		const onChoice = jest.fn()
		const step = 'Soften garlic in butter.'
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Garlic sauce'
				recipeId='sauce-1'
				recipeIngredients={['butter']}
				sessionId='session-a'
				stepNumber={2}
				activeStepNumber={2}
				stepContext={step}
				activeStepContext={step}
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Garlic only, no fat yet.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		await screen.findByTestId('cook-result-summary')
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: substitutionActionName }),
			).toBeEnabled(),
		)
		return onChoice
	}

	it('preserves AI results, drafts, the neutral diet and completed pantry results across panel toggles', async () => {
		const onChoice = await openResultForStateChecks()
		fireEvent.click(screen.getByText('cookInputsEdit'))
		const post = jest.mocked(api.post)
		post.mockResolvedValueOnce({
			data: { success: true, data: { status: 'no_match' } },
		})
		fireEvent.click(screen.getByText('pantryCheck'))
		const diet = screen.getByRole('combobox', { name: 'pantryWho' })
		expect(
			within(diet).getByRole('option', { name: 'pantryNoAdditional' }),
		).toHaveValue('none')
		fireEvent.change(diet, { target: { value: 'none' } })
		fireEvent.click(screen.getByRole('button', { name: 'pantrySubmit' }))
		await screen.findByText('pantryNone')
		expect(post).toHaveBeenCalledTimes(1)
		expect(post.mock.calls[0][1]).toEqual(
			expect.objectContaining({ diet: 'none', available: ['coconut oil'] }),
		)
		for (let count = 0; count < 2; count++) {
			fireEvent.click(screen.getByText('pantryCheck'))
			expect(screen.getByTestId('cook-result-summary')).toBeVisible()
			expect(screen.getByLabelText('cookAvailableLabel')).toHaveValue(
				'coconut oil',
			)
			expect(screen.getByLabelText('cookBowlLabel')).toHaveValue(
				'Garlic only, no fat yet.',
			)
			expect(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			).toBeVisible()
		}
		expect(screen.getByRole('combobox', { name: 'pantryWho' })).toHaveValue(
			'none',
		)
		expect(screen.getByText('pantryNone')).toBeVisible()
		fireEvent(window, new Event('focus'))
		await waitFor(() =>
			expect(screen.getByRole('combobox', { name: 'pantryWho' })).toBeEnabled(),
		)
		expect(screen.getByRole('combobox', { name: 'pantryWho' })).toHaveValue(
			'none',
		)
		expect(screen.getByText('pantryNone')).toBeVisible()
		expect(mockedSuggest).toHaveBeenCalledTimes(1)
		expect(post).toHaveBeenCalledTimes(1)
		expect(onChoice).not.toHaveBeenCalled()
	})

	it.each(['same', 'changed', 'failed'] as const)(
		'preserves a completed result on focus only after the stored profile is verified: %s',
		async scenario => {
			const onChoice = await openResultForStateChecks()
			const refreshed =
				deferred<Awaited<ReturnType<typeof getCookingPreferences>>>()
			preferences.mockReturnValueOnce(refreshed.promise)
			fireEvent(window, new Event('focus'))
			expect(screen.getByTestId('cook-result-summary')).toBeVisible()
			const record = screen.getByRole('button', {
				name: substitutionActionName,
			})
			expect(record).toBeDisabled()
			fireEvent.click(record)
			expect(onChoice).not.toHaveBeenCalled()
			await act(async () => {
				if (scenario === 'failed')
					refreshed.reject(new Error('profile unavailable'))
				else
					refreshed.resolve({
						...emptyPreferences,
						data: {
							...emptyPreferences.data,
							dietaryRestrictions: scenario === 'changed' ? ['vegan'] : [],
						},
					})
			})
			if (scenario === 'same') {
				expect(screen.getByTestId('cook-result-summary')).toBeVisible()
				expect(record).toBeEnabled()
			} else {
				expect(screen.queryByTestId('cook-result-summary')).toBeNull()
				expect(
					screen.queryByRole('button', { name: substitutionActionName }),
				).toBeNull()
			}
			expect(screen.getByLabelText('cookAvailableLabel')).toHaveValue(
				'coconut oil',
			)
			expect(screen.getByLabelText('cookBowlLabel')).toHaveValue(
				'Garlic only, no fat yet.',
			)
			expect(mockedSuggest).toHaveBeenCalledTimes(1)
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it('states missing measures and methods without promoting model ratios, then records only an explicit choice', async () => {
		mockCookingLocale = 'vi'
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'Unavailable',
		})
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: {
				originalIngredient: 'Extra virgin olive oil',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{
						name: 'canola oil',
						ratio: '1:1',
						notes: 'Use 80 ml according to the model.',
						confidenceScore: 0.98,
					},
				],
			},
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='Extra virgin olive oil'
				recipeTitle='Garlic pasta'
				recipeQuantity={80}
				recipeUnit='ml'
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Cold pan, garlic, olive oil. Heat together slowly.'
				activeStepContext='Cold pan, garlic, olive oil. Heat together slowly.'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
		fireEvent.click(screen.getByRole('radio', { name: 'cookActionUnfinished' }))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'canola oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Nothing added.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		const summary = await screen.findByTestId('cook-result-summary')
		expect(within(summary).getByTestId('cook-result-amount')).toHaveTextContent(
			'Chưa có lượng dùng được xác minh.',
		)
		expect(within(summary).getByTestId('cook-result-method')).toHaveTextContent(
			'Chưa có cách dùng được xác minh cho bước này.',
		)
		expect(summary).not.toHaveTextContent('80 ml')
		expect(summary).not.toHaveTextContent('1:1')
		expect(screen.getByTestId('cook-result-record-scope')).toHaveTextContent(
			'Lưu dầu cải canola thay dầu ô liu nguyên chất (extra virgin) vào bước 2',
		)
		expect(screen.getByTestId('backend-allergen-assessment')).toHaveAttribute(
			'data-decision',
			'allow_bounded',
		)
		expect(screen.getAllByText('cookSwapDetails')).toHaveLength(1)
		expect(screen.queryByText('substitutionEvidenceDisclosure')).toBeNull()
		expect(screen.getByTestId('cook-result-evidence')).not.toHaveAttribute(
			'open',
		)
		expect(onChoice).not.toHaveBeenCalled()
		fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận lựa chọn' }))
		await waitFor(() =>
			expect(onChoice).toHaveBeenCalledWith(
				'accept',
				'canola oil',
				undefined,
				undefined,
				undefined,
			),
		)
	})

	it.each([
		['vi', 429, 'Dịch vụ gợi ý đang giới hạn số yêu cầu.'],
		['vi', 503, 'Dịch vụ gợi ý tạm thời chưa sẵn sàng.'],
		['en', 429, 'The suggestion service is limiting requests.'],
	] as const)(
		'localizes a %s service failure (%s) without presenting a substitute',
		async (locale, statusCode, wording) => {
			mockCookingLocale = locale
			mockedGetSubstitutions.mockResolvedValue({
				success: true,
				statusCode: 200,
				message: 'ok',
				data: [],
			})
			mockedDiscoverCookSwap.mockResolvedValue({
				success: false,
				statusCode: 503,
				message: 'Unavailable',
			})
			mockedSuggest.mockResolvedValueOnce({
				success: false,
				statusCode,
				message: 'Gemini is temporarily unavailable. Try again later.',
			})
			const onChoice = jest.fn()
			render(
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Garlic sauce'
					stepNumber={2}
					activeStepContext='Soften garlic in butter.'
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
			)
			fireEvent.click(
				screen.getByRole('radio', { name: 'cookActionUnfinished' }),
			)
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'coconut oil' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'Nothing added.' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			expect(await screen.findByRole('alert')).toHaveTextContent(wording)
			expect(
				screen.queryByText(
					'Gemini is temporarily unavailable. Try again later.',
				),
			).toBeNull()
			expect(screen.queryByTestId('cook-result-summary')).toBeNull()
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).toBeNull()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it('discards a Cook Now response from the previous account', async () => {
		const pending = deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
		mockedSuggest.mockReturnValueOnce(pending.promise)
		const props = {
			ingredientName: 'butter',
			recipeTitle: 'Garlic sauce',
			stepNumber: 2,
			activeStepContext: 'Soften garlic in butter.',
			onChoice: jest.fn(),
			confirmCookInputs: true,
		}
		const { rerender } = render(<CookingSubstitutionButton {...props} />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(screen.getByRole('radio', { name: 'cookActionUnfinished' }))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Garlic is chopped' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		expect(mockedSuggest).toHaveBeenCalledTimes(1)
		mockCookingUserId = 'cook-2'
		rerender(<CookingSubstitutionButton {...props} />)
		await act(async () =>
			pending.resolve({
				success: true,
				message: 'ok',
				statusCode: 200,
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{
							name: 'coconut oil',
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
					],
				},
			}),
		)
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		expect(screen.queryByText('coconut oil')).not.toBeInTheDocument()
		expect(mockedResolvePairIdentities).not.toHaveBeenCalled()
		expect(props.onChoice).not.toHaveBeenCalled()
	})

	it('carries an AI proposed pair through the exact FooDB crosswalk into visible evidence', async () => {
		const identity = {
			status: 'resolved' as const,
			originalFoodId: '667',
			originalFoodName: 'Butter',
			originalFoodPublicId: 'FOOD00648',
			candidateFoodId: '973',
			candidateFoodName: 'Coconut oil',
			candidateFoodPublicId: 'FOOD00941',
			sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
			sourceFoodJsonSha256:
				'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
		}
		mockedResolvePairIdentities.mockResolvedValueOnce([identity])
		mockedPairEvidence.mockResolvedValueOnce({
			status: 'available',
			originalFoodId: '667',
			candidateFoodId: '973',
			originalName: 'Butter',
			candidateName: 'Coconut oil',
			originalCompoundCount: 69,
			candidateCompoundCount: 17,
			provenance: {
				manifestSha256:
					'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
				nodesSha256:
					'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94',
				edgesSha256:
					'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f',
				source: 'FooDB 1.0',
				releaseDate: '2020-04-07',
				license: 'CC BY-NC 4.0',
				scope: 'Top-255 profile scope; export-eligible edges only',
				interpretation:
					'Missing relations are unknown; presence is not quantity or substitution evidence.',
			},
			sharedCompounds: [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			],
		})

		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		fireEvent.click((await screen.findAllByText('compoundComparisonTitle'))[0])
		const pairEvidence = await screen.findByTestId(
			'product-graph-pair-evidence',
		)
		await waitFor(() =>
			expect(pairEvidence).toHaveTextContent('foodb:1.0:food-id:973'),
		)
		expect(pairEvidence).toHaveTextContent('FOOD00648')
		expect(pairEvidence).toHaveTextContent('FOOD00941')
		expect(pairEvidence).toHaveTextContent('alpha-Tocopherol')
		expect(mockedResolvePairIdentities).toHaveBeenCalledWith('butter', [
			'coconut oil',
		])
		expect(mockedPairEvidence).toHaveBeenCalledWith(
			identity,
			'butter',
			'coconut oil',
			expect.anything(),
		)
	})

	it('preflights 500 characters while sending recipe title and current step separately', async () => {
		const recipeIngredients = ['butter', 'flour']
		const prefix =
			'Recipe: Cake\nRecipe ingredients: butter, flour\nCurrent step: '
		const context = `${prefix}${'x'.repeat(500 - prefix.length)}`
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={recipeIngredients}
				stepContext={'x'.repeat(500 - prefix.length)}
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		await screen.findByText('coconut oil', { selector: 'p' })

		expect(context).toHaveLength(500)
		expect(mockedSuggest.mock.calls[0][2]).toBe(
			'Recipe: Cake\nRecipe ingredients: butter, flour',
		)
		expect(mockedSuggest.mock.calls[0][6]).toBe('x'.repeat(500 - prefix.length))
		expect(screen.queryByRole('textbox')).toBeNull()
	})

	it('ignores a pending suggestion when the recipe ingredient list changes', async () => {
		const pending = deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
		mockedSuggest.mockReturnValueOnce(pending.promise)
		const onChoice = jest.fn().mockResolvedValue(true)
		const view = render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={['butter', 'flour']}
				onChoice={onChoice}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		expect(mockedSuggest).toHaveBeenCalledTimes(1)

		await act(async () => {
			view.rerender(
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeTitle='Cake'
					recipeIngredients={['butter', 'coconut oil']}
					onChoice={onChoice}
				/>,
			)
		})
		await act(async () => {
			pending.resolve({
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
			await pending.promise
		})

		expect(mockedResolvePairIdentities).not.toHaveBeenCalled()
	})

	it('lets a Vietnamese cook edit a 501-character context without losing the step', async () => {
		mockCookingLocale = 'vi'
		const prefix =
			'Recipe: Cake\nRecipe ingredients: butter, flour\nCurrent step: '
		const step = 'x'.repeat(501 - prefix.length)
		const fullContext = `${prefix}${step}`
		const editedContext = `Current step: ${step}`
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={['butter', 'flour']}
				stepContext={step}
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)

		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:bơ',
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

		await screen.findByText('dầu dừa')
		expect(mockedSuggest.mock.calls[0][2]).toBe(editedContext)
		expect(mockedSuggest.mock.calls[0][6]).toBeUndefined()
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

	it('keeps cooking guidance visible while hiding unverified proposal figures', async () => {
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
		expect(screen.queryByText('Presence-only overlap is recorded.')).toBeNull()
		expect(
			screen.getByText('Whisk into the dressing gradually.'),
		).toBeInTheDocument()
		expect(
			screen.queryByText('No compound-grounded assessment is available.'),
		).toBeNull()
		expect(screen.getAllByText('pairUnverifiedMetricsHidden')).toHaveLength(2)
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
		await waitFor(() =>
			expect(onUserChoice).toHaveBeenCalledWith('Ghee', 'for higher heat'),
		)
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
			expect(onUserChoice).toHaveBeenCalledWith('coconut oil', 'in baking'),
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
				recipeIngredients={['butter', 'onion', 'stock']}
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
				'Recipe: Weeknight Curry\nRecipe ingredients: butter, onion, stock',
				undefined,
				[],
				'sess-xyz',
				'Melt the butter in a pan',
			)
		})

		const useBtn = await screen.findByRole('button', {
			name: substitutionActionName,
		})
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
		expect(JSON.stringify(onChoice.mock.calls[0])).not.toMatch(
			/amount|quantity|ratio/i,
		)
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
		expect(
			await screen.findByText('current suggestion', { selector: 'p' }),
		).toBeTruthy()
	})

	it('drops pending suggestions when the recipe ingredient context changes', async () => {
		type SuggestionResponse = Awaited<ReturnType<typeof suggestSubstitutions>>
		const oldRequest = deferred<SuggestionResponse>()
		mockedSuggest.mockReturnValueOnce(oldRequest.promise)
		const onChoice = jest.fn().mockResolvedValue(true)
		const { rerender } = render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				recipeIngredients={['butter', 'rice']}
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		rerender(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Weeknight Curry'
				recipeIngredients={['butter', 'rice', 'milk']}
				onChoice={onChoice}
			/>,
		)
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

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
		expect(screen.queryByText('stale suggestion')).toBeNull()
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
			await screen.findByRole('button', { name: substitutionActionName }),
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
		await screen.findByRole('alert')
		expect(screen.getByRole('alert')).toHaveTextContent(
			'The suggestion service is temporarily unavailable. Try again later.',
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

	it('shows exact FooDB evidence for saved alternatives without reviving withheld AI options', async () => {
		mockCookingLocale = 'en'
		mockedSuggest.mockResolvedValueOnce(
			withheld(['bounded_ingredient_policy'], 'butter'),
		)
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'Saved source entry for higher heat.',
					ratio: 1,
					culinaryUses: null,
				},
				{
					alternative: 'coconut oil',
					context: 'Saved source entry for vegan baking.',
					ratio: 1,
					culinaryUses: ['BAKING'],
				},
			],
		})
		mockedResolvePairIdentities.mockResolvedValueOnce([
			{
				status: 'resolved',
				originalFoodId: '667',
				candidateFoodId: '974',
			},
			{
				status: 'unresolved',
				originalFoodId: null,
				candidateFoodId: null,
			},
		])
		mockedPairEvidence.mockResolvedValue({
			status: 'available',
			originalFoodId: '667',
			candidateFoodId: '974',
			originalName: 'Butter',
			candidateName: 'Ghee',
			originalCompoundCount: 2,
			candidateCompoundCount: 1,
			provenance: {
				manifestSha256: 'manifest',
				nodesSha256: 'nodes',
				edgesSha256: 'edges',
				source: 'FooDB 1.0',
				releaseDate: '2020-04-07',
				license: 'CC BY-NC 4.0',
				scope: 'test scope',
				interpretation: 'Presence only.',
			},
			sharedCompounds: [
				{ id: 'foodb:1.0:compound-id:1', name: 'Test compound' },
			],
		})
		const onChoice = jest.fn()
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		expect(
			await screen.findByText('withheldSavedEvidenceTitle'),
		).toBeInTheDocument()
		expect(screen.getByText('ghee', { selector: 'p' })).toBeInTheDocument()
		expect(
			screen.getByText('coconut oil', { selector: 'p' }),
		).toBeInTheDocument()
		for (const summary of await screen.findAllByText('compoundComparisonTitle'))
			fireEvent.click(summary)
		await waitFor(() => expect(mockedPairEvidence).toHaveBeenCalled())
		expect((await screen.findAllByText(/Test compound/)).length).toBe(2)
		expect(
			screen.queryByRole('button', { name: substitutionActionName }),
		).toBeNull()
		expect(
			screen.queryByRole('button', { name: 'recordAsMyChoice' }),
		).toBeNull()
		expect(mockedSuggest).toHaveBeenCalledTimes(1)
		expect(mockedGetSubstitutions).toHaveBeenCalledWith('butter')
		expect(mockedResolvePairIdentities).toHaveBeenCalledWith('butter', [
			'ghee',
			'coconut oil',
		])
		expect(onChoice).not.toHaveBeenCalled()
	})

	it.each([
		['en', 'No AI suggestion was requested.', false],
		['vi', 'Chưa gửi yêu cầu gợi ý đến AI', false],
		['en', 'substitutionSuggestionsUnavailable', true],
	] as const)(
		'explains saved-diet abstention without claiming a candidate was filtered (%s)',
		async (locale, copy, inconsistent) => {
			mockCookingLocale = locale
			mockedSuggest.mockResolvedValueOnce({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Oil',
					reason: 'unavailable',
					substitutions: inconsistent
						? [
								{
									name: 'Lard',
									ratio: null,
									notes: '',
									confidenceScore: null,
									source: 'llm',
								},
							]
						: [],
					currentStepGrounded: false,
					suggestionDisposition: 'abstain',
					suggestionAbstentionReason: 'saved_diet_unverified',
				},
			})
			const onChoice = jest.fn()
			render(
				<CookingSubstitutionButton
					ingredientName='Oil'
					recipeIngredients={['Oil']}
					recipeTitle='Garlic Fried Rice'
					stepNumber={1}
					activeStepNumber={1}
					stepContext='Fry the garlic in oil.'
					activeStepContext='Fry the garlic in oil.'
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'findSubstituteForIngredient:Oil' }),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'Lard' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'No fat has been added yet.' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			expect(mockedSuggest).toHaveBeenCalledTimes(1)
			expect(
				await screen.findByText(text => text.startsWith(copy)),
			).toBeVisible()
			expect(screen.queryByText('Lard')).toBeNull()
			expect(
				screen.queryByRole('button', {
					name: /retryWithoutContext|Try without recipe context|Thử không dùng ngữ cảnh/,
				}),
			).toBeNull()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it.each(['valid', 'contradictory', 'blocked'] as const)(
		'keeps named-oil origin output read-only and fail closed (%s)',
		async variant => {
			mockCookingLocale = 'en'
			if (variant === 'blocked') mockCookingAllergenFlags = ['custom:coconut']
			const response: Awaited<ReturnType<typeof suggestSubstitutions>> = {
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Oil',
					reason: 'unavailable',
					currentStepGrounded: true,
					savedDietOriginScope: 'codex_named_oil',
					substitutions: [
						{
							name: variant === 'contradictory' ? 'Lard' : 'Virgin coconut oil',
							notes: 'Invented method',
							ratio: '2:1',
							confidenceScore: null,
							source: 'llm',
						},
					],
				},
			}
			mockedSuggest.mockResolvedValueOnce(response)
			const onChoice = jest.fn()
			render(
				<CookingSubstitutionButton
					ingredientName='Oil'
					recipeIngredients={['Oil']}
					recipeTitle='Garlic Fried Rice'
					stepNumber={1}
					activeStepNumber={1}
					stepContext='Fry the garlic in oil.'
					activeStepContext='Fry the garlic in oil.'
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'findSubstituteForIngredient:Oil' }),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'Lard, Virgin coconut oil' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'No fat has been added yet.' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			if (variant === 'valid') {
				expect(await screen.findByText('Virgin coconut oil')).toBeVisible()
				expect(
					screen.getByRole('link', { name: 'Codex named-oil standard' }),
				).toHaveAttribute('href', expect.stringContaining('fao.org'))
				expect(screen.getByText(/does not verify your product/)).toBeVisible()
			} else {
				expect(
					await screen.findByText('substitutionSuggestionsUnavailable'),
				).toBeVisible()
				expect(screen.queryByText('Virgin coconut oil')).toBeNull()
			}
			expect(screen.queryByText('Lard')).toBeNull()
			expect(screen.queryByText('Invented method')).toBeNull()
			expect(
				screen.queryByRole('button', { name: substitutionActionName }),
			).toBeNull()
			expect(mockedResolvePairIdentities).not.toHaveBeenCalled()
			expect(onChoice).not.toHaveBeenCalled()
		},
	)

	it('labels model candidates as unverified for the step and waits for an explicit cook choice', async () => {
		mockCookingLocale = 'vi'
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
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:bơ',
			}),
		)

		await screen.findByText('dầu ăn')
		expect(
			screen.getByText(/Các lựa chọn AI này chưa được xác minh phù hợp/),
		).toBeInTheDocument()
		expect(onChoice).not.toHaveBeenCalled()
		fireEvent.click(
			screen.getByRole('button', { name: substitutionActionName }),
		)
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

	it('shows a provisional AI step label only for the exact surviving saved pair and waits for confirmation', async () => {
		mockCookingLocale = 'vi'
		const step = 'Heat oil, fry garlic and ginger, then add tomatoes.'
		const sourceExample =
			'Một công thức khác dùng ghee để nấu nhóm thơm trước khi cho cà chua.'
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
						notes: 'A model-proposed option.',
						confidenceScore: null,
						source: 'llm',
					},
				],
				techniqueJobHypothesis: {
					job: 'AROMATICS_BEFORE_TOMATO',
					supportingStepSpan: step,
					basis: 'MODEL_HYPOTHESIS',
					status: 'provisional',
				},
			},
		})
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'general note',
					ratio: 1,
					culinaryUses: null,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'ghee',
						job: 'AROMATICS_BEFORE_TOMATO',
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Indian Cooking at Home — Sur La Table',
						sourceUrl: 'https://www.surlatable.com/example.pdf#page=6',
						sourceLocation: 'Page 6, step 2',
						sourceExample,
						sourceExampleVi: sourceExample,
						limitations:
							'This separate source does not validate this recipe or substitution.',
						limitationsVi:
							'Nguồn khác không xác nhận công thức hoặc cách thay thế này.',
					},
				},
			],
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext={step}
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:bơ',
			}),
		)

		expect(
			await screen.findByText(
				'AI cho rằng bước này có thể là: Làm nóng nhóm thơm trước khi cho cà chua.',
			),
		).toBeInTheDocument()
		expect(
			screen.getByText(
				'Đây là giả thuyết tạm thời của mô hình, không phải bằng chứng về công thức này.',
			),
		).toBeInTheDocument()
		expect(screen.queryByText(sourceExample)).toBeNull()
		expect(mockedSuggest).toHaveBeenCalledWith(
			'butter',
			'unavailable',
			'Recipe: Butter Chicken',
			undefined,
			[],
			undefined,
			step,
		)
		expect(mockedGetSubstitutions).toHaveBeenCalledWith('butter')
		expect(onChoice).not.toHaveBeenCalled()

		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xác nhận thao tác của bước để xem ví dụ có nguồn',
			}),
		)
		expect(await screen.findByText(sourceExample)).toBeInTheDocument()
		expect(
			screen.getByText(
				'Bạn đã chọn thao tác này cho bước 3. Nguồn từ công thức khác không xác nhận công thức này, cách thay thế, tỉ lệ hay độ an toàn.',
			),
		).toBeInTheDocument()
		expect(onChoice).not.toHaveBeenCalled()
	})

	it('does not show a hypothesis when the saved evidence pair does not match the surviving candidate', async () => {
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
						notes: 'A model-proposed option.',
						confidenceScore: null,
					},
				],
				techniqueJobHypothesis: {
					job: 'AROMATICS_BEFORE_TOMATO',
					supportingStepSpan: 'Heat oil, fry garlic, then add tomatoes.',
					basis: 'MODEL_HYPOTHESIS',
					status: 'provisional',
				},
			},
		})
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'olive oil',
					context: 'not the model candidate',
					ratio: 1,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'olive oil',
						job: 'AROMATICS_BEFORE_TOMATO',
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Source',
						sourceUrl: 'https://example.org/source.pdf',
						sourceLocation: 'Step 1',
						sourceExample: 'Unrelated pair source example.',
						limitations: 'Does not validate this substitution.',
					},
				},
			],
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Heat oil, fry garlic, then add tomatoes.'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		await screen.findByText('ghee', { selector: 'p' })
		await waitFor(() => expect(mockedGetSubstitutions).toHaveBeenCalled())
		expect(
			screen.queryByText(
				'AI thinks this step may be: Heating aromatics before tomato.',
			),
		).toBeNull()
		expect(screen.queryByText('Unrelated pair source example.')).toBeNull()
	})

	it('ignores malformed or non-literal model hypotheses', async () => {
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
						notes: 'A model-proposed option.',
						confidenceScore: null,
					},
				],
				techniqueJobHypothesis: {
					job: 'AROMATICS_BEFORE_TOMATO',
					supportingStepSpan: 'An invented span.',
					basis: 'unverified',
					status: 'provisional',
				},
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Heat oil, fry garlic and ginger, then add tomatoes.'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)

		await screen.findByText('ghee', { selector: 'p' })
		expect(
			screen.queryByText(
				'AI thinks this step may be: Heating aromatics before tomato.',
			),
		).toBeNull()
		expect(mockedGetSubstitutions).not.toHaveBeenCalled()
	})

	it('ignores a stale hypothesis when the active step changes before the response', async () => {
		const step = 'Heat oil, fry garlic and ginger, then add tomatoes.'
		const pending = deferred<Awaited<ReturnType<typeof suggestSubstitutions>>>()
		mockedSuggest.mockReturnValueOnce(pending.promise)
		const view = render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={1}
				stepContext={step}
				activeStepNumber={1}
				activeStepContext={step}
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		view.rerender(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={1}
				stepContext={step}
				activeStepNumber={5}
				activeStepContext='Finish the sauce with butter and cream.'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		await act(async () => {
			pending.resolve({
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
							notes: 'A model-proposed option.',
							confidenceScore: null,
						},
					],
					techniqueJobHypothesis: {
						job: 'AROMATICS_BEFORE_TOMATO',
						supportingStepSpan: step,
						basis: 'MODEL_HYPOTHESIS',
						status: 'provisional',
					},
				},
			})
		})

		await waitFor(() =>
			expect(
				screen.queryByRole('dialog', {
					name: 'substitutionChoiceTitle:butter',
				}),
			).toBeNull(),
		)
		expect(
			screen.queryByText(
				'AI thinks this step may be: Heating aromatics before tomato.',
			),
		).toBeNull()
		expect(mockedGetSubstitutions).not.toHaveBeenCalled()
	})

	it('shows a cited source only for the cook-selected matching step job and clears it on step or pair change', async () => {
		const sourceExample =
			'A separate recipe uses ghee to cook aromatics before tomato paste.'
		const evidence = {
			sourceIngredientCanonicalName: 'butter',
			alternativeCanonicalName: 'ghee',
			job: 'AROMATICS_BEFORE_TOMATO' as const,
			kind: 'SOURCE_EXAMPLE' as const,
			sourceTitle: 'Indian Cooking at Home — Sur La Table',
			sourceUrl: 'https://www.surlatable.com/example.pdf#page=6',
			sourceLocation: 'Classic Butter Chicken, page 6, step 2',
			sourceExample,
			sourceExampleVi: sourceExample,
			limitations:
				'This does not validate this recipe, substitution, ratio, or safety.',
			limitationsVi:
				'Không xác nhận công thức, cách thay thế, tỉ lệ hay độ an toàn.',
		}
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'general, lactose-free alternative',
					ratio: 1,
					culinaryUses: null,
					techniqueEvidence: evidence,
				},
				{
					alternative: 'olive oil',
					context: 'in saute and roasting',
					ratio: 0.75,
					culinaryUses: ['SAUTEING', 'ROASTING'],
				},
			],
		})
		const onUserChoice = jest.fn().mockReturnValue(true)
		const view = render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Cook aromatics before tomato.'
				onChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:butter',
			}),
		)
		await screen.findByText('chooseCulinaryUsePrompt')
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})

		const taskPicker = await screen.findByRole('combobox', {
			name: 'For step 3, what are you doing with butter?',
		})
		expect(
			screen.getByText(
				'No task is inferred from the recipe text. Choose the task for this step to check for a cited example.',
			),
		).toBeInTheDocument()
		expect(screen.queryByText(sourceExample)).toBeNull()
		fireEvent.change(taskPicker, { target: { value: 'OTHER' } })
		expect(
			await screen.findByText(
				'No cited source example matches the task you chose. This does not mean the substitution is unsuitable.',
			),
		).toBeInTheDocument()
		expect(screen.queryByText(sourceExample)).toBeNull()
		fireEvent.change(taskPicker, {
			target: { value: 'AROMATICS_BEFORE_TOMATO' },
		})
		expect(await screen.findByText(sourceExample)).toBeInTheDocument()
		expect(
			screen.getByText(
				'You selected this task for step 3. The separate recipe source does not validate this recipe, substitution, ratio, or safety.',
			),
		).toBeInTheDocument()
		expect(screen.getByText('olive oil')).toBeInTheDocument()
		expect(onUserChoice).not.toHaveBeenCalled()

		fireEvent.change(taskPicker, { target: { value: 'SAUCE_FINISHING' } })
		expect(
			await screen.findByText(
				'No cited source example matches the task you chose. This does not mean the substitution is unsuitable.',
			),
		).toBeInTheDocument()
		expect(screen.queryByText(sourceExample)).toBeNull()
		fireEvent.change(taskPicker, {
			target: { value: 'AROMATICS_BEFORE_TOMATO' },
		})
		expect(await screen.findByText(sourceExample)).toBeInTheDocument()

		view.rerender(
			<CookingSubstitutionButton
				ingredientName='olive oil'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Cook aromatics before tomato.'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		await waitFor(() =>
			expect(
				screen.queryByRole('dialog', { name: 'savedUseTitle:olive oil' }),
			).toBeNull(),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:olive oil',
			}),
		)
		await screen.findByText('chooseCulinaryUsePrompt')
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		expect(
			screen.queryByRole('combobox', {
				name: 'For step 3, what are you doing with olive oil?',
			}),
		).toBeNull()
		expect(screen.queryByText(sourceExample)).toBeNull()

		view.rerender(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Cook aromatics before tomato.'
				onChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)
		await waitFor(() =>
			expect(
				screen.queryByRole('dialog', { name: 'savedUseTitle:butter' }),
			).toBeNull(),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:butter',
			}),
		)
		await screen.findByText('chooseCulinaryUsePrompt')
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		const pairResetPicker = await screen.findByRole('combobox', {
			name: 'For step 3, what are you doing with butter?',
		})
		expect(pairResetPicker).toHaveValue('')
		expect(screen.queryByText(sourceExample)).toBeNull()
		fireEvent.change(pairResetPicker, {
			target: { value: 'AROMATICS_BEFORE_TOMATO' },
		})
		expect(await screen.findByText(sourceExample)).toBeInTheDocument()

		view.rerender(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={5}
				stepContext='Finish the sauce.'
				onChoice={jest.fn().mockResolvedValue(true)}
				onUserChoice={onUserChoice}
			/>,
		)
		await waitFor(() =>
			expect(
				screen.queryByRole('dialog', { name: 'savedUseTitle:butter' }),
			).toBeNull(),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:butter',
			}),
		)
		await screen.findByText('chooseCulinaryUsePrompt')
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		const finishStepPicker = await screen.findByRole('combobox', {
			name: 'For step 5, what are you doing with butter?',
		})
		expect(finishStepPicker).toHaveValue('')
		expect(screen.queryByText(sourceExample)).toBeNull()
	})

	it('keeps the scoped job question and source limit in Vietnamese', async () => {
		mockCookingLocale = 'vi'
		const sourceExample =
			'Một công thức khác dùng ghee để nấu nhóm thơm trước khi cho tương cà chua.'
		mockedGetSubstitutions.mockResolvedValue({
			success: true,
			message: 'ok',
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'general, lactose-free alternative',
					ratio: 1,
					culinaryUses: null,
					techniqueEvidence: {
						sourceIngredientCanonicalName: 'butter',
						alternativeCanonicalName: 'ghee',
						job: 'AROMATICS_BEFORE_TOMATO',
						kind: 'SOURCE_EXAMPLE',
						sourceTitle: 'Indian Cooking at Home — Sur La Table',
						sourceUrl: 'https://www.surlatable.com/example.pdf#page=6',
						sourceLocation: 'Classic Butter Chicken, page 6, step 2',
						sourceExample: 'A separate source recipe uses ghee before tomato.',
						sourceExampleVi: sourceExample,
						limitations: 'Not a direct substitution test.',
						limitationsVi:
							'Không xác nhận công thức, cách thay thế, tỉ lệ hay độ an toàn.',
					},
				},
			],
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				stepContext='Cook aromatics before tomato.'
				onChoice={jest.fn().mockResolvedValue(true)}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient:bơ',
			}),
		)
		await screen.findByText('chooseCulinaryUsePrompt')
		fireEvent.change(screen.getByLabelText('chooseCulinaryUse'), {
			target: { value: 'OTHER' },
		})
		const jobPicker = await screen.findByRole('combobox', {
			name: 'Ở bước 3, bạn đang làm gì với butter?',
		})
		expect(
			screen.getByText(
				'Không suy ra thao tác từ nội dung công thức. Hãy chọn thao tác của bước này để kiểm tra có ví dụ được dẫn nguồn hay không.',
			),
		).toBeInTheDocument()
		fireEvent.change(jobPicker, {
			target: { value: 'AROMATICS_BEFORE_TOMATO' },
		})
		expect(await screen.findByText(sourceExample)).toBeInTheDocument()
		expect(
			screen.getByText(/Nguồn từ công thức khác không xác nhận công thức này/),
		).toBeInTheDocument()
	})

	it('offers only the cook-confirmed pantry item for USDA reference comparison when AI abstains', async () => {
		mockCookingLocale = 'en'
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Butter',
				reason: 'unavailable',
				currentStepGrounded: true,
				suggestionDisposition: 'abstain',
				substitutions: [],
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='Butter'
				recipeTitle='Butter Chicken'
				recipeIngredients={['Butter']}
				stepNumber={3}
				activeStepNumber={3}
				stepContext='Butter + ginger garlic paste. Add tomato puree.'
				activeStepContext='Butter + ginger garlic paste. Add tomato puree.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:Butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'nothing yet' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		expect(
			await screen.findByText('cookConfirmedReferenceTitle'),
		).toBeInTheDocument()
		expect(
			screen.getByText('coconut oil', { selector: 'p' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: substitutionActionName }),
		).toBeNull()
	})

	it.each(['en', 'vi'])(
		'leads with one step-scoped swap and discloses its source in %s',
		async locale => {
			mockCookingLocale = locale
			mockedResolvePairIdentities.mockResolvedValue([])
			mockedSuggest.mockResolvedValueOnce({
				success: true,
				statusCode: 200,
				message: 'ok',
				data: {
					originalIngredient: 'butter',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: ['coconut oil', 'vegetable oil'].map(name => ({
						name,
						ratio: null,
						notes: '',
						confidenceScore: null,
					})),
				},
			})
			const onChoice = jest.fn().mockResolvedValue(true)
			render(
				<CookingSubstitutionButton
					ingredientName='butter'
					recipeAmount='1 cup'
					recipeTitle='Cake'
					recipeIngredients={['butter']}
					stepNumber={2}
					activeStepNumber={2}
					stepContext='Melt butter into the cake batter.'
					activeStepContext='Melt butter into the cake batter.'
					stepQuantity='1/4'
					stepUnit='cup'
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: `findSubstituteForIngredient:${locale === 'vi' ? 'bơ' : 'butter'}`,
				}),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'coconut oil, vegetable oil' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'Nothing added.' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			const use = await screen.findByRole('button', {
				name: substitutionActionName,
			})
			expect(screen.getByText('0.25 cup')).toBeVisible()
			expect(screen.queryByText('1 cup')).toBeNull()
			expect(
				screen.queryByRole('button', {
					name: substitutionActionName,
					hidden: false,
				}),
			).toBe(use)
			const source = screen.getByText(
				/King Arthur Baking — How to bake dairy-free/,
			)
			expect(source.closest('details')).not.toHaveAttribute('open')
			expect(source).toHaveAttribute(
				'href',
				expect.stringContaining('kingarthurbaking.com'),
			)
			fireEvent.click(source.closest('details')!.querySelector('summary')!)
			expect(source.closest('details')).toHaveAttribute('open')
			fireEvent.click(
				screen.getByRole('button', {
					name: 'substitutionAlternativesDisclosure',
				}),
			)
			expect(
				screen.getAllByRole('button', { name: substitutionActionName }),
			).toHaveLength(2)
			fireEvent.click(use)
			await waitFor(() =>
				expect(onChoice).toHaveBeenCalledWith(
					'accept',
					'coconut oil',
					undefined,
					undefined,
					undefined,
				),
			)
		},
	)

	it('does not offer guidance or an enabled Use for a blocked candidate', async () => {
		mockedResolvePairIdentities.mockResolvedValue([])
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{
						name: 'coconut oil',
						ratio: null,
						notes: '',
						confidenceScore: null,
						allergenSafe: false,
					},
				],
			},
		})
		const onChoice = jest.fn()
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={['butter']}
				stepNumber={1}
				activeStepNumber={1}
				stepContext='Mix butter into cake batter.'
				activeStepContext='Mix butter into cake batter.'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Nothing added.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		const veto = await screen.findByTestId('cook-safety-conflict')
		const use = within(veto).getByRole('button')
		expect(use).toBeDisabled()
		expect(
			screen.queryByRole('button', { name: substitutionActionName }),
		).toBeNull()
		expect(screen.queryByTestId('cook-result-amount')).toBeNull()
		expect(screen.queryByText('cookSwapChange')).toBeNull()
		expect(screen.queryByText('cookSwapSource')).toBeNull()
		fireEvent.click(use)
		expect(onChoice).not.toHaveBeenCalled()
	})

	it('keeps the result action visible while collapsing editable cook inputs', async () => {
		mockCookingLocale = 'en'
		mockedResolvePairIdentities.mockResolvedValue([])
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Butter',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: ['Ghee', 'Coconut oil'].map(name => ({
					name,
					notes: 'Bake in the oven.',
					ratio: '1:1',
					confidenceScore: null,
				})),
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='Butter'
				recipeTitle='Butter Chicken'
				stepNumber={3}
				activeStepNumber={3}
				stepContext='Bake the sauce.'
				activeStepContext='Bake the sauce.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:Butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'Ghee, Coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'not added yet' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		expect(mockedSuggest).toHaveBeenCalled()

		expect(
			await screen.findAllByRole('button', { name: substitutionActionName }),
		).toHaveLength(1)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'substitutionAlternativesDisclosure',
			}),
		)
		expect(
			screen.getAllByRole('button', { name: substitutionActionName }),
		).toHaveLength(2)
		expect(screen.queryByText('screenedOptionReasonWithTechnique')).toBeNull()
		expect(screen.queryByText('cookOptionsNotRanked')).not.toBeInTheDocument()
		const inputsDisclosure = screen.getByText('cookInputsEdit')
		expect(inputsDisclosure.closest('details')).not.toHaveAttribute('open')
		expect(
			screen.getAllByRole('button', { name: substitutionActionName }),
		).toHaveLength(2)
		fireEvent.click(inputsDisclosure)
		expect(inputsDisclosure.closest('details')).toHaveAttribute('open')
	})
})

describe('screened pantry empty-bowl shortcut', () => {
	beforeEach(() => {
		mockCookingLocale = 'en'
		mockCookingAllergenFlags = []
	})

	it.each([
		['en', 'Nothing yet'],
		['vi', 'Chưa trộn gì'],
	])(
		'fills the literal empty-bowl text once in %s without overwriting input',
		(locale, expected) => {
			mockCookingLocale = locale
			render(
				<CookingSubstitutionButton
					ingredientName='Ground pork'
					recipeTitle='Japanese Gyoza'
					stepNumber={1}
					activeStepNumber={1}
					stepContext='Mix ground pork with cabbage.'
					activeStepContext='Mix ground pork with cabbage.'
					confirmCookInputs
					onChoice={jest.fn()}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: `findSubstituteForIngredient:${locale === 'vi' ? 'thịt heo xay' : 'Ground pork'}`,
				}),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			const bowl = screen.getByLabelText('cookBowlLabel') as HTMLTextAreaElement
			const shortcut = screen.getByRole('button', { name: expected })
			expect(bowl.value).toBe('')
			fireEvent.click(shortcut)
			expect(bowl.value).toBe(expected)
			expect(shortcut).toBeDisabled()
			fireEvent.change(bowl, {
				target: { value: 'User already mixed cabbage' },
			})
			expect(bowl.value).toBe('User already mixed cabbage')
		},
	)
})

describe('compact screened pantry swap', () => {
	it('shows reviewed impact and applies the suggested swap through the session callback', async () => {
		mockCookingLocale = 'en'
		mockCookingAllergenFlags = []
		mockedResolvePairIdentities.mockResolvedValue([])
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: {
				originalIngredient: 'Butter',
				reason: 'unavailable',
				currentStepGrounded: true,
				suggestionProvenance: 'screened_pantry_v1',
				substitutions: [
					{
						name: 'coconut oil',
						ratio: null,
						notes: '',
						confidenceScore: null,
						screenedPantry: true,
					},
				],
			},
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		const step = 'Melt butter and mix into the cake batter.'
		render(
			<CookingSubstitutionButton
				ingredientName='Butter'
				recipeTitle='Cake'
				stepNumber={1}
				activeStepNumber={1}
				stepContext={step}
				activeStepContext={step}
				stepQuantity={2}
				stepUnit='tablespoons'
				sessionId='session-a'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:Butter',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'coconut oil' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Nothing added.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		const use = await screen.findByRole('button', {
			name: substitutionActionName,
		})
		expect(screen.getByText('Suggested for this step')).toBeVisible()
		expect(screen.getByTestId('cook-result-amount')).toHaveTextContent(
			'0.125 cup',
		)
		expect(screen.getByTestId('cook-result-method')).toHaveTextContent(
			/Use coconut oil for the butter/,
		)
		expect(screen.getByText(/eligible remaining steps/)).toBeVisible()
		fireEvent.click(use)
		await waitFor(() =>
			expect(onChoice).toHaveBeenCalledWith(
				'accept',
				'coconut oil',
				undefined,
				undefined,
				undefined,
				true,
			),
		)
	})

	it.each(['en', 'vi'] as const)(
		'shows one non-AI safety note and records the raw ingredient in %s',
		async locale => {
			mockCookingLocale = locale
			mockCookingAllergenFlags = []
			mockedResolvePairIdentities.mockResolvedValue([])
			mockedSuggest.mockResolvedValueOnce({
				success: true,
				statusCode: 200,
				message: 'ok',
				data: {
					originalIngredient: 'Ground pork',
					reason: 'unavailable',
					currentStepGrounded: true,
					suggestionProvenance: 'screened_pantry_v1',
					substitutions: [
						{
							name: 'tofu',
							ratio: null,
							notes: '',
							confidenceScore: null,
							screenedPantry: true,
						},
					],
				},
			})
			const onChoice = jest.fn().mockResolvedValue(true)
			render(
				<CookingSubstitutionButton
					ingredientName='Ground pork'
					recipeTitle='Gyoza'
					stepNumber={1}
					activeStepNumber={1}
					stepContext='Mix ground pork with cabbage.'
					activeStepContext='Mix ground pork with cabbage.'
					confirmCookInputs
					onChoice={onChoice}
				/>,
			)
			fireEvent.click(
				screen.getByRole('button', {
					name: `findSubstituteForIngredient:${locale === 'vi' ? 'thịt heo xay' : 'Ground pork'}`,
				}),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'tofu' },
			})
			fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
				target: { value: 'Nothing added.' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			const use = await screen.findByRole('button', {
				name: substitutionActionName,
			})
			expect(
				screen.getByRole('heading', {
					name: locale === 'vi' ? 'đậu phụ' : 'tofu',
				}),
			).toBeVisible()
			expect(screen.getAllByTestId('backend-allergen-assessment')).toHaveLength(
				1,
			)
			expect(screen.getByTestId('backend-allergen-assessment')).toHaveAttribute(
				'data-decision',
				'allow_bounded',
			)
			expect(screen.getByTestId('allergen-present-groups')).toHaveTextContent(
				'soybeans',
			)
			expect(
				screen.queryByText(/These AI options are not independently verified/),
			).toBeNull()
			expect(screen.queryByTestId('allergen-safety-check')).toBeNull()
			fireEvent.click(use)
			await waitFor(() =>
				expect(onChoice).toHaveBeenCalledWith(
					'accept',
					'tofu',
					undefined,
					undefined,
					undefined,
					true,
				),
			)
		},
	)

	it('keeps a profile conflict blocked even for a screened pantry result', async () => {
		mockCookingLocale = 'en'
		mockCookingAllergenFlags = ['soybeans']
		jest.mocked(getCookingPreferences).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: { ...DEFAULT_COOKING_PREFERENCES, allergies: ['soybeans'] },
		})
		mockedResolvePairIdentities.mockResolvedValue([])
		mockedSuggest.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: {
				originalIngredient: 'Ground pork',
				reason: 'unavailable',
				currentStepGrounded: true,
				suggestionProvenance: 'screened_pantry_v1',
				substitutions: [
					{
						name: 'tofu',
						ratio: null,
						notes: '',
						confidenceScore: null,
						screenedPantry: true,
					},
				],
			},
		})
		const onChoice = jest.fn()
		render(
			<CookingSubstitutionButton
				ingredientName='Ground pork'
				recipeTitle='Gyoza'
				stepNumber={1}
				activeStepNumber={1}
				stepContext='Mix ground pork with cabbage.'
				activeStepContext='Mix ground pork with cabbage.'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'findSubstituteForIngredient:Ground pork',
			}),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'tofu' },
		})
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Nothing added.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		fireEvent.click(await screen.findByRole('button',{name:/tofu.*Blocked/i}))
        const rejected = await screen.findByTestId('excluded-ingredient')
		expect(rejected).toHaveAttribute('data-candidate', 'tofu')
		expect(rejected).toHaveAttribute('data-decision', 'blocked')
		expect(
			within(rejected).getByRole('button', { name: 'Cannot select' }),
		).toBeDisabled()
		expect(
			screen.getByRole('button', { name: substitutionActionName }),
		).toBeDisabled()
		expect(screen.queryByText('screenedPantrySafetyCheck')).toBeNull()
		expect(onChoice).not.toHaveBeenCalled()
	})
})

describe('M454 mounted Cook Now discovery guards', () => {
	beforeEach(() => {
		mockCookingLocale = 'vi'
		mockCookingAllergenFlags = []
		mockedSuggest.mockReset()
		mockedDiscoverCookSwap.mockReset()
		mockedGetSubstitutions.mockReset().mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'vinegar',
					context: 'Use for dressing.',
					ratio: 1,
				},
				{
					alternative: 'lemon juice',
					context: 'Use for dressing.',
					ratio: 1,
				},
			],
		})
		jest.mocked(getCookingPreferences).mockReset().mockResolvedValue({
			success: true,
			statusCode: 200,
			data: DEFAULT_COOKING_PREFERENCES,
		})
	})

	afterEach(() => {
		cleanup()
	})

	const sample = () => {
		mockCookingAllergenFlags = ['milk']
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [
				{ alternative: 'Ghee', context: 'general', ratio: 1 },
				{ alternative: 'oat milk', context: 'general', ratio: 1 },
				{ alternative: 'coconut oil', context: 'general', ratio: 1 },
				{ alternative: 'olive oil', context: 'for frying', ratio: 1 },
			],
		})
		render(
			<CookingSubstitutionButton
				ingredientName='butter'
				recipeTitle='Cake'
				recipeIngredients={['butter']}
				stepNumber={1}
				activeStepNumber={1}
				stepContext='Bake the cake.'
				activeStepContext='Bake the cake.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
	}
	it.each(['400', '350'])('requires a confirmed edible mass before applying a graph peer (%s)', async quantity => {
		mockCookingAllergenFlags = ['soybeans']
		jest.mocked(getCookingPreferences).mockResolvedValue({
			success: true, statusCode: 200,
			data: { ...DEFAULT_COOKING_PREFERENCES, allergies: ['soybeans'] },
		})
		mockedGetSubstitutions.mockResolvedValueOnce({ success: true, statusCode: 200, data: [
			{ alternative: 'Tofu', context: 'vegan', ratio: 1 },
			{ alternative: 'Chicken thigh', context: 'for more flavor', ratio: 1 },
		] })
		mockedDiscoverCookSwap.mockResolvedValueOnce({success: false, statusCode: 429, message: 'rate limit'})
		const onChoice = jest.fn().mockResolvedValue(true)
		render(<CookingSubstitutionButton ingredientName='Chicken breast' recipeTitle='Grilled chicken'
			recipeIngredients={['Chicken breast']} stepNumber={2} activeStepNumber={2}
			stepContext='Grill chicken.' activeStepContext='Grill chicken.' stepQuantity={quantity}
			stepUnit='g' confirmCookInputs onChoice={onChoice} />)
		fireEvent.click(screen.getByRole('button', { name: /findSubstituteForIngredient/u }))
		const nodes = await screen.findAllByTestId('swap-node')
		expect(nodes.find(x => x.dataset.candidate === 'Tofu')).toHaveAttribute('data-decision', 'blocked')
		fireEvent.click(nodes.find(x => x.dataset.candidate === 'Chicken thigh')!)
		expect(screen.getByTestId('cook-result-method')).toHaveTextContent('Nấu đùi gà đến 74°C.')
		expect(onChoice).not.toHaveBeenCalled()
		if (quantity === '350') {
			expect(screen.queryByRole('button', { name: 'cookConfirmAndApply' })).toBeNull()
			return
		}
		fireEvent.click(screen.getByRole('button', { name: 'cookConfirmAndApply' }))
		await waitFor(() => expect(onChoice).toHaveBeenCalledWith('accept','Chicken thigh',undefined,undefined,undefined,true))
	})
	it.each([408, 429, 503, 504])(
		'uses only policy-allowed graph rows after an automatic ranking outage (%i)',
		async statusCode => {
			mockedDiscoverCookSwap.mockResolvedValueOnce({
				success: false,
				statusCode,
				message: 'service unavailable',
			})
			sample()
			const available=(await screen.findAllByTestId('swap-node')).filter(n=>n.dataset.decision==='allow_bounded')
            expect(available.map(n=>n.dataset.candidate)).toEqual(['coconut oil'])
            expect(screen.getAllByTestId('swap-node').find(n=>n.dataset.candidate==='oat milk')).toHaveAttribute('data-decision','unknown')
            fireEvent.click(available[0])
            const offered = await screen.findAllByTestId('cook-discovery-candidate')
			expect(offered).toHaveLength(1)
			expect(offered[0]).toHaveAttribute('data-candidate', 'coconut oil')
			expect(offered[0]).toHaveAttribute('data-source', 'knowledge_graph')
			expect(within(offered[0]).getByText(/Compare nutrition · USDA|So sánh dinh dưỡng · USDA/)).toBeVisible()
			expect(
				within(offered[0]).getByRole('button', { name: 'cookConfirmStock' }),
			).toBeEnabled()
			expect(
				screen.queryByRole('button', { name: 'cookConfirmAndApply' }),
			).toBeNull()
			fireEvent.click(screen.getAllByTestId('swap-node').find(n=>n.dataset.candidate==='Ghee')!)
            expect(screen.getByTestId('excluded-ingredient')).toHaveAttribute(
				'data-candidate',
				'Ghee',
			)
			expect(screen.getByTestId('cook-recipe-options')).toHaveAttribute('open')
			expect(screen.queryByText('cookDiscoveryOtherOptions')).toBeNull()
		},
	)
	it.each([400, 401, 403, 422, 502, 503])(
		'never offers a raw graph row after a bad request, auth or policy failure (%i)',
		async statusCode => {
			mockedDiscoverCookSwap.mockResolvedValueOnce({
				success: false,
				statusCode,
				message:
					statusCode === 503
						? 'Saved cooking restrictions could not be read'
						: 'bad response',
			})
			sample()
			await screen.findByTestId('recipe-grounded-preview')
			expect(screen.queryByTestId('cook-discovery-candidate')).toBeNull()
		},
	)
	it('binds the graph response to its candidate ID, exact edge, profile and step', async () => {
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'graph_reference',
				discoveryProvenance: 'screened_ingredient_graph_v1',
				discoveryStepProvided: true,
				discoveryAvailability: 'not_verified',
				substitutions: [
					'Ghee',
					'oat milk',
					'coconut oil',
					'olive oil',
					'salt',
				].map((name, i) => ({
					name,
					candidateId: 'graph:' + i,
					ratio: null,
					notes: '',
					confidenceScore: null,
					source: 'knowledge_graph' as const,
				})),
			},
		})
		sample()
		const available=(await screen.findAllByTestId('swap-node')).filter(n=>n.dataset.decision==='allow_bounded')
            expect(available.map(n=>n.dataset.candidate)).toEqual(['coconut oil'])
            fireEvent.click(available[0])
            const offered = await screen.findAllByTestId('cook-discovery-candidate')
		expect(offered.map(row => row.dataset.candidate)).toEqual(['coconut oil'])
	})
	it('keeps an empty graph response visible with the policy reason and no AI label', async () => {
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'butter',
				reason: 'unavailable',
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'abstain',
				discoveryWithheldReason: 'bounded_ingredient_policy',
				substitutions: [],
			},
		})
		sample()
		expect(await screen.findByText(/No suggestions passed the filter|Chưa có gợi ý qua bộ lọc|cookDiscoveryPolicy/)).toBeVisible()
        expect(screen.queryAllByTestId('swap-node').every(n=>n.dataset.decision!=='allow_bounded')).toBe(true)
		expect(screen.queryByTestId('cook-discovery-candidate')).toBeNull()
	})

	it('does not confirm negated or uncertain Vietnamese pantry prose', async () => {
		render(
			<CookingSubstitutionButton
				ingredientName='lime juice'
				recipeTitle='Salad dressing'
				stepNumber={1}
				activeStepNumber={1}
				stepContext='Whisk lime juice into the dressing.'
				activeStepContext='Whisk lime juice into the dressing.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'nhà hết giấm rồi, hình như còn chanh vàng' },
		})
		const discoveryDialog = screen.getByRole('dialog')
		discoveryDialog.scrollTop = 500
		fireEvent.change(screen.getByLabelText('cookBowlLabel'), {
			target: { value: 'Chưa cho nguyên liệu thay thế.' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		expect(discoveryDialog.scrollTop).toBe(0)

		expect(screen.queryByText('substitutionEmptyResponse')).toBeNull()
		expect(mockedGetSubstitutions).toHaveBeenCalled()
		expect(mockedSuggest).not.toHaveBeenCalled()
		await waitFor(
			() =>
				expect(mockedDiscoverCookSwap).toHaveBeenCalledWith(
					expect.objectContaining({
						pantryContext: 'nhà hết giấm rồi, hình như còn chanh vàng',
					}),
				),
			{ timeout: 10000 },
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'cookDiscoveryRediscover' }),
		)
		await waitFor(() =>
			expect(mockedDiscoverCookSwap).toHaveBeenLastCalledWith(
				expect.objectContaining({
					pantryContext: 'nhà hết giấm rồi, hình như còn chanh vàng',
				}),
			),
		)
		expect(mockedSuggest).not.toHaveBeenCalled()
		expect(
			screen.queryByRole('button', { name: 'cookConfirmStock' }),
		).toBeNull()
	})

	it('ranks the selected recipe step when the active step differs and requires an explicit stock tap', async () => {
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'tofu',
					context: 'Mix into the filling.',
					ratio: 1,
				},
			],
		})
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'thịt heo xay',
				reason: 'unavailable',
				substitutions: [
					{
						candidateId: 'graph:0',
						name: 'tofu',
						notes: 'Mix into the filling.',
						ratio: '1',
						confidenceScore: null,
					},
				],
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'ranked',
				discoveryAvailability: 'not_verified',
				discoveryStepProvided: true,
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='thịt heo xay'
				recipeTitle='Gỏi cuốn'
				recipeIngredients={['thịt heo xay', 'bắp cải']}
				stepNumber={1}
				activeStepNumber={2}
				stepContext='Trộn thịt heo xay với bắp cải.'
				activeStepContext='Rửa rau thơm để cuốn.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
		const preview = await screen.findByTestId('recipe-grounded-preview')
		expect(preview).toHaveTextContent('đậu phụ')
		expect(mockedDiscoverCookSwap).toHaveBeenCalledWith(
			expect.objectContaining({
				candidateSlate: [{ candidateId: 'graph:0', name: 'tofu' }],
				currentStep: 'Trộn thịt heo xay với bắp cải.',
			}),
		)
		fireEvent.click(await screen.findByTestId('swap-node'))
        fireEvent.click(screen.getByRole('button', { name: 'cookConfirmStock' }))
		expect(
			await screen.findByRole('button', { name: 'cookConfirmedStock' }),
		).toBeVisible()
	})

	it('applies a reviewed grounded lime swap through the screened callback', async () => {
		mockCookingLocale = 'vi'
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'fresh lime juice',
				reason: 'unavailable',
				substitutions: [
					{
						candidateId: 'graph:0',
						name: 'lemon juice',
						notes: 'Use lemon juice 1:1.',
						ratio: null,
						confidenceScore: null,
					},
				],
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'ranked',
				discoveryAvailability: 'not_verified',
				discoveryStepProvided: true,
			},
		})
		const onChoice = jest.fn().mockResolvedValue(true)
		render(
			<CookingSubstitutionButton
				ingredientName='fresh lime juice'
				recipeTitle='Cucumber Lime Ribbon Salad'
				recipeIngredients={['fresh lime juice', 'sesame oil', 'honey', 'salt']}
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				activeStepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				stepQuantity='1'
				stepUnit='tablespoon'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)

		expect(await screen.findByText('nước cốt chanh vàng')).toBeVisible()
		fireEvent.click(await screen.findByTestId('swap-node'))
        const card = within(screen.getByTestId('recipe-grounded-guidance'))
		// The authored quantity and reviewed citrus rule supply the preview, not model notes.
		expect(card.getByTestId('cook-result-amount')).toHaveTextContent(/^1 muỗng canh$/)
		expect(card.getByTestId('cook-result-method')).toHaveTextContent(
			/^(Đánh|Khuấy đều) nước cốt chanh vàng/,
		)
		expect(card.queryByText('Use lemon juice 1:1.')).not.toBeInTheDocument()
		expect(card.getByTestId('backend-allergen-assessment')).toHaveAttribute(
			'data-decision',
			'allow_bounded',
		)
		fireEvent.click(screen.getByRole('button', { name: 'cookConfirmAndApply' }))
		await waitFor(() => expect(onChoice).toHaveBeenCalledTimes(1))
		expect(onChoice).toHaveBeenCalledWith(
			'accept',
			'lemon juice',
			undefined,
			undefined,
			undefined,
			true,
		)
	})

	it('does not leave a confirmed option after the screened save fails', async () => {
		mockCookingLocale = 'vi'
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'fresh lime juice',
				reason: 'unavailable',
				substitutions: [
					{
						candidateId: 'graph:0',
						name: 'lemon juice',
						notes: 'Use lemon juice 1:1.',
						ratio: null,
						confidenceScore: null,
					},
				],
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'ranked',
				discoveryAvailability: 'not_verified',
				discoveryStepProvided: true,
			},
		})
		const onChoice = jest.fn().mockResolvedValue(false)
		render(
			<CookingSubstitutionButton
				ingredientName='fresh lime juice'
				recipeTitle='Cucumber Lime Ribbon Salad'
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				activeStepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				stepQuantity='1'
				stepUnit='tablespoon'
				confirmCookInputs
				onChoice={onChoice}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
		await screen.findByText('nước cốt chanh vàng')
		fireEvent.click(await screen.findByTestId('swap-node'))
        fireEvent.click(screen.getByRole('button', { name: 'cookConfirmAndApply' }))
		await waitFor(() => expect(onChoice).toHaveBeenCalledTimes(1))
		expect(
			screen.getByRole('button', { name: 'cookConfirmAndApply' }),
		).toBeEnabled()
		expect(
			screen.queryByRole('button', { name: 'cookConfirmedStock' }),
		).toBeNull()
	})

	it('keeps a grounded lime swap visible when the graph lookup is empty', async () => {
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'fresh lime juice',
				reason: 'unavailable',
				substitutions: [
					{
						candidateId: 'graph:0',
						name: 'lemon juice',
						notes: 'Use lemon juice 1:1.',
						ratio: null,
						confidenceScore: null,
					},
				],
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'ranked',
				discoveryAvailability: 'not_verified',
				discoveryStepProvided: true,
			},
		})

		render(
			<CookingSubstitutionButton
				ingredientName='fresh lime juice'
				recipeTitle='Cucumber Lime Ribbon Salad'
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				activeStepContext='Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
				stepQuantity='1'
				stepUnit='tablespoon'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)

		expect(await screen.findByText('nước cốt chanh vàng')).toBeVisible()
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.click(screen.getByRole('button', { name: 'Chưa trộn gì' }))
		expect(screen.getByText('nước cốt chanh vàng')).toBeVisible()
		expect(mockedDiscoverCookSwap).toHaveBeenCalledTimes(1)
		expect(mockedDiscoverCookSwap).toHaveBeenCalledWith(
			expect.objectContaining({
				candidateSlate: [
					{ candidateId: 'graph:0', name: 'lemon juice' },
					{ candidateId: 'graph:1', name: 'vinegar' },
				],
			}),
		)
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [],
		})
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
			target: { value: 'nhà hết chanh vàng rồi, cũng hết giấm' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		expect(await screen.findByText('cookDiscoveryExcluded')).toBeVisible()
		expect(screen.queryByText('cookDiscoveryClarify')).toBeNull()
		expect(screen.queryByText('nước cốt chanh vàng')).toBeNull()
		expect(mockedDiscoverCookSwap).toHaveBeenCalledTimes(1)
	})

	it('shows an explicit empty discovery state without pantry text', async () => {
		mockedGetSubstitutions.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockedDiscoverCookSwap.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'lime juice',
				reason: 'unavailable',
				substitutions: [],
				discoveryMode: 'recipe_grounded',
				discoveryDisposition: 'abstain',
				discoveryAvailability: 'not_verified',
				discoveryStepProvided: true,
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='lime juice'
				recipeTitle='Cucumber salad'
				stepNumber={2}
				activeStepNumber={2}
				stepContext='Taste the finished dish.'
				activeStepContext='Taste the finished dish.'
				confirmCookInputs
				onChoice={jest.fn()}
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: /findSubstituteForIngredient/u }),
		)
		expect(
			await screen.findByTestId('recipe-grounded-preview'),
		).toHaveTextContent('cookDiscoveryEmpty')
		expect(screen.getByTestId('cook-recipe-options')).not.toHaveAttribute(
			'open',
		)
		fireEvent.click(screen.getByText('cookRecipeOptions'))
		expect(
			screen.getByRole('button', { name: 'cookDiscoveryRediscover' }),
		).toBeVisible()
	})
})
