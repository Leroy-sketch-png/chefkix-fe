import { act, render, renderHook, waitFor } from '@testing-library/react'
import { webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'
import { useCookingStore } from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import { CookingTimerProvider } from '@/components/providers/CookingTimerProvider'
import { useCookStepRecovery } from '../useCookStepRecovery'
import { api } from '@/lib/axios'
import { recoverCookStep } from '@/services/ai'
import { deterministicRecoveryProposal } from '@/lib/cooking/step-recovery'
import { identifyChoice, replayChoice } from '@/lib/cooking/session-recovery'
import { pendingSnapshot, discardPending } from '@/lib/cooking/pending-recovery'
import type {
	CookingSession,
	CookingRecoveryDecisionRequest,
} from '@/services/cookingSession'

jest.mock('@/lib/axios', () => ({ api: { get: jest.fn(), post: jest.fn() } }))
jest.mock('@/services/ai', () => ({ recoverCookStep: jest.fn() }))
jest.mock('@/services/recipe', () => ({
	getRecipeById: async () => ({ success: true, data: recipe }),
}))
jest.mock('@/hooks/useBeforeUnloadWarning', () => ({
	useBeforeUnloadWarning: jest.fn(),
}))
jest.mock('@/hooks/useTimerNotifications', () => ({
	useTimerNotifications: jest.fn(),
}))
jest.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))

const ingredients = ['Cabbage', 'Salt']
const steps = [
	{
		step_index: 0,
		instruction: 'Mix salt into the cabbage filling before wrapping.',
	},
	{ step_index: 1, instruction: 'Wrap the filling and seal the edges.' },
]
const recipe = {
	id: 'r',
	fullIngredientList: ingredients.map(name => ({ name })),
	steps: steps.map(s => ({
		stepNumber: s.step_index + 1,
		description: s.instruction,
	})),
}
const context = {
	currentIndex: 0,
	ingredients,
	steps,
	allergenFlags: [],
	confirmedAvailable: ['unsalted cabbage'],
}
const proposal = deterministicRecoveryProposal(
	context,
	'The filling is too salty.',
)!
const sessionId = '0123456789abcdef01234567'
const usePlayer = (locale: string) => {
	const session = useCookingStore(s => s.session)
	return useCookStepRecovery({
		...context,
		currentIndex: (session?.currentStep ?? 1) - 1,
		ownerId: 'u',
		sessionId,
		recipeId: 'r',
		enabled: !!session?.status,
		active: true,
		appliedSwaps: [],
		protectedIndices: new Set(),
		locale,
	})
}

beforeEach(() => {
	discardPending()
	jest.clearAllMocks()
	Object.defineProperty(globalThis, 'crypto', {
		value: webcrypto,
		configurable: true,
	})
	Object.assign(globalThis, { TextEncoder })
	useAuthStore.setState({
		isAuthenticated: true,
		isLoggingOut: false,
		isLoading: false,
		user: { userId: 'u', allergenFlags: [] } as never,
	})
})

function setup() {
	let server = {
		sessionId,
		recipeId: 'r',
		currentStep: 1,
		status: 'in_progress',
		completedSteps: [],
		activeTimers: [],
		recoveryRevision: 0,
	} as CookingSession
	useCookingStore.setState({
		session: server,
		sessionOwnerId: 'u',
		recipe: recipe as never,
		isPreviewMode: false,
		recoveryOverlay: null,
	})
	const get = jest.mocked(api.get).mockImplementation(async () => ({
		data: { success: true, data: { ...server } },
	}))
	const post = jest.mocked(api.post).mockImplementation(async (url, body) => {
		const request = body as CookingRecoveryDecisionRequest
		if (url.endsWith('/navigate'))
			server = { ...server, currentStep: 2, completedSteps: [1] }
		else if (url.endsWith('/undo'))
			server = { ...server, recoveryDecision: null, recoveryRevision: 2 }
		else
			server = {
				...server,
				recoveryDecision: { ...request, decisionRevision: 1 },
				recoveryRevision: 1,
			}
		return {
			data: {
				success: true,
				data: url.endsWith('/navigate') ? server : server.recoveryDecision,
			},
		}
	})
	return { post, get, read: () => server }
}

