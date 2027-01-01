import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { detectIngredients } from '@/services/ingredient-detection'
import { suggestSubstitutions } from '@/services/ai'
import { useScanIngredientDraftStore as scans } from '@/store/scanIngredientDraftStore'
import { useAuthStore } from '@/store/authStore'
import { getCookingPreferences } from '@/services/settings'
import { DEFAULT_COOKING_PREFERENCES } from '@/lib/types/settings'

jest.mock('next-intl', () => {
	const translate = (key: string, values?: Record<string, string>) => {
		const template =
			jest.requireActual('../../../../messages/en.json').cooking[key] ?? key
		return template.replace(
			/\{([^}]+)\}/g,
			(_: string, k: string) => values?.[k] ?? '',
		)
	}
	return { useLocale: () => 'en', useTranslations: () => translate }
})
jest.mock('@/services/ingredient-detection', () => ({
	...jest.requireActual('@/services/ingredient-detection'),
	detectIngredients: jest.fn(),
}))
jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest.fn().mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	}),
}))
jest.mock('@/services/ai', () => ({ suggestSubstitutions: jest.fn() }))
jest.mock('@/services/settings', () => ({
	getCookingPreferences: jest.fn().mockResolvedValue({
		success: true,
		data: { allergies: [], dietaryRestrictions: [] },
	}),
}))
jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	resolveProductGraphPairIdentities: jest.fn().mockResolvedValue([]),
	getProductFoodPairEvidence: jest.fn().mockResolvedValue({
		status: 'unresolved',
		originalFoodId: null,
		candidateFoodId: null,
		sharedCompounds: [],
	}),
}))
const copy = jest.requireActual('../../../../messages/en.json').cooking
const owner = 'cook-1'
const step = 'Squeeze lime into the dressing.'
function openDrawer() {
	render(
		<CookingSubstitutionButton
			ingredientName='Lime'
			recipeTitle='Salad'
			recipeIngredients={['Lime']}
			stepNumber={1}
			activeStepNumber={1}
			stepContext={step}
			activeStepContext={step}
			onChoice={jest.fn()}
			confirmCookInputs
		/>,
	)
	fireEvent.click(
		screen.getByRole('button', { name: 'Find a substitute for Lime' }),
	)
	fireEvent.click(screen.getByLabelText(copy.cookActionUnfinished))
	fireEvent.change(screen.getByLabelText(copy.cookBowlLabel), {
		target: { value: 'Oil only' },
	})
	return screen.getByRole('button', { name: copy.cookFindUsingInputs })
}
beforeEach(() => {
	useAuthStore.setState({
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		user: { userId: owner, allergenFlags: [] } as ReturnType<
			typeof useAuthStore.getState
		>['user'],
	})
	scans.getState().setOwnerId(owner)
})
afterEach(() => {
	act(() => scans.getState().clear())
	jest.clearAllMocks()
})

it.each([false, true])(
	'checks the authored oats option with maple restriction: %s',
	async restricted => {
		const quote = 'Honey or maple syrup to taste'
		scans.getState().setConfirmedScanIngredients(owner, ['Maple syrup'])
		jest.mocked(getCookingPreferences).mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: {
				...DEFAULT_COOKING_PREFERENCES,
				allergies: restricted ? ['custom:maple'] : [],
			},
		})
		render(
			<CookingSubstitutionButton
				ingredientName='Honey'
				recipeIngredients={['Honey']}
				recipeTitle='Overnight Oats'
				stepNumber={2}
				activeStepNumber={2}
				stepContext={quote}
				activeStepContext={quote}
				onChoice={jest.fn()}
				confirmCookInputs
			/>,
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Find a substitute for Honey' }),
		)
		fireEvent.click(screen.getByLabelText(copy.cookActionUnfinished))
		fireEvent.click(screen.getByLabelText('Maple syrup'))
		if (restricted) {
			await screen.findByText(copy.recipeListedOptionProfileUnverified)
			expect(screen.queryByText(/You listed maple syrup/i)).toBeNull()
		} else {
			await screen.findByText(/You listed maple syrup/i)
			expect(screen.getByTestId('recipe-listed-option')).toHaveTextContent(
				quote,
			)
		}
		expect(suggestSubstitutions).not.toHaveBeenCalled()
	},
)

it('offers only the confirmed scan after navigation, preserving the missing target', async () => {
	URL.createObjectURL = jest.fn(() => 'blob:fixture')
	URL.revokeObjectURL = jest.fn()
	jest.mocked(detectIngredients).mockResolvedValue({
		source: 'backend',
		model: 'fixture',
		detections: ['Lemon', 'Carrot'].map(name => ({
			id: name,
			name,
			confidence: 0.91,
			boundingBox: { x: 0.1, y: 0.2, width: 0.2, height: 0.3 },
		})),
	})
	const scan = render(<ScanIngredientWorkspace />)
	fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
		target: {
			files: [new File(['fixture'], 'food.jpg', { type: 'image/jpeg' })],
		},
	})
	const lemon = await screen.findByRole('checkbox', { name: /use lemon/i })
	expect(scans.getState().confirmedScanIngredients).toEqual([])
	fireEvent.click(lemon)
	await waitFor(() =>
		expect(scans.getState().confirmedScanIngredients).toEqual(['Lemon']),
	)
	scan.unmount()
	const submit = openDrawer()
	expect(submit).toBeDisabled()
	expect(screen.queryByText('Carrot')).toBeNull()
	fireEvent.click(screen.getByRole('checkbox', { name: 'Lemon' }))
	expect(suggestSubstitutions).not.toHaveBeenCalled()
	jest.mocked(suggestSubstitutions).mockResolvedValueOnce({
		success: true,
		statusCode: 200,
		message: 'ok',
		data: {
			originalIngredient: 'Lime',
			reason: 'unavailable',
			currentStepGrounded: true,
			substitutions: [
				{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 1 },
			],
		},
	})
	fireEvent.click(submit)
	expect(suggestSubstitutions).toHaveBeenCalledWith(
		'Lime',
		'unavailable',
		expect.any(String),
		undefined,
		expect.anything(),
		undefined,
		step,
		['Lemon'],
		'unfinished',
		true,
		'Salad',
	)
	await screen.findByRole('button', { name: /^(Use this substitute|Record this choice)$/ })
	act(() => scans.getState().clearSelection(owner))
	expect(screen.queryByRole('button', { name: /^(Use this substitute|Record this choice)$/ })).toBeNull()
	expect(submit).toBeDisabled()
})

it('keeps manual entries visibly separate, excludes target/delimiters, and clears on account switch', () => {
	scans
		.getState()
		.setConfirmedScanIngredients(owner, ['lime', 'Lemon', 'Salt, pepper'])
	scans.getState().addManualIngredient(owner, 'Carrot')
	const submit = openDrawer()
	expect(screen.getAllByRole('checkbox')).toHaveLength(2)
	expect(screen.getByText(copy.cookManualSource)).toBeInTheDocument()
	expect(screen.getByRole('checkbox', { name: /Carrot/ })).not.toBeChecked()
	fireEvent.click(screen.getByLabelText('Lemon'))
	act(() => scans.getState().setOwnerId('other'))
	expect(screen.queryByLabelText('Lemon')).toBeNull()
	expect(screen.queryByRole('checkbox', { name: /Carrot/ })).toBeNull()
	expect(submit).toBeDisabled()
})
