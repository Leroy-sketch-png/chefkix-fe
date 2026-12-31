import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingPlayer } from '../CookingPlayer'
import { CookingPanel } from '../CookingPanel'
import { CookingIndicator } from '../CookingIndicator'
import { MiniCookingBar } from '../MiniCookingBar'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'
import { useAuthStore } from '@/store/authStore'
import { parseCommand } from '@/lib/voice/CommandParser'
import { useTimerNotifications } from '@/hooks/useTimerNotifications'

const mockRoom = {
	sendStepNavigated: jest.fn(),
	sendStepCompleted: jest.fn(),
	sendTimerStarted: jest.fn(),
	sendTimerCompleted: jest.fn(),
	sendReaction: jest.fn(),
	sendSessionCompleted: jest.fn(),
	isConnected: false,
}
const mockSpeak = jest.fn()
const mockRefresh = jest.fn()
const mockSetLocale = jest.fn().mockResolvedValue('vi')
let mockDoubleclap: (() => void) | undefined
let mockLocale = 'en'

jest.mock('next/navigation', () => ({
	usePathname: () => '/cook-together/room',
	useRouter: () => ({ refresh: mockRefresh }),
}))
jest.mock('@/i18n/set-locale', () => ({
	setLocale: (...args: unknown[]) => mockSetLocale(...args),
}))
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string, values?: Record<string, string>) =>
		key === 'ttsAnnouncement' && values
			? `${values.title} ${values.instruction} ${values.tips}`
			: key,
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
jest.mock('@/hooks/useRoomSocket', () => ({ useRoomSocket: () => mockRoom }))
jest.mock('@/hooks/useClapDetection', () => ({
	useClapDetection: ({ onDoubleclap }: { onDoubleclap: () => void }) => {
		mockDoubleclap = onDoubleclap
	},
}))
jest.mock('@/lib/voice', () => {
	const voice = {
		isSupported: false,
		hasTTS: true,
		speak: (...args: unknown[]) => mockSpeak(...args),
	}
	return {
		useVoiceMode: () => voice,
		useKitchenAudio: () => ({ guidanceChoiceMade: true, preferences: {} }),
		isTTSSupported: () => false,
	}
})
jest.mock('@/lib/audio', () => ({
	isTimerChimeEnabled: () => false,
	playTimerCompleteForStep: jest.fn(),
}))
jest.mock('@/components/ui/portal', () => ({
	Portal: ({ children }: { children: React.ReactNode }) => children,
}))

const originalCooking = useCookingStore.getState()
const originalUi = useUiStore.getState()
const originalAuth = useAuthStore.getState()
const startTimer = jest.fn().mockResolvedValue(undefined)
const skipTimer = jest.fn().mockResolvedValue(undefined)
const completeStep = jest.fn().mockResolvedValue(true)
const navigateToStep = jest.fn().mockResolvedValue(undefined)
const completeCooking = jest.fn()

function setTimer(remaining: number) {
	useCookingStore.setState({
		localTimers: new Map([
			[1, { remaining, initialDuration: 60, startedAt: 1000 }],
		]),
	})
}

