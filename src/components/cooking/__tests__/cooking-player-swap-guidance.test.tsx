import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingPlayer } from '../CookingPlayer'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

const mockShowImmediateRewards = jest.fn()
const mockVoiceOptions = jest.fn()
let mockLocale = 'en'

jest.mock('next/navigation', () => ({
	usePathname: () => '/recipes/recipe-1',
	useRouter: () => ({ refresh: jest.fn() }),
}))
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string, values?: Record<string, string>) => {
		if (
			key !== 'cookChoiceGuidedInstruction' &&
			key !== 'spokenOriginalRecipeFollows'
		)
			return key
		const template = require('../../../../messages/en.json').cooking[
			key
		] as string
		return template.replace(
			/\{([^}]+)\}/g,
			(_match, name) => values?.[name] ?? '',
		)
	},
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({ showImmediateRewards: mockShowImmediateRewards }),
}))
jest.mock('@/components/providers/ReducedMotionProvider', () => ({
	useReducedMotionPreference: () => ({ shouldReduceMotion: true }),
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({ preferences: {}, isReady: false }),
}))
jest.mock('@/components/layout/RightSidebar', () => ({
	RightSidebar: () => null,
}))
jest.mock('@/lib/refresh-cooking-balance', () => ({
	refreshCookingBalance: jest.fn(),
}))
jest.mock('@/hooks/useTimerNotifications', () => ({
	useTimerNotifications: jest.fn(),
}))
jest.mock('@/hooks/useRoomSocket', () => ({ useRoomSocket: () => ({}) }))
jest.mock('@/hooks/useClapDetection', () => ({ useClapDetection: () => {} }))
jest.mock('@/hooks/useFocusTrap', () => ({
	useFocusTrap: () => ({ current: null }),
}))
jest.mock('@/hooks/useStepPhotos', () => ({
	useStepPhotos: () => ({
		captureForStep: jest.fn(),
		clearPhotos: jest.fn(),
		fileInputRef: { current: null },
		getFiles: jest.fn(() => []),
		maxPhotos: 3,
		onFileChange: jest.fn(),
		ownerId: null,
		totalCount: 0,
	}),
}))
jest.mock('@/lib/voice', () => ({
	useVoiceMode: (options: unknown) => {
		mockVoiceOptions(options)
		return {
			hasTTS: false,
			isContinuous: false,
			isListening: false,
			isSpeaking: false,
			isSupported: false,
			lastEvent: null,
			setShowHelp: jest.fn(),
			showHelp: false,
			speak: jest.fn(),
			startContinuous: jest.fn(),
			stopContinuous: jest.fn(),
		}
	},
}))
jest.mock('@/services/cookingSession', () => ({
	...jest.requireActual('@/services/cookingSession'),
	submitSubstitutionFeedback: jest.fn().mockResolvedValue({
		success: true,
		message: '',
	}),
}))
jest.mock('../StepV2Renderer', () => ({
	adaptedDisplayInstruction:
		jest.requireActual<typeof import('../StepV2Renderer')>('../StepV2Renderer')
			.adaptedDisplayInstruction,
	StepV2Renderer: ({
		ingredientChecklistComponent,
		cookChoiceActions = [],
	}: {
		ingredientChecklistComponent?: React.ReactNode
		cookChoiceActions?: Array<{
			inlineAction?: { amount: string | null; action: string }
		}>
	}) => (
		<div data-testid='step-renderer'>
			{ingredientChecklistComponent}
			{cookChoiceActions.map((choice, index) =>
				choice.inlineAction ? (
					<div key={index} data-testid='accepted-swap-action'>
						{choice.inlineAction.amount}
						{choice.inlineAction.action}
					</div>
				) : null,
			)}
		</div>
	),
}))
jest.mock('../CookingSubstitutionButton', () => ({
	CookingSubstitutionButton: (props: {
		ingredientName: string
		stepQuantity?: string | number | null
		stepUnit?: string | null
		sessionId?: string
		activeStepNumber?: number
		onChoice: (...args: unknown[]) => Promise<boolean>
	}) => (
		<button
			type='button'
			data-testid={`smart-swap-${props.ingredientName}`}
			data-step-quantity={props.stepQuantity ?? ''}
			data-step-unit={props.stepUnit ?? ''}
			data-session-id={props.sessionId ?? ''}
			data-active-step={props.activeStepNumber ?? ''}
			onClick={() =>
				void props.onChoice(
					'accept',
					props.ingredientName.toLowerCase().includes('chicken')
						? 'chicken thigh'
						: 'coconut oil',
					'receipt-1',
					'suggestion-1',
					undefined,
					props.ingredientName.toLowerCase().includes('chicken'),
				)
			}
		>
			Smart swap
		</button>
	),
}))
jest.mock('@/components/recipe/SubstitutionButton', () => ({
	SubstitutionButton: () => <button type='button'>Generic swap</button>,
}))
jest.mock('../FullIngredientListDialog', () => ({
	FullIngredientListDialog: () => null,
}))
jest.mock('../PendingCookChoicePrompt', () => ({
	PendingCookChoicePrompt: () => null,
}))
jest.mock('../CreatorPreviewStepVariations', () => ({
	CreatorPreviewStepVariations: () => null,
}))
jest.mock('../AiAssistPanel', () => ({ AiAssistPanel: () => null }))
jest.mock('../VoiceCommandToast', () => ({ VoiceCommandToast: () => null }))
jest.mock('../VoiceHelpOverlay', () => ({ VoiceHelpOverlay: () => null }))
jest.mock('../KitchenAudioChoiceDialog', () => ({
	KitchenAudioChoiceDialog: () => null,
}))
jest.mock('../KitchenAudioControl', () => ({ KitchenAudioControl: () => null }))
jest.mock('../OfflineBanner', () => ({ OfflineBanner: () => null }))
jest.mock('../RoomParticipantsBar', () => ({ RoomParticipantsBar: () => null }))
jest.mock('../RoomReactionControl', () => ({ RoomReactionControl: () => null }))
jest.mock('../SubstitutionOutcomeCard', () => ({
	SubstitutionOutcomeCard: () => null,
}))
jest.mock('../SessionRatingForm', () => ({ SessionRatingForm: () => null }))

