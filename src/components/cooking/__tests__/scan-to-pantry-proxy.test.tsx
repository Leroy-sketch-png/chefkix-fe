import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { Toaster } from 'sonner'
import { CookingPlayer } from '../CookingPlayer'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'
import { submitSubstitutionFeedback } from '@/services/cookingSession'
import { CookingSubstitutionButton } from '../CookingSubstitutionButton'
import { PantryCheck } from '../PantryCheck'
import * as pantryMatch from '@/services/pantryMatch'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { detectIngredients } from '@/services/ingredient-detection'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { getCookingPreferences } from '@/services/settings'
import { aiApi } from '@/lib/axios'
import { stubPolicyEndpoint } from '@/components/recipe/test-fixtures/policy-endpoint'
import { useAuthStore } from '@/store/authStore'
import { useScanIngredientDraftStore as scans } from '@/store/scanIngredientDraftStore'
import { DEFAULT_COOKING_PREFERENCES } from '@/lib/types/settings'
import {
	authenticateAiProxyCaller,
	readConfirmedPantryRestrictions,
} from '@/lib/ai-proxy-auth'
import {
	createAiRateLimitSubject,
	isAiRateLimitSubjectSecretConfigured,
} from '@/lib/ai-rate-limit-subject'

const { TextDecoder, TextEncoder } = require('util') as typeof import('util')
const { ReadableStream, TransformStream, WritableStream } =
	require('stream/web') as typeof import('stream/web')
Object.assign(globalThis, {
	TextDecoder,
	TextEncoder,
	ReadableStream,
	TransformStream,
	WritableStream,
})
const {
	Headers: EdgeHeaders,
	Request: EdgeRequest,
	Response: EdgeResponse,
	fetch: edgeFetch,
} = require('next/dist/compiled/@edge-runtime/primitives/fetch') as typeof import('next/dist/compiled/@edge-runtime/primitives/fetch')
Object.assign(globalThis, {
	Headers: EdgeHeaders,
	Request: EdgeRequest,
	Response: EdgeResponse,
	fetch: edgeFetch,
})
const { NextRequest } = require('next/server') as typeof import('next/server')
const { POST: aiProxyPost } =
	require('@/app/api/v1/[...aiPath]/route') as typeof import('@/app/api/v1/[...aiPath]/route')