beforeEach(() => {
	jest.clearAllMocks()
	useAuthStore.setState({
		user: { userId: 'owner-a' } as never,
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		isLoggingOut: false,
	})
	mockLocale = 'en'
	mockDoubleclap = undefined
	useCookingStore.setState({
		sessionOwnerId: 'owner-a',
		session: {
			sessionId: 'gyoza-session',
			recipeId: 'gyoza',
			status: 'in_progress',
			currentStep: 1,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: {
			id: 'gyoza',
			title: 'Gyoza',
			steps: [
				{
					stepNumber: 1,
					title: 'Prepare',
					description: 'Prepare the filling.',
					timerSeconds: 60,
				},
				{
					stepNumber: 2,
					title: 'Cook',
					description: 'Cook the dumplings.',
					timerSeconds: 90,
				},
			],
		} as never,
		isLoading: false,
		error: null,
		isPreviewMode: false,
		isInRoom: true,
		roomCode: 'fixture-room',
		interactionMode: 'ACTIVE',
		startTimer,
		skipTimer,
		completeStep,
		navigateToStep,
		completeCooking,
	})
	setTimer(60)
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
})

afterEach(() => {
	useCookingStore.setState(originalCooking)
	useUiStore.setState(originalUi)
	useAuthStore.setState(originalAuth)
	jest.restoreAllMocks()
})

it.each([
	[
		'en',
		'Finely chop cabbage, salt and squeeze out water. Use only if the tofu is firm. Drain and crumble the tofu. Mix with tofu, garlic, ginger, soy, sesame oil.',
	],
	[
		'vi',
		'Băm nhỏ bắp cải, trộn muối rồi vắt ráo nước. Chỉ dùng nếu đậu phụ chắc. Để ráo, bóp vụn đậu phụ. Trộn với đậu phụ, tỏi, gừng, nước tương và dầu mè.',
	],
])(
	'restores screened guidance for a completed current Gyoza step in %s without advancing',
	(locale, instruction) => {
		mockLocale = locale
		jest.spyOn(window, 'matchMedia').mockReturnValue({
			matches: true,
			media: '(max-width: 639px)',
			onchange: null,
			addListener: jest.fn(),
			removeListener: jest.fn(),
			addEventListener: jest.fn(),
			removeEventListener: jest.fn(),
			dispatchEvent: jest.fn(),
		})
		useAuthStore.setState({
			user: { userId: 'layout-owner', allergenFlags: [] } as never,
			isAuthenticated: true,
			isLoggingOut: false,
		})
		const note = {
			sessionId: 'gyoza-session',
			recipeId: 'gyoza',
			ownerId: 'layout-owner',
			stepNumber: 1,
			originalIngredient: 'Ground pork',
			substituteIngredient: 'tofu',
			screenedPantry: true as const,
			...(locale === 'en' ? { screenedFromStepNumber: 1 } : {}),
		}
		useCookingStore.setState({
			sessionOwnerId: 'layout-owner',
			session: {
				sessionId: 'gyoza-session',
				recipeId: 'gyoza',
				status: 'in_progress',
				currentStep: 1,
				completedSteps: [1],
				activeTimers: [],
			} as never,
			recipe: {
				id: 'gyoza',
				title: 'Japanese Gyoza',
				fullIngredientList: [
					{ name: 'Ground pork', quantity: '300', unit: 'g' },
				],
				steps: [
					{
						stepNumber: 1,
						title: 'Prepare filling',
						description:
							'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
						timerSeconds: 60,
						ingredients: [{ name: 'Ground pork', quantity: '300', unit: 'g' }],
					},
					{
						stepNumber: 2,
						title: 'Fold gyoza',
						description: 'Place filling on wrappers and pleat.',
					},
				],
			} as never,
			cookChoiceNotes: [],
			isInRoom: false,
		})
		setTimer(0)
		render(<CookingPlayer />)
		mockSpeak.mockClear()
		act(() => useCookingStore.setState({ cookChoiceNotes: [note] }))
		fireEvent.click(screen.getByRole('button', { name: 'timerRestart' }))
		act(() => setTimer(60))
		expect(screen.getByTestId('accepted-swap-action-text')).toHaveTextContent(
			instruction,
		)
		expect(screen.queryByTestId('accepted-swap-amount')).toBeNull()
		expect(
			document.querySelector('[role=status][aria-live=assertive]'),
		).toHaveTextContent(instruction)
		expect(useCookingStore.getState().cookChoiceNotes).toEqual([note])
		expect(useCookingStore.getState().session?.currentStep).toBe(1)
		expect(completeStep).not.toHaveBeenCalled()
		expect(navigateToStep).not.toHaveBeenCalled()
		expect(mockSpeak).not.toHaveBeenCalled()
	},
)

it('renders a finished timer without completing or moving the cook, even on remount or clap', async () => {
	const view = render(<CookingPlayer />)
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('MONITORING'),
	)
	act(() => setTimer(0))
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('ACTIVE'),
	)
	expect(screen.getByTestId('timer-monitoring-banner')).toHaveTextContent(
		'timerComplete',
	)
	expect(
		screen.getByRole('button', { name: 'timerRestart' }),
	).toBeInTheDocument()
	act(() => mockDoubleclap?.())
	expect(mockSpeak).toHaveBeenCalled()
	view.unmount()
	render(<CookingPlayer />)
	expect(
		screen.getByRole('button', { name: 'timerRestart' }),
	).toBeInTheDocument()
	expect(completeStep).not.toHaveBeenCalled()
	expect(navigateToStep).not.toHaveBeenCalled()
	expect(completeCooking).not.toHaveBeenCalled()
	expect(mockRoom.sendTimerCompleted).not.toHaveBeenCalled()
	expect(mockRoom.sendStepNavigated).not.toHaveBeenCalled()
	expect(useCookingStore.getState().session?.sessionId).toBe('gyoza-session')
	fireEvent.click(screen.getByRole('button', { name: 'timerRestart' }))
	expect(startTimer).toHaveBeenCalledWith(1)
})

