import React from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { CookLauncherClient } from './CookLauncherClient'

const mockReplace = jest.fn()
const mockResumeExistingSession = jest.fn()
const mockOpenCookingPanel = jest.fn()
const mockExpandCookingPanel = jest.fn()
const mockGetTonightsPick = jest.fn()
const mockGetTrendingRecipes = jest.fn()
let mockAuth = {
	isAuthenticated: true,
	isHydrated: true,
	isLoading: false,
	isLoggingOut: false,
	user: { userId: 'owner-a' },
}

jest.mock('next/navigation', () => ({
	useRouter: () => ({ replace: mockReplace }),
}))
jest.mock('next/link', () => ({
	__esModule: true,
	default: ({
		children,
		href,
		...props
	}: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
		<a href={typeof href === 'string' ? href : '#'} {...props}>
			{children}
		</a>
	),
}))
jest.mock('next/image', () => ({
	__esModule: true,
	default: ({
		fill: _fill,
		sizes: _sizes,
		...props
	}: React.ImgHTMLAttributes<HTMLImageElement> & {
		fill?: boolean
		sizes?: string
	}) => <img {...props} />,
}))
jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: Record<string, unknown>) =>
		values ? `${key}:${JSON.stringify(values)}` : key,
}))
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }))
jest.mock('@/store/authStore', () => ({
	useAuthStore: { getState: () => mockAuth },
}))
jest.mock('@/store/cookingStore', () => ({
	useCookingStore: () => ({
		session: null,
		resumeExistingSession: mockResumeExistingSession,
	}),
}))
jest.mock('@/store/uiStore', () => ({
	useUiStore: () => ({
		openCookingPanel: mockOpenCookingPanel,
		expandCookingPanel: mockExpandCookingPanel,
	}),
}))
jest.mock('@/services/recipe', () => ({
	getTonightsPick: (...args: unknown[]) => mockGetTonightsPick(...args),
	getTrendingRecipes: (...args: unknown[]) => mockGetTrendingRecipes(...args),
}))
jest.mock('@/components/layout/PageContainer', () => ({
	PageContainer: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
}))
jest.mock('@/components/layout/PageTransition', () => ({
	PageTransition: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
}))
jest.mock('@/lib/types/recipe', () => ({
	formatCookingTime: (minutes: number) => `${minutes} min`,
	getRecipeImage: () => '/recipe-test.jpg',
	getTotalTime: () => 15,
}))
jest.mock('@/lib/apiUtils', () => ({ difficultyToDisplay: () => 'Easy' }))

const deferred = <T,>() => {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(res => {
		resolve = res
	})
	return { promise, resolve }
}

const recipe = (id: string, title: string) => ({
	id,
	title,
	description: `${title} description`,
	difficulty: 'EASY',
	xpReward: 0,
})

const success = (data: unknown) => ({ success: true, statusCode: 200, data })

const settleSessionCheck = async () => {
	await act(async () => {
		await Promise.resolve()
	})
}

beforeEach(() => {
	jest.clearAllMocks()
	mockAuth = {
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		isLoggingOut: false,
		user: { userId: 'owner-a' },
	}
	mockResumeExistingSession.mockResolvedValue(false)
	mockGetTonightsPick.mockResolvedValue(
		success({ recipe: recipe('tonight-1', "Tonight's recipe") }),
	)
	mockGetTrendingRecipes.mockResolvedValue(
		success([recipe('trend-1', 'Trending recipe')]),
	)
})

