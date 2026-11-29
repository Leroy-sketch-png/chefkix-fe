import { act, render, waitFor } from '@testing-library/react'
import CreatePostPage from '../page'
import { useAuth } from '@/hooks/useAuth'
import { useRouter, useSearchParams } from 'next/navigation'
import { PATHS } from '@/constants/paths'
import { postDraftRepository } from '@/lib/post-draft-storage'
import { screen } from '@testing-library/react'
import { getSessionById } from '@/services/cookingSession'

const mockTranslate = (key: string) => key

jest.mock('@/lib/post-draft-storage', () => ({
	postDraftRepository: {
		load: jest.fn(),
		save: jest.fn().mockResolvedValue(undefined),
		clear: jest.fn().mockResolvedValue(undefined),
	},
}))

jest.mock('next-intl', () => ({
	useTranslations: () => mockTranslate,
}))
jest.mock('@/hooks/useAuth')
jest.mock('next/navigation', () => ({
	useRouter: jest.fn(),
	useSearchParams: jest.fn(),
	usePathname: () => '/post/new',
}))
jest.mock('@/i18n/hooks', () => ({
	useTranslations: () => mockTranslate,
}))
jest.mock('@/components/providers/CelebrationProvider', () => ({
	useCelebration: () => ({ showPostSuccess: jest.fn() }),
}))
jest.mock('@/services/cookingSession', () => ({
	getSessionById: jest.fn().mockResolvedValue({ success: false }),
	linkPostToSession: jest.fn().mockResolvedValue({ success: false }),
}))
jest.mock('@/services/post', () => ({
	createPost: jest.fn(),
}))
jest.mock('@/services/ml', () => ({
	guardContent: jest.fn(),
}))
jest.mock('@/lib/eventTracker', () => ({
	trackEvent: jest.fn(),
}))
jest.mock('@/hooks/useKeyboardShortcuts', () => ({
	useModifierSymbol: () => 'Ctrl',
	formatShortcutLabel: () => 'Ctrl+Enter',
}))

