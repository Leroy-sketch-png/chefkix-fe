import { act, render, waitFor } from '@testing-library/react'
import { CookingTimerProvider } from '../CookingTimerProvider'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'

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

	beforeEach(() => {
		useCookingStore.setState({
			session: null,
			recipe: null,
			isLoading: false,
			error: null,
			isPreviewMode: false,
			resumeExistingSession: realResume,
		})
		useAuthStore.setState({
			isAuthenticated: true,
			user: { userId: 'owner-a' } as never,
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
})