describe('CookLauncherClient recommendation loading', () => {
	it('shows trending recipes as soon as they arrive while Tonight’s Pick is pending, then merges without duplicates', async () => {
		const pick = deferred<ReturnType<typeof success>>()
		const trending = deferred<ReturnType<typeof success>>()
		mockGetTonightsPick.mockReturnValue(pick.promise)
		mockGetTrendingRecipes.mockReturnValue(trending.promise)

		render(<CookLauncherClient />)
		await settleSessionCheck()

		await act(async () => {
			trending.resolve(
				success([
					recipe('shared-1', 'Trending recipe'),
					recipe('trend-2', 'Second trend'),
				]),
			)
			await trending.promise
		})

		const availableRecipe = screen.queryByRole('heading', {
			name: 'Trending recipe',
		})

		await act(async () => {
			pick.resolve(success({ recipe: recipe('shared-1', 'Tonight’s version') }))
			await pick.promise
		})

		expect(availableRecipe).toBeTruthy()
		expect(
			await screen.findByRole('heading', { name: 'Tonight’s version' }),
		).toBeTruthy()
		expect(screen.getByText('Second trend')).toBeTruthy()
		expect(screen.getAllByRole('link', { name: /Second trend/ })).toHaveLength(
			1,
		)
	})

	it('keeps the focused preview destination stable when a late pick arrives', async () => {
		const pick = deferred<ReturnType<typeof success>>()
		mockGetTonightsPick.mockReturnValue(pick.promise)
		mockGetTrendingRecipes.mockResolvedValue(
			success([
				recipe('trend-1', 'Trending recipe'),
				recipe('trend-2', 'Second trend'),
			]),
		)

		render(<CookLauncherClient />)
		const previewLink = await screen.findByRole('link', {
			name: 'cookLauncherPreviewRecipe',
		})
		previewLink.focus()

		await act(async () => {
			pick.resolve(success({ recipe: recipe('tonight-1', "Tonight's recipe") }))
			await pick.promise
		})

		expect(await screen.findByText("Tonight's recipe")).toBeTruthy()
		expect(document.activeElement).toBe(previewLink)
		expect(previewLink).toHaveAttribute('href', '/recipes/trend-1')
	})

	it('keeps available trending recipes when the personalized request fails', async () => {
		mockGetTonightsPick.mockRejectedValue(
			new Error('optional recommendation unavailable'),
		)
		mockGetTrendingRecipes.mockResolvedValue(
			success([recipe('trend-1', 'Trending recipe')]),
		)

		render(<CookLauncherClient />)

		expect(
			await screen.findByRole('heading', { name: 'Trending recipe' }),
		).toBeTruthy()
		expect(screen.queryByText('cookLauncherRecipeLoadFailed')).toBeNull()
	})

	it('shows a true empty state when both sources succeed without recipes', async () => {
		mockGetTonightsPick.mockResolvedValue(success({ recipe: null }))
		mockGetTrendingRecipes.mockResolvedValue(success([]))

		render(<CookLauncherClient />)

		expect(await screen.findByText('cookLauncherNoRecipeDesc')).toBeTruthy()
		expect(screen.queryByText('cookLauncherRecipeLoadFailed')).toBeNull()
	})

	it('shows unavailable only when all recipe sources settle empty and at least one failed', async () => {
		mockGetTonightsPick.mockRejectedValue(new Error('pick unavailable'))
		mockGetTrendingRecipes.mockResolvedValue({
			success: false,
			statusCode: 503,
			data: [],
		})

		render(<CookLauncherClient />)

		expect(await screen.findByText('cookLauncherRecipeLoadFailed')).toBeTruthy()
	})

	it('clears recipe suggestions on logout and ignores late responses from the signed-in request', async () => {
		const pick = deferred<ReturnType<typeof success>>()
		const trending = deferred<ReturnType<typeof success>>()
		mockGetTonightsPick.mockReturnValue(pick.promise)
		mockGetTrendingRecipes.mockReturnValue(trending.promise)

		const view = render(<CookLauncherClient />)
		await settleSessionCheck()

		mockAuth = { ...mockAuth, isAuthenticated: false }
		view.rerender(<CookLauncherClient />)

		await act(async () => {
			trending.resolve(success([recipe('trend-1', 'Trending recipe')]))
			pick.resolve(success({ recipe: recipe('tonight-1', "Tonight's recipe") }))
			await Promise.all([trending.promise, pick.promise])
		})

		await waitFor(() => {
			expect(
				screen.queryByRole('heading', { name: 'Trending recipe' }),
			).toBeNull()
			expect(
				screen.queryByRole('heading', { name: "Tonight's recipe" }),
			).toBeNull()
		})
	})
})
