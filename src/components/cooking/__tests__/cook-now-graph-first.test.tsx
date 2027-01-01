import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { CookNowSubstitutionDialog } from '../CookNowSubstitutionDialog'
import { getSubstitutions } from '@/services/search'
import { getCookingPreferences } from '@/services/settings'
import { suggestCookContext } from '@/services/cook-context'
import { api } from '@/lib/axios'
import { ALLERGEN_GROUP_IDS } from '@/lib/backend-allergen-assessment'

jest.mock('next-intl', () => ({
	useLocale: () => 'vi',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({ user: { userId: 'demo', allergenFlags: ['milk'] } }),
}))
jest.mock('@/services/search', () => ({ getSubstitutions: jest.fn() }))
jest.mock('@/services/settings', () => ({ getCookingPreferences: jest.fn() }))
jest.mock('@/services/cook-context', () => ({ suggestCookContext: jest.fn() }))
jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))
jest.mock('@/lib/cooking/recipe-grounded-discovery', () => ({
	recipeModelCandidates: (rows: { alternative: string }[]) =>
		rows.map(row => ({ name: row.alternative })),
}))
jest.mock('@/components/recipe/BackendAllergenAssessment', () => ({
	BackendAllergenAssessmentView: () => <span>Allergy evidence</span>,
}))
jest.mock('@/components/recipe/IngredientQuestions', () => ({
	IngredientQuestions: () => null,
}))

const results: Record<string, any> = {}
jest.mock('@/components/recipe/BackendIngredientPolicy', () => ({
	useIngredientPolicies: () => ({
		results,
		loading: false,
		unavailable: false,
		answers: {},
		setAnswers: jest.fn(),
		scope: 'scope',
	}),
}))

function assessment(decision = 'allow_bounded') {
	return {
		assessmentVersion: 'chefkix-allergen-assessment-v2',
		decision,
        graphRevision: 'reviewed-test-graph',
        selectionPolicy: { mode: decision === 'allow_bounded' ? 'eligible' : 'locked', reason: 'test' },
		presentGroups: [],
		uncertainGroups: [],
		requestedGroups: ['milk'],
		matchedAllergens: [],
		profileAllergenFlags: ['milk'],
		profileCustomTerms: [],
		matchedCustomTerms: [],
		profileMatchStatus: 'no_conflict_in_reviewed_scope',
		evidenceRecognized: true,
		groupEvidence: ALLERGEN_GROUP_IDS.map(id => ({
			id,
			labelVi: id,
			labelEn: id,
			status: 'not_indicated',
			sources: [{ title: 'FDA', url: 'https://www.fda.gov/food' }],
		})),
	}
}
function policy(name: string, decision = 'allow_bounded') {
	return {
		original: 'butter',
		candidate: name,
		allergenAssessment: assessment(decision),
		guidance: {
			ratioStatus: 'verified_reference',
			methodStatus: 'verified_reference',
			amount: '80 g',
			method: 'Mix into the batter.',
			applicableToCurrentStep: true,
			sources: [
				{
					title: 'Reviewed cooking source',
					url: 'https://www.kingarthurbaking.com/',
				},
			],
		},
	}
}

const onChoice = jest.fn()
const props = {
	ingredientName: 'butter',
	recipeTitle: 'Banana bread',
	recipeId: 'recipe',
	recipeIngredients: ['butter'],
	stepNumber: 2,
	activeStepNumber: 2,
	stepContext: 'Mix the melted butter into the batter.',
	activeStepContext: 'Mix the melted butter into the batter.',
	stepQuantity: '100',
	stepUnit: 'g',
	confirmCookInputs: true,
	sessionId: 'session',
	onChoice,
}

async function open() {
	render(<CookNowSubstitutionDialog {...props} />)
	fireEvent.click(
		screen.getByRole('button', { name: 'findSubstituteForIngredient' }),
	)
	await waitFor(() => expect(getSubstitutions).toHaveBeenCalledTimes(1))
	await waitFor(() =>
		expect(screen.queryByText(/Đang tra đồ thị/)).not.toBeInTheDocument(),
	)
}

