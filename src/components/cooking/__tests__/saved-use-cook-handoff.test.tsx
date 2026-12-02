import { fireEvent, render, screen, within } from '@testing-library/react'
import { RecipeIngredientChecklistItem } from '@/components/recipe/RecipeIngredientChecklistItem'
import { PendingCookChoicePrompt } from '@/components/cooking/PendingCookChoicePrompt'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { getSubstitutions } from '@/services/search'
import type { Recipe } from '@/lib/types/recipe'

jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations:
		() => (key: string, values?: Record<string, string | number>) =>
			values ? `${key}: ${Object.values(values).join(', ')}` : key,
}))

jest.mock('@/services/search', () => ({ getSubstitutions: jest.fn() }))
jest.mock('@/components/recipe/SubstitutionButton', () => ({
	SubstitutionButton: () => <button type='button'>Find substitute</button>,
}))

const recipe = {
	id: 'recipe-1',
	title: 'Noodle bowl',
	steps: [],
} as Recipe

function HandoffHarness() {
	const pending = useCookingStore(state => state.pendingCookChoice)
	const selectSavedUseForCooking = useCookingStore(
		state => state.selectSavedUseForCooking,
	)
	const clearPendingCookChoice = useCookingStore(
		state => state.clearPendingCookChoice,
	)
	const recordCookChoiceNote = useCookingStore(
		state => state.recordCookChoiceNote,
	)
	const session = useCookingStore(state => state.session)
	const allergenFlags = useAuthStore(state => state.user?.allergenFlags ?? [])

	return (
		<>
			<RecipeIngredientChecklistItem
				ingredient={{ name: 'butter', quantity: '2', unit: 'tbsp' }}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle={recipe.title}
				onBuy={jest.fn()}
				allergenFlags={allergenFlags}
				onChooseSavedUse={(alternative, context) =>
					selectSavedUseForCooking({
						recipeId: recipe.id,
						originalIngredient: 'butter',
						substituteIngredient: alternative,
						context,
					})
				}
				onClearSavedUse={() => clearPendingCookChoice(recipe.id)}
			/>
			{!session && (
				<button
					type='button'
					onClick={() =>
						useCookingStore.setState({
							session: {
								sessionId: 'session-1',
								recipeId: recipe.id,
								status: 'in_progress',
								currentStep: 2,
							} as never,
							recipe,
						})
					}
				>
					Start cooking fixture
				</button>
			)}
			{pending && session && (
				<PendingCookChoicePrompt
					choice={pending}
					stepNumber={session.currentStep}
					safety={resolveAllergenSafety(
						{
							name: pending.substituteIngredient,
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
						allergenFlags,
					)}
					onApply={() => {
						recordCookChoiceNote({
							sessionId: session.sessionId,
							recipeId: recipe.id,
							stepNumber: session.currentStep,
							originalIngredient: pending.originalIngredient,
							substituteIngredient: pending.substituteIngredient,
						})
						clearPendingCookChoice(recipe.id)
					}}
					onCancel={() => clearPendingCookChoice(recipe.id)}
				/>
			)}
		</>
	)
}

describe('saved-use to cooking-step handoff', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		localStorage.removeItem('chefkix-cooking-session')
		useAuthStore.setState({
			user: { userId: 'cook-1', allergenFlags: [] } as never,
			isAuthenticated: true,
		})
		useCookingStore.setState({
			session: null,
			recipe: null,
			pendingCookChoice: null,
			cookChoiceNotes: [],
			isPreviewMode: false,
		})
		jest.mocked(getSubstitutions).mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'For higher heat',
					ratio: null,
				},
			],
		})
	})

	it('carries an explicit saved note into only the cook-selected active step', async () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'browseSavedUsesForIngredient: butter',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'chooseSavedUseForCooking' }),
		)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])

		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		expect(screen.getByTestId('pending-cook-choice-prompt')).toBeTruthy()
		const prompt = screen.getByTestId('pending-cook-choice-prompt')
		const promptSafety = within(prompt).getByTestId('allergen-safety-check')
		expect(promptSafety.textContent).toContain('allergenStatusCheck')
		expect(promptSafety.textContent).not.toContain('profile checked')
		expect(
			within(screen.getByTestId('pending-cook-choice-prompt')).getByText(
				'savedUseSourceContext: For higher heat',
			),
		).toBeTruthy()
		fireEvent.click(
			screen.getByRole('button', { name: 'addChoiceToCurrentStep: 2' }),
		)

		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			{
				sessionId: 'session-1',
				recipeId: 'recipe-1',
				stepNumber: 2,
				originalIngredient: 'butter',
				substituteIngredient: 'ghee',
				ownerId: 'cook-1',
			},
		])
	})
})
