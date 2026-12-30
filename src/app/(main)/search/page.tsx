'use client'
import { useLocale, useTranslations } from 'next-intl'

import {
	useState,
	useEffect,
	useRef,
	useMemo,
	Suspense,
	useTransition,
} from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
	BookOpen,
	Users,
	Image as ImageIcon,
	Star,
	Clock,
	Flame,
	Heart,
	Bookmark,
	Search,
	ArrowLeft,
	Sparkles,
	X,
	History,
	TrendingUp,
	Loader2,
} from 'lucide-react'
import Image, { type ImageProps } from 'next/image'
import Link from 'next/link'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageTransition } from '@/components/layout/PageTransition'
import { EmptyStateGamified } from '@/components/shared'
import { FeedTabBar, type TabItem } from '@/components/shared/FeedTabBar'
import { VerifiedBadge } from '@/components/shared/VerifiedBadge'
import {
	StaggerContainer,
	staggerItemVariants,
} from '@/components/ui/stagger-animation'
import { safeRecipeImageSrc } from '@/lib/imageSafety'
import { getImageDeliveryProps } from '@/lib/imageOptimization'
import { cn } from '@/lib/utils'
import {
	TRANSITION_SPRING,
	BUTTON_HOVER,
	BUTTON_TAP,
	CARD_FEED_HOVER,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
	DURATION_S,
} from '@/lib/motion'
import {
	autocompleteSearch,
	getTrendingSearches,
	unifiedSearch,
} from '@/services/search'
import { toggleFollow } from '@/services/social'
import { toggleSaveRecipe } from '@/services/recipe'
import { type SearchType, UserSearchDoc } from '@/lib/types/search'
import {
	toPostSearchResult,
	toRecipeSearchResult,
	type PostSearchResult,
	type RecipeSearchResult,
} from '@/lib/search-result'
import { logDevError } from '@/lib/dev-log'
import { trackEvent, trackSearch } from '@/lib/eventTracker'
import { ErrorState } from '@/components/ui/error-state'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { useAuthActionGuard } from '@/hooks/useAuthActionGuard'
import { useAuth } from '@/hooks/useAuth'
import { SearchCommandDeck } from '@/components/search/SearchCommandDeck'
import { DishPhotoRecipeSearch } from '@/components/search/DishPhotoRecipeSearch'
import {
	formatPositiveSocialCount,
	isPositiveSocialMetric,
} from '@/lib/positive-social-proof'
import { getSearchSuggestionLabels } from '@/lib/search-suggestions'
import {
	localizedRecipeDifficulty,
	localizedRecipeTitle,
	reviewedRecipeSearchQuery,
} from '@/lib/recipe-localization'
import {
	hasMoreSearchResults,
	mergeUniqueSearchResults,
} from '@/lib/search-pagination'
import { createAsyncRequestAuthority } from '@/lib/async-request-authority'

type SearchTab = 'recipes' | 'people' | 'posts'

const SEARCH_TYPE_BY_TAB: Record<SearchTab, SearchType> = {
	recipes: 'recipes',
	people: 'users',
	posts: 'posts',
}

interface PersonResult {
	id: string
	displayName: string
	username: string
	avatarUrl: string
	bio: string
	isFollowing?: boolean
	isVerified?: boolean
}

import {
	getRecentSearches,
	addRecentSearch,
	removeRecentSearch,
} from '@/lib/recentSearches'

const TRENDING_TERM_ICON_CLASSES = [
	'bg-info/10 text-info',
	'bg-error/10 text-error',
	'bg-xp/10 text-xp',
	'bg-warning/10 text-warning',
]

function mapTrendingTerms(terms: string[]): Array<{
	term: string
	icon: React.ComponentType<{ className?: string }>
	iconClass: string
}> {
	return terms.map((term, index) => ({
		term,
		icon: TrendingUp,
		iconClass:
			TRENDING_TERM_ICON_CLASSES[index % TRENDING_TERM_ICON_CLASSES.length],
	}))
}

function SearchResultImage({
	src,
	fallbackSrc = '/placeholder-recipe.svg',
	onError,
	...props
}: Omit<ImageProps, 'src'> & {
	src: string
	fallbackSrc?: string
}) {
	const [currentSrc, setCurrentSrc] = useState(
		safeRecipeImageSrc(src || fallbackSrc),
	)
	const [hasError, setHasError] = useState(false)
	const imageDelivery = getImageDeliveryProps(currentSrc || fallbackSrc || '', {
		width: 800,
	})

	useEffect(() => {
		setCurrentSrc(safeRecipeImageSrc(src || fallbackSrc))
		setHasError(false)
	}, [fallbackSrc, src])

	return (
		<Image
			{...props}
			src={imageDelivery.src}
			unoptimized={imageDelivery.unoptimized}
			onError={event => {
				onError?.(event)
				if (!hasError) {
					setHasError(true)
					setCurrentSrc(fallbackSrc)
				}
			}}
		/>
	)
}