describe('CreatePostPage Guest Guard', () => {
	const mockReplace = jest.fn()
	const mockUseRouter = useRouter as jest.Mock
	const mockUseSearchParams = useSearchParams as jest.Mock
	const mockUseAuth = useAuth as jest.Mock
	const renderPage = async () => {
		let result: ReturnType<typeof render>
		await act(async () => {
			result = render(<CreatePostPage />)
			await Promise.resolve()
			await Promise.resolve()
		})
		return result!
	}

	beforeEach(() => {
		jest.clearAllMocks()
		mockUseRouter.mockReturnValue({
			replace: mockReplace,
			push: jest.fn(),
			back: jest.fn(),
		})
		mockUseSearchParams.mockReturnValue(new URLSearchParams())
		jest.mocked(postDraftRepository.load).mockResolvedValue(null)
		jest.mocked(postDraftRepository.save).mockResolvedValue(undefined)
		jest.mocked(postDraftRepository.clear).mockResolvedValue(undefined)
		jest.mocked(getSessionById).mockResolvedValue({
			success: false,
			statusCode: 404,
			message: 'not found',
		})
	})

	it('redirects unauthenticated guest users to sign-in with return URL', async () => {
		mockUseAuth.mockReturnValue({
			user: null,
			isAuthenticated: false,
			isLoading: false,
			isHydrated: true,
		})

		await renderPage()

		await waitFor(() => {
			expect(mockReplace).toHaveBeenCalledWith(
				`${PATHS.AUTH.SIGN_IN}?redirect=%2Fpost%2Fnew`,
			)
		})
	})

	it('preserves session query parameter when redirecting unauthenticated guest', async () => {
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-123' }),
		)
		mockUseAuth.mockReturnValue({
			user: null,
			isAuthenticated: false,
			isLoading: false,
			isHydrated: true,
		})

		await renderPage()

		await waitFor(() => {
			expect(mockReplace).toHaveBeenCalledWith(
				`${PATHS.AUTH.SIGN_IN}?redirect=%2Fpost%2Fnew%3Fsession%3Dsession-123`,
			)
		})
	})

	it('does not redirect authenticated users', async () => {
		mockUseAuth.mockReturnValue({
			user: { userId: 'user-456', username: 'chef_tester' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})

		await renderPage()

		// Wait briefly to confirm no redirect occurred
		await new Promise(resolve => setTimeout(resolve, 50))
		expect(mockReplace).not.toHaveBeenCalled()
	})

	it.each([
		{
			transition: 'to another account',
			nextUserId: 'user-b',
			nextSessionId: undefined,
		},
		{
			transition: 'to another session',
			nextUserId: 'user-a',
			nextSessionId: 'session-b',
		},
	])(
		'does not carry the prior draft into recovery $transition',
		async ({ nextUserId, nextSessionId }) => {
			const draft = {
				content: 'Unsent text from the prior draft',
				photos: [],
				sessionId: 'session-a',
				updatedAt: Date.now(),
			}
			jest
				.mocked(postDraftRepository.load)
				.mockImplementation(async (ownerId, sessionId) =>
					ownerId === 'user-a' && (!sessionId || sessionId === 'session-a')
						? draft
						: null,
				)
			mockUseAuth.mockReturnValue({
				user: { userId: 'user-a', username: 'first-chef' },
				isAuthenticated: true,
				isLoading: false,
				isHydrated: true,
			})
			mockUseSearchParams.mockReturnValue(
				new URLSearchParams(nextSessionId ? { session: 'session-a' } : {}),
			)
			const { rerender } = await renderPage()
			const editor = await screen.findByLabelText('postContentLabel')
			await waitFor(() => expect(editor).toHaveValue(draft.content))

			const sessionCallsBeforeTransition =
				jest.mocked(getSessionById).mock.calls.length
			mockUseAuth.mockReturnValue({
				user: { userId: nextUserId, username: 'next-chef' },
				isAuthenticated: true,
				isLoading: false,
				isHydrated: true,
			})
			if (nextSessionId) {
				mockUseSearchParams.mockReturnValue(
					new URLSearchParams({ session: nextSessionId }),
				)
			}
			await act(async () => {
				rerender(<CreatePostPage />)
				await Promise.resolve()
			})
			await waitFor(() =>
				expect(postDraftRepository.load).toHaveBeenLastCalledWith(
					nextUserId,
					nextSessionId ?? null,
				),
			)
			const nextEditor = await screen.findByLabelText('postContentLabel')
			expect(nextEditor).toHaveValue('')
			expect(postDraftRepository.clear).not.toHaveBeenCalled()
			if (nextUserId !== 'user-a') {
				expect(
					jest
						.mocked(getSessionById)
						.mock.calls.slice(sessionCallsBeforeTransition)
						.map(([requestedId]) => requestedId),
				).not.toContain('session-a')
			}
		},
	)

	it('does not show a prior session while a different session is being recovered', async () => {
		let resolveSessionB:
			| ((value: Awaited<ReturnType<typeof getSessionById>>) => void)
			| undefined
		jest.mocked(getSessionById).mockImplementation(async sessionId => {
			if (sessionId === 'session-a') {
				return {
					success: true,
					data: {
						sessionId: 'session-a',
						recipeId: 'recipe-a',
						recipe: {
							id: 'recipe-a',
							title: 'Recipe from session A',
							xpReward: 10,
							cookTimeMinutes: 10,
							totalSteps: 1,
						},
						status: 'completed',
						currentStep: 1,
						completedSteps: [],
						activeTimers: [],
						startedAt: '2026-01-01T00:00:00Z',
						completedAt: '2026-01-01T00:01:00Z',
						pendingXp: 10,
					},
					statusCode: 200,
				}
			}

			return new Promise(resolve => {
				resolveSessionB = resolve
			})
		})
		mockUseAuth.mockReturnValue({
			user: { userId: 'user-a', username: 'first-chef' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-a' }),
		)
		const { rerender } = await renderPage()
		expect(await screen.findByText('Recipe from session A')).toBeInTheDocument()

		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-b' }),
		)
		await act(async () => {
			rerender(<CreatePostPage />)
			await Promise.resolve()
		})
		await waitFor(() =>
			expect(getSessionById).toHaveBeenLastCalledWith('session-b'),
		)
		expect(screen.queryByText('Recipe from session A')).not.toBeInTheDocument()

		await act(async () => {
			resolveSessionB?.({
				success: false,
				statusCode: 404,
				message: 'not found',
			})
		})
		await waitFor(() =>
			expect(screen.queryByText('loadingSession')).not.toBeInTheDocument(),
		)
		expect(screen.queryByText('Recipe from session A')).not.toBeInTheDocument()
	})
})
