import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { RecipeIngredientChecklistItem } from '@/components/recipe/RecipeIngredientChecklistItem'
import { PendingCookChoicePrompt } from '@/components/cooking/PendingCookChoicePrompt'
import { usePendingCookChoiceTargetStep } from '@/components/cooking/usePendingCookChoiceTargetStep'
import { StepV2Renderer } from '@/components/cooking/StepV2Renderer'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { getSubstitutions } from '@/services/search'
import type { Recipe } from '@/lib/types/recipe'

let mockLocale: 'en' | 'vi' = 'vi'

jest.mock('next-intl', () => {
	const dictionaries = {
		en: require('../../../../messages/en.json'),
		vi: require('../../../../messages/vi.json'),
	}

	return {
		useLocale: () => mockLocale,
		useTranslations:
			(namespace: string) =>
			(key: string, values?: Record<string, string | number>) => {
				const template =
					(dictionaries[mockLocale] as Record<string, Record<string, string>>)[
						namespace
					]?.[key] ?? key
				return String(template).replace(
					/\{([^}]+)\}/g,
					(_match: string, name: string) =>
						String(values?.[name] ?? `{${name}}`),
				)
			},
	}
})

jest.mock('@/services/search', () => ({ getSubstitutions: jest.fn() }))
jest.mock('@/components/recipe/SubstitutionButton', () => ({
	SubstitutionButton: () => <button type='button'>Find substitute</button>,
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({
		preferences: { autoPlayVideos: false },
		isReady: true,
	}),
}))

const recipe = {
	id: 'recipe-1',
	title: 'Bài kiểm tra cà rốt và bơ',
	steps: [
		{
			stepNumber: 1,
			title: 'Ngâm cà rốt',
			description: 'Ngâm cà rốt trong nước muối.',
			ingredients: [{ name: 'carrot', quantity: '1', unit: 'củ' }],
		},
		{
			stepNumber: 2,
			title: 'Làm nóng bơ',
			description: 'Làm nóng bơ trong chảo.',
			ingredients: [{ name: 'butter', quantity: '2', unit: 'muỗng canh' }],
		},
	],
} as Recipe

const otherRecipe = {
	id: 'recipe-2',
	title: 'Other recipe',
	steps: [
		{
			stepNumber: 1,
			title: 'Mix ingredients',
			description: 'Mix the ingredients together.',
		},
	],
} as Recipe

function HandoffHarness() {
	const [detailRecipe, setDetailRecipe] = useState(recipe)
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
	const activeRecipe = useCookingStore(state => state.recipe)
	const cookChoiceNotes = useCookingStore(state => state.cookChoiceNotes)
	const startPreviewCooking = useCookingStore(
		state => state.startPreviewCooking,
	)
	const allergenFlags = useAuthStore(state => state.user?.allergenFlags ?? [])
	const activeStep = activeRecipe?.steps?.find(
		step => step.stepNumber === session?.currentStep,
	)
	const applicablePending =
		pending && session && activeRecipe?.id === pending.recipeId ? pending : null
	const pendingTargetStep = usePendingCookChoiceTargetStep(
		applicablePending,
		session?.sessionId,
		session?.currentStep ?? 1,
		activeRecipe?.steps,
	)
	const activeStepChoices = cookChoiceNotes
		.filter(
			note =>
				note.sessionId === session?.sessionId &&
				note.recipeId === activeRecipe?.id &&
				note.stepNumber === session?.currentStep &&
				note.ownerId === (useAuthStore.getState().user?.userId ?? null),
		)
		.map(note => ({
			originalIngredient: note.originalIngredient,
			substituteIngredient: note.substituteIngredient,
		}))
	const detailIngredient =
		detailRecipe.id === recipe.id ? 'butter' : 'olive oil'

	return (
		<>
			<RecipeIngredientChecklistItem
				ingredient={{ name: detailIngredient, quantity: '2', unit: 'tbsp' }}
				isChecked={false}
				onToggle={jest.fn()}
				recipeTitle={detailRecipe.title}
				onBuy={jest.fn()}
				selectedSavedUse={
					pending?.recipeId === detailRecipe.id
						? pending.substituteIngredient
						: null
				}
				allergenFlags={allergenFlags}
				onChooseSavedUse={(alternative, context) =>
					selectSavedUseForCooking({
						recipeId: detailRecipe.id,
						originalIngredient: detailIngredient,
						substituteIngredient: alternative,
						context,
					})
				}
				onClearSavedUse={() => clearPendingCookChoice(detailRecipe.id)}
			/>
			{!session && (
				<button
					type='button'
					onClick={() =>
						useCookingStore.setState({
							session: {
								sessionId: 'session-1',
								recipeId: detailRecipe.id,
								status: 'in_progress',
								currentStep: detailRecipe.id === recipe.id ? 2 : 1,
							} as never,
							recipe: detailRecipe,
						})
					}
				>
					Start cooking fixture
				</button>
			)}
			{!session && (
				<button
					type='button'
					onClick={() =>
						useCookingStore.setState({
							session: {
								sessionId: 'session-step-1',
								recipeId: detailRecipe.id,
								status: 'in_progress',
								currentStep: 1,
							} as never,
							recipe: detailRecipe,
						})
					}
				>
					Start at step 1 fixture
				</button>
			)}
			{pending && session && activeRecipe?.id === pending.recipeId && (
				<PendingCookChoicePrompt
					choice={pending}
					stepNumber={pendingTargetStep ?? session.currentStep}
					currentStepNumber={session.currentStep}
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
							recipeId: pending.recipeId,
							stepNumber: pendingTargetStep ?? session.currentStep,
							originalIngredient: pending.originalIngredient,
							substituteIngredient: pending.substituteIngredient,
						})
						clearPendingCookChoice(pending.recipeId)
					}}
					onCancel={() => clearPendingCookChoice(pending.recipeId)}
				/>
			)}
			{session && (
				<>
					<button
						type='button'
						onClick={() =>
							useCookingStore.setState(state => ({
								session: state.session
									? { ...state.session, currentStep: 1 }
									: null,
							}))
						}
					>
						Go to step 1 fixture
					</button>
					<button
						type='button'
						onClick={() =>
							useCookingStore.setState(state => ({
								session: state.session
									? { ...state.session, currentStep: 2 }
									: null,
							}))
						}
					>
						Return to step 2 fixture
					</button>
				</>
			)}
			{session && activeRecipe && activeStep && (
				<StepV2Renderer
					step={activeStep}
					mode='full'
					totalSteps={activeRecipe.steps?.length ?? 0}
					cookChoiceActions={activeStepChoices}
				/>
			)}
			<button
				type='button'
				onClick={() => {
					setDetailRecipe(otherRecipe)
					startPreviewCooking(otherRecipe)
				}}
			>
				Switch recipe fixture
			</button>
		</>
	)
}