it('keeps the monitoring return action available on narrow screens', async () => {
	jest.spyOn(window, 'matchMedia').mockReturnValue({
		matches: true,
		media: '(max-width: 639px)',
		onchange: null,
		addListener: jest.fn(),
		removeListener: jest.fn(),
		addEventListener: jest.fn(),
		removeEventListener: jest.fn(),
		dispatchEvent: jest.fn(),
	})
	render(<CookingPlayer />)
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('MONITORING'),
	)
	const banner = screen.getByTestId('timer-monitoring-banner')
	expect(banner).not.toHaveClass('hidden')
	expect(banner).toHaveClass('flex')
	fireEvent.click(screen.getByRole('button', { name: 'backToSteps' }))
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('ACTIVE'),
	)
	expect(useCookingStore.getState().session?.currentStep).toBe(1)
	expect(completeStep).not.toHaveBeenCalled()
	expect(navigateToStep).not.toHaveBeenCalled()
})

it('switches locale from inside the player without changing running timers', async () => {
	useCookingStore.setState({
		localTimers: new Map([
			[1, { remaining: 60, initialDuration: 60, startedAt: 1000 }],
			[2, { remaining: 90, initialDuration: 90, startedAt: 2000 }],
		]),
	})
	const timers = useCookingStore.getState().localTimers
	const view = render(<CookingPlayer />)
	fireEvent.click(screen.getByRole('button', { name: 'tbSwitchToVietnamese' }))
	await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1))
	expect(mockSetLocale).toHaveBeenCalledWith('vi')
	mockLocale = 'vi'
	view.rerender(<CookingPlayer />)
	expect(
		screen.getByRole('button', { name: 'tbSwitchToEnglish' }),
	).toBeInTheDocument()
	expect(useCookingStore.getState().localTimers).toBe(timers)
	expect(useCookingStore.getState().session?.currentStep).toBe(1)
})

it('returns to steps while a timer ticks but monitors a newly started second timer', async () => {
	render(<CookingPlayer />)
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('MONITORING'),
	)
	fireEvent.click(screen.getByRole('button', { name: 'backToSteps' }))
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('ACTIVE'),
	)
	act(() => {
		useCookingStore.setState({
			localTimers: new Map([
				[1, { remaining: 59, initialDuration: 60, startedAt: 1000 }],
			]),
		})
	})
	expect(useCookingStore.getState().interactionMode).toBe('ACTIVE')
	act(() => {
		useCookingStore.setState({
			localTimers: new Map([
				[1, { remaining: 59, initialDuration: 60, startedAt: 1000 }],
				[2, { remaining: 90, initialDuration: 90, startedAt: 2000 }],
			]),
		})
	})
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('MONITORING'),
	)
	fireEvent.click(screen.getByRole('button', { name: 'backToSteps' }))
	await waitFor(() =>
		expect(useCookingStore.getState().interactionMode).toBe('ACTIVE'),
	)
	expect(completeStep).not.toHaveBeenCalled()
	expect(navigateToStep).not.toHaveBeenCalled()
})

function NotificationHarness() {
	useTimerNotifications()
	return null
}

it('broadcasts only the central natural transition, never a mounted zero or skip', () => {
	useAuthStore.setState({
		user: { userId: 'room-owner' } as never,
		isAuthenticated: true,
		isLoggingOut: false,
	})
	useCookingStore.setState({ sessionOwnerId: 'room-owner' })
	const view = render(
		<>
			<NotificationHarness />
			<CookingPlayer />
		</>,
	)
	act(() => setTimer(0))
	expect(mockRoom.sendTimerCompleted).toHaveBeenCalledTimes(1)
	expect(mockRoom.sendTimerCompleted).toHaveBeenCalledWith(1)
	view.unmount()
	render(
		<>
			<NotificationHarness />
			<CookingPlayer />
		</>,
	)
	expect(mockRoom.sendTimerCompleted).toHaveBeenCalledTimes(1)
	act(() => setTimer(60))
	act(() => useCookingStore.setState({ localTimers: new Map() }))
	expect(mockRoom.sendTimerCompleted).toHaveBeenCalledTimes(1)
	expect(completeStep).not.toHaveBeenCalled()
	expect(navigateToStep).not.toHaveBeenCalled()
})