it('routes a session-backed active-step shortcut through the smart swap contract with step measure', async () => {
	const originalCooking = useCookingStore.getState()
	const originalUi = useUiStore.getState()
	const originalAuth = useAuthStore.getState()
	useAuthStore.setState({
		user: { userId: 'owner-1', allergenFlags: [] } as never,
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		isLoggingOut: false,
	})
	useCookingStore.setState({
		sessionOwnerId: 'owner-1',
		session: {
			sessionId: 'session-1',
			recipeId: 'recipe-1',
			status: 'paused',
			currentStep: 1,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: {
			id: 'recipe-1',
			title: 'Fixture cake',
			steps: [
				{
					stepNumber: 1,
					title: 'Bake',
					description: 'Bake the mixture.',
					ingredients: [{ name: 'butter', quantity: '1', unit: 'cup' }],
				},
			],
		} as never,
		isLoading: false,
		isPreviewMode: false,
		interactionMode: 'ACTIVE',
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	const view = render(<CookingPlayer />)
	try {
		const button = screen.getByTestId('smart-swap-butter')
		expect(button).toHaveAttribute('data-step-quantity', '1')
		expect(button).toHaveAttribute('data-step-unit', 'cup')
		expect(button).toHaveAttribute('data-session-id', 'session-1')
		expect(button).toHaveAttribute('data-active-step', '1')
		expect(screen.queryByText('Generic swap')).toBeNull()
		fireEvent.click(button)
		await waitFor(() =>
			expect(screen.getByTestId('accepted-swap-action')).toHaveTextContent(
				'1 cupAdd the coconut oil as the recipe fat at this baking step.',
			),
		)
		const persisted = JSON.parse(
			localStorage.getItem('chefkix-cooking-session') || '{}',
		) as { state?: { cookChoiceNotes?: unknown[] } }
		expect(persisted.state?.cookChoiceNotes).toEqual([
			expect.objectContaining({
				sessionId: 'session-1',
				recipeId: 'recipe-1',
				stepNumber: 1,
				originalIngredient: 'butter',
				substituteIngredient: 'coconut oil',
				ownerId: 'owner-1',
			}),
		])
		const restored = useCookingStore.persist.getOptions().merge?.(
			{
				session: {
					sessionId: 'session-1',
					recipeId: 'recipe-1',
				},
				recipe: useCookingStore.getState().recipe,
				cookChoiceNotes: persisted.state?.cookChoiceNotes,
				localTimers: [],
			},
			useCookingStore.getState(),
		)
		expect(restored?.cookChoiceNotes).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					originalIngredient: 'butter',
					substituteIngredient: 'coconut oil',
				}),
			]),
		)
		const voiceOptions = mockVoiceOptions.mock.lastCall?.[0] as {
			getStepNote: (step: number, adapted?: boolean) => string | undefined
		}
		const spoken = voiceOptions.getStepNote(1)
		expect(spoken).toContain('Use coconut oil instead of butter.')
		expect(spoken).toContain('1 cup')
		expect(spoken).toContain(
			'The original recipe instruction follows unchanged.',
		)
		expect(spoken).not.toMatch(/no swap amount or method/i)
		const adapted = voiceOptions.getStepNote(1, true)
		expect(adapted).toContain('Use coconut oil instead of butter.')
		expect(adapted).not.toContain(
			'The original recipe instruction follows unchanged.',
		)
	} finally {
		view.unmount()
		useCookingStore.setState(originalCooking)
		useUiStore.setState(originalUi)
		useAuthStore.setState(originalAuth)
	}
})

