import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import {
	getCurrentSession,
	logTimerEvent,
	navigateStep,
	completeStep,
} from '@/services/cookingSession'
import { getRecipeById } from '@/services/recipe'

jest.mock('@/services/cookingSession', () => ({
	startSession: jest.fn(),
	getCurrentSession: jest.fn(),
	getSessionById: jest.fn(),
	navigateStep: jest.fn(),
	completeStep: jest.fn(),
	logTimerEvent: jest.fn(),
	pauseSession: jest.fn(),
	resumeSession: jest.fn(),
	completeSession: jest.fn(),
	abandonSession: jest.fn(),
}))
jest.mock('@/services/recipe', () => ({ getRecipeById: jest.fn() }))
jest.mock('sonner', () => ({ toast: { error: jest.fn(), info: jest.fn() } }))

const session = {
	sessionId: 'session-gyoza',
	recipeId: 'gyoza',
	status: 'in_progress',
	currentStep: 2,
	totalSteps: 3,
	completedSteps: [1],
	activeTimers: [],
}
const recipe = {
	id: 'gyoza',
	title: 'Japanese Gyoza',
	steps: [{ stepNumber: 2, timerSeconds: 3 }],
}
const startedAt = new Date('2026-12-18T10:00:00Z').getTime()
const timer = { initialDuration: 3, startedAt, remaining: 3 }
const auth = (userId: string) =>
	useAuthStore.setState({
		isAuthenticated: true,
		isLoggingOut: false,
		user: { userId } as never,
	})
const state = () => useCookingStore.getState()
const events = logTimerEvent as jest.Mock