jest.mock('next-intl', () => {
	const translate = (key: string, values?: Record<string, string>) => {
		if (
			/^substitution(Recorded|SelectedLocally|SkippedLocally|RejectedLocally|FeedbackFailed)$/.test(
				key,
			) ||
			key === 'cookManualAvailable' ||
			key === 'cookManualSource' ||
			key === 'cookTypedTargetNotAlternative' ||
			key === 'cookSwapAmount'
		) {
			const messages =
				process.env.TEST_LOCALE === 'vi'
					? require('../../../../messages/vi.json').cooking
					: require('../../../../messages/en.json').cooking
			return messages[key].replace(
				'{ingredient}',
				values?.ingredient ?? '{ingredient}',
			)
		}
		if (key === 'scanUseDetection') {
			return `Use ${values?.ingredient ?? ''} in recipe search`
		}
		return values ? key.replace('{ingredient}', values.ingredient ?? '') : key
	}
	return {
		useLocale: () => process.env.TEST_STEP_LOCALE ?? 'en',
		useTranslations: () => translate,
	}
})
jest.mock('@/services/cookingSession', () => ({
	...jest.requireActual('@/services/cookingSession'),
	submitSubstitutionFeedback: jest.fn(),
}))
jest.mock('next/navigation', () => ({
	usePathname: () => '/recipes/fixture',
	useRouter: () => ({ refresh: jest.fn() }),
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({}),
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
jest.mock('@/services/settings', () => ({
	getCookingPreferences: jest.fn(),
}))
jest.mock('@/services/pantryMatch', () => ({ checkPantry: jest.fn() }))
jest.mock('@/features/graph-explorer/services/productGraphService', () => ({
	resolveProductGraphPairIdentities: jest.fn().mockResolvedValue([]),
	getProductFoodPairEvidence: jest.fn().mockResolvedValue({
		status: 'unresolved',
		originalFoodId: null,
		candidateFoodId: null,
		sharedCompounds: [],
	}),
}))
jest.mock('@/lib/ai-proxy-auth', () => ({
	authenticateAiProxyCaller: jest.fn(),
	readConfirmedPantryRestrictions: jest.fn(),
}))
jest.mock('@/lib/ai-rate-limit-subject', () => ({
	AI_RATE_LIMIT_SUBJECT_HEADER: 'X-ChefKix-Rate-Limit-Subject',
	createAiRateLimitSubject: jest.fn(() => 'synthetic-subject'),
	isAiRateLimitSubjectSecretConfigured: jest.fn(() => true),
}))

const owner = 'scan-proxy-cook'
const manualCopy = {
	en: jest.requireActual('../../../../messages/en.json').cooking,
	vi: jest.requireActual('../../../../messages/vi.json').cooking,
}
const futureToken = `e30.${Buffer.from(
	JSON.stringify({
		exp: Math.floor(Date.now() / 1000) + 3600,
		sub: owner,
	}),
).toString('base64url')}.synthetic-signature`
const step = 'Squeeze lime into the dressing.'
const originalEnvironment = { ...process.env }
const originalAdapter = aiApi.defaults.adapter
let lastProxyStatus: number | null = null
let lastProxyBody: unknown = null
let adapterStarted = false
let adapterFailure: string | null = null
const deferred = <T,>() => {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(resolvePromise => {
		resolve = resolvePromise
	})
	return { promise, resolve }
}

async function confirmScannedLemon() {
	URL.createObjectURL = jest.fn(() => 'blob:scan-proxy-fixture')
	URL.revokeObjectURL = jest.fn()
	jest.mocked(detectIngredients).mockResolvedValue({
		source: 'backend',
		model: 'offline-fixture',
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
	fireEvent.click(await screen.findByRole('checkbox', { name: /use lemon/i }))
	await waitFor(() =>
		expect(scans.getState().confirmedScanIngredients).toEqual(['Lemon']),
	)
	scan.unmount()
}

async function addManualLemon() {
	const scan = render(<ScanIngredientWorkspace />)
	fireEvent.change(screen.getByLabelText('scanManualIngredientLabel'), {
		target: { value: 'Lemon' },
	})
	fireEvent.click(screen.getByRole('button', { name: 'scanAddIngredient' }))
	await waitFor(() =>
		expect(scans.getState().manualIngredients).toEqual(['Lemon']),
	)
	scan.unmount()
}

function openLimeDrawer(withScannedLemon = true) {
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
		screen.getByRole('button', { name: 'findSubstituteForIngredient' }),
	)
	fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
	if (withScannedLemon) fireEvent.click(screen.getByLabelText('Lemon'))
	fireEvent.change(screen.getByPlaceholderText('cookBowlPlaceholder'), {
		target: { value: 'The dressing is not mixed yet.' },
	})
	const submit = screen.getByRole('button', { name: 'cookFindUsingInputs' })
	if (withScannedLemon) expect(submit).toBeEnabled()
	else expect(submit).toBeDisabled()
	return submit
}

function connectActualServiceToActualProxy() {
	const upstream = jest.spyOn(global, 'fetch')
	aiApi.defaults.adapter = async config => {
		adapterStarted = true
		try {
			const request = new NextRequest(`http://localhost${config.url}`, {
				method: config.method?.toUpperCase(),
				headers: Object.fromEntries(
					Object.entries(
						config.headers?.toJSON?.() ?? config.headers ?? {},
					).map(([key, value]) => [key, String(value)]),
				),
				body: typeof config.data === 'string' ? config.data : undefined,
			})
			const response = await aiProxyPost(request, {
				params: Promise.resolve({ aiPath: ['suggest_substitutions'] }),
			})
			const data = await response.json()
			lastProxyStatus = response.status
			lastProxyBody = data
			return {
				data,
				status: response.status,
				statusText: response.statusText,
				headers: Object.fromEntries(response.headers.entries()),
				config,
			}
		} catch (error) {
			adapterFailure = String(error)
			throw error
		}
	}
	return upstream
}

function resetAuth() {
	useAuthStore.setState({
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		accessToken: futureToken,
		user: { userId: owner, allergenFlags: [] } as ReturnType<
			typeof useAuthStore.getState
		>['user'],
	})
	scans.getState().setOwnerId(owner)
}

it('applies the confirmed Vietnamese lemon juice to the actual salad dressing step', async () => {
	const initial = useCookingStore.getState()
	const ui = useUiStore.getState()
	process.env.TEST_LOCALE = 'vi'
	process.env.TEST_STEP_LOCALE = 'vi'
	const description = 'Whisk the lime juice, sesame oil, honey and salt in a small cup until blended.'
	useCookingStore.setState({
		sessionOwnerId: owner,
		session: { sessionId: 'salad-session', recipeId: 'salad', status: 'in_progress', currentStep: 2, totalSteps: 3, completedSteps: [1], activeTimers: [] } as never,
		recipe: {
			id: 'salad', title: 'Cucumber Lime Ribbon Salad',
			fullIngredientList: [{ name: 'fresh lime juice', quantity: '1', unit: 'tablespoon' }],
			steps: [
				{ stepNumber: 1, title: 'Prepare cucumber', description: 'Wash the cucumber.', ingredients: [] },
				{ stepNumber: 2, title: 'Mix dressing', description, ingredients: [] },
				{ stepNumber: 3, title: 'Serve', description: 'Pour the dressing over the cucumber ribbons and serve.', ingredients: [] },
			],
		} as never,
		isLoading: false, error: null, isPreviewMode: false, interactionMode: 'ACTIVE',
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	const upstream = connectActualServiceToActualProxy()
	upstream.mockResolvedValueOnce(Response.json({
		success: true, statusCode: 200,
		data: {
			originalIngredient: 'fresh lime juice', reason: 'unavailable', currentStepGrounded: true,
			suggestionProvenance: 'screened_pantry_v1',
			substitutions: [{ name: 'lemon juice', source: 'screened_pantry', screenedPantry: true, ratio: null, notes: '', confidenceScore: null }],
		},
	}))
	const player = render(<CookingPlayer />)
	try {
		fireEvent.click(screen.getByRole('button', { name: 'allIngredients' }))
		fireEvent.click(screen.getByRole('button', { name: 'findSubstituteForIngredient' }))
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.change(screen.getByLabelText('cookAvailableLabel'), { target: { value: 'nước cốt chanh vàng' } })
		fireEvent.click(screen.getByRole('button', { name: 'cookBowlEmptyShortcut' }))
		fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
		const use = await screen.findByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })
		expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toMatchObject({
			ingredient: 'fresh lime juice', confirmed_available: ['lemon juice'], current_step: description,
		})
		expect(screen.getByText('Lượng dùng')).toBeVisible()
		expect(screen.getByTestId('cook-result-amount')).toHaveTextContent(/^1 muỗng canh$/)
		expect(screen.getByText(/Khuấy đều nước cốt chanh vàng, dầu mè, mật ong và muối/)).toBeVisible()
		fireEvent.click(use)
		await waitFor(() => expect(useCookingStore.getState().cookChoiceNotes).toEqual(
			expect.arrayContaining([expect.objectContaining({ stepNumber: 2, originalIngredient: 'fresh lime juice', substituteIngredient: 'lemon juice' })]),
		))
		expect(await screen.findByTestId('accepted-swap-action-text')).toHaveTextContent('Khuấy đều nước cốt chanh vàng, dầu mè, mật ong và muối')
		expect(screen.getByTestId('cook-choice-step-instruction')).toHaveTextContent('Khuấy đều nước cốt chanh vàng, dầu mè, mật ong và muối')
		expect(screen.getByTestId('accepted-swap-amount')).toHaveTextContent('1 muỗng canh')
	} finally {
		player.unmount()
		process.env.TEST_STEP_LOCALE = 'en'
		process.env.TEST_LOCALE = 'en'
		useCookingStore.setState(initial)
		useUiStore.setState(ui)
	}
})

beforeEach(() => {
	stubPolicyEndpoint(['lemon', 'lemon juice', 'tofu', 'firm tofu'])
	jest.clearAllMocks()
	process.env.TEST_LOCALE = 'en'
	lastProxyStatus = null
	lastProxyBody = null
	adapterStarted = false
	adapterFailure = null
	resetAuth()
	process.env.AI_SERVICE_API_KEY = 'synthetic-server-key'
	process.env.AI_SERVICE_URL = 'http://ai.test'
	process.env.BACKEND_URL = 'http://backend.test'
	process.env.AI_RATE_LIMIT_SUBJECT_SECRET = 'synthetic-rate-secret'
	process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET = 'synthetic-pseudonym-secret'
	delete process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED
	delete process.env.IRON_CHEF_RESEARCH_API_KEY
	jest.mocked(authenticateAiProxyCaller).mockResolvedValue({
		authenticated: true,
		userId: owner,
		allergenFlags: [],
	})
	jest.mocked(readConfirmedPantryRestrictions).mockResolvedValue({
		allergenFlags: [],
		dietaryRestrictions: [],
	})
	jest.mocked(createAiRateLimitSubject).mockReturnValue('synthetic-subject')
	jest.mocked(isAiRateLimitSubjectSecretConfigured).mockReturnValue(true)
	jest.mocked(getCookingPreferences).mockResolvedValue({
		success: true,
		statusCode: 200,
		data: DEFAULT_COOKING_PREFERENCES,
	})
})

afterEach(() => {
	act(() => scans.getState().clear())
	scans.getState().setOwnerId(null)
	aiApi.defaults.adapter = originalAdapter
	process.env = { ...originalEnvironment }
	jest.restoreAllMocks()
})

it.each([
	['en', 'accept', 'Selected for this step. Not saved to your account.'],
	['vi', 'accept', 'Đã chọn cho bước này. Chưa lưu vào tài khoản.'],
	['en', 'skip', 'Skipped for this step. Not saved to your account.'],
	['vi', 'skip', 'Đã bỏ qua cho bước này. Chưa lưu vào tài khoản.'],
	['en', 'ack', 'Your substitution choice was recorded.'],
	['vi', 'ack', 'Đã ghi lựa chọn thay thế.'],
	['en', '503', 'fixture refusal'],
	['vi', 'exception', 'Chưa thể ghi lựa chọn. Hãy thử lại.'],
] as const)('Cook Now feedback: %s %s', async (locale, mode, notice) => {
	process.env.TEST_LOCALE = locale
	const unsigned = mode === 'accept' || mode === 'skip'
	const failed = mode === '503' || mode === 'exception'
	const initial = useCookingStore.getState()
	const ui = useUiStore.getState()
	const auth = useAuthStore.getState()
	await confirmScannedLemon()
	const upstream = connectActualServiceToActualProxy()
	const receipt = unsigned
		? {}
		: {
				suggestionId: 'fixture-85',
				candidateReceipt: 'synthetic-receipt',
			}
	upstream.mockResolvedValueOnce(
		Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{
						name: 'Lemon',
						ratio: null,
						notes: '',
						confidenceScore: 0.5,
						...receipt,
					},
				],
			},
		}),
	)
	const submit = jest.mocked(submitSubstitutionFeedback).mockReset()
	if (mode === 'exception') submit.mockRejectedValueOnce(new Error('offline'))
	else if (mode === 'ack')
		submit.mockResolvedValueOnce({
			success: true,
			statusCode: 200,
			data: 'fixture-event',
		})
	else if (mode === '503')
		submit.mockResolvedValueOnce({
			success: false,
			statusCode: 503,
			message: 'fixture refusal',
		})
	useCookingStore.setState({
		sessionOwnerId: owner,
		session: {
			sessionId: 'fixture-cook',
			recipeId: 'fixture-recipe',
			status: 'in_progress',
			currentStep: 1,
			totalSteps: 1,
			completedSteps: [],
			activeTimers: [],
		} as never,
		recipe: {
			id: 'fixture-recipe',
			title: 'Dressing',
			fullIngredientList: [{ name: 'Lime', quantity: '', unit: '' }],
			steps: [
				{
					stepNumber: 1,
					title: 'Dress',
					description: step,
					ingredients: [{ name: 'Lime' }],
				},
			],
		} as never,
		isLoading: false,
		error: null,
		isPreviewMode: false,
		interactionMode: 'ACTIVE',
		completeStep: jest.fn().mockResolvedValue(true),
	})
	useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
	const player = render(
		<>
			<CookingPlayer />
			<Toaster position='bottom-center' />
		</>,
	)
	try {
		const click = (name: string) =>
			fireEvent.click(screen.getByRole('button', { name }))
		click('allIngredients')
		click('findSubstituteForIngredient')
		fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
		fireEvent.click(screen.getByRole('checkbox', { name: /Lemon/ }))
		fireEvent.change(screen.getByPlaceholderText('cookBowlPlaceholder'), {
			target: { value: 'The dressing is not mixed yet.' },
		})
		click('cookFindUsingInputs')
		const use = await screen.findByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })
		expect(lastProxyStatus).toBe(200)

		fireEvent.click(
			mode === 'skip'
				? screen.getByRole('button', { name: 'cookedWithoutSubstitute' })
				: use,
		)
		const message = await screen.findByText(notice)
		const notification = message.closest('[data-sonner-toast]')
		await waitFor(() =>
			expect(notification).toHaveAttribute('data-mounted', 'true'),
		)
		expect(notification).toHaveAttribute('data-visible', 'true')
		expect(notification).toHaveAttribute(
			'data-type',
			failed ? 'error' : unsigned ? 'info' : 'success',
		)
		expect(message).toBeVisible()
		expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(1)
		expect(submit).toHaveBeenCalledTimes(unsigned ? 0 : 1)
		if (!unsigned)
			expect(submit).toHaveBeenCalledWith(
				'fixture-cook',
				expect.objectContaining({
					accepted: true,
					candidateReceipt: 'synthetic-receipt',
					originalIngredient: 'Lime',
					substituteIngredient: 'Lemon',
				}),
			)
		if (failed)
			expect(
				screen.getByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ }),
			).toBeEnabled()
		else
			await waitFor(() =>
				expect(
					screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ }),
				).toBeNull(),
			)
		if (mode === 'accept' || mode === 'ack') {
			expect(
				await screen.findByTestId('cook-choice-step-instruction'),
			).toHaveTextContent('cookChoiceSelectedAlternativeInstruction')
		} else
			expect(screen.queryByTestId('cook-choice-step-instruction')).toBeNull()
		expect(
			screen
				.getAllByTestId('step-renderer-instruction')
				.some(node => node.textContent?.endsWith(step)),
		).toBe(true)
		if (mode === 'accept' || mode === 'ack') {
			expect(useCookingStore.getState().cookChoiceNotes).toEqual([
				expect.objectContaining({
					sessionId: 'fixture-cook',
					recipeId: 'fixture-recipe',
					stepNumber: 1,
					originalIngredient: 'Lime',
					substituteIngredient: 'Lemon',
					ownerId: 'scan-proxy-cook',
					persistedProviderChoice: true,
				}),
			])
		} else {
			expect(useCookingStore.getState().cookChoiceNotes).toEqual([])
		}
	} finally {
		player.unmount()
		useAuthStore.setState(auth)
		useCookingStore.setState(initial)
		useUiStore.setState(ui)
	}
})

