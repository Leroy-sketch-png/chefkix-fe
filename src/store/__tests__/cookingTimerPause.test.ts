import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { getSessionById, logTimerEvent } from '@/services/cookingSession'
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

const start = Date.parse('2026-12-27T10:00:00Z')
const session = {
	sessionId: 's1',
	recipeId: 'r1',
	status: 'in_progress',
	currentStep: 2,
	totalSteps: 3,
	completedSteps: [1],
	activeTimers: [
		{
			stepNumber: 2,
			totalSeconds: 60,
			startedAt: new Date(start).toISOString(),
			remainingSeconds: 60,
		},
	],
}
const recipe = { id: 'r1', steps: [{ stepNumber: 2, timerSeconds: 60 }] }
const state = () => useCookingStore.getState()
const auth = (userId: string) =>
	useAuthStore.setState({
		isAuthenticated: true,
		isLoggingOut: false,
		user: { userId } as never,
	})

describe('device-local timer pause', () => {
	beforeEach(() => {
		jest.useFakeTimers().setSystemTime(start)
		jest.resetAllMocks()
		auth('a')
		useCookingStore.setState({
			session: session as never,
			sessionOwnerId: 'a',
			recipe: recipe as never,
			isPreviewMode: false,
			localTimers: new Map([
				[
					2,
					{
						initialDuration: 60,
						startedAt: start,
						remaining: 60,
						serverStartedAt: session.activeTimers[0].startedAt,
					},
				],
			]),
		})
		;(logTimerEvent as jest.Mock).mockResolvedValue({ success: true })
		;(getSessionById as jest.Mock).mockResolvedValue({
			success: true,
			data: session,
		})
		;(getRecipeById as jest.Mock).mockResolvedValue({
			success: true,
			data: recipe,
		})
	})
	afterEach(() => {
		state().clearSession()
		jest.useRealTimers()
	})

	it('freezes through reload and resumes without advancing or duplicate completion', async () => {
		jest.setSystemTime(start + 12000)
		state().pauseTimer(2)
		expect(state().localTimers.get(2)).toMatchObject({
			remaining: 48,
			paused: true,
		})
		const persisted = JSON.parse(JSON.stringify([...state().localTimers]))
		jest.setSystemTime(start + 120000)
		state().tickTimers()
		expect(logTimerEvent).not.toHaveBeenCalled()
		useCookingStore.setState({ localTimers: new Map(persisted) })
		expect(await state().loadSession('s1')).toBe(true)
		expect(state().localTimers.get(2)).toMatchObject({
			remaining: 48,
			paused: true,
		})
		state().resumeTimer(2)
		jest.setSystemTime(start + 168000)
		state().tickTimers()
		state().tickTimers()
		expect(state().session?.currentStep).toBe(2)
		expect(state().session?.completedSteps).toEqual([1])
		expect(logTimerEvent).toHaveBeenCalledTimes(1)
		expect(logTimerEvent).toHaveBeenCalledWith('s1', 2, 'complete')
	})

	it('persists a pause across actual hydration when START reused an older server timer', async () => {
		const oldStart = new Date(start - 300000).toISOString()
		const remote = {
			...session,
			activeTimers: [{ ...session.activeTimers[0], startedAt: oldStart }],
		}
		;(getSessionById as jest.Mock).mockResolvedValue({
			success: true,
			data: remote,
		})
		useCookingStore.setState({ localTimers: new Map() })
		await state().startTimer(2)
		jest.setSystemTime(start + 12000)
		state().pauseTimer(2)
		await Promise.resolve()
		expect(state().localTimers.get(2)?.serverStartedAt).toBe(oldStart)
		const saved = localStorage.getItem('chefkix-cooking-session')!
		useCookingStore.setState({
			session: null,
			sessionOwnerId: null,
			localTimers: new Map(),
		})
		localStorage.setItem('chefkix-cooking-session', saved)
		await useCookingStore.persist.rehydrate()
		jest.setSystemTime(start + 29000)
		expect(await state().loadSession('s1')).toBe(true)
		expect(state().localTimers.get(2)).toMatchObject({
			paused: true,
			remaining: 48,
		})
		state().resumeTimer(2)
		jest.setSystemTime(start + 34000)
		state().tickTimers()
		expect(state().localTimers.get(2)).toMatchObject({
			paused: false,
			remaining: 43,
		})
		expect(state().session?.currentStep).toBe(2)
		expect(logTimerEvent).toHaveBeenCalledTimes(1)
		expect(logTimerEvent).toHaveBeenCalledWith('s1', 2, 'start')
	})

	it('does not bind a late snapshot after stop or an owner change', async () => {
		let resolve!: (value: unknown) => void
		;(getSessionById as jest.Mock).mockReturnValueOnce(
			new Promise(r => {
				resolve = r
			}),
		)
		useCookingStore.setState({
			localTimers: new Map([
				[
					2,
					{
						initialDuration: 60,
						startedAt: start,
						remaining: 60,
					},
				],
			]),
		})
		state().pauseTimer(2)
		await state().skipTimer(2)
		resolve({ success: true, data: session })
		await Promise.resolve()
		expect(state().localTimers.has(2)).toBe(false)
	})

	it('discards the local adjustment when the server timer was replaced or removed', async () => {
		state().pauseTimer(2)
		;(getSessionById as jest.Mock).mockResolvedValueOnce({
			success: true,
			data: { ...session, activeTimers: [] },
		})
		expect(await state().loadSession('s1')).toBe(true)
		expect(state().localTimers.has(2)).toBe(false)
	})

	it('rejects actions from a different account and stop remains distinct', async () => {
		auth('b')
		state().pauseTimer(2)
		expect(state().localTimers.get(2)?.paused).toBeFalsy()
		auth('a')
		state().pauseTimer(2)
		await state().skipTimer(2)
		expect(state().localTimers.has(2)).toBe(false)
		expect(logTimerEvent).toHaveBeenCalledWith('s1', 2, 'skip')
	})
})
