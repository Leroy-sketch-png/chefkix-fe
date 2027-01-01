import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingPlayer } from '../CookingPlayer'
import { CookingSidebarSwitch } from '../CookingSidebarSwitch'
import { CookingTimerProvider } from '@/components/providers/CookingTimerProvider'
import { completeSession } from '@/services/cookingSession'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

const mockShowImmediateRewards = jest.fn()

jest.mock('next/navigation', () => ({
	usePathname: () => '/recipes/recipe-1',
	useRouter: () => ({ refresh: jest.fn() }),
}))
jest.mock('next-intl', () => ({
	useLocale: () => 'en',
	useTranslations: () => (key: string) => key,
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({ showImmediateRewards: mockShowImmediateRewards }),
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
jest.mock('@/services/cookingSession', () => ({
	...jest.requireActual('@/services/cookingSession'),
	completeSession: jest.fn(),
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
	const originalAuth = useAuthStore.getState()
	let finish!: (value: null) => void
	const completeCooking = jest.fn(
		() =>
			new Promise<null>(resolve => {
				finish = resolve
			}),
	)
	useAuthStore.setState({
		user: { userId: 'owner-a' } as never,
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		isLoggingOut: false,
	})
	useCookingStore.setState({
		sessionOwnerId: 'owner-a',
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
		completeStep: jest.fn().mockResolvedValue(true),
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
		useAuthStore.setState(originalAuth)
		await act(async () => finish?.(null))
	}
})

it.each([
	['expanded', 'same owner'],
	['docked', 'same owner'],
	['expanded', 'other owner'],
	['expanded', 'new session'],
] as const)(
	'preserves only the right completed cook after timer cleanup: %s, %s',
	async (mode, scope) => {
		const originalCooking = useCookingStore.getState()
		const originalUi = useUiStore.getState()
		const originalAuth = useAuthStore.getState()
		mockShowImmediateRewards.mockClear()
		jest
			.mocked(completeSession)
			.mockReset()
			.mockResolvedValue({
				success: true,
				statusCode: 200,
				data: {
					sessionId: 'cook-1',
					status: 'completed',
					baseXpAwarded: 30,
					pendingXp: 35,
					xpDeliveryStatus: 'APPLIED',
					completedAt: '2026-12-13T06:40:00Z',
					postDeadline: '2026-12-27T06:40:00Z',
				},
			} as Awaited<ReturnType<typeof completeSession>>)
		let release!: () => void
		const boundary = new Promise<void>(resolve => {
			release = resolve
		})
		const finish = jest.fn(async () => {
			const receipt = await originalCooking.completeCooking()
			await boundary
			return receipt
		})
		useAuthStore.setState({
			user: { userId: 'owner-a', statistics: { completionCount: 4 } } as never,
			isAuthenticated: true,
			isHydrated: true,
			isLoading: false,
			isLoggingOut: false,
			accessToken: 'offline-a',
		})
		useCookingStore.setState({
			sessionOwnerId: 'owner-a',
			session: {
				sessionId: 'cook-1',
				recipeId: 'recipe-1',
				status: 'in_progress',
				currentStep: 1,
				completedSteps: [1],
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
			completeStep: jest.fn().mockResolvedValue(true),
			completeCooking: finish,
			resumeExistingSession: jest.fn().mockResolvedValue(false),
		})
		useUiStore.setState({
			cookingMode: mode,
			isCookingPlayerOpen: mode === 'expanded',
		})
		const view = render(
			<>
				<CookingSidebarSwitch />
				<CookingPlayer />
				<CookingTimerProvider />
			</>,
		)
		try {
			if (mode === 'docked')
				fireEvent.click(
					screen.getByRole('button', { name: 'cpCompleteCooking' }),
				)
			fireEvent.click(screen.getByTitle('titleCompleteRecipe'))
			fireEvent.click(
				await screen.findByRole('button', { name: 'Submit fixture cook' }),
			)
			await waitFor(() => expect(useCookingStore.getState().session).toBeNull())
			expect(useCookingStore.getState().recipe).toBeNull()
			expect(mockShowImmediateRewards).not.toHaveBeenCalled()
			await act(async () => {
				if (scope === 'other owner') {
					useAuthStore.setState({
						user: { userId: 'owner-b' } as never,
						accessToken: 'offline-b',
					})
				} else if (scope === 'new session') {
					useCookingStore.setState({
						session: {
							sessionId: 'cook-2',
							recipeId: 'recipe-1',
							status: 'in_progress',
							currentStep: 1,
							completedSteps: [],
							activeTimers: [],
						} as never,
					})
				}
				release()
			})
			expect(completeSession).toHaveBeenCalledTimes(1)
			if (scope === 'same owner') {
				expect(mockShowImmediateRewards).toHaveBeenCalledTimes(1)
				expect(mockShowImmediateRewards).toHaveBeenCalledWith(
					expect.objectContaining({
						ownerId: 'owner-a',
						sessionId: 'cook-1',
						recipeName: 'Fixture recipe',
						immediateXp: 30,
						pendingXp: 35,
						xpDeliveryStatus: 'APPLIED',
					}),
				)
				expect(useUiStore.getState().cookingMode).toBe('hidden')
				expect(screen.queryByText('noActiveSession')).toBeNull()
			} else {
				expect(mockShowImmediateRewards).not.toHaveBeenCalled()
				if (scope === 'new session')
					expect(useCookingStore.getState().session?.sessionId).toBe('cook-2')
			}
		} finally {
			release()
			view.unmount()
			useCookingStore.setState(originalCooking)
			useUiStore.setState(originalUi)
			useAuthStore.setState(originalAuth)
		}
	},
)