it('saves only the qualified choice; restores on the later step via current and online, then undo survives a fresh read', async () => {
	const { post, get } = setup()
	const initial = renderHook(() => usePlayer('en'))
	await act(async () => {
		expect(
			await initial.result.current.onApply(
				proposal,
				undefined,
				context.confirmedAvailable,
			),
		).toBe(true)
	})
	expect(post).toHaveBeenCalledWith(
		'/api/v1/cooking-sessions/' + sessionId + '/recovery',
		expect.objectContaining({
			supplyIndexes: [0],
			supplyQualifiers: ['unseasoned'],
			intent: 'oversalted',
		}),
	)
	expect(JSON.stringify(post.mock.calls)).not.toMatch(
		/cabbage|filling|mistake/i,
	)
	await act(async () => useCookingStore.getState().navigateToStep('next'))
	expect(initial.result.current.instructions[1]).toContain('test fold')
	expect(localStorage.getItem('chefkix-cooking-session')).not.toMatch(
		/supplyQualifiers|decisionRevision|test fold/,
	)
	initial.unmount()
	useCookingStore.getState().clearSession()
	const provider = render(<CookingTimerProvider />)
	const resumed = renderHook(({ locale }) => usePlayer(locale), {
		initialProps: { locale: 'vi' },
	})
	await waitFor(() =>
		expect(resumed.result.current.instructions[1]).toContain('Gấp thử'),
	)
	expect(useCookingStore.getState().session?.currentStep).toBe(2)
	expect(get).toHaveBeenCalledWith(
		'/api/v1/cooking-sessions/current',
		expect.anything(),
	)
	resumed.rerender({ locale: 'en' })
	expect(resumed.result.current.instructions[1]).toContain('test fold')
	act(() => window.dispatchEvent(new Event('online')))
	await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
	await waitFor(() =>
		expect(resumed.result.current.instructions[1]).toContain('test fold'),
	)
	act(() => resumed.result.current.onRevert())
	await waitFor(() => expect(resumed.result.current.hasRecovery).toBe(false))
	expect(post).toHaveBeenLastCalledWith(
		'/api/v1/cooking-sessions/' + sessionId + '/recovery/undo',
		expect.objectContaining({ expectedDecisionRevision: 1 }),
	)
	provider.unmount()
	resumed.unmount()
	useCookingStore.getState().clearSession()
	render(<CookingTimerProvider />)
	const fresh = renderHook(() => usePlayer('en'))
	await waitFor(() =>
		expect(useCookingStore.getState().session?.recoveryRevision).toBe(2),
	)
	expect(fresh.result.current.hasRecovery).toBe(false)
	expect(recoverCookStep).not.toHaveBeenCalled()
})

it('does not invent qualification, substitute a different action or bypass protected steps and restrictions', () => {
	const { choice } = identifyChoice(context, proposal)!
	expect(
		identifyChoice({ ...context, confirmedAvailable: ['Cabbage'] }, proposal),
	).toBeNull()
	expect(
		identifyChoice(context, { ...proposal, immediate: 'Another plan' }),
	).toBeNull()
	expect(replayChoice(context, { ...choice, supplyIndexes: [1] })).toBeNull()
	expect(
		replayChoice({ ...context, allergenFlags: ['milk'] }, choice),
	).toBeNull()
	expect(
		replayChoice({ ...context, protectedIndices: new Set([1]) }, choice),
	).toBeNull()
})

async function dropped(ack: boolean, status?: number, reconnect = false) {
	const f = setup()
	const save = f.post.getMockImplementation()!
	f.post.mockImplementationOnce(async (...args) => {
		expect(pendingSnapshot()).toBeTruthy()
		if (ack) await save(...args)
		if (reconnect) window.dispatchEvent(new Event('online'))
		throw status ? { response: { status, data: {} } } : new Error('offline')
	})
	const view = renderHook(() => usePlayer('en'))
	await act(async () => {
		expect(
			await view.result.current.onApply(
				proposal,
				undefined,
				context.confirmedAvailable,
			),
		).toBe(false)
	})
	expect(view.result.current.hasRecovery).toBe(false)
	return { ...f, view }
}

