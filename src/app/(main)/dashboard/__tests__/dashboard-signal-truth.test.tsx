import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import DashboardPage from '@/app/(main)/dashboard/DashboardClient'

const mockGetPendingSessions = jest.fn()
const mockGetFeedPosts = jest.fn()
const mockGetAllRecipes = jest.fn()
const mockRefreshCookingBalance = jest.fn()
jest.mock('@/lib/refresh-cooking-balance', () => ({
	refreshCookingBalance: (...args: unknown[]) =>
		mockRefreshCookingBalance(...args),
}))
let mockAuthUser: {
	userId: string
	statistics: {
		streakCount: number
		hoursUntilStreakBreaks: number
	}
} | null = {
	userId: 'user-1',
	statistics: {
		streakCount: 3,
		hoursUntilStreakBreaks: 12,
	},
}
let mockIsAuthenticated = true
let mockIsHydrated = true
let mockIsAuthLoading = false

jest.mock('@/hooks/useAuth', () => ({
	useAuth: () => ({
		user: mockAuthUser,
		isAuthenticated: mockIsAuthenticated,
		isHydrated: mockIsHydrated,
		isLoading: mockIsAuthLoading,
	}),
}))

jest.mock('@/services/cookingSession', () => ({
	getPendingSessions: (...args: unknown[]) => mockGetPendingSessions(...args),
}))

jest.mock('@/services/post', () => ({
	getFeedPosts: (...args: unknown[]) => mockGetFeedPosts(...args),
}))

jest.mock('@/services/recipe', () => ({
	getAllRecipes: (...args: unknown[]) => mockGetAllRecipes(...args),
}))

jest.mock('@/components/dashboard', () => ({
	DashboardCommandDeck: ({
		hasStreakAtRisk,
		pendingSessionCount,
	}: {
		hasStreakAtRisk: boolean
		pendingSessionCount?: number
	}) => (
		<div>
			<span data-testid='streak-risk'>{String(hasStreakAtRisk)}</span>
			<span data-testid='pending-count'>
				{pendingSessionCount === undefined
					? 'unknown'
					: String(pendingSessionCount)}
			</span>
		</div>
	),
	SeasonalBanner: () => null,
	SinceLastVisitCard: () => null,
	ActiveChallengesWidget: () => null,
	TonightsPick: () => null,
}))

jest.mock('@/components/cooking', () => ({
	ResumeCookingBanner: () => null,
	FriendsCookingNow: () => <div data-testid='friends-cooking-now' />,
}))