it('uses the screened source amount when the active step prose omits the ingredient', async () => {
	mockLocale = 'vi'
	const originalCooking = useCookingStore.getState()
	const originalUi = useUiStore.getState()
	const originalAuth = useAuthStore.getState()
	useAuthStore.setState({
		user: { userId: 'owner-1', allergenFlags: [] } as never,
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		isLoggingOut: false,
	})
	useCookingStore.setState({
		sessionOwnerId: 'owner-1',
		session: {
			sessionId: 'session-2',
			recipeId: 'protein-bowl',
			status: 'paused',
			currentStep: 2,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: {
			id: 'protein-bowl',
			title: 'Protein Power Bowl',
			fullIngredientList: [
				{ name: 'chicken breast', quantity: '400', unit: 'g' },
			],
			steps: [
				{
					stepNumber: 1,
					title: 'Prep',
					description: 'Prepare the bowl.',
				},
				{
					stepNumber: 2,
					title: 'Season and grill',
					description:
						'Nêm bột tỏi, bột hành và muối. Nướng 6 phút mỗi mặt đến khi nhiệt độ lõi đạt 165F.',
					ingredients: [{ name: 'chicken breast', quantity: '400', unit: 'g' }],
				},
			],
		} as never,
		isLoading: false,
		isPreviewMode: false,
		interactionMode: 'ACTIVE',
		cookChoiceNotes: [
			{
				sessionId: 'session-2',
				recipeId: 'protein-bowl',
				ownerId: 'owner-1',
				stepNumber: 2,
				originalIngredient: 'chicken breast',
				substituteIngredient: 'chicken thigh',
				screenedPantry: true,
				screenedFromStepNumber: 2,
			},
		],
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	const view = render(<CookingPlayer />)
	try {
		await waitFor(() =>
			expect(screen.getByTestId('accepted-swap-action')).toHaveTextContent(
				/400 g.*74°C/,
			),
		)
	} finally {
		mockLocale = 'en'
		view.unmount()
		useCookingStore.setState(originalCooking)
		useUiStore.setState(originalUi)
		useAuthStore.setState(originalAuth)
	}
})