it('handles online before the original save reports its timeout', async () => {
	const { post, view } = await dropped(false, undefined, true)
	await waitFor(() => expect(view.result.current.hasRecovery).toBe(true))
	expect(post.mock.calls[1]).toEqual(post.mock.calls[0])
})

it('rejects modified pending content before a read or resend', async () => {
	const { post, get, view } = await dropped(false)
	const raw = pendingSnapshot()!
	sessionStorage.setItem(
		'chefkix-pending-recovery-v1',
		raw.replace('oversalted', 'liquid_thick'),
	)
	await act(async () => view.result.current.retryPending())
	expect(pendingSnapshot()).toBeNull()
	expect(get).not.toHaveBeenCalled()
	expect(post).toHaveBeenCalledTimes(1)
})

it('rejects the same revision and operation with a different qualification', async () => {
	const { post, get, view, read } = await dropped(true)
	get.mockResolvedValueOnce({
		data: {
			success: true,
			data: {
				...read(),
				recoveryDecision: {
					...read().recoveryDecision,
					supplyQualifiers: ['exact'],
				},
			},
		},
	})
	await act(async () => view.result.current.retryPending())
	expect(view.result.current.hasRecovery).toBe(false)
	expect(pendingSnapshot()).toBeNull()
	expect(post).toHaveBeenCalledTimes(1)
})

it.each([true, false])(
	'remount reconciles loss after server commit=%s without a model or a second operation',
	async ack => {
		const { post, view, read } = await dropped(ack)
		expect(view.result.current.pending).toBe(true)
		expect(pendingSnapshot()).not.toMatch(
			/cabbage|filling|mistake|allergen|userId|sessionId/i,
		)
		view.unmount()
		const resumed = renderHook(() => usePlayer('vi'))
		await waitFor(() =>
			expect(resumed.result.current.instructions[1]).toContain('Gấp thử'),
		)
		expect(read().recoveryRevision).toBe(1)
		expect(post).toHaveBeenCalledTimes(ack ? 1 : 2)
		if (!ack) expect(post.mock.calls[1]).toEqual(post.mock.calls[0])
		expect(pendingSnapshot()).toBeNull()
		expect(recoverCookStep).not.toHaveBeenCalled()
	},
)

it('online reads before redelivery, coalesces online events and does not resurrect after undo', async () => {
	const { post, view, get } = await dropped(false)
	act(() => {
		window.dispatchEvent(new Event('online'))
		window.dispatchEvent(new Event('online'))
	})
	await waitFor(() => expect(view.result.current.hasRecovery).toBe(true))
	expect(get).toHaveBeenCalledTimes(1)
	expect(post).toHaveBeenCalledTimes(2)
	act(() => view.result.current.onRevert())
	await waitFor(() => expect(view.result.current.hasRecovery).toBe(false))
	await act(async () => view.result.current.retryPending())
	expect(post).toHaveBeenCalledTimes(3)
})

it.each([
	{ recoveryRevision: 2 },
	{ currentStep: 2 },
	{ sessionId: 'other' },
	{ recipeId: 'another' },
	{ status: 'completed' },
])('never rebases a stale pending operation on %j', async change => {
	const { post, view, get, read } = await dropped(false)
	get.mockResolvedValueOnce({
		data: { success: true, data: { ...read(), ...change } },
	})
	await act(async () => view.result.current.retryPending())
	expect(pendingSnapshot()).toBeNull()
	expect(post).toHaveBeenCalledTimes(1)
	expect(view.result.current.hasRecovery).toBe(false)
})

it('permanent rejection clears the record, not a saved cue', async () => {
	const { post, view } = await dropped(false, 409)
	expect(view.result.current.rejected).toBe(true)
	expect(pendingSnapshot()).toBeNull()
	await act(async () => view.result.current.retryPending())
	expect(post).toHaveBeenCalledTimes(1)
})

it('logout while checking invalidates the queued operation', async () => {
	const { post, view, get, read } = await dropped(false)
	get.mockImplementationOnce(async () => {
		useAuthStore.getState().beginLogout()
		return { data: { success: true, data: read() } }
	})
	await act(async () => view.result.current.retryPending())
	expect(pendingSnapshot()).toBeNull()
	expect(post).toHaveBeenCalledTimes(1)
})
