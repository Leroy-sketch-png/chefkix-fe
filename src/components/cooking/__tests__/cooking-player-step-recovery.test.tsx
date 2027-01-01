import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CookingPlayer } from '../CookingPlayer'
import { recoveryPlansShareCanonicalText } from '../CookStepRecoveryPanel'
import { recoverCookStep } from '@/services/ai'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

let mockLocale = 'en'
jest.mock('next/navigation', () => ({
	usePathname: () => '/recipes/recipe-1',
	useRouter: () => ({ refresh: jest.fn() }),
}))
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string, values?: Record<string, string>) => {
		if (
			!key.startsWith('recovery') &&
			!['checkRecovery', 'offlineMessage'].includes(key)
		)
			return key
		const messages =
			mockLocale === 'vi'
				? require('../../../../messages/vi.json')
				: require('../../../../messages/en.json')
		return (messages.cooking[key] as string).replace(
			/\{([^}]+)\}/g,
			(_match, name) => values?.[name] ?? '',
		)
	},
}))
jest.mock('@/services/ai', () => ({
	...jest.requireActual('@/services/ai'),
	recoverCookStep: jest.fn(),
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({ showImmediateRewards: jest.fn() }),
}))
jest.mock('@/components/providers/ReducedMotionProvider', () => ({
	useReducedMotionPreference: () => ({ shouldReduceMotion: true }),
}))
jest.mock('@/components/providers/RuntimePreferencesProvider', () => ({
	useRuntimePreferences: () => ({ preferences: {}, isReady: false }),
}))
jest.mock('@/lib/refresh-cooking-balance', () => ({
	refreshCookingBalance: jest.fn(),
}))
jest.mock('@/hooks/useRoomSocket', () => ({ useRoomSocket: () => ({}) }))
jest.mock('@/hooks/useClapDetection', () => ({ useClapDetection: () => {} }))
jest.mock('@/hooks/useFocusTrap', () => ({
	useFocusTrap: () => ({ current: null }),
}))
jest.mock('@/hooks/useStepPhotos', () => ({
	useStepPhotos: () => ({
		fileInputRef: { current: null },
		totalCount: 0,
		maxPhotos: 3,
	}),
}))
jest.mock('@/lib/voice', () => ({
	useVoiceMode: () => ({
		hasTTS: false,
		isContinuous: false,
		isListening: false,
		isSpeaking: false,
		isSupported: false,
		speak: jest.fn(),
		startContinuous: jest.fn(),
		stopContinuous: jest.fn(),
	}),
}))
jest.mock('../CookingSubstitutionButton', () => ({
	CookingSubstitutionButton: () => null,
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
let mockRetry: jest.Mock | undefined
jest.mock('../useCookStepRecovery', () => {
	const { useCookStepRecovery } = jest.requireActual('../useCookStepRecovery')
	return {
		useCookStepRecovery: (options: unknown) => {
			const result = useCookStepRecovery(options)
			return mockRetry
				? {
						...result,
						pending: true,
						canRequest: false,
						retryPending: mockRetry,
					}
				: result
		},
	}
})
jest.mock('../RoomParticipantsBar', () => ({ RoomParticipantsBar: () => null }))
jest.mock('../RoomReactionControl', () => ({ RoomReactionControl: () => null }))
jest.mock('../SubstitutionOutcomeCard', () => ({
	SubstitutionOutcomeCard: () => null,
}))
jest.mock('../SessionRatingForm', () => ({ SessionRatingForm: () => null }))

const initial = {
	cooking: useCookingStore.getState(),
	auth: useAuthStore.getState(),
	ui: useUiStore.getState(),
}
const mockRecover = jest.mocked(recoverCookStep)
const proposal = {
	status: 'proposed',
	proposal: {
		immediate: 'Pause adding seasoning.',
		summary: 'Add water to loosen the sauce.',
		steps: [{ step_index: 1, instruction: 'Stir in a little water.' }],
	},
}

it('rejects same-step recovery text when the action changes', () => {
	const accepted = {
		immediate: 'Only combine the confirmed unseasoned cabbage gradually.',
		steps: [{ step_index: 1, instruction: 'Test-fold one wrapper first.' }],
		summary: 'Keep the filling safe.',
	}
	const differentAction = {
		immediate: 'Add water gradually.',
		steps: [{ step_index: 1, instruction: 'Test-fold one wrapper first.' }],
		summary: 'Keep the filling safe.',
	}
	expect(recoveryPlansShareCanonicalText(accepted, differentAction)).toBe(false)
})

function mountPlayer(options?: {
	recipe?: unknown
	allergenFlags?: string[]
	withoutSwap?: boolean
}) {
	useAuthStore.setState({
		user: {
			userId: 'owner-1',
			allergenFlags: options?.allergenFlags ?? [],
		} as never,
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
			status: 'in_progress',
			currentStep: 1,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: (options?.recipe ?? {
			id: 'recipe-1',
			title: 'Sauce',
			fullIngredientList: [{ name: 'tomatoes' }],
			steps: [
				{ stepNumber: 1, title: 'Cook', description: 'Cook the tomatoes.' },
				{ stepNumber: 2, title: 'Stir', description: 'Stir the sauce.' },
				{ stepNumber: 3, title: 'Serve', description: 'Serve the sauce.' },
			],
		}) as never,
		cookChoiceNotes: options?.withoutSwap
			? []
			: [
					{
						sessionId: 'session-1',
						recipeId: 'recipe-1',
						ownerId: 'owner-1',
						stepNumber: 3,
						originalIngredient: 'cream',
						substituteIngredient: 'oat cream',
					},
				],
		isLoading: false,
		isPreviewMode: false,
		isInRoom: false,
		interactionMode: 'ACTIVE',
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	return render(<CookingPlayer />)
}

afterEach(() => {
	useCookingStore.setState(initial.cooking, true)
	useAuthStore.setState(initial.auth, true)
	useUiStore.setState(initial.ui, true)
	mockRecover.mockReset()
	mockLocale = 'en'
	mockRetry = undefined
})

it.each([
	['en', 'Offline. Save pending.', 'Retry', 'Offline — your progress'],
	['vi', 'Mất kết nối. Đang chờ lưu.', 'Thử lại', 'Mất kết nối. Tiến độ'],
])(
	'keeps one pending status and retry above the timer and scrolling content in %s',
	async (locale, message, retry, ordinary) => {
		mockLocale = locale
		mockRetry = jest.fn()
		const view = mountPlayer({
			recipe: {
				id: 'recipe-1',
				title: 'Soup',
				steps: [
					{
						stepNumber: 1,
						title: 'Cook',
						description: 'Cook the tomatoes.',
						timerSeconds: 900,
					},
					{ stepNumber: 2, title: 'Serve', description: 'Serve the soup.' },
				],
			},
		})
		act(() => window.dispatchEvent(new Event('offline')))
		const button = screen.getByRole('button', { name: retry })
		const status = button.closest('[role="status"]')!
		expect(status).toHaveTextContent(message)
		expect(status).toHaveClass('shrink-0')
		expect(
			screen.queryByText(ordinary, { exact: false }),
		).not.toBeInTheDocument()
		const timer = screen.getByTestId('active-timer-row')
		expect(
			status.compareDocumentPosition(timer) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(button.closest('.overflow-y-auto')).toBeNull()
		expect(button.closest('[data-expanded-cook]')).not.toBeNull()
		fireEvent.click(button)
		expect(mockRetry).toHaveBeenCalledTimes(1)
		expect(mockRecover).not.toHaveBeenCalled()
		mockRetry = undefined
		view.rerender(<CookingPlayer />)
		await waitFor(() =>
			expect(screen.getByText(ordinary, { exact: false })).toBeVisible(),
		)
		act(() => window.dispatchEvent(new Event('online')))
	},
)

it('previews then applies only future instructions, retains the swap and reverts without advancing', async () => {
	mockRecover.mockResolvedValue(proposal)
	mountPlayer()
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'The sauce is too thick' },
	})
	fireEvent.change(
		screen.getByLabelText('Ingredients on hand (optional, comma-separated)'),
		{ target: { value: 'water, tomatoes' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(
		await screen.findByText('Add water to loosen the sauce.'),
	).toBeInTheDocument()
	expect(mockRecover).toHaveBeenCalledWith(
		expect.objectContaining({
			recipe_id: 'recipe-1',
			session_id: 'session-1',
			current_step_index: 0,
			mistake: 'The sauce is too thick',
			confirmed_available: ['water', 'tomatoes'],
			allergen_flags: [],
			steps: [
				{ step_index: 0, instruction: 'Cook the tomatoes.' },
				{ step_index: 1, instruction: 'Stir the sauce.' },
				{ step_index: 2, instruction: expect.stringContaining('oat cream') },
			],
		}),
	)
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Cook the tomatoes.',
	)
	await act(async () => {
		fireEvent.click(screen.getByRole('button', { name: 'Apply recovery' }))
	})
	expect(useCookingStore.getState().session?.currentStep).toBe(1)
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({ session: { ...session, currentStep: 2 } })
	})
	await waitFor(() =>
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Stir in a little water.',
		),
	)
	expect(screen.getByText('Stir the sauce.')).toBeInTheDocument()
	expect(
		useCookingStore.getState().cookChoiceNotes[0].substituteIngredient,
	).toBe('oat cream')
	fireEvent.click(screen.getByRole('button', { name: 'Undo recovery' }))
	await waitFor(() =>
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Stir the sauce.',
		),
	)
	expect(useCookingStore.getState().session?.currentStep).toBe(2)
})

it('keeps a restricted direct excess report local and never sends it to the provider', async () => {
	mockRecover.mockResolvedValue(proposal)
	mountPlayer({
		recipe: {
			id: 'recipe-1',
			title: 'Japanese Gyoza',
			fullIngredientList: [{ name: 'salt' }],
			steps: [
				{ stepNumber: 1, title: 'Prepare filling', description: 'Mix salt.' },
				{ stepNumber: 2, title: 'Shape', description: 'Shape the filling.' },
				{ stepNumber: 3, title: 'Cook', description: 'Cook the gyoza.' },
			],
		},
		allergenFlags: ['milk'],
	})
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'I added too much salt.' },
	})
	fireEvent.change(
		screen.getByLabelText('Ingredients on hand (optional, comma-separated)'),
		{ target: { value: 'water' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(await screen.findByText(/if salt is still loose/i)).toBeInTheDocument()
	expect(screen.getByText(/do not taste it raw/i)).toBeInTheDocument()
	expect(mockRecover).not.toHaveBeenCalled()
	expect(
		screen.queryByRole('button', { name: 'Apply recovery' }),
	).not.toBeInTheDocument()
})

it.each([
	[
		'en',
		'Something went wrong?',
		'What happened?',
		'Find a recovery plan',
		'I stirred milk into the pot.',
		'do not taste or serve it',
		'Apply recovery',
	],
	[
		'vi',
		'Gặp sự cố khi nấu?',
		'Bạn gặp chuyện gì?',
		'Tìm cách khắc phục',
		'Mình đã cho sữa vào nồi.',
		'không nếm hoặc dọn món',
		'Áp dụng cách khắc phục',
	],
])(
	'does not tell a restricted cook to continue when recovery abstains (%s)',
	async (locale, open, label, ask, report, warning, apply) => {
		mockLocale = locale
		mountPlayer({ allergenFlags: ['milk'] })
		fireEvent.click(screen.getByRole('button', { name: open }))
		fireEvent.change(screen.getByLabelText(label), {
			target: { value: report },
		})
		fireEvent.click(screen.getByRole('button', { name: ask }))
		await waitFor(() =>
			expect(screen.getByText(warning, { exact: false })).toBeVisible(),
		)
		expect(
			screen.queryByText(
				/Keep the current instructions|Giữ hướng dẫn hiện tại/,
			),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: apply }),
		).not.toBeInTheDocument()
		expect(mockRecover).not.toHaveBeenCalled()
	},
)