it('sends confirmed Lemon for missing Lime through the real FE service and proxy', async () => {
	await confirmScannedLemon()
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (input, init) => {
		expect(String(input)).toBe('http://ai.test/api/v1/suggest_substitutions')
		const body = JSON.parse(String(init?.body))
		expect(body).toMatchObject({
			ingredient: 'Lime',
			reason: 'unavailable',
			current_step: step,
			ingredient_action_state: 'unfinished',
			confirmed_available: ['Lemon'],
		})
		expect(body.confirmed_available).not.toContain('Carrot')
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
				],
			},
		})
	})

	const submit = openLimeDrawer()
	fireEvent.click(submit)
	await waitFor(() => expect(adapterStarted).toBe(true))
	expect(adapterFailure).toBeNull()
	expect({ status: lastProxyStatus, body: lastProxyBody }).toMatchObject({
		status: 200,
	})
	expect(upstream).toHaveBeenCalledTimes(1)
	await screen.findByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })
})

it.each(['en', 'vi'] as const)(
	'offers manually added Lemon as an opt-in in %s and sends it through the real FE proxy',
	async locale => {
		process.env.TEST_LOCALE = locale
		await addManualLemon()
		const upstream = connectActualServiceToActualProxy()
		upstream.mockImplementationOnce(async (input, init) => {
			expect(String(input)).toBe('http://ai.test/api/v1/suggest_substitutions')
			const body = JSON.parse(String(init?.body))
			expect(body).toMatchObject({
				ingredient: 'Lime',
				reason: 'unavailable',
				current_step: step,
				ingredient_action_state: 'unfinished',
				confirmed_available: ['Lemon'],
			})
			return Response.json({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Lime',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
					],
				},
			})
		})

		const submit = openLimeDrawer(false)
		expect(
			screen.getByText(manualCopy[locale].cookManualSource),
		).toBeInTheDocument()
		const manualLemon = screen.getByRole('checkbox', { name: /Lemon/ })
		expect(manualLemon).not.toBeChecked()
		expect(upstream).not.toHaveBeenCalled()
		fireEvent.click(manualLemon)
		expect(submit).toBeEnabled()
		fireEvent.click(submit)
		await waitFor(() => expect(adapterStarted).toBe(true))
		expect(adapterFailure).toBeNull()
		expect({ status: lastProxyStatus, body: lastProxyBody }).toMatchObject({
			status: 200,
		})
		expect(upstream).toHaveBeenCalledTimes(1)
		await screen.findByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })
	},
)

