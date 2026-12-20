import { act, render, waitFor } from '@testing-library/react'
import { CookingTimerProvider } from '../CookingTimerProvider'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

jest.mock('next-intl', () => {
	const translate = (key: string) => key
	return { useTranslations: () => translate }
})
jest.mock('sonner', () => ({
	toast: { dismiss: jest.fn(), error: jest.fn() },
}))
jest.mock('@/hooks/useTimerNotifications', () => ({
	useTimerNotifications: jest.fn(),
}))
jest.mock('@/hooks/useBeforeUnloadWarning', () => ({
	useBeforeUnloadWarning: jest.fn(),
}))

describe('CookingTimerProvider restore ownership', () => {
	const realResume = useCookingStore.getState().resumeExistingSession
	const realTick = useCookingStore.getState().tickTimers
	const originalInnerWidth = window.innerWidth

	beforeEach(() => {
		useCookingStore.setState({
			session: null,
			sessionOwnerId: null,
			localTimers: new Map(),
			recipe: null,
			isLoading: false,
			error: null,
			isPreviewMode: false,
			resumeExistingSession: realResume,
			tickTimers: realTick,
		})
		useUiStore.setState({ cookingMode: 'hidden', isCookingPlayerOpen: false })
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
	})

	afterEach(() => {
		jest.useRealTimers()
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: originalInnerWidth,
		})
	})

	it('ticks only while a timer is running, and stops at zero', () => {
		jest.useFakeTimers()
		const tick = jest.fn(() => {
			useCookingStore.setState({
				localTimers: new Map([
					[2, { initialDuration: 1, startedAt: 0, remaining: 0 }],
				]),
			})
		})
		useCookingStore.setState({
			session: {
				sessionId: 'gyoza-session',
				recipeId: 'gyoza',
				status: 'in_progress',
			} as never,
			sessionOwnerId: 'owner-a',
			recipe: { id: 'gyoza' } as never,
			localTimers: new Map([
				[2, { initialDuration: 1, startedAt: 0, remaining: 1 }],
			]),
			tickTimers: tick,
		})
		const view = render(<CookingTimerProvider />)
		act(() => jest.advanceTimersByTime(1000))
		expect(tick).toHaveBeenCalledTimes(1)
		act(() => jest.advanceTimersByTime(5000))
		expect(tick).toHaveBeenCalledTimes(1)
		expect(useCookingStore.getState().localTimers.get(2)?.remaining).toBe(0)
		view.unmount()
	})

	it('stops ticking and clears the prior session on an account switch', () => {
		jest.useFakeTimers()
		const tick = jest.fn()
		useCookingStore.setState({
			session: {
				sessionId: 'gyoza-session',
				recipeId: 'gyoza',
				status: 'in_progress',
			} as never,
			sessionOwnerId: 'owner-a',
			recipe: { id: 'gyoza' } as never,
			localTimers: new Map([
				[2, { initialDuration: 1, startedAt: 0, remaining: 1 }],
			]),
			tickTimers: tick,
			resumeExistingSession: jest.fn(() => new Promise<boolean>(() => {})),
		})
		const view = render(<CookingTimerProvider />)
		act(() => useAuthStore.setState({ user: { userId: 'owner-b' } as never }))
		act(() => jest.advanceTimersByTime(5000))
		expect(tick).not.toHaveBeenCalled()
		expect(useCookingStore.getState().session).toBeNull()
		expect(useCookingStore.getState().localTimers.size).toBe(0)
		view.unmount()
	})

	it('starts a fresh restore when the authenticated owner changes', async () => {
		const resume = jest.fn(() => new Promise<boolean>(() => {}))
		useCookingStore.setState({ resumeExistingSession: resume })
		render(<CookingTimerProvider />)

		await waitFor(() => expect(resume).toHaveBeenCalledTimes(1))
		act(() => {
			useAuthStore.setState({ user: { userId: 'owner-b' } as never })
		})

		await waitFor(() => expect(resume).toHaveBeenCalledTimes(2))
	})

	it('reopens a hydrated active session after navigation resets the UI mode', async () => {
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: 1440,
		})
		useCookingStore.setState({
			session: {
				sessionId: 'session-1',
				recipeId: 'recipe-1',
				status: 'in_progress',
				currentStep: 5,
				totalSteps: 5,
				completedSteps: [1, 2, 3],
				activeTimers: [],
			} as never,
			sessionOwnerId: 'owner-a',
			recipe: { id: 'recipe-1', steps: [] } as never,
		})
		const resume = jest.fn()
		useCookingStore.setState({ resumeExistingSession: resume })

		render(<CookingTimerProvider />)

		await waitFor(() =>
			expect(useUiStore.getState().cookingMode).toBe('docked'),
		)
		expect(resume).not.toHaveBeenCalled()
	})
})