beforeEach(() => {
	jest.clearAllMocks()
	Object.keys(results).forEach(key => delete results[key])
	jest.mocked(getCookingPreferences).mockResolvedValue({
		success: true,
		data: { allergies: ['milk'], dietaryRestrictions: [] },
	} as any)
	jest
		.mocked(getSubstitutions)
		.mockResolvedValue({ success: true, data: [] } as any)
	onChoice.mockResolvedValue(true)
})

it('greys AI when the graph has a usable option and never calls the model automatically', async () => {
	results['coconut oil'] = policy('coconut oil')
	jest.mocked(getSubstitutions).mockResolvedValue({
		success: true,
		data: [{ alternative: 'coconut oil', ratio: 1, context: 'baking' }],
	} as any)
	await open()
	expect(screen.getByTestId('cook-ai-button')).toBeDisabled()
	expect(screen.queryByText('Bạn đang có gì để thay?')).not.toBeInTheDocument()
	expect(suggestCookContext).not.toHaveBeenCalled()
	expect(
		screen.queryByText(/thu hồi|Kiểm tra nguyên liệu không dùng AI/),
	).not.toBeInTheDocument()
})

it('opens context only after the user requests AI when the graph has no usable option', async () => {
	await open()
	fireEvent.click(screen.getByTestId('cook-ai-button'))
	expect(screen.getByLabelText('Bạn đang có gì để thay?')).toBeVisible()
	fireEvent.change(screen.getByLabelText('Bạn đang có gì để thay?'), {
		target: { value: 'Tôi có tỏi, không còn gừng' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Chưa trộn gì' }))
	expect(getSubstitutions).toHaveBeenCalledTimes(1)
	expect(suggestCookContext).not.toHaveBeenCalled()
})

it('blocked ghee remains unselectable and does not prevent asking AI', async () => {
	results.ghee = policy('ghee', 'blocked')
	jest.mocked(getSubstitutions).mockResolvedValue({
		success: true,
		data: [{ alternative: 'ghee', ratio: 1, context: 'baking' }],
	} as any)
	await open()
	expect(screen.getByTestId('cook-ai-button')).toBeEnabled()
	fireEvent.click(
		within(screen.getByTestId('cook-swap-option')).getByRole('button'),
	)
	expect(screen.getByRole('button', { name: 'Không thể chọn' })).toBeDisabled()
	expect(onChoice).not.toHaveBeenCalled()
})

it('uses reviewed amounts and methods in the graph card', async () => {
	results['coconut oil'] = policy('coconut oil')
	jest.mocked(getSubstitutions).mockResolvedValue({
		success: true,
		data: [{ alternative: 'coconut oil', ratio: 1, context: 'baking' }],
	} as any)
	await open()
	fireEvent.click(
		within(screen.getByTestId('cook-swap-option')).getByRole('button'),
	)
	expect(screen.getByText('80 g')).toBeVisible()
	expect(screen.getByText('Mix into the batter.')).toBeVisible()
	expect(screen.getAllByText('Theo nguồn đã đối chiếu')).toHaveLength(2)
})

it('rechecks the backend before selection and refuses a newly detected conflict', async () => {
	results['coconut oil'] = policy('coconut oil')
	jest.mocked(getSubstitutions).mockResolvedValue({
		success: true,
		data: [{ alternative: 'coconut oil', ratio: 1, context: 'baking' }],
	} as any)
	jest.mocked(api.post).mockResolvedValue({
		data: {
			success: true,
			data: { results: [policy('coconut oil', 'blocked')] },
		},
	})
	await open()
	fireEvent.click(
		within(screen.getByTestId('cook-swap-option')).getByRole('button'),
	)
	fireEvent.click(screen.getByRole('button', { name: /Dùng / }))
	await waitFor(() => expect(api.post).toHaveBeenCalled())
	expect(onChoice).not.toHaveBeenCalled()
})

it('keeps AI estimates clearly labelled and does not show fabricated source matches', async () => {
	results['olive oil'] = {
		...policy('olive oil'),
		guidance: { amount: null, method: null },
	}
	jest.mocked(suggestCookContext).mockResolvedValue({
		provenance: 'ai_context_estimate_v1',
		pantryAssessment: [
			{
				name: 'garlic',
				suitable: false,
				reason: 'Garlic does not supply the required fat.',
			},
		],
		substitutions: [
			{
				name: 'olive oil',
				reason: 'Provides fat.',
				policy: policy('olive oil') as any,
				aiGuidance: {
					origin: 'ai_estimate',
					amount: '85 g',
					method: 'Mix gently.',
					components: ['olive oil'],
				},
			},
		],
	})
	await open()
	fireEvent.click(screen.getByTestId('cook-ai-button'))
	fireEvent.change(screen.getByLabelText('Bạn đang có gì để thay?'), {
		target: { value: 'garlic' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Chưa trộn gì' }))
	fireEvent.click(screen.getByRole('button', { name: 'Xem gợi ý AI' }))
	await screen.findByText(/Garlic does not supply/)
	fireEvent.click(
		within(screen.getByTestId('cook-swap-option')).getByRole('button'),
	)
	expect(screen.getByText('85 g')).toBeVisible()
	expect(screen.getByText('AI ước tính, chưa được kiểm chứng')).toBeVisible()
	expect(screen.getByText('AI đề xuất, chưa được kiểm chứng')).toBeVisible()
})

it('does not bypass a failed graph or profile check by calling AI', async () => {
	jest
		.mocked(getSubstitutions)
		.mockResolvedValue({ success: false, statusCode: 503 } as any)
	await open()
	expect(screen.getByTestId('cook-ai-button')).toBeDisabled()
	expect(suggestCookContext).not.toHaveBeenCalled()
})

it('shows unknown ingredients in yellow and preserves backend locks when source guidance is missing', async () => {
	results['unidentified baking blend'] = {
		...policy('unidentified baking blend', 'unknown'),
		guidance: {
			status: 'withheld_by_allergen_policy',
			applicableToCurrentStep: false,
			amount: null,
			method: null,
		},
	}
	jest
		.mocked(getSubstitutions)
		.mockResolvedValue({
			success: true,
			data: [
				{
					alternative: 'unidentified baking blend',
					ratio: null,
					context: 'baking',
				},
			],
		} as any)
	await open()
	expect(screen.getByTestId('cook-swap-option')).toHaveAttribute(
		'data-decision',
		'unknown',
	)
	expect(screen.getByTestId('cook-ai-button')).toBeEnabled()
	fireEvent.click(
		within(screen.getByTestId('cook-swap-option')).getByRole('button'),
	)
	expect(
		screen.getByText(/Hệ thống chưa rõ đầy đủ thành phần dị ứng/),
	).toBeVisible()
	expect(screen.getByRole('button', { name: /Không thể chọn/ })).toBeDisabled()
})

it('reads the bound recipe measure before asking the cook to enter an amount', async () => {
	results.butter = {
		...policy('butter'),
		quantityContext: {
			status: 'recipe_total_unique_step_use',
			quantity: 115,
			unit: 'g',
		},
	}
	render(
		<CookNowSubstitutionDialog
			{...props}
			stepQuantity={undefined}
			stepUnit={undefined}
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', { name: 'findSubstituteForIngredient' }),
	)
	await waitFor(() =>
		expect(screen.getByTestId('cook-ai-button')).toBeEnabled(),
	)
	fireEvent.click(screen.getByTestId('cook-ai-button'))
	expect(screen.getByText(/Lượng lấy từ công thức/)).toHaveTextContent('115 g')
	expect(
		screen.queryByLabelText('Lượng nguyên liệu gốc (nếu biết)'),
	).not.toBeInTheDocument()
})