it('keeps the saved-allergy gate for an explicitly selected manual item', async () => {
	await addManualLemon()
	jest.mocked(readConfirmedPantryRestrictions).mockResolvedValueOnce({
		allergenFlags: ['custom:lemon'],
		dietaryRestrictions: [],
	})
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		const body = JSON.parse(String(init?.body))
		expect(body.allergen_flags).toEqual(['custom:lemon'])
		expect(body.confirmed_available).toEqual(['Lemon'])
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				suggestionDisposition: 'withheld',
				suggestionWithheldReasons: ['bounded_ingredient_policy'],
				substitutions: [],
			},
		})
	})
	fireEvent.click(openLimeDrawer(false))
	fireEvent.click(screen.getByRole('checkbox', { name: /Lemon/ }))
	fireEvent.click(screen.getByRole('button', { name: 'cookFindUsingInputs' }))
	await waitFor(() => expect(lastProxyStatus).toBe(200))
	expect(upstream).toHaveBeenCalledTimes(1)
	expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
	expect(screen.getByRole('status')).toHaveTextContent('cookWithheldIngredient')
})

it('fails closed when saved restrictions are unknown for a manual pantry item', async () => {
	await addManualLemon()
	jest.mocked(readConfirmedPantryRestrictions).mockResolvedValueOnce(undefined)
	const upstream = connectActualServiceToActualProxy()
	const submit = openLimeDrawer(false)
	fireEvent.click(screen.getByRole('checkbox', { name: /Lemon/ }))
	fireEvent.click(submit)
	await waitFor(() => expect(lastProxyStatus).toBe(503))
	expect(upstream).not.toHaveBeenCalled()
	expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
	expect(screen.getByRole('alert')).toHaveTextContent(
		'Could not verify your saved cooking restrictions',
	)
})