it('only starts a timer or advances after the corresponding explicit dock action', async () => {
	useUiStore.setState({ cookingMode: 'docked', isCookingPlayerOpen: false })
	setTimer(0)
	render(<CookingPanel />)
	expect(
		screen.getByRole('button', { name: /timerRestart/ }),
	).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: /timerRestart/ }))
	expect(startTimer).toHaveBeenCalledWith(1)
	expect(completeStep).not.toHaveBeenCalled()
	startTimer.mockClear()
	fireEvent.click(screen.getByRole('button', { name: 'cpNextStep' }))
	await waitFor(() => expect(navigateToStep).toHaveBeenCalledWith('next'))
	expect(completeStep).toHaveBeenCalledWith(1)
	expect(startTimer).not.toHaveBeenCalled()
})

it('does not advance after explicit completion fails on a slow network', async () => {
	useUiStore.setState({ cookingMode: 'docked', isCookingPlayerOpen: false })
	setTimer(0)
	completeStep.mockResolvedValueOnce(false)
	render(<CookingPanel />)

	fireEvent.click(screen.getByRole('button', { name: 'cpNextStep' }))
	await waitFor(() => expect(completeStep).toHaveBeenCalledWith(1))
	expect(navigateToStep).not.toHaveBeenCalled()
})

it('restores an accepted current-step swap in the cold docked drawer and clears it after undo', () => {
	const original =
		'Whisk fresh lime juice, sesame oil, honey and salt in a small cup until blended.'
	useUiStore.setState({ cookingMode: 'docked', isCookingPlayerOpen: false })
	useCookingStore.setState({
		session: {
			sessionId: 'salad-session',
			recipeId: 'salad',
			status: 'in_progress',
			currentStep: 2,
			completedSteps: [],
			activeTimers: [],
		} as never,
		sessionOwnerId: 'owner-a',
		recipe: {
			id: 'salad',
			title: 'Cucumber Lime Ribbon Salad',
			fullIngredientList: [
				{ name: 'fresh lime juice', quantity: '1', unit: 'tbsp' },
			],
			steps: [
				{ stepNumber: 1, title: 'Prep', description: 'Wash the cucumber.' },
				{ stepNumber: 2, title: 'Make the dressing', description: original },
			],
		} as never,
		cookChoiceNotes: [
			{
				sessionId: 'salad-session',
				recipeId: 'salad',
				ownerId: 'owner-a',
				stepNumber: 2,
				originalIngredient: 'fresh lime juice',
				substituteIngredient: 'vinegar',
				screenedPantry: true,
				screenedFromStepNumber: 2,
			},
		],
		isInRoom: false,
	})
	const view = render(<CookingPanel />)

	expect(
		screen.getByText(
			'Whisk vinegar, sesame oil, honey and salt in a small cup until blended.',
		),
	).toBeInTheDocument()
	expect(screen.getByText('1 tbsp')).toBeInTheDocument()
	expect(screen.queryByText(original)).toBeNull()

	act(() =>
		useCookingStore.setState({
			session: {
				...useCookingStore.getState().session!,
				currentStep: 1,
			} as never,
		}),
	)
	view.rerender(<CookingPanel />)
	expect(screen.getByText('Wash the cucumber.')).toBeInTheDocument()
	expect(
		screen.queryByText(
			'Whisk vinegar, sesame oil, honey and salt in a small cup until blended.',
		),
	).toBeNull()

	act(() => useCookingStore.setState({ cookChoiceNotes: [] }))
	view.rerender(<CookingPanel />)
	act(() =>
		useCookingStore.setState({
			session: {
				...useCookingStore.getState().session!,
				currentStep: 2,
			} as never,
		}),
	)
	view.rerender(<CookingPanel />)
	expect(screen.getByText(original)).toBeInTheDocument()
})

