import { act, fireEvent, render, screen } from '@testing-library/react'
import { CookingPlayer } from '../CookingPlayer'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

jest.mock('next/navigation', () => ({ usePathname: () => '/recipes/recipe-1' }))
jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({}),
}))
jest.mock('@/components/providers/ReducedMotionProvider', () => ({
	useReducedMotionPreference: () => ({ shouldReduceMotion: true }),
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({ preferences: {}, isReady: false }),
}))
jest.mock('@/hooks/useRoomSocket', () => ({ useRoomSocket: () => ({}) }))
jest.mock('@/hooks/useClapDetection', () => ({ useClapDetection: () => {} }))
jest.mock('@/lib/voice', () => ({
	useVoiceMode: () => ({ isSupported: false }),
	useKitchenAudio: () => ({ guidanceChoiceMade: true, preferences: {} }),
}))
jest.mock('../SessionRatingForm', () => ({
	SessionRatingForm: ({ onSkip }: { onSkip: () => void }) => (
		<button onClick={onSkip}>Submit fixture cook</button>
	),
}))

it('does not render stale ingredients when the share transition clears a completing cook', async () => {
	const originalCooking = useCookingStore.getState()
	const originalUi = useUiStore.getState()
	let finish!: (value: null) => void
	const completeCooking = jest.fn(
		() =>
			new Promise<null>(resolve => {
				finish = resolve
			}),
	)
	useCookingStore.setState({
		session: {
			sessionId: 'cook-1',
			recipeId: 'recipe-1',
			status: 'in_progress',
			currentStep: 1,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: {
			id: 'recipe-1',
			title: 'Fixture recipe',
			steps: [
				{ stepNumber: 1, title: 'Last step', description: 'Stir the oats.' },
			],
		} as never,
		isLoading: false,
		error: null,
		isPreviewMode: false,
		interactionMode: 'ACTIVE',
		completeStep: jest.fn().mockResolvedValue(undefined),
		completeCooking,
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	const view = render(<CookingPlayer />)
	try {
		fireEvent.click(screen.getByTitle('titleCompleteRecipe'))
		fireEvent.click(
			await screen.findByRole('button', { name: 'Submit fixture cook' }),
		)
		expect(completeCooking).toHaveBeenCalledTimes(1)
		act(() => useCookingStore.getState().clearSession())
		expect(screen.queryByTestId('cooking-player-header')).toBeNull()
		expect(screen.queryByText('noActiveSession')).toBeNull()
	} finally {
		view.unmount()
		useCookingStore.setState(originalCooking)
		useUiStore.setState(originalUi)
		await act(async () => finish?.(null))
	}
})