const RecipeResultCard = ({ recipe }: { recipe: RecipeSearchResult }) => {
	const locale = useLocale()
	const displayTitle = recipe.description
		? localizedRecipeTitle(recipe.title, locale, recipe.description)
		: recipe.title
	const [saved, setSaved] = useState(recipe.isSaved)
	const { requireAuth } = useAuthActionGuard()
	const t = useTranslations('search')
	const formattedCookCount = formatPositiveSocialCount(recipe.cookCount)
	const hasMetadata =
		isPositiveSocialMetric(recipe.rating) ||
		recipe.cookTimeMinutes !== undefined ||
		recipe.difficulty !== undefined
	const hasFooter = Boolean(recipe.author || formattedCookCount)

	const handleSave = async (e: React.MouseEvent) => {
		e.preventDefault()
		e.stopPropagation()
		if (!requireAuth(t('authActionSave'))) return
		const prev = saved
		setSaved(!prev)
		try {
			const res = await toggleSaveRecipe(recipe.id)
			if (res.success && res.data) {
				setSaved(res.data.isSaved)
				toast.success(res.data.isSaved ? t('recipeSaved') : t('recipeUnsaved'))
			} else {
				setSaved(prev)
				toast.error(t('failedToSave'))
			}
		} catch {
			setSaved(prev)
			toast.error(t('failedToSave'))
		}
	}

	return (
		<motion.div
			variants={staggerItemVariants}
			whileHover={CARD_FEED_HOVER}
			transition={TRANSITION_SPRING}
		>
			<Link
				href={`/recipes/${recipe.id}`}
				className='group block overflow-hidden rounded-2xl border border-border-subtle bg-bg-card transition-shadow hover:shadow-warm'
			>
				<div className='relative h-44 w-full overflow-hidden'>
					<SearchResultImage
						src={recipe.imageUrl || '/placeholder-recipe.svg'}
						alt={displayTitle}
						fill
						sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
						className='object-cover transition-transform duration-300 group-hover:scale-105'
					/>
				</div>
				<div className='p-4'>
					<div className='mb-3 flex items-start justify-between gap-2'>
						<h4 className='flex-1 text-base font-bold leading-snug text-text-primary'>
							{displayTitle}
						</h4>
						<motion.button
							type='button'
							onClick={handleSave}
							whileHover={ICON_BUTTON_HOVER}
							whileTap={ICON_BUTTON_TAP}
							aria-label={saved ? t('unsaveRecipe') : t('saveRecipe')}
							className={cn(
								'flex size-8 flex-shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
								saved
									? 'bg-brand/10 text-brand'
									: 'text-text-secondary hover:bg-bg-hover hover:text-brand',
							)}
						>
							<Bookmark className={cn('size-4', saved && 'fill-current')} />
						</motion.button>
					</div>

					{hasMetadata && (
						<div
							className={cn(
								'flex items-center gap-4 pb-3',
								hasFooter && 'mb-3 border-b border-border-subtle',
							)}
						>
							{isPositiveSocialMetric(recipe.rating) && (
								<div className='flex items-center gap-1 text-warning'>
									<Star className='size-3.5 fill-current' />
									<span className='text-caption font-semibold'>
										{recipe.rating.toFixed(1)}
									</span>
								</div>
							)}
							{recipe.cookTimeMinutes !== undefined && (
								<div className='flex items-center gap-1 text-text-secondary'>
									<Clock className='size-3.5' />
									<span className='text-caption'>
										{t('minutes', { count: recipe.cookTimeMinutes })}
									</span>
								</div>
							)}
							{recipe.difficulty !== undefined && (
								<div className='flex items-center gap-1 text-text-secondary'>
									<Flame className='size-3.5' />
									<span className='text-caption'>
										{localizedRecipeDifficulty(recipe.difficulty, locale)}
									</span>
								</div>
							)}
						</div>
					)}

					{hasFooter && (
						<div className='flex items-center justify-between gap-3'>
							{recipe.author && (
								<div className='flex min-w-0 items-center gap-2'>
									<Avatar size='xs'>
										{recipe.author.avatarUrl && (
											<AvatarImage
												src={recipe.author.avatarUrl}
												alt={recipe.author.name}
											/>
										)}
										<AvatarFallback>
											{recipe.author.name.slice(0, 2).toUpperCase()}
										</AvatarFallback>
									</Avatar>
									<span className='truncate text-caption text-text-secondary'>
										{recipe.author.name}
									</span>
								</div>
							)}
							{formattedCookCount && (
								<span className='flex-shrink-0 tabular-nums text-xs font-semibold text-text-secondary'>
									{formattedCookCount}{' '}
									{t('cookUnit', { count: recipe.cookCount })}
								</span>
							)}
						</div>
					)}
				</div>
			</Link>
		</motion.div>
	)
}

