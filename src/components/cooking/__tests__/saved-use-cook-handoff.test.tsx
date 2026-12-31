import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { RecipeIngredientChecklistItem } from '@/components/recipe/RecipeIngredientChecklistItem'
import { PendingCookChoicePrompt } from '@/components/cooking/PendingCookChoicePrompt'
import { CreatorPreviewStepVariations } from '@/components/cooking/CreatorPreviewStepVariations'
import { FullIngredientListDialog } from '@/components/cooking/FullIngredientListDialog'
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
jest.mock('../CookingSubstitutionButton', () => ({
	CookingSubstitutionButton: ({
		ingredientName,
		onUserChoice,
	}: {
		ingredientName: string
		onUserChoice?: (substitute: string, savedUseContext?: string) => boolean
	}) => (
		<button
			type='button'
			onClick={() => onUserChoice?.('ghee', 'For higher heat')}
		>
			Choose {ingredientName} as Ghee
		</button>
	),
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({
		preferences: { autoPlayVideos: false },
		isReady: true,
	}),
}))

// ChefKix-authored Vietnamese test scene; all changed amount/method/time below are cook-entered, not advice.
const recipe = {
	id: 'recipe-1',
	title: 'Cà rốt xào bơ · tình huống kiểm thử',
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

const mushroomPreviewRecipe = {
	id: 'preview-mien-xao-nam-huong',
	title: 'Miến xào nấm hương · bản xem trước kiểm thử',
	author: {
		userId: 'cook-1',
		username: 'cook-1',
		displayName: 'Minh',
	},
	steps: [
		{
			stepNumber: 1,
			title: 'Sơ chế nấm',
			description: 'Thái lát nấm hương tươi.',
			timerSeconds: 90,
			variations: [
				{
					id: 'shiitake-form-1',
					originalForm: 'nấm hương tươi',
					alternativeForm: 'nấm hương khô',
					instruction: 'Ngâm theo hướng dẫn trên bao bì, để ráo rồi thái lát.',
				},
			],
		},
		{
			stepNumber: 2,
			title: 'Xào miến',
			description: 'Xào miến với nấm đã sơ chế.',
		},
	],
} as Recipe

const repeatedButterRecipe = {
	...recipe,
	steps: [
		{
			...recipe.steps[0],
			ingredients: [
				...(recipe.steps[0].ingredients ?? []),
				{ name: 'butter', quantity: '2', unit: 'tbsp' },
			],
		},
		recipe.steps[1],
	],
} as Recipe

function HandoffHarness() {
	const [detailRecipe, setDetailRecipe] = useState(recipe)
	const [ingredientsOpen, setIngredientsOpen] = useState(false)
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
	const isPreviewMode = useCookingStore(state => state.isPreviewMode)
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
				note.ownerId ===
					(isPreviewMode
						? null
						: (useAuthStore.getState().user?.userId ?? null)),
		)
		.map(note => ({
			originalIngredient: note.originalIngredient,
			substituteIngredient: note.substituteIngredient,
			adjustment: note.adjustment,
			savedUseContext: note.savedUseContext,
			cookOwned: true,
			authoredVariation: note.authoredVariation,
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
					onClick={() => startPreviewCooking(mushroomPreviewRecipe)}
				>
					Start creator preview fixture
				</button>
			)}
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
					stepTitle={
						activeRecipe?.steps?.find(
							step =>
								step.stepNumber === (pendingTargetStep ?? session.currentStep),
						)?.title
					}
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
					onApply={adjustment => {
						recordCookChoiceNote({
							sessionId: session.sessionId,
							recipeId: pending.recipeId,
							stepNumber: pendingTargetStep ?? session.currentStep,
							originalIngredient: pending.originalIngredient,
							substituteIngredient: pending.substituteIngredient,
							savedUseContext: pending.context,
							adjustment,
							authoredVariation: pending.authoredVariation,
						})
						clearPendingCookChoice(pending.recipeId)
					}}
					onCancel={() => clearPendingCookChoice(pending.recipeId)}
				/>
			)}
			{isPreviewMode && activeRecipe && activeStep?.variations && (
				<CreatorPreviewStepVariations
					recipeId={activeRecipe.id}
					stepNumber={activeStep.stepNumber}
					variations={activeStep.variations}
					authorName={activeRecipe.author?.displayName ?? 'Minh'}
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
					onUndoCookChoice={originalIngredient =>
						useCookingStore.getState().removeCookChoiceNote({
							sessionId: session.sessionId,
							recipeId: activeRecipe.id,
							stepNumber: session.currentStep,
							originalIngredient,
							substituteIngredient:
								activeStepChoices.find(
									choice => choice.originalIngredient === originalIngredient,
								)?.substituteIngredient ?? '',
						})
					}
				/>
			)}
			{session && activeRecipe && (
				<button type='button' onClick={() => setIngredientsOpen(true)}>
					Open current ingredients
				</button>
			)}
			{activeRecipe && (
				<FullIngredientListDialog
					open={ingredientsOpen}
					onOpenChange={setIngredientsOpen}
					ingredients={[{ name: 'butter', quantity: '2', unit: 'tbsp' }]}
					recipeTitle={activeRecipe.title}
					steps={activeRecipe.steps}
					cookChoiceNotes={cookChoiceNotes.filter(
						note =>
							note.sessionId === session?.sessionId &&
							note.recipeId === activeRecipe.id,
					)}
					sessionId={session?.sessionId}
					stepNumber={session?.currentStep}
					onSubstitutionChoice={async () => true}
					onUserChoice={(
						originalIngredient,
						substituteIngredient,
						targetStepNumber,
						savedUseContext,
					) =>
						selectSavedUseForCooking({
							recipeId: activeRecipe.id,
							originalIngredient,
							substituteIngredient,
							targetStepNumber,
							context: savedUseContext,
						})
					}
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
			localTimers: new Map([
				[2, { initialDuration: 300, startedAt: 1000, remaining: 245 }],
			]),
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
			(
				await screen.findAllByRole('button', {
					name: 'Chọn cho lần nấu này',
				})
			)[0],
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
		fireEvent.change(
			screen.getByRole('combobox', { name: 'Lượng và đơn vị' }),
			{
				target: { value: 'adjusted' },
			},
		)
		expect(
			within(prompt).getByText(
				'Hãy điền nội dung cho từng điều chỉnh hoặc chọn trạng thái khác trước khi thêm lựa chọn.',
			),
		).toBeTruthy()
		fireEvent.change(screen.getByRole('textbox', { name: 'Lượng và đơn vị' }), {
			target: { value: '20 g' },
		})
		fireEvent.change(screen.getByRole('combobox', { name: 'Cách làm' }), {
			target: { value: 'adjusted' },
		})
		expect(
			within(prompt).getByRole('button', {
				name: 'Thêm lựa chọn của tôi vào bước 2',
			}),
		).toBeDisabled()
		fireEvent.change(screen.getByRole('textbox', { name: 'Cách làm' }), {
			target: { value: 'xào nhẹ với hành' },
		})
		fireEvent.change(
			screen.getByRole('combobox', { name: 'Ghi chú thời gian' }),
			{
				target: { value: 'adjusted' },
			},
		)
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Ghi chú thời gian' }),
			{
				target: { value: 'khoảng 2 phút, đến khi thơm' },
			},
		)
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
				savedUseContext: 'For higher heat',
				adjustment: {
					amount: { status: 'adjusted', value: '20 g' },
					method: { status: 'adjusted', value: 'xào nhẹ với hành' },
					timing: { status: 'adjusted', value: 'khoảng 2 phút, đến khi thơm' },
				},
			},
		])
		const action = screen.getByTestId('cook-choice-step-instruction')
		expect(action).toHaveTextContent('Ở bước này, dùng Bơ ghee thay cho bơ.')
		expect(action).toHaveTextContent('Dùng ở nhiệt độ cao hơn')
		expect(action).toHaveTextContent('Lượng và đơn vị: 20 g')
		expect(action).toHaveTextContent('Cách làm: xào nhẹ với hành')
		expect(action).toHaveTextContent(
			'Ghi chú thời gian: khoảng 2 phút, đến khi thơm',
		)
		expect(action).toHaveTextContent(
			'Hẹn giờ trong ứng dụng vẫn dùng thời lượng gốc của công thức.',
		)
		expect(action).toHaveTextContent(
			'Hướng dẫn gốc của công thức (không thay đổi): Làm nóng bơ trong chảo.',
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Open current ingredients' }),
		)
		const ingredientDialog = screen.getByTestId('cook-choice-session-list')
		expect(ingredientDialog).toHaveTextContent('Bước 2 · Làm nóng bơ')
		expect(ingredientDialog).toHaveTextContent('Lượng và đơn vị: 20 g')
		expect(ingredientDialog).toHaveTextContent('xào nhẹ với hành')
		expect(ingredientDialog).toHaveTextContent('Dùng ở nhiệt độ cao hơn')
		expect(screen.getAllByText('2 tbsp').length).toBeGreaterThan(0)
		expect(ingredientDialog).toHaveTextContent(
			'Danh sách nguyên liệu bên dưới vẫn là công thức gốc',
		)
		fireEvent.click(screen.getByRole('button', { name: 'Close' }))
		expect(useCookingStore.getState().localTimers.get(2)).toEqual({
			initialDuration: 300,
			startedAt: 1000,
			remaining: 245,
		})

		fireEvent.click(
			screen.getByRole('button', { name: 'Switch recipe fixture' }),
		)
		expect(useCookingStore.getState().session?.recipeId).toBe('recipe-2')
		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
	})

	it('carries a different saved use into the same cooking step without inventing quantities', async () => {
		jest.mocked(getSubstitutions).mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: [
				{
					alternative: 'ghee',
					context: 'For higher heat',
					ratio: null,
				},
				{
					alternative: 'coconut oil',
					context: 'vegan baking',
					ratio: null,
				},
			],
		})
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem ghi chú thay thế cho butter',
			}),
		)
		const chooseButtons = await screen.findAllByRole('button', {
			name: 'Chọn cho lần nấu này',
		})
		fireEvent.click(chooseButtons[1])
		expect(useCookingStore.getState().pendingCookChoice).toEqual(
			expect.objectContaining({
				originalIngredient: 'butter',
				substituteIngredient: 'coconut oil',
				context: 'vegan baking',
			}),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		expect(screen.getByTestId('pending-cook-choice-prompt')).toHaveTextContent(
			'Dành cho làm bánh thuần chay',
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Thêm lựa chọn của tôi vào bước 2',
			}),
		)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			expect.objectContaining({
				substituteIngredient: 'coconut oil',
				savedUseContext: 'vegan baking',
				adjustment: {
					amount: { status: 'unspecified' },
					method: { status: 'unspecified' },
					timing: { status: 'unspecified' },
				},
			}),
		])
		const step = screen.getByTestId('cook-choice-step-instruction')
		expect(step).toHaveTextContent('Dầu dừa')
		expect(step).toHaveTextContent('Dành cho làm bánh thuần chay')
		expect(step).toHaveTextContent('Làm nóng bơ trong chảo.')
		expect(step).not.toHaveTextContent('1:1')
	})

	it('keeps unspecified distinct from unchanged and supports undo without rewriting the step', async () => {
		mockLocale = 'en'
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Browse saved use notes for butter' }),
		)
		fireEvent.click(
			await screen.findByRole('button', { name: 'Choose for this cook' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start cooking fixture' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Add my choice to step 2' }),
		)
		const action = screen.getByTestId('cook-choice-step-instruction')
		expect(action).toHaveTextContent('Amount and unit: not specified')
		expect(action).toHaveTextContent('Method: not specified')
		expect(action).toHaveTextContent('Timing guidance: not specified')
		fireEvent.click(screen.getByRole('button', { name: 'Undo my step choice' }))
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Làm nóng bơ trong chảo.',
		)
	})

	it('previews and applies a creator-written Vietnamese variation locally to its named step', () => {
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start creator preview fixture' }),
		)

		expect(useCookingStore.getState().isPreviewMode).toBe(true)
		act(() =>
			useCookingStore.setState({
				localTimers: new Map([
					[1, { initialDuration: 90, startedAt: 1000, remaining: 75 }],
				]),
			}),
		)
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Thái lát nấm hương tươi.',
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Xem trước cách dùng nấm hương khô thay cho nấm hương tươi',
			}),
		)
		const prompt = screen.getByTestId('pending-cook-choice-prompt')
		expect(prompt).toHaveTextContent('Biến thể do tác giả công thức viết')
		expect(prompt).toHaveTextContent('Tác giả: Minh')
		expect(prompt).toHaveTextContent(
			'Ngâm theo hướng dẫn trên bao bì, để ráo rồi thái lát.',
		)
		expect(prompt).toHaveTextContent('không phải gợi ý từ mô hình')
		fireEvent.click(
			within(prompt).getByRole('button', {
				name: 'Thêm lựa chọn của tôi vào bước 1',
			}),
		)

		const appliedStep = screen.getByTestId('cook-choice-step-instruction')
		expect(appliedStep).toHaveTextContent(
			'Ngâm theo hướng dẫn trên bao bì, để ráo rồi thái lát.',
		)
		expect(appliedStep).toHaveTextContent(
			'Hướng dẫn gốc của công thức (không thay đổi): Thái lát nấm hương tươi.',
		)
		expect(useCookingStore.getState().cookChoiceNotes[0]).toMatchObject({
			recipeId: mushroomPreviewRecipe.id,
			stepNumber: 1,
			authoredVariation: {
				id: 'shiitake-form-1',
				authorName: 'Minh',
			},
			ownerId: null,
		})
		expect(useCookingStore.getState().localTimers.get(1)).toEqual({
			initialDuration: 90,
			startedAt: 1000,
			remaining: 75,
		})
		const previewSessionId = useCookingStore.getState().session?.sessionId
		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as {
			state?: {
				session?: { sessionId?: string } | null
				cookChoiceNotes?: unknown[]
			}
		}
		expect(persisted.state?.session?.sessionId).not.toBe(previewSessionId)
		expect(persisted.state?.cookChoiceNotes).toEqual([])

		fireEvent.click(
			screen.getByRole('button', { name: 'Hoàn tác lựa chọn ở bước này' }),
		)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Thái lát nấm hương tươi.',
		)
		expect(useCookingStore.getState().localTimers.get(1)).toEqual({
			initialDuration: 90,
			startedAt: 1000,
			remaining: 75,
		})

		fireEvent.click(
			screen.getByRole('button', { name: 'Return to step 2 fixture' }),
		)
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Xào miến với nấm đã sơ chế.',
		)
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
		act(() => useCookingStore.getState().exitPreview())
		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
	})

	it('keeps creator-preview variation choices understandable in English', () => {
		mockLocale = 'en'
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Start creator preview fixture' }),
		)
		fireEvent.click(
			screen.getByRole('button', {
				name: 'Preview nấm hương tươi as nấm hương khô',
			}),
		)
		const prompt = screen.getByTestId('pending-cook-choice-prompt')
		expect(prompt).toHaveTextContent("Recipe author's written variation")
		expect(prompt).toHaveTextContent('Written by Minh')
		expect(prompt).toHaveTextContent(
			'This is recipe content, not a learned recommendation or safety check.',
		)
		fireEvent.click(
			within(prompt).getByRole('button', {
				name: 'Add my choice to step 1',
			}),
		)
		expect(
			screen.getByTestId('cook-choice-step-instruction'),
		).toHaveTextContent('Ngâm theo hướng dẫn trên bao bì, để ráo rồi thái lát.')
		act(() => useCookingStore.getState().exitPreview())
	})

	it('keeps a repeated ingredient adjustment on only its named step and separates it from the ingredient list', () => {
		useCookingStore.setState({
			recipe: repeatedButterRecipe,
			session: {
				sessionId: 'session-repeated',
				recipeId: repeatedButterRecipe.id,
				status: 'in_progress',
				currentStep: 1,
			} as never,
			cookChoiceNotes: [
				{
					sessionId: 'session-repeated',
					recipeId: repeatedButterRecipe.id,
					stepNumber: 2,
					originalIngredient: 'butter',
					substituteIngredient: 'ghee',
					ownerId: 'cook-1',
					adjustment: {
						amount: { status: 'unchanged' },
						method: { status: 'adjusted', value: 'xào nhẹ' },
						timing: { status: 'adjusted', value: '2 phút' },
					},
				},
			],
		})
		render(<HandoffHarness />)
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Ngâm cà rốt trong nước muối.',
		)
		expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()

		fireEvent.click(
			screen.getByRole('button', { name: 'Return to step 2 fixture' }),
		)
		const adjustedStep = screen.getByTestId('cook-choice-step-instruction')
		expect(adjustedStep).toHaveTextContent(
			'Lượng và đơn vị: giữ nguyên như công thức',
		)
		expect(adjustedStep).toHaveTextContent('Cách làm: xào nhẹ')
		expect(adjustedStep).toHaveTextContent('Ghi chú thời gian: 2 phút')
		expect(adjustedStep).toHaveTextContent('Làm nóng bơ trong chảo.')
		expect(
			screen.getByRole('button', { name: 'Hoàn tác lựa chọn ở bước này' }),
		).toBeTruthy()

		fireEvent.click(
			screen.getByRole('button', { name: 'Open current ingredients' }),
		)
		const sessionChoices = screen.getByTestId('cook-choice-session-list')
		expect(sessionChoices).toHaveTextContent('Bước 2 · Làm nóng bơ')
		expect(sessionChoices).toHaveTextContent(
			'Danh sách nguyên liệu bên dưới vẫn là công thức gốc',
		)
		expect(screen.getAllByText('2 tbsp').length).toBeGreaterThan(0)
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

	it('queues a full-list saved-use context for its selected step and requires explicit adjustment there', async () => {
		useCookingStore.setState({
			recipe,
			session: {
				sessionId: 'session-step-1',
				recipeId: recipe.id,
				status: 'in_progress',
				currentStep: 1,
			} as never,
		})
		render(<HandoffHarness />)
		fireEvent.click(
			screen.getByRole('button', { name: 'Open current ingredients' }),
		)
		fireEvent.click(
			screen.getByRole('button', { name: 'Choose butter as Ghee' }),
		)

		expect(useCookingStore.getState().pendingCookChoice).toEqual(
			expect.objectContaining({
				targetStepNumber: 2,
				originalIngredient: 'butter',
				substituteIngredient: 'ghee',
				context: 'For higher heat',
			}),
		)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		expect(screen.queryByRole('dialog')).toBeNull()
		expect(
			screen.getByText(
				'Lựa chọn này dành cho bước 2. Hãy quay lại bước đó để thêm, hoặc hủy lựa chọn.',
			),
		).toBeTruthy()
		expect(
			screen.getByRole('button', { name: 'Thêm lựa chọn của tôi vào bước 2' }),
		).toBeDisabled()

		fireEvent.click(
			screen.getByRole('button', { name: 'Return to step 2 fixture' }),
		)
		fireEvent.change(
			screen.getByRole('combobox', { name: 'Lượng và đơn vị' }),
			{
				target: { value: 'adjusted' },
			},
		)
		fireEvent.change(screen.getByRole('textbox', { name: 'Lượng và đơn vị' }), {
			target: { value: '20 g' },
		})
		fireEvent.click(
			screen.getByRole('button', { name: 'Thêm lựa chọn của tôi vào bước 2' }),
		)
		expect(useCookingStore.getState().pendingCookChoice).toBeNull()
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([
			expect.objectContaining({
				stepNumber: 2,
				adjustment: expect.objectContaining({
					amount: { status: 'adjusted', value: '20 g' },
				}),
			}),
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