it('excludes the missing target and delimiter-bearing manual names from selectable options', async () => {
	await addManualLemon()
	scans.getState().addManualIngredient(owner, 'Lime')
	scans.getState().addManualIngredient(owner, 'Salt, pepper')
	openLimeDrawer(false)
	expect(screen.getAllByRole('checkbox')).toHaveLength(1)
	expect(screen.getByRole('checkbox', { name: /Lemon/ })).toBeInTheDocument()
})

it('does not offer a duplicate manual checkbox when the cook already typed the same item', async () => {
	await addManualLemon()
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		expect(JSON.parse(String(init?.body))).toMatchObject({
			confirmed_available: ['lemon'],
		})
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
				],
			},
		})
	})
	const submit = openLimeDrawer(false)
	fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
		target: { value: 'lemon' },
	})
	expect(screen.queryByRole('checkbox', { name: /Lemon/ })).toBeNull()
	fireEvent.click(submit)
	await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
	expect(lastProxyStatus).toBe(200)
})

it.each([
	[
		'en',
		'Lime is the missing ingredient, so it isn’t counted as an alternative. You can keep editing the list.',
	],
	[
		'vi',
		'Lime là nguyên liệu đang thiếu nên không được tính là phương án thay thế. Bạn vẫn có thể sửa danh sách.',
	],
])(
	'keeps a typed missing target editable but excludes it (%s)',
	async (locale, expectedCopy) => {
		process.env.TEST_LOCALE = locale
		const upstream = connectActualServiceToActualProxy()
		const submit = openLimeDrawer(false)
		const availableInput = screen.getByLabelText('cookAvailableLabel')
		fireEvent.change(availableInput, { target: { value: ' Lime ' } })

		// The text remains editable, but an exact identity match for the missing
		// target cannot make the request eligible on its own.
		expect(availableInput).toHaveValue(' Lime ')
		expect(submit).toBeDisabled()
		expect(screen.getByRole('status')).toHaveTextContent(expectedCopy)
		expect(upstream).not.toHaveBeenCalled()
	},
)

it('removes only the typed missing target from the shared request pantry', async () => {
	await addManualLemon()
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		expect(JSON.parse(String(init?.body))).toMatchObject({
			confirmed_available: ['Lemon'],
		})
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
				],
			},
		})
	})
	const submit = openLimeDrawer(false)
	fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
		target: { value: 'lime' },
	})
	fireEvent.click(screen.getByRole('checkbox', { name: /Lemon/ }))
	expect(submit).toBeEnabled()
	fireEvent.click(submit)
	await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
	expect(lastProxyStatus).toBe(200)
})

it('keeps a distinct form such as Lime juice in the submitted pantry', async () => {
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		expect(JSON.parse(String(init?.body))).toMatchObject({
			confirmed_available: ['Lime juice'],
		})
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [],
			},
		})
	})
	const submit = openLimeDrawer(false)
	fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
		target: { value: 'Lime juice' },
	})
	expect(submit).toBeEnabled()
	fireEvent.click(submit)
	await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
	expect(lastProxyStatus).toBe(200)
})

it('forwards the saved custom allergy and renders the proxy-filtered withholding', async () => {
	await confirmScannedLemon()
	jest.mocked(readConfirmedPantryRestrictions).mockResolvedValueOnce({
		allergenFlags: ['custom:lemon'],
		dietaryRestrictions: [],
	})
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		const body = JSON.parse(String(init?.body))
		expect(body.allergen_flags).toEqual(['custom:lemon'])
		expect(body.confirmed_available).toEqual(['Lemon'])
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				suggestionDisposition: 'withheld',
				suggestionWithheldReasons: ['bounded_ingredient_policy'],
				substitutions: [],
			},
		})
	})
	fireEvent.click(openLimeDrawer())
	await waitFor(() => expect(lastProxyStatus).toBe(200))
	expect(readConfirmedPantryRestrictions).toHaveBeenCalledWith(
		expect.stringMatching(/^Bearer\s/),
		'http://backend.test',
		[],
	)
	expect(upstream).toHaveBeenCalledTimes(1)
	expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
	expect(screen.getByRole('status')).toHaveTextContent('cookWithheldIngredient')
})