const PersonResultCard = ({ person }: { person: PersonResult }) => {
	const [following, setFollowing] = useState(person.isFollowing)
	const followLockRef = useRef(false)
	const { requireAuth } = useAuthActionGuard()
	const t = useTranslations('search')

	const handleFollow = async () => {
		if (!requireAuth(t('authActionFollow'))) return
		if (followLockRef.current) return
		followLockRef.current = true
		const prev = following
		setFollowing(!prev)
		trackEvent('USER_FOLLOWED', person.id, 'user', { followed: !prev })
		try {
			const res = await toggleFollow(person.id)
			if (res.success && res.data) {
				setFollowing(res.data.isFollowing)
				toast.success(
					res.data.isFollowing
						? t('nowFollowing', { username: person.username })
						: t('unfollowed', { username: person.username }),
				)
			} else {
				setFollowing(prev)
				toast.error(t('failedToFollow'))
			}
		} catch {
			setFollowing(prev)
			toast.error(t('failedToFollow'))
		} finally {
			followLockRef.current = false
		}
	}

	return (
		<motion.div
			variants={staggerItemVariants}
			className='flex items-center gap-4 rounded-2xl border border-border-subtle bg-bg-card p-4 transition-shadow hover:shadow-card'
		>
			<Avatar size='lg' className='size-14 flex-shrink-0'>
				<AvatarImage src={person.avatarUrl} alt={person.displayName} />
				<AvatarFallback>
					{person.displayName
						?.split(' ')
						.map(n => n[0])
						.join('')
						.toUpperCase()
						.slice(0, 2) || '??'}
				</AvatarFallback>
			</Avatar>
			<div className='min-w-0 flex-1'>
				<p className='flex items-center gap-1 text-base font-bold text-text-primary'>
					{person.displayName}
					{person.isVerified && <VerifiedBadge size='sm' />}
				</p>
				<p className='text-sm text-text-secondary'>@{person.username}</p>
				<p className='mt-1 truncate text-caption text-text-secondary'>
					{person.bio}
				</p>
			</div>
			<motion.button
				type='button'
				onClick={handleFollow}
				whileHover={BUTTON_HOVER}
				whileTap={BUTTON_TAP}
				className={cn(
					'flex-shrink-0 rounded-full px-5 py-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
					following
						? 'border-2 border-border-subtle bg-bg-elevated text-text-primary hover:border-error hover:bg-error/5 hover:text-error'
						: 'bg-brand text-white',
				)}
			>
				{following ? t('following') : t('follow')}
			</motion.button>
		</motion.div>
	)
}

const PostResultCard = ({ post }: { post: PostSearchResult }) => {
	const t = useTranslations('search')
	const formattedLikeCount = formatPositiveSocialCount(post.likeCount)
	const resultText = post.caption || post.recipeTitle || t('postResult')

	return (
		<motion.div variants={staggerItemVariants}>
			<Link
				href={`/post/${post.id}`}
				className='group flex gap-3 rounded-2xl border border-border-subtle bg-bg-card p-3 transition-shadow hover:shadow-card'
			>
				{post.imageUrl && (
					<div className='relative size-20 flex-shrink-0 overflow-hidden rounded-xl'>
						<SearchResultImage
							src={post.imageUrl}
							alt={t('postImageAlt', {
								author: post.author?.name ?? t('communityMember'),
							})}
							fill
							sizes='80px'
							className='object-cover transition-transform duration-300 group-hover:scale-105'
						/>
					</div>
				)}
				<div className='min-w-0 flex-1'>
					{post.author && (
						<div className='mb-1 flex items-center gap-2'>
							<Avatar size='xs'>
								{post.author.avatarUrl && (
									<AvatarImage
										src={post.author.avatarUrl}
										alt={post.author.name}
									/>
								)}
								<AvatarFallback>
									{post.author.name.slice(0, 2).toUpperCase()}
								</AvatarFallback>
							</Avatar>
							<span className='truncate text-sm font-semibold text-text-primary'>
								{post.author.name}
							</span>
						</div>
					)}
					<p className='line-clamp-2 text-caption text-text-secondary'>
						{resultText}
					</p>
					{formattedLikeCount && (
						<p className='mt-1 flex items-center gap-1 tabular-nums text-xs text-text-secondary'>
							<Heart className='size-3 text-error' aria-hidden='true' />
							<span>
								{formattedLikeCount} {t('likeUnit', { count: post.likeCount })}
							</span>
						</p>
					)}
				</div>
			</Link>
		</motion.div>
	)
}