it.each([
	[
		'en',
		'carrots',
		'Simmer the carrot soup.',
		'It is too thick',
		'Turn off the heat',
		'Something went wrong?',
		'What happened?',
		'Find a recovery plan',
		'Apply recovery',
	],
	[
		'vi',
		'cà rốt',
		'Đun nhỏ lửa súp cà rốt.',
		'Súp đặc quá',
		'Tắt bếp',
		'Gặp sự cố khi nấu?',
		'Bạn gặp chuyện gì?',
		'Tìm cách khắc phục',
		'Áp dụng cách khắc phục',
	],
	[
		'en',
		'milk',
		'Simmer the soup.',
		'It is too thick',
		'A recipe ingredient matches',
		'Something went wrong?',
		'What happened?',
		'Find a recovery plan',
		'Apply recovery',
	],
])(
	'restricts %s %s to a non-applicable notice',
	async (locale, name, description, report, hint, open, label, ask, apply) => {
		mockLocale = locale
		mountPlayer({
			withoutSwap: true,
			recipe: {
				id: 'recipe-1',
				title: 'Soup',
				fullIngredientList: [{ name }],
				steps: [
					{ stepNumber: 1, title: 'Cook', description },
					{ stepNumber: 2, title: 'Rest', description: 'Rest.' },
				],
			},
			allergenFlags: ['milk'],
		})
		fireEvent.click(screen.getByRole('button', { name: open }))
		fireEvent.change(screen.getByLabelText(label), {
			target: { value: report },
		})
		fireEvent.click(screen.getByRole('button', { name: ask }))
		await waitFor(() =>
			expect(screen.getByText(hint, { exact: false })).toBeVisible(),
		)
		expect(
			screen.queryByRole('button', { name: apply }),
		).not.toBeInTheDocument()
		expect(mockRecover).not.toHaveBeenCalled()
	},
)