it('fails closed when the saved restrictions are unknown', async () => {
	await confirmScannedLemon()
	jest.mocked(readConfirmedPantryRestrictions).mockResolvedValueOnce(undefined)
	const upstream = connectActualServiceToActualProxy()
	fireEvent.click(openLimeDrawer())
	await waitFor(() => expect(lastProxyStatus).toBe(503))
	expect(upstream).not.toHaveBeenCalled()
	expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
	expect(screen.getByRole('alert')).toHaveTextContent(
		'Could not verify your saved cooking restrictions',
	)
})

it('keeps the cleared-profile control usable', async () => {
	await confirmScannedLemon()
	const upstream = connectActualServiceToActualProxy()
	upstream.mockImplementationOnce(async (_input, init) => {
		const body = JSON.parse(String(init?.body))
		expect(body.allergen_flags).toEqual([])
		expect(body.confirmed_available).toEqual(['Lemon'])
		return Response.json({
			success: true,
			statusCode: 200,
			data: {
				originalIngredient: 'Lime',
				reason: 'unavailable',
				currentStepGrounded: true,
				substitutions: [
					{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
				],
			},
		})
	})
	fireEvent.click(openLimeDrawer())
	await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
	await screen.findByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })
	expect(lastProxyStatus).toBe(200)
})

it.each(['remove', 'account switch'] as const)(
	'discards a pending proxy response after pantry %s',
	async transition => {
		await confirmScannedLemon()
		jest.mocked(readConfirmedPantryRestrictions).mockResolvedValueOnce({
			allergenFlags: ['custom:lemon'],
			dietaryRestrictions: [],
		})
		const pending = deferred<Response>()
		const upstream = connectActualServiceToActualProxy()
		upstream.mockReturnValueOnce(pending.promise)
		const submit = openLimeDrawer()
		fireEvent.click(submit)
		await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
		const forwardedBody = JSON.parse(String(upstream.mock.calls[0][1]?.body))
		expect(forwardedBody).toMatchObject({
			allergen_flags: ['custom:lemon'],
			confirmed_available: ['Lemon'],
		})

		if (transition === 'remove') {
			act(() => scans.getState().clearSelection(owner))
		} else {
			act(() => {
				useAuthStore.setState({
					user: { userId: 'other-cook', allergenFlags: [] } as ReturnType<
						typeof useAuthStore.getState
					>['user'],
				})
				scans.getState().setOwnerId('other-cook')
			})
		}
		pending.resolve(
			Response.json({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Lime',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
					],
				},
			}),
		)

		await waitFor(() => expect(submit).toBeDisabled())
		expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
		expect(screen.queryByTestId(/foodb|compound/i)).toBeNull()
	},
)