const transformUserDoc = (doc: UserSearchDoc): PersonResult => ({
	id: doc.id,
	displayName: doc.displayName || doc.firstName || doc.username,
	username: doc.username,
	avatarUrl: doc.avatarUrl || '/placeholder-avatar.svg',
	bio: doc.bio || '',
	isVerified: doc.isVerified,
})

function SearchContent() {
	const [photoEnabled, setPhotoEnabled] = useState(false)
	const router = useRouter()
	const searchParams = useSearchParams()
	const t = useTranslations('search')
	const searchSuggestions = [
		t('suggestionPasta'),
		t('suggestionChicken'),
		t('suggestionVegan'),
		t('suggestionQuickMeals'),
		t('suggestionDesserts'),
		t('suggestionBreakfast'),
		t('suggestionSoup'),
		t('suggestionSalad'),
		t('suggestionStirFry'),
		t('suggestionBaking'),
	]
	const { isAuthenticated } = useAuth()
	useEffect(() => {
		if (!isAuthenticated) return
		const controller = new AbortController()
		void fetch('/api/photo-intelligence/dish-retrieval', {
			signal: controller.signal,
			cache: 'no-store',
		})
			.then(response => (response.ok ? response.json() : null))
			.then(data => {
				if (!controller.signal.aborted) setPhotoEnabled(data?.enabled === true)
			})
			.catch(() => {
				if (!controller.signal.aborted) setPhotoEnabled(false)
			})
		return () => controller.abort()
	}, [isAuthenticated])
	const query = searchParams.get('q') || ''
	const [searchInput, setSearchInput] = useState(query)
	const isInternalNav = useRef(false)
	const [activeTab, setActiveTab] = useState<SearchTab>('recipes')
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState(false)
	const [retryKey, setRetryKey] = useState(0)
	const [recentSearches, setRecentSearches] = useState<string[]>([])
	const [trendingSearches, setTrendingSearches] = useState<string[]>([])
	const [autocompleteTerms, setAutocompleteTerms] = useState<string[]>([])
	const [isAutocompleteLoading, setIsAutocompleteLoading] = useState(false)
	const autocompleteRequestRef = useRef(0)
	const [isNavigating, startNavigationTransition] = useTransition()
	const [results, setResults] = useState<{
		recipes: RecipeSearchResult[]
		people: PersonResult[]
		posts: PostSearchResult[]
	}>({
		recipes: [],
		people: [],
		posts: [],
	})
	const [resultCounts, setResultCounts] = useState({
		recipes: 0,
		people: 0,
		posts: 0,
	})
	const [resultPages, setResultPages] = useState<Record<SearchTab, number>>({
		recipes: 1,
		people: 1,
		posts: 1,
	})
	const [loadingMoreTab, setLoadingMoreTab] = useState<SearchTab | null>(null)
	const [loadMoreErrorTab, setLoadMoreErrorTab] = useState<SearchTab | null>(
		null,
	)
	const loadMoreLockRef = useRef(false)
	const paginationAuthorityRef = useRef(createAsyncRequestAuthority())
	const searchGenerationRef = useRef(0)
	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

	// Clean up debounce timer on unmount
	useEffect(() => {
		return () => {
			if (debounceTimerRef.current) {
				clearTimeout(debounceTimerRef.current)
			}
		}
	}, [])

	useEffect(() => {
		const trimmed = searchInput.trim()
		const requestId = ++autocompleteRequestRef.current
		let cancelled = false

		if (trimmed.length < 2) {
			setAutocompleteTerms([])
			setIsAutocompleteLoading(false)
			return
		}

		setIsAutocompleteLoading(true)
		const timer = setTimeout(async () => {
			const response = await autocompleteSearch(trimmed, 'all', 8)
			if (cancelled || requestId !== autocompleteRequestRef.current) return

			setAutocompleteTerms(
				response.success
					? getSearchSuggestionLabels(response.data, trimmed, 6)
					: [],
			)
			setIsAutocompleteLoading(false)
		}, 150)

		return () => {
			cancelled = true
			clearTimeout(timer)
		}
	}, [searchInput])

	// Update input when URL changes from browser nav (back/forward)
	useEffect(() => {
		if (!isInternalNav.current) {
			setSearchInput(query)
		}
		isInternalNav.current = false
	}, [query])

	// Load recent searches from localStorage on mount
	useEffect(() => {
		setRecentSearches(getRecentSearches())
	}, [])

	useEffect(() => {
		let cancelled = false

		const fetchTrendingTerms = async () => {
			const response = await getTrendingSearches(4)
			if (!cancelled && response.success && response.data) {
				setTrendingSearches(
					response.data
						.map(term => term.trim())
						.filter((term, index, terms) => {
							return (
								term.length > 0 &&
								terms.findIndex(item => item === term) === index
							)
						}),
				)
			}
		}

		fetchTrendingTerms()

		return () => {
			cancelled = true
		}
	}, [])

	const handleSearchInputChange = (value: string) => {
		setSearchInput(value)
		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current)
		}
		debounceTimerRef.current = setTimeout(() => {
			isInternalNav.current = true
			const trimmed = value.trim()
			router.replace(
				trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search',
			)
		}, 300)
	}

	const submitSearchTerm = (term: string) => {
		const trimmed = term.trim()
		if (!trimmed) return
		if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
		setSearchInput(trimmed)
		setAutocompleteTerms([])
		isInternalNav.current = true
		router.replace(`/search?q=${encodeURIComponent(trimmed)}`)
	}

	// Fetch search results via unified Typesense search
	useEffect(() => {
		if (!query) return
		let cancelled = false
		searchGenerationRef.current += 1
		paginationAuthorityRef.current.reset()
		loadMoreLockRef.current = false
		setLoadingMoreTab(null)
		setLoadMoreErrorTab(null)
		setResultPages({ recipes: 1, people: 1, posts: 1 })

		const fetchResults = async () => {
			setIsLoading(true)
			setError(false)
			setResults({ recipes: [], people: [], posts: [] })
			setResultCounts({ recipes: 0, people: 0, posts: 0 })
			addRecentSearch(query)
			setRecentSearches(getRecentSearches())
			try {
				const res = await unifiedSearch(query, 'all', 20)
				if (cancelled) return

				if (res.success && res.data) {
					// Keep people and posts on the original query; only reviewed
					// recipe queries need the separate transliterated search.
					const recipeResponse =
						reviewedRecipeSearchQuery(query) !== query
							? await unifiedSearch(query, 'recipes', 20).catch(() => null)
							: res
					if (cancelled) return
					const recipeResults =
						recipeResponse?.success && recipeResponse.data?.recipes
							? recipeResponse.data.recipes
							: res.data.recipes
					const recipes =
						recipeResults?.hits?.map(h => toRecipeSearchResult(h.document)) ??
						[]
					const people =
						res.data.users?.hits?.map(h => transformUserDoc(h.document)) ?? []
					const posts =
						res.data.posts?.hits?.map(h => toPostSearchResult(h.document)) ?? []
					setResults({ recipes, people, posts })
					const counts = {
						recipes: recipeResults?.found ?? recipes.length,
						people: res.data.users?.found ?? people.length,
						posts: res.data.posts?.found ?? posts.length,
					}
					setResultCounts(counts)

					// Track search query for taste vector building
					const totalCount = counts.recipes + counts.people + counts.posts
					trackSearch(query, totalCount)
				} else {
					throw new Error(res.message || 'Search failed')
				}
			} catch (err) {
				if (cancelled) return
				logDevError('Search failed:', err)
				setError(true)
			} finally {
				if (!cancelled) setIsLoading(false)
			}
		}

		fetchResults()
		return () => {
			cancelled = true
		}
	}, [query, retryKey])

	const handleLoadMore = async () => {
		const tab = activeTab
		const loadedCount = results[tab].length
		if (
			loadMoreLockRef.current ||
			!hasMoreSearchResults(loadedCount, resultCounts[tab])
		) {
			return
		}

		loadMoreLockRef.current = true
		setLoadingMoreTab(tab)
		setLoadMoreErrorTab(null)
		const generation = searchGenerationRef.current
		const ticket = paginationAuthorityRef.current.begin()
		const nextPage = resultPages[tab] + 1

		try {
			const response = await unifiedSearch(
				query,
				SEARCH_TYPE_BY_TAB[tab],
				20,
				nextPage,
			)
			if (
				generation !== searchGenerationRef.current ||
				!paginationAuthorityRef.current.isCurrent(ticket)
			) {
				return
			}
			if (!response.success || !response.data) {
				throw new Error(response.message || 'Search page failed')
			}

			if (tab === 'recipes') {
				const page = response.data.recipes
				if (!page) throw new Error('Recipe search page missing')
				const incoming = page.hits.map(hit =>
					toRecipeSearchResult(hit.document),
				)
				setResults(previous => ({
					...previous,
					recipes: mergeUniqueSearchResults(previous.recipes, incoming),
				}))
				setResultCounts(previous => ({
					...previous,
					recipes: page.found ?? previous.recipes,
				}))
			} else if (tab === 'people') {
				const page = response.data.users
				if (!page) throw new Error('People search page missing')
				const incoming = page.hits.map(hit => transformUserDoc(hit.document))
				setResults(previous => ({
					...previous,
					people: mergeUniqueSearchResults(previous.people, incoming),
				}))
				setResultCounts(previous => ({
					...previous,
					people: page.found ?? previous.people,
				}))
			} else {
				const page = response.data.posts
				if (!page) throw new Error('Post search page missing')
				const incoming = page.hits.map(hit => toPostSearchResult(hit.document))
				setResults(previous => ({
					...previous,
					posts: mergeUniqueSearchResults(previous.posts, incoming),
				}))
				setResultCounts(previous => ({
					...previous,
					posts: page.found ?? previous.posts,
				}))
			}

			setResultPages(previous => ({ ...previous, [tab]: nextPage }))
		} catch (loadError) {
			if (
				generation === searchGenerationRef.current &&
				paginationAuthorityRef.current.isCurrent(ticket)
			) {
				logDevError('Loading more search results failed:', loadError)
				setLoadMoreErrorTab(tab)
			}
		} finally {
			if (paginationAuthorityRef.current.isCurrent(ticket)) {
				loadMoreLockRef.current = false
				if (generation === searchGenerationRef.current) setLoadingMoreTab(null)
			}
		}
	}

	const totalResults =
		resultCounts.recipes + resultCounts.people + resultCounts.posts
	const activeLoadedCount = results[activeTab].length
	const hasMoreActiveResults = hasMoreSearchResults(
		activeLoadedCount,
		resultCounts[activeTab],
	)

	const tabs: TabItem<SearchTab>[] = [
		{
			key: 'recipes',
			label: t('tabRecipes'),
			icon: BookOpen,
			count: resultCounts.recipes,
		},
		{
			key: 'people',
			label: t('tabPeople'),
			icon: Users,
			count: resultCounts.people,
		},
		{
			key: 'posts',
			label: t('tabPosts'),
			icon: ImageIcon,
			count: resultCounts.posts,
		},
	]

	if (error && query) {
		return (
			<PageTransition>
				<div data-testid='search-page'>
					<PageContainer maxWidth='lg'>
						<ErrorState
							title={t('searchFailed')}
							message={t('searchFailedDesc')}
							onRetry={() => {
								setError(false)
								setRetryKey(k => k + 1)
							}}
						/>
					</PageContainer>
				</div>
			</PageTransition>
		)
	}

	if (!query) {
		const visibleSuggestionTerms = searchSuggestions
			.filter(
				term =>
					!trendingSearches.some(
						trendingTerm => trendingTerm.toLowerCase() === term.toLowerCase(),
					),
			)
			.slice(0, 4)
		const trendingTermsForDeck = mapTrendingTerms(trendingSearches)

		const handleRemoveRecent = (term: string) => {
			removeRecentSearch(term)
			setRecentSearches(getRecentSearches())
		}

		return (
			<PageTransition>
				<div data-testid='search-page'>
					<PageContainer maxWidth='2xl'>
						<div
							className={cn(
								'grid grid-cols-1 gap-6',
								isAuthenticated && 'xl:grid-cols-[minmax(0,1fr)_18rem]',
							)}
						>
							<div className='space-y-6'>
								<SearchCommandDeck
									mode='discovery'
									eyebrow={t('discoveryCommandEyebrow')}
									heading={t('discoveryCommandHeading')}
									modeChipLabel={t('liveSuggestions')}
									searchValue={searchInput}
									onSearchChange={handleSearchInputChange}
									onClear={() => handleSearchInputChange('')}
									searchPlaceholder={t('searchPlaceholder')}
									clearLabel={t('clearSearch')}
									autocompleteTerms={autocompleteTerms}
									autocompleteLabel={t('liveSuggestions')}
									autocompleteLoadingLabel={t('loadingSuggestions')}
									isAutocompleteLoading={isAutocompleteLoading}
									onAutocompleteSelect={submitSearchTerm}
									suggestionsLabel={t('suggestions')}
									suggestionTerms={visibleSuggestionTerms}
									recentSearchesLabel={t('recentSearches')}
									recentSearches={recentSearches}
									onSuggestionClick={submitSearchTerm}
									onRemoveRecent={handleRemoveRecent}
									getRemoveRecentLabel={term =>
										t('removeRecentSearch', { term })
									}
									trendingLabel={t('trendingSearches')}
									trendingTerms={trendingTermsForDeck}
								/>
								{isAuthenticated && photoEnabled && (
									<DishPhotoRecipeSearch onManualSearch={submitSearchTerm} />
								)}

								{/* Bottom breathing room for MobileBottomNav */}
								<div className='pb-4 md:pb-8' />
							</div>

							{isAuthenticated && (
								<motion.aside
									initial={{ opacity: 0, x: 10 }}
									animate={{ opacity: 1, x: 0 }}
									transition={{ duration: DURATION_S.normal }}
									className='hidden xl:flex xl:flex-col xl:gap-4 xl:self-start xl:sticky xl:top-24'
								>
									<div className='rounded-xl border border-border-subtle bg-bg-card p-4 shadow-card'>
										<p className='text-2xs font-bold uppercase tracking-widest text-text-muted'>
											{t('quickMoves')}
										</p>
										<div className='mt-3 grid gap-2'>
											<Link
												href='/explore'
												className='inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-primary transition-all hover:border-brand/25 hover:bg-brand/8 hover:text-brand'
											>
												<BookOpen className='size-3.5' />
												{t('exploreAll')}
											</Link>
											<Link
												href='/community'
												className='inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-primary transition-all hover:border-brand/25 hover:bg-brand/8 hover:text-brand'
											>
												<Users className='size-3.5' />
												{t('discoverPeople')}
											</Link>
											<Link
												href='/feed'
												className='inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-elevated px-3 py-2 text-xs font-semibold text-text-primary transition-all hover:border-brand/25 hover:bg-brand/8 hover:text-brand'
											>
												<ImageIcon className='size-3.5' />
												{t('viewFeed')}
											</Link>
										</div>
									</div>
								</motion.aside>
							)}
						</div>
					</PageContainer>
				</div>
			</PageTransition>
		)
	}

	return (
		<PageTransition>
			<div data-testid='search-page'>
				{/* Global navigation loading indicator */}
				<AnimatePresence>
					{isNavigating && (
						<motion.div
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
							className='fixed top-20 left-1/2 z-toast -translate-x-1/2'
						>
							<div className='flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white shadow-warm'>
								<motion.div
									animate={{ rotate: 360 }}
									transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
								>
									<Search className='size-4' />
								</motion.div>
								{t('loading')}
							</div>
						</motion.div>
					)}
				</AnimatePresence>

				<PageContainer maxWidth='2xl'>
					<SearchCommandDeck<SearchTab>
						mode='results'
						eyebrow={t('resultsWorkspaceEyebrow')}
						chipLabel={t('results', { count: totalResults })}
						backLabel={t('goBack')}
						onBack={() => {
							setSearchInput('')
							isInternalNav.current = true
							router.replace('/search')
						}}
						heading={t('resultsHeading', { query })}
						summary={t('resultsFound', { count: totalResults })}
						searchValue={searchInput}
						onSearchChange={handleSearchInputChange}
						onClear={() => handleSearchInputChange('')}
						searchPlaceholder={t('searchPlaceholder')}
						clearLabel={t('clearSearch')}
						autocompleteTerms={autocompleteTerms}
						autocompleteLabel={t('liveSuggestions')}
						autocompleteLoadingLabel={t('loadingSuggestions')}
						isAutocompleteLoading={isAutocompleteLoading}
						onAutocompleteSelect={submitSearchTerm}
						tabs={tabs}
						activeTab={activeTab}
						onTabChange={setActiveTab}
						className='mb-6'
					/>

					<section className='rounded-xl border border-border-subtle bg-bg-card p-3 shadow-card md:p-4'>
						{/* Results */}
						<AnimatePresence mode='wait'>
							{isLoading ? (
								<motion.div
									key='loading-skeleton'
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									transition={{ duration: DURATION_S.fast }}
								>
									{activeTab === 'recipes' && (
										<div className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3'>
											{Array.from({ length: 6 }).map((_, i) => (
												<div
													key={i}
													className='overflow-hidden rounded-radius border border-border-subtle bg-bg-card'
												>
													<Skeleton className='aspect-[4/3] w-full' />
													<div className='space-y-3 p-4'>
														<Skeleton className='h-5 w-full' />
														<Skeleton className='h-5 w-3/4' />
														<Skeleton className='h-4 w-24' />
													</div>
												</div>
											))}
										</div>
									)}
									{activeTab === 'people' && (
										<div className='space-y-4'>
											{Array.from({ length: 4 }).map((_, i) => (
												<div
													key={i}
													className='flex items-center gap-4 rounded-2xl bg-bg-card p-4'
												>
													<Skeleton className='size-14 shrink-0 rounded-full' />
													<div className='flex-1 space-y-2'>
														<Skeleton className='h-5 w-32' />
														<Skeleton className='h-4 w-24' />
														<Skeleton className='h-4 w-48' />
													</div>
													<Skeleton className='h-9 w-24 rounded-xl' />
												</div>
											))}
										</div>
									)}
									{activeTab === 'posts' && (
										<div className='space-y-3'>
											{Array.from({ length: 4 }).map((_, i) => (
												<div
													key={i}
													className='rounded-2xl bg-bg-card p-4 space-y-3'
												>
													<div className='flex items-center gap-3'>
														<Skeleton className='size-10 rounded-full' />
														<div className='flex-1 space-y-1'>
															<Skeleton className='h-4 w-28' />
															<Skeleton className='h-3 w-20' />
														</div>
													</div>
													<Skeleton className='h-4 w-full' />
													<Skeleton className='h-4 w-3/4' />
													<Skeleton className='aspect-video w-full rounded-xl' />
												</div>
											))}
										</div>
									)}
								</motion.div>
							) : (
								<>
									{activeTab === 'recipes' && (
										<motion.div
											key='recipes'
											initial={{ opacity: 0, y: 10 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, y: -10 }}
											transition={{ duration: DURATION_S.normal }}
										>
											{results.recipes.length > 0 ? (
												<StaggerContainer staggerDelay={0.05}>
													<div className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3'>
														{results.recipes.map(recipe => (
															<RecipeResultCard
																key={recipe.id}
																recipe={recipe}
															/>
														))}
													</div>
												</StaggerContainer>
											) : (
												<>
													<EmptyStateGamified
														variant='search'
														title={t('noRecipes')}
														description={t('noRecipesDesc', { query })}
														primaryAction={{
															label: t('exploreAll'),
															href: '/explore',
														}}
													/>
												</>
											)}
										</motion.div>
									)}

									{activeTab === 'people' && (
										<motion.div
											key='people'
											initial={{ opacity: 0, y: 10 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, y: -10 }}
											transition={{ duration: DURATION_S.normal }}
										>
											{results.people.length > 0 ? (
												<StaggerContainer staggerDelay={0.05}>
													<div className='space-y-4'>
														{results.people.map(person => (
															<PersonResultCard
																key={person.id}
																person={person}
															/>
														))}
													</div>
												</StaggerContainer>
											) : (
												<>
													<EmptyStateGamified
														variant='search'
														title={t('noPeople')}
														description={t('noPeopleDesc', { query })}
														primaryAction={{
															label: t('discoverPeople'),
															href: '/community',
														}}
													/>
												</>
											)}
										</motion.div>
									)}

									{activeTab === 'posts' && (
										<motion.div
											key='posts'
											initial={{ opacity: 0, y: 10 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, y: -10 }}
											transition={{ duration: DURATION_S.normal }}
										>
											{results.posts.length > 0 ? (
												<StaggerContainer staggerDelay={0.05}>
													<div className='space-y-3'>
														{results.posts.map(post => (
															<PostResultCard key={post.id} post={post} />
														))}
													</div>
												</StaggerContainer>
											) : (
												<>
													<EmptyStateGamified
														variant='search'
														title={t('noPosts')}
														description={t('noPostsDesc', { query })}
														primaryAction={{
															label: t('viewFeed'),
															href: '/feed',
														}}
													/>
												</>
											)}
										</motion.div>
									)}
								</>
							)}
						</AnimatePresence>

						{!isLoading && activeLoadedCount > 0 && (
							<div className='mt-6 flex flex-col items-center gap-3 border-t border-border-subtle pt-5'>
								{loadMoreErrorTab === activeTab && (
									<p role='alert' className='text-center text-sm text-error'>
										{t('loadMoreFailed')}
									</p>
								)}
								{hasMoreActiveResults && (
									<button
										type='button'
										onClick={handleLoadMore}
										disabled={loadingMoreTab !== null}
										aria-label={
											loadMoreErrorTab === activeTab
												? t('retryLoadMore')
												: t('loadMore')
										}
										className='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand/30 bg-brand/8 px-5 py-2.5 text-sm font-bold text-brand transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-brand/50 disabled:cursor-not-allowed disabled:opacity-60'
									>
										{loadingMoreTab === activeTab && (
											<Loader2
												className='size-4 animate-spin'
												aria-hidden='true'
											/>
										)}
										<span aria-live='polite'>
											{loadingMoreTab === activeTab
												? t('loadingMoreResults')
												: loadMoreErrorTab === activeTab
													? t('retryLoadMore')
													: t('loadMore')}
										</span>
									</button>
								)}
							</div>
						)}
					</section>
				</PageContainer>
			</div>
		</PageTransition>
	)
}

function SearchSkeleton() {
	return (
		<PageContainer maxWidth='lg'>
			<div className='space-y-6'>
				{/* Search bar */}
				<Skeleton className='h-14 w-full rounded-2xl' />
				{/* Tab bar */}
				<div className='flex gap-3'>
					{[1, 2, 3].map(i => (
						<Skeleton key={i} className='h-10 w-24 rounded-xl' />
					))}
				</div>
				{/* Result cards */}
				{[1, 2, 3, 4].map(i => (
					<div
						key={i}
						className='flex gap-4 rounded-2xl border border-border-subtle bg-bg-card p-4'
					>
						<Skeleton className='size-20 shrink-0 rounded-xl' />
						<div className='flex-1 space-y-2'>
							<Skeleton className='h-5 w-3/4' />
							<Skeleton className='h-4 w-1/2' />
							<Skeleton className='h-4 w-1/3' />
						</div>
					</div>
				))}
			</div>
		</PageContainer>
	)
}

export default function SearchPage() {
	return (
		<Suspense fallback={<SearchSkeleton />}>
			<SearchContent />
		</Suspense>
	)
}
