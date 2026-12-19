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
	const originalInnerWidth = window.innerWidth

	beforeEach(() => {
		useCookingStore.setState({
			session: null,
			recipe: null,
			isLoading: false,
			error: null,
			isPreviewMode: false,
			resumeExistingSession: realResume,
		})
		useUiStore.setState({ cookingMode: 'hidden', isCookingPlayerOpen: false })
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
		})
	})

	afterEach(() => {
		Object.defineProperty(window, 'innerWidth', {
			configurable: true,
			value: originalInnerWidth,
		})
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
			recipe: { id: 'recipe-1', steps: [] } as never,
		})
		const resume = jest.fn()
		useCookingStore.setState({ resumeExistingSession: resume })

		render(<CookingTimerProvider />)

		await waitFor(() => expect(useUiStore.getState().cookingMode).toBe('docked'))
		expect(resume).not.toHaveBeenCalled()
	})
})