it.each([
	[
		'en',
		'Something went wrong?',
		'What happened?',
		'Find a recovery plan',
		'Step 1 mentions sesame',
		'Apply recovery',
		'Pause and check ingredient labels',
	],
	[
		'vi',
		'Gặp sự cố khi nấu?',
		'Bạn gặp chuyện gì?',
		'Tìm cách khắc phục',
		'Bước 1 nhắc đến mè',
		'Áp dụng cách khắc phục',
		'Dừng lại và đối chiếu nhãn',
	],
])(
	'renders a single %s precaution when only the instruction mentions sesame',
	async (locale, open, label, ask, warning, apply, generic) => {
		mockLocale = locale
		mountPlayer({
			withoutSwap: true,
			allergenFlags: ['sesame'],
			recipe: {
				id: 'recipe-1',
				title: 'Filling',
				fullIngredientList: [{ name: 'cabbage' }, { name: 'salt' }],
				steps: [
					{
						stepNumber: 1,
						title: 'Mix',
						description:
							'Chop cabbage and salt. Mix with pork, garlic, ginger, soy, sesame oil.',
					},
					{ stepNumber: 2, title: 'Wrap', description: 'Wrap the filling.' },
				],
			},
		})
		fireEvent.click(screen.getByRole('button', { name: open }))
		fireEvent.change(screen.getByLabelText(label), {
			target: { value: 'I added too much salt.' },
		})
		fireEvent.click(screen.getByRole('button', { name: ask }))
		await waitFor(() =>
			expect(screen.getByText(warning, { exact: false })).toBeVisible(),
		)
		expect(
			screen.queryByText(generic, { exact: false }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: apply }),
		).not.toBeInTheDocument()
		expect(mockRecover).not.toHaveBeenCalled()
	},
)