describe('saved-use to cooking-step handoff', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		mockLocale = 'vi'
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

	it('carries a Vietnamese saved note to the chosen step and isolates it from the next recipe', async () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem ghi chú thay thế cho butter',
			}),
		)
		expect(
			await screen.findByText('Ghi chú đã lưu: Dùng ở nhiệt độ cao hơn'),
		).toBeTruthy()
		fireEvent.click(
			await screen.findByRole('button', { name: 'Chọn cho lần nấu này' }),
		)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])

		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		expect(screen.getByTestId('pending-cook-choice-prompt')).toBeTruthy()
		const prompt = screen.getByTestId('pending-cook-choice-prompt')
		const promptSafety = within(prompt).getByTestId('allergen-safety-check')
		expect(promptSafety.textContent).toContain('Cần kiểm tra')
		expect(promptSafety.textContent).not.toContain('profile checked')
		expect(
			within(screen.getByTestId('pending-cook-choice-prompt')).getByText(
				'Ghi chú đã lưu: Dùng ở nhiệt độ cao hơn',
			),
		).toBeTruthy()
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Thêm lựa chọn của tôi vào bước 2',
			}),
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
		const action = screen.getByTestId('cook-choice-step-instruction')
		expect(action).toHaveTextContent('Ở bước này, dùng Bơ ghee thay cho bơ.')
		expect(action).toHaveTextContent(
			'Hướng dẫn gốc của công thức (không thay đổi): Làm nóng bơ trong chảo.',
		)

		fireEvent.click(
			screen.getByRole('button', { name: 'Switch recipe fixture' }),
		)
		expect(useCookingStore.getState().session?.recipeId).toBe('recipe-2')
		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
	})

	it('discarding the pending choice adds nothing to the active step', async () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem ghi chú thay thế cho butter',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'Chọn cho lần nấu này' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		expect(screen.getByTestId('pending-cook-choice-prompt')).toBeTruthy()
		fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))

		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
	})

	it('keeps a pending saved-use choice bound to its first step after navigation', async () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem ghi chú thay thế cho butter',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'Chọn cho lần nấu này' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		expect(
			screen.getByRole('button', { name: 'Thêm lựa chọn của tôi vào bước 2' }),
		).toBeEnabled()

		fireEvent.click(
			screen.getByRole('button', { name: 'Go to step 1 fixture' }),
		)
		expect(
			screen.getByText(
				'Lựa chọn này dành cho bước 2. Hãy quay lại bước đó để thêm, hoặc hủy lựa chọn.',
			),
		).toBeTruthy()
		const addButton = screen.getByRole('button', {
			name: 'Thêm lựa chọn của tôi vào bước 2',
		})
		expect(addButton).toBeDisabled()
		fireEvent.click(addButton)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])

		fireEvent.click(
			screen.getByRole('button', { name: 'Return to step 2 fixture' }),
		)
		fireEvent.click(addButton)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			expect.objectContaining({ stepNumber: 2, originalIngredient: 'butter' }),
		])
	})

	it('uses the exact structured ingredient step when a cook starts elsewhere', async () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem ghi chú thay thế cho butter',
			}),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'Chọn cho lần nấu này' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start at step 1 fixture' }),
		)

		const addButton = screen.getByRole('button', {
			name: 'Thêm lựa chọn của tôi vào bước 2',
		})
		expect(addButton).toBeDisabled()
		expect(
			screen.getByText(
				'Lựa chọn này dành cho bước 2. Hãy quay lại bước đó để thêm, hoặc hủy lựa chọn.',
			),
		).toBeTruthy()

		fireEvent.click(
			screen.getByRole('button', { name: 'Return to step 2 fixture' }),
		)
		fireEvent.click(addButton)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			expect.objectContaining({
				sessionId: 'session-step-1',
				stepNumber: 2,
				originalIngredient: 'butter',
			}),
		])
	})
})