it('keeps the applied recovery localized across minimize and locale changes', () => {
	useUiStore.setState({ cookingMode: 'docked', isCookingPlayerOpen: false })
	useCookingStore.setState({
		recoveryOverlay: {
			scope: 'gyoza-recovery',
			overlay: {
				instructions: {},
				cues: { 0: 'Pause adding seasoning.' },
			},
			locales: {
				en: {
					instructions: {},
					cues: { 0: 'Pause adding seasoning.' },
				},
				vi: {
					instructions: {},
					cues: { 0: 'Tạm dừng nêm thêm.' },
				},
			},
			history: [{ overlay: { instructions: {}, cues: {} }, locales: {} }],
		},
	})
	const view = render(<CookingPanel />)
	expect(screen.getAllByText('Pause adding seasoning.').length).toBeGreaterThan(
		0,
	)
	expect(screen.getByText('recoveryAdjustedStep')).toBeInTheDocument()
	expect(
		screen.getByRole('button', { name: 'recoveryRevert' }),
	).toBeInTheDocument()
	act(() => {
		useUiStore.setState({ cookingMode: 'hidden' })
		useUiStore.setState({ cookingMode: 'docked' })
		mockLocale = 'vi'
		view.rerender(<CookingPanel />)
	})
	expect(screen.getAllByText('Tạm dừng nêm thêm.').length).toBeGreaterThan(0)
	expect(
		screen.getByRole('button', { name: 'recoveryRevert' }),
	).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'recoveryRevert' }))
	expect(useCookingStore.getState().recoveryOverlay).toBeNull()
})

it('keeps the countdown in a non-scrolling row above recovered instructions', () => {
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	setTimer(60)
	render(<CookingPlayer />)
	expect(screen.getByTestId('active-timer-row')).toBeInTheDocument()
	expect(screen.getByTestId('active-timer-row')).toHaveTextContent('01:00')
})

it.each([
	['expanded', 'session'],
	['expanded', 'owner'],
	['docked', 'session'],
	['docked', 'owner'],
] as const)(
	'does not advance a changed %s cook after switching %s',
	async (mode, change) => {
		let finish!: () => void
		completeStep.mockImplementationOnce(
			() =>
				new Promise<void>(resolve => {
					finish = resolve
				}),
		)
		useAuthStore.setState({ user: { userId: 'owner-a' } as never })
		useUiStore.setState({
			cookingMode: mode,
			isCookingPlayerOpen: mode === 'expanded',
		})
		render(mode === 'expanded' ? <CookingPlayer /> : <CookingPanel />)
		fireEvent.click(
			mode === 'expanded'
				? screen.getByTitle('titleNextStep')
				: screen.getByRole('button', { name: 'cpNextStep' }),
		)
		expect(completeStep).toHaveBeenCalledWith(1)
		act(() => {
			if (change === 'owner')
				useAuthStore.setState({ user: { userId: 'owner-b' } as never })
			else
				useCookingStore.setState(state => ({
					session: { ...state.session!, sessionId: 'other-cook' },
				}))
		})
		await act(async () => finish())
		expect(navigateToStep).not.toHaveBeenCalled()
		expect(mockRoom.sendStepNavigated).not.toHaveBeenCalled()
		expect(completeCooking).not.toHaveBeenCalled()
	},
)

it.each(['mini', 'indicator'] as const)(
	'labels a retained zero timer as finished in %s',
	mode => {
		useUiStore.setState({ cookingMode: 'mini', isCookingPlayerOpen: false })
		setTimer(0)
		render(mode === 'mini' ? <MiniCookingBar /> : <CookingIndicator />)
		expect(screen.getByText(/timerComplete/)).toBeInTheDocument()
		expect(screen.queryByText('00:00')).not.toBeInTheDocument()
	},
)

it('does not interpret status or negated speech as a cook command', () => {
	for (const phrase of [
		'timer is done',
		'not next',
		'do not complete',
		'the timer finished',
	]) {
		expect(parseCommand(phrase, 0.99, 'en')).toBeNull()
	}
	expect(parseCommand('next step please', 0.99, 'en')?.action).toBe('NEXT_STEP')
	expect(parseCommand('mark done', 0.99, 'en')?.action).toBe('COMPLETE_STEP')
	expect(parseCommand('đừng chuyển sang bước tiếp theo', 0.99, 'vi')).toBeNull()
	expect(parseCommand('xong bước này', 0.99, 'vi')?.action).toBe(
		'COMPLETE_STEP',
	)
})