it('hands pre-wrap over-salt filling to the intent route before applying it', async () => {
	mockRecover.mockResolvedValue({
		...proposal,
		proposal: {
			...proposal.proposal,
			immediate: 'Use the confirmed unseasoned filling before wrapping.',
			steps: [
				{
					step_index: 1,
					instruction:
						'Use the adjusted filling and test-fold one wrapper first. Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
				},
			],
		},
	})
	mountPlayer({
		recipe: {
			id: 'recipe-1',
			title: 'Tofu Gyoza',
			fullIngredientList: [
				{ name: 'tofu' },
				{ name: 'cabbage' },
				{ name: 'salt' },
			],
			steps: [
				{
					stepNumber: 1,
					title: 'Prepare filling',
					description:
						'Mix salt into the tofu and cabbage filling before wrapping.',
				},
				{ stepNumber: 2, title: 'Wrap', description: 'Wrap the gyoza.' },
			],
		},
	})
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: {
			value: 'I added too much salt to the tofu filling before wrapping.',
		},
	})
	fireEvent.change(
		screen.getByLabelText('Ingredients on hand (optional, comma-separated)'),
		{ target: { value: 'unsalted tofu, unsalted cabbage' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(
		await screen.findByText(
			'Use the confirmed unseasoned filling before wrapping.',
		),
	).toBeInTheDocument()
	expect(mockRecover).toHaveBeenCalledWith(
		expect.objectContaining({
			intent_only: true,
			mistake: 'I added too much salt to the tofu filling before wrapping.',
			confirmed_available: ['unsalted tofu', 'unsalted cabbage'],
		}),
	)
	await act(async () => {
		fireEvent.click(screen.getByRole('button', { name: 'Apply recovery' }))
	})
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({ session: { ...session, currentStep: 2 } })
	})
	await waitFor(() =>
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			'Use the adjusted filling and test-fold one wrapper first. Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
		),
	)
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Use the adjusted filling and test-fold one wrapper first. Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
	)
})