it.each(['screened', 'empty', 'ai'] as const)(
	'applies the %s Gyoza choice only to relevant unfinished steps',
	async provenance => {
		const cooking = useCookingStore.getState()
		const ui = useUiStore.getState()
		const auth = useAuthStore.getState()
		const description =
			'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.'
		const completedNote = {
			sessionId: 'gyoza-session',
			recipeId: 'gyoza',
			ownerId: owner,
			stepNumber: 1,
			originalIngredient: 'Salt',
			substituteIngredient: 'Sea salt',
		}
		useCookingStore.setState({
			sessionOwnerId: owner,
			session: {
				sessionId: 'gyoza-session',
				recipeId: 'gyoza',
				status: 'in_progress',
				currentStep: 2,
				totalSteps: 5,
				completedSteps: [1],
				activeTimers: [],
			} as never,
			recipe: {
				id: 'gyoza',
				title: 'Japanese Gyoza',
				fullIngredientList: [
					{ name: 'Ground pork', quantity: '300', unit: 'g' },
					{ name: 'Salt', quantity: '1', unit: 'tsp' },
				],
				steps: [
					{
						stepNumber: 1,
						title: 'Salt',
						description: 'Salt the cabbage.',
						ingredients: [{ name: 'Salt' }],
					},
					{
						stepNumber: 2,
						title: 'Prepare filling',
						description,
						ingredients: [{ name: 'Ground pork', quantity: '300', unit: 'g' }],
					},
					{
						stepNumber: 3,
						title: 'Fold gyoza',
						description:
							'Place 1 tsp filling on wrapper. Wet edges, fold and pleat. Make 5-7 pleats on one side.',
						ingredients: [],
					},
					{
						stepNumber: 4,
						title: 'Pan-fry',
						description:
							'Oil in hot pan, place gyoza flat-side down. Cook 2 min until golden. Add water, cover, steam 5 min. Uncover, cook until water evaporates and bottoms re-crisp.',
						ingredients: [],
					},
					{
						stepNumber: 5,
						title: 'Finish',
						description:
							'Use ground pork from step 2 for the remaining dumplings.',
						ingredients: [{ name: 'Ground pork' }],
					},
				],
			} as never,
			cookChoiceNotes: [completedNote],
			isLoading: false,
			error: null,
			isPreviewMode: false,
			interactionMode: 'ACTIVE',
		})
		useUiStore.setState({ cookingMode: 'expanded', isCookingPlayerOpen: true })
		const upstream = connectActualServiceToActualProxy()
		let forwarded: unknown
		upstream.mockImplementationOnce(async (_input, init) => {
			forwarded = JSON.parse(String(init?.body))
			// Wire shape returned by the screened route when the provider is unavailable.
			return Response.json({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Ground pork',
					reason: 'unavailable',
					currentStepGrounded: true,
					suggestionDisposition: provenance === 'empty' ? 'abstain' : undefined,
					suggestionProvenance:
						provenance === 'screened' ? 'screened_pantry_v1' : undefined,
					substitutions:
						provenance === 'empty'
							? []
							: [
									{
										name: 'tofu',
										source:
											provenance === 'screened' ? 'screened_pantry' : 'ai',
										...(provenance === 'ai' && {
											candidateReceipt: 'signed-tofu',
											suggestionId: 'suggestion-tofu',
										}),
										ratio: null,
										notes: '',
										confidenceScore: null,
									},
								],
				},
			})
		})
		if (provenance === 'ai')
			jest
				.mocked(submitSubstitutionFeedback)
				.mockResolvedValueOnce({ success: true } as never)
		const player = render(<CookingPlayer />)
		try {
			fireEvent.click(screen.getByRole('button', { name: 'allIngredients' }))
			const porkRow = within(screen.getByRole('dialog'))
				.getByText('Ground pork')
				.closest('li')!
			fireEvent.change(within(porkRow).getByRole('combobox'), {
				target: { value: '2' },
			})
			fireEvent.click(
				within(porkRow).getByRole('button', {
					name: 'findSubstituteForIngredient',
				}),
			)
			fireEvent.click(screen.getByLabelText('cookActionUnfinished'))
			fireEvent.change(screen.getByLabelText('cookAvailableLabel'), {
				target: { value: 'tofu' },
			})
			fireEvent.click(
				screen.getByRole('button', { name: 'cookBowlEmptyShortcut' }),
			)
			fireEvent.click(
				screen.getByRole('button', { name: 'cookFindUsingInputs' }),
			)
			await waitFor(() => expect(adapterStarted).toBe(true))
			expect(adapterFailure).toBeNull()
			expect(lastProxyStatus).toBe(200)
			expect(forwarded).toMatchObject({
				ingredient: 'Ground pork',
				current_step: description,
				recipe_title: 'Japanese Gyoza',
				confirmed_available: ['tofu'],
				ingredient_action_state: 'unfinished',
			})
			const use = await screen.findByRole(
				'button',
				{ name: /^(useSubstitute|cookRecordChoice)$/ },
				{ timeout: 5000 },
			)
			{
				expect(
					screen.getByText(
						'Use only if the tofu is firm; the filling may be softer.',
					),
				).toBeVisible()
				expect(
					screen.getByText(
						'If firm, drain and crumble the tofu, then mix with the vegetables and seasonings.',
					),
				).toBeVisible()
			}
			fireEvent.click(use)
			if (provenance !== 'ai') {
				await waitFor(() =>
					expect(useCookingStore.getState().cookChoiceNotes).toHaveLength(5),
				)
				expect(useCookingStore.getState().cookChoiceNotes).toEqual(
					expect.arrayContaining([
						completedNote,
						expect.objectContaining({
							stepNumber: 2,
							substituteIngredient: 'tofu',
							screenedPantry: true,
						}),
						expect.objectContaining({
							stepNumber: 4,
							substituteIngredient: 'tofu',
							screenedFromStepNumber: 2,
						}),
					]),
				)
			} else {
				await waitFor(() =>
					expect(submitSubstitutionFeedback).toHaveBeenCalledTimes(1),
				)
				expect(submitSubstitutionFeedback).toHaveBeenCalledWith(
					'gyoza-session',
					expect.objectContaining({
						originalIngredient: 'Ground pork',
						substituteIngredient: 'tofu',
						candidateReceipt: 'signed-tofu',
						accepted: true,
					}),
				)
			}
			expect(
				await screen.findByTestId('accepted-swap-action'),
			).toHaveTextContent('If firm, drain and crumble')
			expect(
				screen
					.getAllByText(
						/Finely chop cabbage, salt and squeeze out water.*Use only if the tofu is firm.*Drain and crumble the tofu/,
					)
					.find(node => node.tagName === 'P'),
			).toBeVisible()
			expect(
				screen
					.getAllByTestId('step-renderer-instruction')
					.some(node => node.textContent?.includes(description)),
			).toBe(true)
			process.env.TEST_STEP_LOCALE = 'vi'
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({ session: { ...state.session! } })
			})
			await waitFor(() =>
				expect(
					screen
						.getAllByText(
							/Băm nhỏ bắp cải.*Chỉ dùng nếu đậu phụ chắc.*Để ráo, bóp vụn đậu phụ/,
						)
						.find(node => node.tagName === 'P'),
				).toBeVisible(),
			)
			process.env.TEST_STEP_LOCALE = 'en'
			if (provenance !== 'ai')
				expect(submitSubstitutionFeedback).not.toHaveBeenCalled()
			expect(upstream).toHaveBeenCalledTimes(1)
			// Older restored sessions may contain only the source choice.
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({
					session: {
						...state.session!,
						currentStep: 3,
						completedSteps: [1, 2],
					},
					cookChoiceNotes: state.cookChoiceNotes.filter(
						note => note.stepNumber === 2,
					),
				})
			})
			await waitFor(() =>
				expect(
					screen.getByTestId('accepted-swap-action-text'),
				).toHaveTextContent(
					'Use only if the tofu is firm. Place 1 tsp tofu filling on wrapper.',
				),
			)
			expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
				'tofu filling',
			)
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({
					session: {
						...state.session!,
						currentStep: 4,
						completedSteps: [1, 2, 3],
					},
				})
			})
			await waitFor(() =>
				expect(
					screen.getByTestId('accepted-swap-action-text'),
				).toHaveTextContent(
					'place gyoza with tofu filling flat-side down. Cook 2 min until golden.',
				),
			)
			expect(
				screen.getByTestId('accepted-swap-action-text'),
			).not.toHaveTextContent('Drain')
			expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
				'gyoza with tofu filling',
			)
			process.env.TEST_STEP_LOCALE = 'vi'
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({
					session: { ...state.session!, currentStep: 3 },
				})
			})
			await waitFor(() =>
				expect(
					screen.getByTestId('accepted-swap-action-text'),
				).toHaveTextContent('nhân đậu phụ'),
			)
			expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
				'nhân đậu phụ',
			)
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({
					session: { ...state.session!, currentStep: 4 },
				})
			})
			await waitFor(() =>
				expect(
					screen.getByTestId('accepted-swap-action-text'),
				).toHaveTextContent('gyoza nhân đậu phụ'),
			)
			expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
				'gyoza nhân đậu phụ',
			)
			process.env.TEST_STEP_LOCALE = 'en'
			act(() =>
				useAuthStore.setState({
					user: {
						...useAuthStore.getState().user,
						userId: owner,
						allergenFlags: ['soybeans'],
					} as never,
				}),
			)
			await waitFor(() =>
				expect(screen.queryByTestId('accepted-swap-action')).toBeNull(),
			)
			act(() => {
				useAuthStore.setState({
					user: {
						...auth.user,
						userId: 'other-cook',
						allergenFlags: [],
					} as never,
				})
			})
			expect(screen.queryByTestId('accepted-swap-action-text')).toBeNull()
			act(() => useAuthStore.setState(auth))
			if (provenance !== 'ai') {
				await waitFor(() =>
					expect(screen.getByTestId('accepted-swap-action-text')).toBeVisible(),
				)
				fireEvent.click(screen.getByRole('button', { name: 'undoCookChoice' }))
				await waitFor(() =>
					expect(useCookingStore.getState().cookChoiceNotes).toHaveLength(0),
				)
			} else {
				expect(screen.queryByTestId('accepted-swap-action-text')).toBeNull()
			}
			act(() => {
				const state = useCookingStore.getState()
				useCookingStore.setState({
					session: { ...state.session!, currentStep: 3 },
				})
			})
			expect(screen.queryByTestId('accepted-swap-action-text')).toBeNull()
		} finally {
			player.unmount()
			useAuthStore.setState(auth)
			useCookingStore.setState(cooking)
			useUiStore.setState(ui)
		}
	},
	30000,
)