describe('cooking timer lifecycle', () => {
	beforeEach(() => {
		jest.useFakeTimers().setSystemTime(startedAt)
		jest.resetAllMocks()
		events.mockResolvedValue({ success: true })
		auth('owner-a')
		state().clearSession()
		useCookingStore.setState({
			session: session as never,
			sessionOwnerId: 'owner-a',
			recipe: recipe as never,
			localTimers: new Map([[2, { ...timer }]]),
		})
	})
	afterEach(() => {
		state().clearSession()
		jest.useRealTimers()
	})

	it('retains a naturally expired timer without advancing, and can restart it', async () => {
		jest.setSystemTime(startedAt + 3000)
		state().tickTimers()
		expect(state().localTimers.get(2)).toEqual({ ...timer, remaining: 0 })
		expect(state().session?.currentStep).toBe(2)
		expect(events).toHaveBeenCalledTimes(1)
		expect(events).toHaveBeenCalledWith('session-gyoza', 2, 'complete')
		jest.setSystemTime(startedAt + 8000)
		state().tickTimers()
		expect(events).toHaveBeenCalledTimes(1)
		await state().startTimer(2)
		expect(state().localTimers.get(2)).toEqual({
			initialDuration: 3,
			startedAt: startedAt + 8000,
			remaining: 3,
			startWindow: [startedAt + 8000, startedAt + 8000],
		})
	})

	it('removes a skipped timer before the pending request can expire', async () => {
		let finish!: (value: unknown) => void
		events.mockReturnValueOnce(
			new Promise(resolve => {
				finish = resolve
			}),
		)
		const skip = state().skipTimer(2)
		jest.setSystemTime(startedAt + 4000)
		state().tickTimers()
		expect(state().localTimers.has(2)).toBe(false)
		expect(events).toHaveBeenCalledTimes(1)
		expect(events).toHaveBeenCalledWith('session-gyoza', 2, 'skip')
		finish({ success: true })
		await skip
	})

	it('does not resurrect a pending start after cancel or account switch', async () => {
		state().clearAllTimers()
		let finish!: (value: unknown) => void
		events.mockReturnValueOnce(
			new Promise(resolve => {
				finish = resolve
			}),
		)
		const start = state().startTimer(2)
		await state().skipTimer(2)
		finish({ success: true })
		await start
		expect(state().localTimers.has(2)).toBe(false)

		events.mockReturnValueOnce(
			new Promise(resolve => {
				finish = resolve
			}),
		)
		const otherStart = state().startTimer(2)
		auth('owner-b')
		finish({ success: true })
		await otherStart
		expect(state().localTimers.has(2)).toBe(false)
	})

	it('does not complete a timer belonging to another account', () => {
		auth('owner-b')
		jest.setSystemTime(startedAt + 4000)
		state().tickTimers()
		expect(state().localTimers.get(2)?.remaining).toBe(3)
		expect(events).not.toHaveBeenCalled()
	})

	it.each([
		['navigate', 'session'],
		['navigate', 'owner'],
		['complete', 'session'],
		['complete', 'owner'],
	] as const)(
		'ignores a delayed %s response after a %s switch',
		async (action, change) => {
			let finish!: (value: unknown) => void
			const request =
				action === 'navigate'
					? jest.mocked(navigateStep)
					: jest.mocked(completeStep)
			request.mockReturnValueOnce(
				new Promise(resolve => {
					finish = resolve
				}) as never,
			)
			const pending =
				action === 'navigate'
					? state().navigateToStep('next')
					: state().completeStep(2)
			expect(request).toHaveBeenCalledTimes(1)
			if (change === 'owner') auth('owner-b')
			else
				useCookingStore.setState({
					session: { ...session, sessionId: 'other-session' } as never,
				})
			const switched = state().session
			finish({
				success: true,
				data: { currentStep: 3, completedSteps: [1, 2] },
			})
			await pending
			expect(state().session).toBe(switched)
		},
	)

	it('applies a step response for the same active cook', async () => {
		jest.mocked(navigateStep).mockResolvedValueOnce({
			success: true,
			data: { currentStep: 3 },
		} as never)
		jest.mocked(completeStep).mockResolvedValueOnce({
			success: true,
			data: { completedSteps: [1, 2] },
		} as never)
		await state().completeStep(2)
		await state().navigateToStep('next')
		expect(state().session?.completedSteps).toEqual([1, 2])
		expect(state().session?.currentStep).toBe(3)
	})

	it('does not report completion after a slow-network API failure', async () => {
		jest.mocked(completeStep).mockResolvedValueOnce({
			success: false,
			statusCode: 503,
		} as never)

		const completed = await state().completeStep(2)

		expect(completed).toBe(false)
		expect(state().session?.completedSteps).toEqual([1])
	})

	it('restores an elapsed timer after preview without treating it as a completion', () => {
		state().startPreviewCooking(recipe as never)
		jest.setSystemTime(startedAt + 4000)
		state().exitPreview()
		expect(state().localTimers.get(2)).toEqual({
			...timer,
			startedAt: startedAt + 4000,
			remaining: 0,
		})
		state().tickTimers()
		expect(events).not.toHaveBeenCalled()
	})

	it('does not restore the prior account when exiting preview', () => {
		state().startPreviewCooking(recipe as never)
		auth('owner-b')
		state().exitPreview()
		expect(state().session).toBeNull()
		expect(state().localTimers.size).toBe(0)
		expect(events).not.toHaveBeenCalled()
	})

	it('preserves an expired Gyoza timer on hydration and verified same-session restore without completion', async () => {
		jest.setSystemTime(startedAt + 4000)
		const merge = useCookingStore.persist.getOptions().merge!
		const restored = merge(
			{
				session: { sessionId: 'session-gyoza', recipeId: 'gyoza' },
				sessionOwnerId: 'owner-a',
				recipe,
				localTimers: [[2, timer]],
			},
			state(),
		)
		expect(restored.localTimers.get(2)?.remaining).toBe(0)
		useCookingStore.setState(restored)
		;(getCurrentSession as jest.Mock).mockResolvedValue({
			success: true,
			data: {
				...session,
				activeTimers: [{ stepNumber: 2, remainingSeconds: 3 }],
			},
		})
		;(getRecipeById as jest.Mock).mockResolvedValue({
			success: true,
			data: recipe,
		})
		await expect(state().resumeExistingSession()).resolves.toBe(true)
		expect(state().localTimers.get(2)?.remaining).toBe(0)
		state().tickTimers()
		expect(events).not.toHaveBeenCalled()
	})

	it('does not carry finished timers into another session or owner', async () => {
		useCookingStore.setState({
			localTimers: new Map([[2, { ...timer, remaining: 0 }]]),
		})
		;(getCurrentSession as jest.Mock).mockResolvedValue({
			success: true,
			data: { ...session, sessionId: 'other-session' },
		})
		;(getRecipeById as jest.Mock).mockResolvedValue({
			success: true,
			data: recipe,
		})
		await expect(state().resumeExistingSession()).resolves.toBe(true)
		expect(state().localTimers.size).toBe(0)
		expect(events).not.toHaveBeenCalled()
	})
})