it('requests a compiled action through the normal player and can undo a dough rest', async () => {
	mockRecover.mockResolvedValue({
		status: 'operation',
		operation: {
			step: 0,
			prepare: 'pause',
			technique: 'rest',
			until: 'relaxed',
			before: 1,
		},
	})
	mountPlayer({
		withoutSwap: true,
		recipe: {
			id: 'recipe-1',
			title: 'Flatbread',
			fullIngredientList: [{ name: 'flour' }],
			steps: [
				{ stepNumber: 1, title: 'Shape', description: 'Stretch the dough.' },
				{ stepNumber: 2, title: 'Bake', description: 'Bake the dough.' },
			],
		},
	})
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'The dough keeps shrinking back.' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	const apply = await screen.findByRole('button', { name: 'Apply recovery' })
	expect(mockRecover).toHaveBeenCalledWith(
		expect.objectContaining({ intent_only: true, action_mode: true }),
	)
	expect(useCookingStore.getState().recoveryOverlay).toBeFalsy()
	fireEvent.click(apply)
	expect(
		await screen.findByText(/Cover the dough and let it rest briefly/),
	).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'Undo recovery' }))
	await waitFor(() =>
		expect(useCookingStore.getState().recoveryOverlay).toBeFalsy(),
	)
	expect(mockRecover).toHaveBeenCalledTimes(1)
})