it('keeps matched pantry guidance informational and withholds it for a saved conflict', async () => {
	const auth = useAuthStore.getState()
	jest.mocked(pantryMatch.checkPantry).mockResolvedValue({
		status: 'matched',
		candidate: 'tofu',
		changesVegetarian: false,
	})
	const view = render(
		<PantryCheck
			recipeId='gyoza'
			stepNumber={2}
			ingredient='Ground pork'
			available={['tofu']}
			guidanceContext={{
				step: 'Prepare filling. Mix ground pork with cabbage, garlic and ginger.',
				recipeTitle: 'Japanese Gyoza',
				amount: '300',
				unit: 'g',
			}}
		/>,
	)
	try {
		fireEvent.change(screen.getByRole('combobox'), {
			target: { value: 'vegetarian' },
		})
		fireEvent.click(screen.getByRole('button', { name: 'pantrySubmit' }))
		expect(
			await screen.findByText(
				'Use only if the tofu is firm; the filling may be softer.',
			),
		).toBeVisible()
		expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
		act(() =>
			useAuthStore.setState({
				user: {
					...useAuthStore.getState().user,
					userId: owner,
					allergenFlags: ['soybeans'],
				} as never,
			}),
		)
		await waitFor(() =>
			expect(screen.getByText('pantryWithheld')).toBeVisible(),
		)
		expect(
			screen.queryByText(
				'Use only if the tofu is firm; the filling may be softer.',
			),
		).toBeNull()
	} finally {
		view.unmount()
		useAuthStore.setState(auth)
	}
})

it.each(['remove', 'account switch'] as const)(
	'discards a pending response after manual pantry %s',
	async transition => {
		await addManualLemon()
		const pending = deferred<Response>()
		const upstream = connectActualServiceToActualProxy()
		upstream.mockReturnValueOnce(pending.promise)
		const submit = openLimeDrawer(false)
		fireEvent.click(screen.getByRole('checkbox', { name: /Lemon/ }))
		fireEvent.click(submit)
		await waitFor(() => expect(upstream).toHaveBeenCalledTimes(1))
		expect(JSON.parse(String(upstream.mock.calls[0][1]?.body))).toMatchObject({
			confirmed_available: ['Lemon'],
		})

		if (transition === 'remove') {
			act(() => scans.getState().removeManualIngredient(owner, 'Lemon'))
		} else {
			act(() => {
				useAuthStore.setState({
					user: { userId: 'other-cook', allergenFlags: [] } as ReturnType<
						typeof useAuthStore.getState
					>['user'],
				})
				scans.getState().setOwnerId('other-cook')
			})
		}
		pending.resolve(
			Response.json({
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: 'Lime',
					reason: 'unavailable',
					currentStepGrounded: true,
					substitutions: [
						{ name: 'Lemon', ratio: null, notes: '', confidenceScore: 0.5 },
					],
				},
			}),
		)
		await waitFor(() => expect(submit).toBeDisabled())
		expect(screen.queryByRole('button', { name: /^(useSubstitute|cookRecordChoice)$/ })).toBeNull()
		expect(screen.queryByTestId(/foodb|compound/i)).toBeNull()
	},
)
