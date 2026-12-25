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

it('saves only the qualified choice; restores on the later step via current and online, then undo survives a fresh read', async () => {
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
	const get = jest
		.mocked(api.get)
		.mockImplementation(async () => ({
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