it('uses the deterministic Vietnamese variant after an English provider proposal', async () => {
	mockRecover.mockResolvedValue({
		...proposal,
		proposal: {
			...proposal.proposal,
			immediate:
				'Only combine the confirmed unseasoned Cabbage gradually; do not guess an amount or taste it raw.',
			steps: [
				{
					step_index: 1,
					instruction:
						"Use the adjusted filling. Make one test fold first to confirm the wrapper seals; keep the recipe's stated filling amount and reduce only if needed for a seal. Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.",
				},
			],
		},
	})
	const view = mountPlayer({
		recipe: {
			id: 'recipe-1',
			title: 'Tofu Gyoza',
			fullIngredientList: [
				{ name: 'tofu' },
				{ name: 'cabbage' },
				{ name: 'salt' },
			],
			steps: [
				{
					stepNumber: 1,
					title: 'Prepare filling',
					description:
						'Mix salt into the tofu and cabbage filling before wrapping.',
				},
				{
					stepNumber: 2,
					title: 'Wrap',
					description:
						'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
				},
			],
		},
	})
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: {
			value:
				'I salted the filling twice and it is way too salty before wrapping.',
		},
	})
	fireEvent.change(
		screen.getByLabelText('Ingredients on hand (optional, comma-separated)'),
		{ target: { value: 'unsalted cabbage' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(
		await screen.findByText(
			'Only combine the confirmed unseasoned Cabbage gradually. Do not taste it raw.',
		),
	).toBeInTheDocument()
	mockLocale = 'vi'
	act(() => {
		// Locale changes rerender the same active panel; no provider replay occurs.
		view.rerender(<CookingPlayer />)
	})
	const viImmediate = await screen.findByText(
		/Chỉ trộn dần phần .*không nêm đã được xác nhận/u,
	)
	expect(viImmediate).toBeInTheDocument()
	expect(mockRecover).toHaveBeenCalledTimes(1)
	await act(async () => {
		fireEvent.click(
			screen.getByRole('button', { name: 'Áp dụng cách khắc phục' }),
		)
	})
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({ session: { ...session, currentStep: 2 } })
	})
	await waitFor(() =>
		expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
			/ Dùng phần nhân đã điều chỉnh|Gấp thử một cái trước/u,
		),
	)
})

it.each(['account', 'session', 'step'] as const)(
	'discards a late reply after a %s change',
	async change => {
		let resolve!: (value: unknown) => void
		mockRecover.mockImplementationOnce(
			() =>
				new Promise(done => {
					resolve = done
				}),
		)
		mountPlayer()
		fireEvent.click(
			screen.getByRole('button', { name: 'Something went wrong?' }),
		)
		fireEvent.change(screen.getByLabelText('What happened?'), {
			target: { value: 'Too thick' },
		})
		fireEvent.click(
			screen.getByRole('button', { name: 'Find a recovery plan' }),
		)
		await waitFor(() => expect(mockRecover).toHaveBeenCalled())
		act(() => {
			const session = useCookingStore.getState().session!
			if (change === 'account')
				useAuthStore.setState({
					user: { userId: 'owner-2', allergenFlags: [] } as never,
				})
			else
				useCookingStore.setState({
					session: {
						...session,
						...(change === 'session'
							? { sessionId: 'session-2' }
							: { currentStep: 2 }),
					},
				})
		})
		await act(async () => {
			resolve(proposal)
		})
		expect(
			screen.queryByText('Add water to loosen the sauce.'),
		).not.toBeInTheDocument()
		expect(useCookingStore.getState().session?.currentStep).toBe(
			change === 'step' ? 2 : 1,
		)
	},
)

it('shows localized abstention and rejects a proposal that overlaps a saved swap', async () => {
	mockLocale = 'vi'
	mockRecover
		.mockResolvedValueOnce({ status: 'abstain', reason: 'unsafe' })
		.mockResolvedValueOnce({
			status: 'proposed',
			proposal: {
				immediate: 'Dừng lại.',
				summary: 'Change serving',
				steps: [{ step_index: 2, instruction: 'Serve differently.' }],
			},
		})
	mountPlayer()
	fireEvent.click(screen.getByRole('button', { name: 'Gặp sự cố khi nấu?' }))
	fireEvent.change(screen.getByLabelText('Bạn gặp chuyện gì?'), {
		target: { value: 'Sốt quá đặc' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Tìm cách khắc phục' }))
	expect(
		await screen.findByText(/Chưa tìm được cách điều chỉnh phù hợp/),
	).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'Tìm cách khắc phục' }))
	expect(
		await screen.findByText(/Không lấy được phương án phù hợp/),
	).toBeInTheDocument()
	expect(
		screen.queryByRole('button', { name: 'Áp dụng cách khắc phục' }),
	).not.toBeInTheDocument()
})

