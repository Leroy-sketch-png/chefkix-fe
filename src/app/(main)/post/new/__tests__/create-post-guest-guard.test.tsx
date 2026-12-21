import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import CreatePostPage from '../page'
import { useAuth } from '@/hooks/useAuth'
import { useRouter, useSearchParams } from 'next/navigation'
import { PATHS } from '@/constants/paths'
import { postDraftRepository } from '@/lib/post-draft-storage'
import { screen } from '@testing-library/react'
import { getSessionById, linkPostToSession } from '@/services/cookingSession'
import { createPost, getCookingPost } from '@/services/post'
import { guardContent } from '@/services/ml'
import { api } from '@/lib/axios'
import { AxiosHeaders } from 'axios'
import { toast } from 'sonner'

const mockTranslate = (key: string) => key
const mockShowPostSuccess = jest.fn()
const mockRefreshCookingBalance = jest.fn()
const mockWaitForCookingShareCredit = jest.fn()

jest.mock('@/lib/refresh-cooking-balance', () => ({
	refreshCookingBalance: (...args: unknown[]) =>
		mockRefreshCookingBalance(...args),
}))
jest.mock('@/lib/cooking-share-credit', () => ({
	waitForCookingShareCredit: (...args: unknown[]) =>
		mockWaitForCookingShareCredit(...args),
}))
const withData = (data: unknown) => ({
	data,
	status: 200,
	statusText: 'OK',
	headers: {},
	config: { headers: new AxiosHeaders() },
})
jest.mock('sonner', () => ({
	toast: {
		info: jest.fn(),
		success: jest.fn(),
		warning: jest.fn(),
		error: jest.fn(),
	},
}))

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
	useCelebration: () => ({ showPostSuccess: mockShowPostSuccess }),
}))
jest.mock('@/services/cookingSession', () => ({
	getSessionById: jest.fn().mockResolvedValue({ success: false }),
	linkPostToSession: jest.fn().mockResolvedValue({ success: false }),
}))
jest.mock('@/services/post', () => ({
	createPost: jest.fn(),
	getCookingPost: jest.fn(),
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
	const mockPush = jest.fn()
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
		mockWaitForCookingShareCredit.mockResolvedValue({ kind: 'unverified' })
		sessionStorage.clear()
		mockUseRouter.mockReturnValue({
			replace: mockReplace,
			push: mockPush,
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
	;(process.env.COOK_SHARE_WIRE_TEST === '1' ? it.each : it.skip.each)([
		['linked', 'linked', 'completed', 'toastPostXpClaiming'],
		['linked with no reward', 'noReward', 'completed', 'toastPostXpClaiming'],
		['lost response, same post', 'timeout', 'posted', 'toastPostXpClaiming'],
		[
			'lost response, no reward inferred',
			'timeout',
			'postedZero',
			'toastPostXpClaiming',
		],
		[
			'already linked elsewhere',
			'alreadyLinked',
			'differentPost',
			'toastPostLinkUnverified',
		],
		['failed link', 'linkFailed', 'completed', 'toastPostLinkUnverified'],
		[
			'unavailable session',
			'notAttempted',
			'completed',
			'toastPostLinkNotAttempted',
		],
		['account changed during link', 'stale', 'posted', null],
	] as const)(
		'consumes serialized cook share response: %s',
		async (_case, outcome, readback, expectedToast) => {
			const path = process.env.COOK_SHARE_WIRE_RECEIPT
			if (!path) throw new Error('Missing monolith cook-share receipt')
			const wire = JSON.parse(readFileSync(path, 'utf8'))
			const actual = jest.requireActual<
				typeof import('@/services/cookingSession')
			>('@/services/cookingSession')
			jest.mocked(getSessionById).mockImplementation(actual.getSessionById)
			jest
				.mocked(linkPostToSession)
				.mockImplementation(actual.linkPostToSession)
			const get = jest
				.spyOn(api, 'get')
				.mockResolvedValueOnce(
					withData(
						outcome === 'notAttempted' ? wire.linkFailed : wire.completed,
					),
				)
				.mockResolvedValue(
					withData(
						readback === 'differentPost'
							? {
									...wire.posted,
									data: { ...wire.posted.data, postId: 'another-post' },
								}
							: readback === 'postedZero'
								? {
										...wire.posted,
										data: { ...wire.posted.data, remainingXpAwarded: 0 },
									}
								: wire[readback],
					),
				)
			let resolveLink: (result: ReturnType<typeof withData>) => void = () =>
				undefined
			const delayedLink = new Promise<ReturnType<typeof withData>>(resolve => {
				resolveLink = resolve
			})
			const post = jest.spyOn(api, 'post').mockImplementation(async () => {
				if (outcome === 'linked') return withData(wire.linked)
				if (outcome === 'noReward')
					return withData({
						...wire.linked,
						data: { ...wire.linked.data, xpAwarded: 0, badgesEarned: [] },
					})
				if (outcome === 'stale') return delayedLink
				if (outcome === 'timeout')
					throw new Error('Fixture connection lost after write')
				throw Object.assign(new Error('Fixture link rejected'), {
					response: withData(wire[outcome]),
				})
			})
			mockUseAuth.mockReturnValue({
				user: { userId: 'user-1' },
				isAuthenticated: true,
				isLoading: false,
				isHydrated: true,
			})
			mockUseSearchParams.mockReturnValue(
				new URLSearchParams({ session: 'session-1' }),
			)
			const clear = () => {
				get.mockRestore()
				post.mockRestore()
			}
			try {
				jest.mocked(guardContent).mockResolvedValue({
					success: true,
					statusCode: 200,
					data: { action: 'approve' },
				} as never)
				jest.mocked(createPost).mockResolvedValue({
					success: true,
					statusCode: 201,
					data: { id: 'post-1', xpEarned: 0 },
				} as never)
				const view = await renderPage()
				const editor = await screen.findByLabelText('postContentLabel')
				fireEvent.change(editor, {
					target: { value: 'An offline dish share.' },
				})
				const button = screen.getByTestId('post-composer-submit')
				await act(async () => {
					fireEvent.click(button)
					fireEvent.click(button)
				})
				if (outcome === 'stale') {
					expect(post).toHaveBeenCalledTimes(1)
					mockUseAuth.mockReturnValue({
						user: { userId: 'another-cook' },
						isAuthenticated: true,
						isLoading: false,
						isHydrated: true,
					})
					mockUseSearchParams.mockReturnValue(new URLSearchParams())
					await act(async () => {
						view.rerender(<CreatePostPage />)
						resolveLink(withData(wire.linked))
					})
					expect(mockShowPostSuccess).not.toHaveBeenCalled()
					expect(toast.warning).not.toHaveBeenCalled()
					expect(toast.success).not.toHaveBeenCalled()
					expect(mockPush).not.toHaveBeenCalled()
					expect(mockRefreshCookingBalance).not.toHaveBeenCalled()
					expect(get).toHaveBeenCalledTimes(1)
					expect(sessionStorage.getItem('newPost')).toBeNull()
					return
				}
				expect(mockShowPostSuccess).not.toHaveBeenCalled()
				expect(mockRefreshCookingBalance).not.toHaveBeenCalled()
				const toastMethod = toast.warning
				await waitFor(() =>
					expect(toastMethod).toHaveBeenCalledWith(expectedToast),
				)
				expect(button).toBeDisabled()
				expect(createPost).toHaveBeenCalledTimes(1)
				if (outcome === 'notAttempted') {
					expect(post).not.toHaveBeenCalled()
					expect(get).toHaveBeenCalledTimes(1)
				} else {
					expect(createPost).toHaveBeenCalledWith(
						expect.objectContaining({
							sessionId: 'session-1',
							postType: 'RECENT_COOK',
						}),
					)
					expect(post).toHaveBeenCalledTimes(1)
					expect(post.mock.calls[0]?.[0]).toMatch(/session-1\/link-post$/)
					expect(post.mock.calls[0]?.[1]).toEqual({ postId: 'post-1' })
					expect(get).toHaveBeenCalledTimes(
						outcome === 'linked' || outcome === 'noReward' ? 1 : 2,
					)
				}
				expect(mockPush).toHaveBeenCalledTimes(1)
				expect(mockPush).toHaveBeenCalledWith('/dashboard')
				expect(sessionStorage.getItem('newPost')).toBeNull()
				expect(sessionStorage.getItem('pendingPostLink')).toBeNull()
			} finally {
				clear()
			}
		},
	)

	it.each([
		[{ kind: 'recorded', creditedXp: 35 }, 'toastPostXpRecordedAmount', true],
		[{ kind: 'recorded', creditedXp: null }, 'toastPostXpRecorded', true],
		[{ kind: 'pending' }, 'toastPostXpPending', false],
		[{ kind: 'unverified' }, 'toastPostXpClaiming', false],
	] as const)(
		'uses the linked credit receipt after a manual share: %s',
		async (credit, message, recorded) => {
			mockWaitForCookingShareCredit.mockResolvedValue(credit)
			mockUseAuth.mockReturnValue({
				user: { userId: 'cook-1' },
				isAuthenticated: true,
				isLoading: false,
				isHydrated: true,
			})
			mockUseSearchParams.mockReturnValue(
				new URLSearchParams({ session: 'session-1' }),
			)
			jest.mocked(getSessionById).mockResolvedValue({
				success: true,
				data: {
					sessionId: 'session-1',
					status: 'completed',
					recipe: { title: 'Test dish' },
				},
			} as never)
			jest.mocked(guardContent).mockResolvedValue({
				success: true,
				data: { action: 'approve' },
			} as never)
			jest.mocked(createPost).mockResolvedValue({
				success: true,
				data: { id: 'post-1' },
			} as never)
			jest.mocked(linkPostToSession).mockResolvedValue({
				success: true,
				data: { sessionId: 'session-1', postId: 'post-1', xpAwarded: 999 },
			} as never)
			await renderPage()
			expect(await screen.findByText('Test dish')).toBeInTheDocument()
			fireEvent.change(screen.getByLabelText('postContentLabel'), {
				target: { value: 'My dish' },
			})
			fireEvent.click(screen.getByTestId('post-composer-submit'))
			await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/dashboard'))
			expect(createPost).toHaveBeenCalledTimes(1)
			expect(linkPostToSession).toHaveBeenCalledTimes(1)
			expect(mockWaitForCookingShareCredit).toHaveBeenCalledWith(
				'cook-1', 'session-1', 'post-1', expect.any(Function),
			)
			expect(recorded ? toast.success : toast.warning).toHaveBeenCalledWith(message)
			expect(mockRefreshCookingBalance).toHaveBeenCalledTimes(recorded ? 1 : 0)
		},
	)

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

	it.each([
		['matched', 'post-1'],
		['unresolved', null],
	] as const)(
		'recovers an uncertain cooking create: %s',
		async (_label, postId) => {
			mockUseAuth.mockReturnValue({
				user: { userId: 'cook-1' },
				isAuthenticated: true,
				isLoading: false,
				isHydrated: true,
			})
			mockUseSearchParams.mockReturnValue(
				new URLSearchParams({ session: 'session-1' }),
			)
			jest.mocked(getSessionById).mockResolvedValue({
				success: true,
				data: {
					sessionId: 'session-1',
					status: 'completed',
					recipe: { title: 'Test dish' },
				},
			} as never)
			jest.mocked(guardContent).mockResolvedValue({
				success: true,
				data: { action: 'approve' },
			} as never)
			jest.mocked(createPost).mockResolvedValue({
				success: false,
				statusCode: 500,
				message: '',
				cookCreationFailure: 'unknown',
			})
			jest
				.mocked(getCookingPost)
				.mockResolvedValue(
					postId ? { kind: 'found', postId } : { kind: 'unavailable' },
				)
			jest.mocked(linkPostToSession).mockResolvedValue({
				success: true,
				data: { sessionId: 'session-1', postId: 'post-1' },
			} as never)
			await renderPage()
			expect(await screen.findByText('Test dish')).toBeInTheDocument()
			fireEvent.change(screen.getByLabelText('postContentLabel'), {
				target: { value: 'Draft text' },
			})
			fireEvent.click(screen.getByTestId('post-composer-submit'))
			await waitFor(() =>
				expect(getCookingPost).toHaveBeenCalledWith('session-1', 'cook-1'),
			)
			expect(await screen.findByRole('status')).toHaveTextContent(
				postId ? 'cookPostRecovered' : 'cookPostPending',
			)
			expect(screen.getByTestId('post-composer-submit')).toBeDisabled()
			expect(screen.getByLabelText('postContentLabel')).toHaveValue(
				'Draft text',
			)
			expect(postDraftRepository.clear).not.toHaveBeenCalled()
			expect(createPost).toHaveBeenCalledTimes(1)
			expect(linkPostToSession).toHaveBeenCalledTimes(postId ? 1 : 0)
			if (postId)
				expect(linkPostToSession).toHaveBeenCalledWith('session-1', postId)
		},
	)

	it('does not turn an unverified cooking session into an ordinary post', async () => {
		mockUseAuth.mockReturnValue({
			user: { userId: 'cook-1' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-1' }),
		)
		jest.mocked(postDraftRepository.load).mockResolvedValue({
			sessionId: 'session-1',
			content: 'Draft',
			photos: [],
			updatedAt: Date.now(),
		})
		jest
			.mocked(getSessionById)
			.mockResolvedValueOnce({
				success: false,
				statusCode: 503,
				message: 'unavailable',
			})
			.mockResolvedValue({
				success: true,
				data: {
					sessionId: 'session-1',
					status: 'completed',
					recipe: { title: 'Test dish' },
				},
			} as never)
		await renderPage()
		await waitFor(() =>
			expect(screen.getByTestId('post-composer-submit')).toBeDisabled(),
		)
		fireEvent.click(screen.getByText('retryCookSession'))
		await waitFor(() =>
			expect(screen.getByTestId('post-composer-submit')).toBeEnabled(),
		)
		expect(createPost).not.toHaveBeenCalled()
	})

	it('automatically reconciles a restored draft and permits retry only after verified absence', async () => {
		mockUseAuth.mockReturnValue({
			user: { userId: 'cook-1' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-1' }),
		)
		jest.mocked(postDraftRepository.load).mockResolvedValue({
			sessionId: 'session-1',
			content: 'Draft',
			photos: [],
			updatedAt: Date.now(),
			pendingCookPost: true,
		})
		jest.mocked(getSessionById).mockResolvedValue({
			success: true,
			data: {
				sessionId: 'session-1',
				status: 'completed',
				recipe: { title: 'Test dish' },
			},
		} as never)
		jest
			.mocked(getCookingPost)
			.mockReset()
			.mockResolvedValueOnce({ kind: 'unavailable' })
			.mockResolvedValue({ kind: 'absent' })
		await renderPage()
		await waitFor(() => expect(getCookingPost).toHaveBeenCalledTimes(1))
		expect(screen.getByTestId('post-composer-submit')).toBeDisabled()
		await act(async () => {
			window.dispatchEvent(new Event('online'))
		})
		await waitFor(() =>
			expect(screen.getByTestId('post-composer-submit')).toBeEnabled(),
		)
		expect(createPost).not.toHaveBeenCalled()
	})

	it('retains the draft and resumes a lost link after an acknowledged create', async () => {
		mockUseAuth.mockReturnValue({
			user: { userId: 'cook-1' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-1' }),
		)
		jest.mocked(getSessionById).mockResolvedValue({
			success: true,
			data: {
				sessionId: 'session-1',
				status: 'completed',
				recipe: { title: 'Test dish' },
			},
		} as never)
		jest.mocked(guardContent).mockResolvedValue({
			success: true,
			data: { action: 'approve' },
		} as never)
		jest
			.mocked(createPost)
			.mockReset()
			.mockResolvedValue({
				success: true,
				statusCode: 201,
				data: { id: 'post-1' },
			} as never)
		jest
			.mocked(getCookingPost)
			.mockResolvedValue({ kind: 'found', postId: 'post-1' })
		jest
			.mocked(linkPostToSession)
			.mockReset()
			.mockRejectedValueOnce(new Error('timeout'))
			.mockResolvedValue({
				success: true,
				data: { sessionId: 'session-1', postId: 'post-1' },
			} as never)
		await renderPage()
		expect(await screen.findByText('Test dish')).toBeInTheDocument()
		fireEvent.change(screen.getByLabelText('postContentLabel'), {
			target: { value: 'Draft' },
		})
		fireEvent.click(screen.getByTestId('post-composer-submit'))
		await waitFor(() => expect(linkPostToSession).toHaveBeenCalledTimes(2))
		expect(linkPostToSession).toHaveBeenLastCalledWith('session-1', 'post-1')
		expect(postDraftRepository.clear).not.toHaveBeenCalled()
		expect(createPost).toHaveBeenCalledTimes(1)
	})

	it('ignores a late lookup after the owner changes', async () => {
		let finish!: (value: Awaited<ReturnType<typeof getCookingPost>>) => void
		mockUseAuth.mockReturnValue({
			user: { userId: 'cook-1' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(
			new URLSearchParams({ session: 'session-1' }),
		)
		jest.mocked(postDraftRepository.load).mockResolvedValueOnce({
			sessionId: 'session-1',
			content: 'Private draft',
			photos: [],
			updatedAt: Date.now(),
			pendingCookPost: true,
		})
		jest.mocked(getSessionById).mockResolvedValue({
			success: true,
			data: {
				sessionId: 'session-1',
				status: 'completed',
				recipe: { title: 'Test dish' },
			},
		} as never)
		jest
			.mocked(getCookingPost)
			.mockReset()
			.mockReturnValueOnce(
				new Promise(resolve => {
					finish = resolve
				}),
			)
		const { rerender } = await renderPage()
		await waitFor(() =>
			expect(getCookingPost).toHaveBeenCalledWith('session-1', 'cook-1'),
		)
		mockUseAuth.mockReturnValue({
			user: { userId: 'cook-2' },
			isAuthenticated: true,
			isLoading: false,
			isHydrated: true,
		})
		mockUseSearchParams.mockReturnValue(new URLSearchParams())
		await act(async () => {
			rerender(<CreatePostPage />)
		})
		await act(async () => {
			finish({ kind: 'found', postId: 'private-post' })
		})
		expect(linkPostToSession).not.toHaveBeenCalled()
		expect(screen.queryByRole('status')).not.toBeInTheDocument()
		expect(screen.getByLabelText('postContentLabel')).toHaveValue('')
	})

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
