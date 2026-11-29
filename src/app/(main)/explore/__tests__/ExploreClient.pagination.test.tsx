import { act, render, screen, waitFor } from '@testing-library/react'
import ExplorePage from '../ExploreClient'
import { unifiedSearch } from '@/services/search'

jest.mock('next/navigation', () => ({
	useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
	useSearchParams: () => new URLSearchParams('q=noodles'),
}))
jest.mock('@/i18n/hooks', () => {
	const translate = (key: string) => key
	return { useTranslations: () => translate }
})
jest.mock('@/services/search', () => ({
	unifiedSearch: jest.fn(),
	autocompleteSearch: jest.fn().mockResolvedValue({ success: true, data: {} }),
	getTrendingSearches: jest.fn().mockResolvedValue({ success: true, data: [] }),
}))
jest.mock('@/services/recipe', () => ({
	getAllRecipes: jest.fn(),
	getTrendingRecipes: jest.fn(),
	toggleSaveRecipe: jest.fn(),
}))
jest.mock('@/services/post', () => ({
	getFeedPosts: jest.fn().mockResolvedValue({ success: true, data: [] }),
}))
jest.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }))
jest.mock('@/hooks/useAuthActionGuard', () => ({
	useAuthActionGuard: () => ({ requireAuth: () => false }),
}))
jest.mock('@/components/layout/PageContainer', () => ({
	PageContainer: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
}))
jest.mock('@/components/layout/PageTransition', () => ({
	PageTransition: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}))
jest.mock('@/components/explore/ExploreCommandDeck', () => ({
	ExploreCommandDeck: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
}))
jest.mock('@/components/explore/ExploreContextRail', () => ({
	ExploreContextRail: () => null,
}))
jest.mock('@/components/shared/RecipeFiltersSheet', () => ({
	RecipeFiltersSheet: () => null,
}))
jest.mock('@/components/shared', () => ({ EmptyStateGamified: () => null }))
jest.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }))
jest.mock('@/components/ui/skeleton', () => ({ Skeleton: () => <div /> }))
jest.mock('@/components/recipe', () => ({
	RecipeCardEnhanced: ({ id, title }: { id: string; title: string }) => (
		<article data-testid='recipe-card' data-recipe-id={id}>
			<a href={`/recipes/${id}`}>{title}</a>
		</article>
	),
	RecipeCardSkeleton: () => <div />,
}))
jest.mock('@/components/social/PostCard', () => ({ PostCard: () => null }))
jest.mock('@/components/ui/stagger-animation', () => ({
	StaggerContainer: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	staggerItemVariants: {},
}))
jest.mock('framer-motion', () => {
	const React = require('react')
	const motion: Record<
		string,
		React.ForwardRefExoticComponent<
			React.HTMLAttributes<HTMLElement> & React.RefAttributes<HTMLElement>
		>
	> = {}
	for (const tag of ['div', 'button', 'span']) {
		const element = React.forwardRef(function MockMotionElement(
			{ children, ...props }: React.HTMLAttributes<HTMLElement>,
			ref: React.Ref<HTMLElement>,
		) {
			return React.createElement(tag, { ...props, ref }, children)
		})
		element.displayName = `MockMotion${tag}`
		motion[tag] = element
	}
	return {
		motion,
		AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
	}
})
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock('@/lib/eventTracker', () => ({ trackEvent: jest.fn() }))
jest.mock('@/lib/dev-log', () => ({ logDevError: jest.fn() }))

const observerCallbacks: IntersectionObserverCallback[] = []
class ControlledIntersectionObserver {
	constructor(callback: IntersectionObserverCallback) {
		observerCallbacks.push(callback)
	}
	observe() {}
	disconnect() {}
	unobserve() {}
}

function page(ids: string[], found: number) {
	return {
		success: true,
		data: {
			recipes: {
				found,
				hits: ids.map(id => ({
					document: {
						id,
						title: `Recipe ${id}`,
						authorId: 'author',
						cookCount: 0,
						xpReward: 0,
					},
				})),
			},
		},
	}
}

async function intersectLatestSentinel() {
	const callback = observerCallbacks[observerCallbacks.length - 1]
	await act(async () => {
		callback(
			[{ isIntersecting: true } as IntersectionObserverEntry],
			{} as IntersectionObserver,
		)
		await new Promise(resolve => setTimeout(resolve, 0))
	})
}

describe('Explore paginated recipe results', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		sessionStorage.clear()
		observerCallbacks.length = 0
		Object.defineProperty(globalThis, 'IntersectionObserver', {
			configurable: true,
			value: ControlledIntersectionObserver,
		})
	})

	it('continues by unique displayed recipes when result pages overlap', async () => {
		const search = unifiedSearch as jest.Mock
		search.mockImplementation(
			(
				_query: string,
				_type: string,
				_limit: number,
				requestedPage: number,
			) => {
				if (requestedPage === 1) {
					return Promise.resolve(
						page(
							Array.from({ length: 12 }, (_, i) => `r${i + 1}`),
							24,
						),
					)
				}
				if (requestedPage === 2) {
					return Promise.resolve(
						page(
							[
								'r10',
								'r11',
								'r12',
								'r13',
								'r14',
								'r15',
								'r16',
								'r17',
								'r18',
								'r18',
								'r19',
								'r20',
							],
							24,
						),
					)
				}
				return Promise.resolve(page(['r21', 'r22', 'r23', 'r24'], 24))
			},
		)

		render(<ExplorePage />)
		await waitFor(() =>
			expect(screen.getAllByTestId('recipe-card')).toHaveLength(12),
		)
		await intersectLatestSentinel()
		await waitFor(() =>
			expect(screen.getAllByTestId('recipe-card')).toHaveLength(20),
		)
		const displayed = screen.getAllByTestId('recipe-card')
		expect(
			new Set(displayed.map(card => card.getAttribute('data-recipe-id'))).size,
		).toBe(20)
		expect(
			search.mock.calls.some(([, , , requestedPage]) => requestedPage === 3),
		).toBe(false)
		await intersectLatestSentinel()
		await waitFor(() =>
			expect(screen.getAllByTestId('recipe-card')).toHaveLength(24),
		)
		expect(
			search.mock.calls.some(([, , , requestedPage]) => requestedPage === 3),
		).toBe(true)
		expect(screen.getByText('Recipe r24')).toBeInTheDocument()
	}, 15000)
})