it('sends source instructions with exact ingredient identities even in the Vietnamese UI', async () => {
	mockLocale = 'vi'
	mockRecover.mockResolvedValue({
		status: 'abstain',
		reason: 'insufficient_context',
	})
	mountPlayer()
	const source =
		'Strain broth. Add fish sauce, rock sugar, and salt. The broth should be slightly saltier than you want - noodles will dilute it.'
	act(() => {
		const recipe = useCookingStore.getState().recipe!
		useCookingStore.setState({
			recipe: {
				...recipe,
				fullIngredientList: [
					{ name: 'fish sauce' },
					{ name: 'rock sugar' },
					{ name: 'salt' },
				],
				steps: recipe.steps.map((step, index) =>
					index === 0 ? { ...step, description: source } : step,
				),
			} as never,
		})
	})
	fireEvent.click(screen.getByRole('button', { name: 'Gặp sự cố khi nấu?' }))
	fireEvent.change(screen.getByLabelText('Bạn gặp chuyện gì?'), {
		target: { value: 'Quá mặn' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Tìm cách khắc phục' }))
	await waitFor(() =>
		expect(mockRecover).toHaveBeenCalledWith(
			expect.objectContaining({
				steps: expect.arrayContaining([{ step_index: 0, instruction: source }]),
				ingredients: ['fish sauce', 'rock sugar', 'salt'],
				mistake: 'Quá mặn',
			}),
		),
	)
})

it('does not silently truncate an overlong mistake or submit it', () => {
	mountPlayer()
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	const mistake = 'x'.repeat(1201)
	const input = screen.getByLabelText('What happened?')
	fireEvent.change(input, { target: { value: mistake } })
	expect(input).toHaveValue(mistake)
	expect(screen.getByRole('alert')).toHaveTextContent(
		'at most 1,200 characters',
	)
	expect(
		screen.getByRole('button', { name: 'Find a recovery plan' }),
	).toBeDisabled()
	expect(mockRecover).not.toHaveBeenCalled()
})

it('snapshots the current timer and known progress without invalidating a pending cue or undo', async () => {
	let resolve!: (value: unknown) => void
	mockRecover.mockImplementationOnce(
		() =>
			new Promise(done => {
				resolve = done
			}),
	)
	mountPlayer()
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({
			session: { ...session, currentStep: 2, completedSteps: [] },
			localTimers: new Map([
				[2, { initialDuration: 60, startedAt: 1000, remaining: 45 }],
			]),
		})
	})
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'Too salty' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	await waitFor(() => expect(mockRecover).toHaveBeenCalled())
	expect(mockRecover).toHaveBeenCalledWith(
		expect.objectContaining({
			current_step_index: 1,
			timer_remaining_seconds: 45,
			applied_swaps: ['cream -> oat cream'],
		}),
	)
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({
			session: { ...session, completedSteps: [1] },
			localTimers: new Map([
				[2, { initialDuration: 60, startedAt: 1000, remaining: 44 }],
			]),
		})
	})
	await act(async () =>
		resolve({ ...proposal, proposal: { ...proposal.proposal, steps: [] } }),
	)
	expect(await screen.findByText('Pause adding seasoning.')).toBeInTheDocument()
	await act(async () => {
		fireEvent.click(screen.getByRole('button', { name: 'Apply recovery' }))
	})
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Pause adding seasoning.',
	)
	act(() => {
		useCookingStore.setState({
			localTimers: new Map([
				[2, { initialDuration: 60, startedAt: 1000, remaining: 43 }],
			]),
		})
	})
	fireEvent.click(screen.getByRole('button', { name: 'Undo recovery' }))
	expect(screen.queryByText('Pause adding seasoning.')).not.toBeInTheDocument()
	expect(useCookingStore.getState().session?.currentStep).toBe(2)
	expect(useCookingStore.getState().session?.completedSteps).toEqual([1])
	expect(useCookingStore.getState().localTimers.get(2)?.remaining).toBe(43)
	expect(
		useCookingStore.getState().cookChoiceNotes[0].substituteIngredient,
	).toBe('oat cream')
})

