'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { motion, AnimatePresence } from 'framer-motion'
import { Flame, Loader2, MessageSquare, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageTransition } from '@/components/layout/PageTransition'
import { SurfaceSectionHeader } from '@/components/layout/PremiumSurface'
import { ErrorState } from '@/components/ui/error-state'
import { FeedCommandDeck } from '@/components/social/FeedCommandDeck'
import { FeedContextRail } from '@/components/social/FeedContextRail'
import { PostCard } from '@/components/social/PostCard'
import { PostCardSkeleton } from '@/components/social/PostCardSkeleton'
import { Button } from '@/components/ui/button'
import { getFeedPosts, getFollowingFeedPosts } from '@/services/post'
import { getTrendingRecipes } from '@/services/recipe'
import { safeRecipeImageSrc, RECIPE_IMAGE_PLACEHOLDER } from '@/lib/imageSafety'
import { useAuth } from '@/hooks/useAuth'
import { logDevError } from '@/lib/dev-log'
import { createAsyncRequestAuthority } from '@/lib/async-request-authority'
import type { FeedMode } from '@/components/shared/FeedTabBar'
import { EmptyStateGamified } from '@/components/shared'
import { useStoryStore } from '@/store/storyStore'
import { StoryFeed } from '@/components/story/StoryFeed'
import { ColdStartExperience } from '@/components/onboarding/ColdStartExperience'
import { PullToRefresh } from '@/components/ui/pull-to-refresh'
import {
	rememberFeedScrollPosition,
	restoreFeedScrollPositionIfReady,
} from '@/lib/app-scroll'

const POSTS_PER_PAGE = 10