jest.mock('@/components/layout/PageContainer', () => ({
	PageContainer: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('@/components/layout/PageTransition', () => ({
	PageTransition: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('@/components/layout/PremiumSurface', () => ({
	PremiumSurface: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('@/components/ui/mesh-gradient', () => ({
	MeshGradient: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('@/i18n/hooks', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('next-intl', () => ({ useLocale: () => 'vi' }))

beforeEach(() => {
	jest.clearAllMocks()
	mockAuthUser = {
		userId: 'user-1',
		statistics: {
			streakCount: 3,
			hoursUntilStreakBreaks: 12,
		},
	}
	mockIsAuthenticated = true
	mockIsHydrated = true
	mockIsAuthLoading = false
	mockGetFeedPosts.mockResolvedValue({
		success: true,
		statusCode: 200,
		data: [],
	})
	mockGetAllRecipes.mockResolvedValue({ success: true, data: [] })
})

describe('dashboard signal truth', () => {
	it('links distinct published recipes by original id and excludes missing covers', async () => {
		mockGetPendingSessions.mockResolvedValue({ success: true, data: [] })
		mockGetAllRecipes.mockResolvedValue({
			success: true,
			data: [
				{
					id: 'r1',
					title: 'Soup',
					recipeStatus: 'PUBLISHED',
					coverImageUrl: ['/soup.jpg'],
					author: { userId: 'other' },
				},
				{
					id: 'r1',
					title: 'Soup',
					recipeStatus: 'PUBLISHED',
					coverImageUrl: ['/soup.jpg'],
					author: { userId: 'other' },
				},
				{
					id: 'draft',
					title: 'Draft',
					recipeStatus: 'DRAFT',
					coverImageUrl: ['/draft.jpg'],
					author: { userId: 'other' },
				},
				{
					id: 'r2',
					title: 'No cover',
					recipeStatus: 'PUBLISHED',
					coverImageUrl: [],
					author: { userId: 'other' },
				},
				{
					id: 'own',
					title: 'Own',
					recipeStatus: 'PUBLISHED',
					coverImageUrl: ['/own.jpg'],
					author: { userId: 'user-1' },
				},
			],
		})
		const { container } = render(<DashboardPage />)
		await waitFor(() =>
			expect(container.querySelector('a[href="/recipes/r1"]')).toBeTruthy(),
		)
		expect(container.querySelectorAll('a[href="/recipes/r1"]')).toHaveLength(1)
		expect(container.querySelector('a[href="/recipes/draft"]')).toBeNull()
		expect(container.querySelector('a[href="/recipes/r2"]')).toBeNull()
		expect(container.querySelector('a[href="/recipes/own"]')).toBeNull()
	})

	it('uses only matching published recipe covers for photo-less public posts', async () => {
		mockGetPendingSessions.mockResolvedValue({ success: true, data: [] })
		mockGetFeedPosts.mockResolvedValue({
			success: true,
			data: [
				{
					id: 'a',
					recipeId: 'r1',
					recipeTitle: 'Soup',
					createdAt: '2026-01-01',
				},
				{
					id: 'b',
					recipeId: 'r1',
					recipeTitle: 'Soup',
					createdAt: '2026-01-02',
				},
				{
					id: 'c',
					recipeId: 'private',
					recipeTitle: 'Private',
					isPrivateRecipe: true,
				},
				{
					id: 'd',
					recipeId: 'r2',
					recipeTitle: 'Other',
					photoUrls: ['/post.jpg'],
				},
			],
		})
		mockGetAllRecipes.mockResolvedValue({
			success: true,
			data: [
				{
					id: 'wrong',
					recipeStatus: 'PUBLISHED',
					coverImageUrl: ['/wrong.jpg'],
				},
				{ id: 'r1', recipeStatus: 'PUBLISHED', coverImageUrl: ['/soup.jpg'] },
			],
		})
		const { container } = render(<DashboardPage />)
		await waitFor(() => expect(mockGetAllRecipes).toHaveBeenCalled())
		await waitFor(() => {
			expect(container.querySelectorAll('img[src*="soup.jpg"]')).toHaveLength(1)
		})
		expect(screen.getByText('recentActivityMorePosts')).toBeTruthy()
		expect(container.querySelector('a[href="/post/b"]')).toBeTruthy()
		expect(container.querySelector('a[href="/post/a"]')).toBeTruthy()
		expect(
			container.querySelector('a[href^="/post/"]')?.getAttribute('href'),
		).toBe('/post/b')
		expect(container.querySelector('img[src*="post.jpg"]')).toBeTruthy()
		expect(container.querySelector('img[src*="wrong.jpg"]')).toBeNull()
	})

	it('waits for validated auth before surfacing live friend cooking', async () => {
		mockGetPendingSessions.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [],
		})
		mockIsHydrated = false
		mockIsAuthLoading = true

		const { rerender } = render(<DashboardPage />)

		expect(screen.queryByTestId('friends-cooking-now')).toBeNull()
		expect(mockRefreshCookingBalance).not.toHaveBeenCalled()

		mockIsHydrated = true
		mockIsAuthLoading = false
		rerender(<DashboardPage />)

		expect(screen.getByTestId('friends-cooking-now')).toBeTruthy()
		expect(mockRefreshCookingBalance).toHaveBeenCalledTimes(1)
		expect(mockRefreshCookingBalance).toHaveBeenCalledWith('user-1', 'entry')
		await screen.findByText('recentActivityEmptyTitle')

		mockAuthUser = null
		mockIsAuthenticated = false
		rerender(<DashboardPage />)

		expect(screen.queryByTestId('friends-cooking-now')).toBeNull()
		expect(mockRefreshCookingBalance).toHaveBeenCalledTimes(1)
	})

	it('passes completed sessions and backend streak urgency to the command deck', async () => {
		mockGetPendingSessions.mockResolvedValue({
			success: true,
			statusCode: 200,
			data: [{ id: 'session-1' }, { id: 'session-2' }],
		})

		render(<DashboardPage />)

		expect(screen.getByTestId('streak-risk').textContent).toBe('true')
		await waitFor(() => {
			expect(screen.getByTestId('pending-count').textContent).toBe('2')
		})
		expect(mockGetPendingSessions).toHaveBeenCalledWith({ timeoutMs: 5000 })
	})

	it('keeps pending state unknown when the API rejects the request', async () => {
		mockGetPendingSessions.mockResolvedValue({
			success: false,
			statusCode: 503,
			message: 'unavailable',
		})

		render(<DashboardPage />)

		await waitFor(() => {
			expect(mockGetPendingSessions).toHaveBeenCalledTimes(1)
		})
		expect(screen.getByTestId('pending-count').textContent).toBe('unknown')
	})
})