it('invalidates a pending recovery on locale change', async () => {
	let resolve!: (value: unknown) => void
	mockRecover.mockImplementationOnce(
		() =>
			new Promise(done => {
				resolve = done
			}),
	)
	const view = mountPlayer()
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'Too salty' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	await waitFor(() => expect(mockRecover).toHaveBeenCalled())
	mockLocale = 'vi'
	view.rerender(<CookingPlayer />)
	act(() => resolve(proposal))
	await waitFor(() =>
		expect(
			screen.queryByText('Pause adding seasoning.'),
		).not.toBeInTheDocument(),
	)
	view.unmount()
})

it('applies and undoes a cue-only response on the final step in Vietnamese', async () => {
	mockLocale = 'vi'
	mockRecover.mockResolvedValue({
		status: 'proposed',
		proposal: {
			immediate: 'Tạm dừng nêm thêm.',
			summary: 'Kiểm tra trước khi dùng.',
			steps: [],
		},
	})
	mountPlayer()
	act(() => {
		const session = useCookingStore.getState().session!
		useCookingStore.setState({
			session: { ...session, currentStep: 3, completedSteps: [1, 2] },
		})
	})
	fireEvent.click(screen.getByRole('button', { name: 'Gặp sự cố khi nấu?' }))
	fireEvent.change(screen.getByLabelText('Bạn gặp chuyện gì?'), {
		target: { value: 'Quá mặn' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Tìm cách khắc phục' }))
	expect(await screen.findByText('Tạm dừng nêm thêm.')).toBeInTheDocument()
	expect(mockRecover).toHaveBeenCalledWith(
		expect.objectContaining({
			current_step_index: 2,
			completed_step_indices: [0, 1],
			timer_remaining_seconds: null,
		}),
	)
	await act(async () => {
		fireEvent.click(
			screen.getByRole('button', { name: 'Áp dụng cách khắc phục' }),
		)
	})
	expect(screen.getByTestId('step-renderer-instruction')).toHaveTextContent(
		'Tạm dừng nêm thêm.',
	)
	fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác điều chỉnh' }))
	expect(screen.queryByText('Tạm dừng nêm thêm.')).not.toBeInTheDocument()
	expect(useCookingStore.getState().session?.currentStep).toBe(3)
})

it('distinguishes an unavailable service from a policy abstention', async () => {
	mockRecover
		.mockRejectedValueOnce(new Error('unavailable'))
		.mockResolvedValueOnce({ status: 'abstain', reason: 'unsafe' })
	mountPlayer()
	fireEvent.click(screen.getByRole('button', { name: 'Something went wrong?' }))
	fireEvent.change(screen.getByLabelText('What happened?'), {
		target: { value: 'Too salty' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(
		await screen.findByText(/Recovery is unavailable right now/),
	).toBeInTheDocument()
	fireEvent.click(screen.getByRole('button', { name: 'Find a recovery plan' }))
	expect(
		await screen.findByText(/No suitable adjustment was found/),
	).toBeInTheDocument()
})
jest.mock('../useRecoveryProfile', () => ({
	useRecoveryProfile: () => ({
		profile: { owner: 'u', dietary: [], allergies: [] },
		isVerified: () => true,
		verifyFresh: async () => true,
	}),
}))