export default function FeedPage() {
	const { user } = useAuth()
	const t = useTranslations('feed')
	const tc = useTranslations('common')
	const [feedMode, setFeedMode] = useState<FeedMode>(() =>
		user ? 'forYou' : 'trending',
	)
	const [posts, setPosts] = useState<import('@/lib/types/post').Post[]>([])
	const [isLoading, setIsLoading] = useState(true)
	const [recipeFallback, setRecipeFallback] = useState<{
		id: string
		title: string
		image: string
	} | null>(null)
	const featured = posts.find(
		post =>
			post.recipeId &&
			post.recipeTitle &&
			!post.isPrivateRecipe &&
			(post.photoUrls?.[0] || post.photoUrl),
	)
	useEffect(() => {
		if (isLoading || featured) return
		let active = true
		void getTrendingRecipes({ page: 0, size: 10 }).then(response => {
			if (!active || !response.success) return
			const recipe = response.data?.find(
				item =>
					item.id &&
					item.title &&
					item.coverImageUrl?.[0] &&
					safeRecipeImageSrc(item.coverImageUrl[0]) !==
						RECIPE_IMAGE_PLACEHOLDER,
			)
			if (recipe)
				setRecipeFallback({
					id: recipe.id,
					title: recipe.title,
					image: recipe.coverImageUrl[0],
				})
		})
		return () => {
			active = false
		}
	}, [isLoading, featured])
	const [currentPage, setCurrentPage] = useState(0)
	const [hasMore, setHasMore] = useState(false)
	const [isLoadingMore, setIsLoadingMore] = useState(false)
	const [loadMoreError, setLoadMoreError] = useState(false)
	const [error, setError] = useState(false)
	const [retryKey, setRetryKey] = useState(0)
	const [isColdStartFallback, setIsColdStartFallback] = useState(false)
	const initializedAuthMode = useRef(false)
	const sentinelRef = useRef<HTMLDivElement>(null)
	const paginationAuthority = useRef(createAsyncRequestAuthority())
	const availableModes: FeedMode[] = user
		? ['forYou', 'trending', 'following', 'latest']
		: ['trending', 'latest']
	const router = useRouter()

	const fetchStoryFeed = useStoryStore(state => state.fetchStoryFeed)
	const storyUsers = useStoryStore(state => state.storyUsers)
	const [isStoryLoading, setIsStoryLoading] = useState(true)
	useEffect(() => {
		if (user) {
			setIsStoryLoading(true)
			fetchStoryFeed().finally(() => setIsStoryLoading(false))
		} else {
			setIsStoryLoading(false)
		}
	}, [user, fetchStoryFeed])

	useEffect(() => {
		if (!isLoading) restoreFeedScrollPositionIfReady()
	}, [isLoading])

	useEffect(() => {
		if (user && !initializedAuthMode.current) {
			setFeedMode('forYou')
			initializedAuthMode.current = true
			return
		}

		if (!user) {
			initializedAuthMode.current = false
			setFeedMode(current =>
				current === 'forYou' || current === 'following' ? 'trending' : current,
			)
		}
	}, [user])

	useEffect(() => {
		let cancelled = false
		const requestAuthority = paginationAuthority.current
		requestAuthority.reset()
		setIsLoadingMore(false)
		setLoadMoreError(false)

		const fetchFeed = async () => {
			setIsLoading(true)
			setError(false)
			setCurrentPage(0)
			setIsColdStartFallback(false)
			try {
				const loadInitialFeed = async () => {
					if (feedMode === 'following') {
						const response = await getFollowingFeedPosts({
							page: 0,
							size: POSTS_PER_PAGE,
							mode: 'latest',
						})

						return {
							response,
							feedPosts: response.data ?? [],
							usedColdStartFallback: false,
						}
					}

					const response = await getFeedPosts({
						page: 0,
						size: POSTS_PER_PAGE,
						mode: feedMode,
					})
					const feedPosts = response.data ?? []

					if (
						feedMode !== 'forYou' ||
						(response.success && feedPosts.length > 0)
					) {
						return {
							response,
							feedPosts,
							usedColdStartFallback: false,
						}
					}

					const trendingResponse = await getFeedPosts({
						page: 0,
						size: POSTS_PER_PAGE,
						mode: 'trending',
					})

					return {
						response: trendingResponse.success ? trendingResponse : response,
						feedPosts: trendingResponse.success
							? (trendingResponse.data ?? [])
							: feedPosts,
						usedColdStartFallback:
							trendingResponse.success &&
							(trendingResponse.data?.length ?? 0) > 0,
					}
				}

				const { response, feedPosts, usedColdStartFallback } =
					await loadInitialFeed()

				if (cancelled) return

				if (response.success && response.data) {
					setPosts(feedPosts)
					setIsColdStartFallback(usedColdStartFallback)
					if (response.pagination) {
						setHasMore(!response.pagination.last)
					} else {
						setHasMore(feedPosts.length >= POSTS_PER_PAGE)
					}
					return
				}

				setError(true)
			} catch (err) {
				if (cancelled) return
				logDevError('Failed to load public feed:', err)
				setError(true)
			} finally {
				if (!cancelled) setIsLoading(false)
			}
		}

		fetchFeed()
		return () => {
			cancelled = true
			requestAuthority.reset()
		}
	}, [feedMode, retryKey])

	const handleLoadMore = async () => {
		if (isLoadingMore || !hasMore) return

		const nextPage = currentPage + 1
		const ticket = paginationAuthority.current.begin()
		setLoadMoreError(false)
		setIsLoadingMore(true)
		try {
			const effectiveMode: 'forYou' | 'latest' | 'trending' =
				isColdStartFallback
					? 'trending'
					: feedMode === 'following'
						? 'latest'
						: feedMode
			const response =
				feedMode === 'following'
					? await getFollowingFeedPosts({
							page: nextPage,
							size: POSTS_PER_PAGE,
							mode: 'latest',
						})
					: await getFeedPosts({
							page: nextPage,
							size: POSTS_PER_PAGE,
							mode: effectiveMode,
						})

			if (!paginationAuthority.current.isCurrent(ticket)) return

			if (!response.success || !response.data) {
				setLoadMoreError(true)
				return
			}

			setPosts(prev => {
				const existingIds = new Set(prev.map(post => post.id))
				const nextPosts = response.data.filter(
					post => !existingIds.has(post.id),
				)
				return [...prev, ...nextPosts]
			})
			setCurrentPage(nextPage)
			if (response.pagination) {
				setHasMore(!response.pagination.last)
			} else {
				setHasMore(response.data.length >= POSTS_PER_PAGE)
			}
		} catch (err) {
			if (!paginationAuthority.current.isCurrent(ticket)) return
			logDevError('Failed to load more public feed posts:', err)
			setLoadMoreError(true)
		} finally {
			if (paginationAuthority.current.isCurrent(ticket)) {
				setIsLoadingMore(false)
			}
		}
	}

	// Infinite scroll via IntersectionObserver
	const loadMoreRef = useRef(handleLoadMore)
	loadMoreRef.current = handleLoadMore

	useEffect(() => {
		const sentinel = sentinelRef.current
		if (!sentinel || !hasMore || isLoadingMore || isLoading || loadMoreError)
			return

		const observer = new IntersectionObserver(
			entries => {
				if (
					entries[0].isIntersecting &&
					hasMore &&
					!isLoadingMore &&
					!loadMoreError
				) {
					loadMoreRef.current()
				}
			},
			{ rootMargin: '400px' },
		)

		observer.observe(sentinel)
		return () => observer.disconnect()
	}, [hasMore, isLoadingMore, isLoading, loadMoreError])

	if (error && posts.length === 0) {
		return (
			<PageTransition>
				<PageContainer maxWidth='lg'>
					<ErrorState
						title={t('unavailable')}
						message={t('unavailableDesc')}
						showHomeButton={false}
						onRetry={() => setRetryKey(key => key + 1)}
					/>
				</PageContainer>
			</PageTransition>
		)
	}

	return (
		<PageTransition>
			<AnimatePresence>
				{isLoadingMore && (
					<motion.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						className='fixed left-1/2 top-20 z-toast -translate-x-1/2'
					>
						<div className='flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white shadow-warm'>
							<Loader2 className='size-4 animate-spin' />
							{t('loadingMore')}
						</div>
					</motion.div>
				)}
			</AnimatePresence>

			<PageContainer maxWidth='2xl'>
				<div
					data-testid='feed-page'
					data-feed-ready={isLoading ? 'false' : 'true'}
					onClickCapture={event => {
						const target = event.target
						if (
							target instanceof Element &&
							target.closest('a[href^="/recipes/"]')
						) {
							rememberFeedScrollPosition()
						}
					}}
				>
					<div className='grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]'>
						<ColdStartExperience
							isAuthenticated={!!user}
							onColdStartComplete={() => setRetryKey(k => k + 1)}
						>
							<PullToRefresh onRefresh={() => setRetryKey(k => k + 1)}>
								<div>
									{user && (
										<div className='mb-4 sm:mb-6'>
											<StoryFeed
												stories={storyUsers}
												isLoading={isStoryLoading}
												onStoryClick={userStory =>
													router.push(`/story/view/${userStory.userId}`)
												}
											/>
										</div>
									)}

									<FeedCommandDeck
										feedMode={feedMode}
										onFeedModeChange={setFeedMode}
										availableModes={availableModes}
										className='mb-4 sm:mb-6'
									/>

									{error && posts.length > 0 && (
										<div
											role='alert'
											className='mb-4 flex items-center gap-3 rounded-xl border border-error/20 bg-error/5 px-4 py-3'
										>
											<span className='text-sm text-error'>
												{t('unavailableDesc')}
											</span>
											<Button
												type='button'
												variant='outline'
												size='sm'
												onClick={() => setRetryKey(k => k + 1)}
												className='ml-auto shrink-0'
											>
												{tc('retry')}
											</Button>
										</div>
									)}

									{isLoading ? (
										<div className='space-y-4'>
											<PostCardSkeleton />
											<PostCardSkeleton />
											<PostCardSkeleton />
										</div>
									) : posts.length === 0 ? (
										feedMode === 'following' ? (
											<EmptyStateGamified
												variant='feed'
												title={t('emptyFollowing')}
												description={t('emptyFollowingDesc')}
												primaryAction={{
													label: t('quickMovesCommunity'),
													href: '/community',
													icon: <MessageSquare className='size-4' />,
												}}
												secondaryActions={[
													{
														label: t('quickMovesExplore'),
														href: '/explore',
														icon: <Sparkles className='size-4' />,
													},
												]}
											/>
										) : feedMode === 'forYou' ? (
											<EmptyStateGamified
												variant='feed'
												title={t('emptyForYou')}
												description={t('emptyForYouDesc')}
												primaryAction={{
													label: t('quickMovesExplore'),
													href: '/explore',
													icon: <Sparkles className='size-4' />,
												}}
												secondaryActions={[
													{
														label: t('quickMovesCommunity'),
														href: '/community',
														icon: <MessageSquare className='size-4' />,
													},
												]}
											/>
										) : (
											<div className='overflow-hidden rounded-2xl border border-border-subtle bg-bg-card/75 backdrop-blur-md shadow-card p-0'>
												<div className='relative z-10 w-full'>
													<div className='p-8 text-center'>
														<div className='mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-brand/10'>
															<Flame className='size-7 text-brand' />
														</div>
														<p className='mb-1 text-2xs font-bold uppercase tracking-widest text-brand'>
															{t('emptyEyebrow')}
														</p>
														<h2 className='mb-3 text-xl font-black text-text-primary'>
															{t('emptyTitle')}
														</h2>
														<p className='mx-auto mb-6 max-w-sm text-sm leading-relaxed text-text-secondary'>
															{t('emptyDesc')}
														</p>
														<div className='flex flex-wrap justify-center gap-3'>
															<Button
																asChild
																variant='brand'
																className='h-10 gap-2 rounded-xl px-5'
															>
																<Link href='/explore'>
																	<Sparkles className='size-4' />
																	{t('emptyExploreAction')}
																</Link>
															</Button>
															<Button
																asChild
																variant='outline'
																className='h-10 gap-2 rounded-xl px-5'
															>
																<Link href='/search'>
																	{t('emptyFindAction')}
																</Link>
															</Button>
														</div>
													</div>
												</div>
											</div>
										)
									) : (
										<>
											{(featured ? featured !== posts[0] : recipeFallback) && (
												<a
													href={`/recipes/${featured?.recipeId || recipeFallback?.id}`}
													className='mb-4 block overflow-hidden rounded-2xl border border-border-subtle bg-bg-card focus-visible:ring-2 focus-visible:ring-brand'
												>
													{/* Use the first post's actual media without changing feed order. */}
													<img
														src={
															featured?.photoUrls?.[0] ||
															featured?.photoUrl ||
															recipeFallback?.image ||
															''
														}
														alt=''
														className='aspect-[16/7] w-full object-cover'
													/>
													<span className='block px-4 py-3 text-base font-semibold text-text-primary'>
														{featured?.recipeTitle || recipeFallback?.title}
														<span className='mt-1 block text-sm font-medium text-brand'>
															{t('featuredRecipeAction')}
														</span>
													</span>
												</a>
											)}
											<Link
												href='/defense-food/index.html'
												className='mb-4 inline-block text-xs text-text-secondary underline'
											>
												{t('photoCredits')}
											</Link>
											<SurfaceSectionHeader
												className='mb-3'
												eyebrow={t('latestPosts')}
											/>
											<div className='space-y-4'>
												{posts.map(post => (
													<PostCard
														key={post.id}
														post={post}
														currentUserId={user?.userId}
													/>
												))}
											</div>

											{hasMore && (
												<>
													<div ref={sentinelRef} className='h-4' />
													{isLoadingMore && (
														<div className='mt-4 flex justify-center'>
															<div className='flex items-center gap-2 text-sm text-text-muted'>
																<Loader2 className='size-4 animate-spin' />
																{t('loadingMore')}
															</div>
														</div>
													)}
												</>
											)}

											{loadMoreError && !isLoadingMore && (
												<div
													role='alert'
													className='mt-4 flex flex-col items-center gap-3 rounded-xl border border-error/20 bg-error/5 px-4 py-5 text-center'
												>
													<p className='text-sm text-text-secondary'>
														{t('loadMoreError')}
													</p>
													<Button
														type='button'
														variant='outline'
														size='sm'
														onClick={handleLoadMore}
													>
														{tc('retry')}
													</Button>
												</div>
											)}

											{!hasMore && posts.length > 0 && (
												<motion.div
													initial={{ opacity: 0 }}
													animate={{ opacity: 1 }}
													className='mt-8 flex flex-col items-center gap-2 text-center'
												>
													<div className='flex size-10 items-center justify-center rounded-full bg-bg-elevated'>
														<Sparkles className='size-4 text-text-muted' />
													</div>
													<p className='text-sm font-medium text-text-muted'>
														{t('endOfFeed')}
													</p>
												</motion.div>
											)}
										</>
									)}

									{/* Bottom breathing room for MobileBottomNav */}
									<div className='h-4 md:h-8' />
								</div>
							</PullToRefresh>
						</ColdStartExperience>

						<FeedContextRail showFriendsOnline={Boolean(user)} />
					</div>
				</div>
			</PageContainer>
		</PageTransition>
	)
}
