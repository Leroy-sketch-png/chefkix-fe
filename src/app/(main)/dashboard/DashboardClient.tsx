'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
	AlertCircle,
	ArrowRight,
	ChefHat,
	Clock,
	RefreshCw,
} from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageTransition } from '@/components/layout/PageTransition'
import { PremiumSurface } from '@/components/layout/PremiumSurface'
import { Button } from '@/components/ui/button'
import { MeshGradient } from '@/components/ui/mesh-gradient'
import { FriendsCookingNow, ResumeCookingBanner } from '@/components/cooking'
import {
	TonightsPick,
	SeasonalBanner,
	SinceLastVisitCard,
	ActiveChallengesWidget,
	DashboardCommandDeck,
} from '@/components/dashboard'
import { getFeedPosts } from '@/services/post'
import { getAllRecipes } from '@/services/recipe'
import { useLocale } from 'next-intl'
import { localizedRecipeTitle } from '@/lib/recipe-localization'
import type { Post } from '@/lib/types'
import { cn } from '@/lib/utils'
import { logDevError } from '@/lib/dev-log'
import { useTranslations } from '@/i18n/hooks'
import { useAuth } from '@/hooks/useAuth'
import { getPendingSessions } from '@/services/cookingSession'
import { isStreakAtRisk } from '@/lib/streak-status'
import { refreshCookingBalance } from '@/lib/refresh-cooking-balance'

const RECENT_ACTIVITY_LIMIT = 5
const RECENT_ACTIVITY_TIMEOUT_MS = 5000
const DASHBOARD_SIGNAL_TIMEOUT_MS = 5000

type RecentActivityState = {
	posts: Post[]
	isLoading: boolean
	error: string | null
}

const getActivityHref = (post: Post) => `/post/${post.id}`

function groupActivity(posts: Post[]) {
	const groups: Post[][] = []
	const byRecipe = new Map<string, Post[]>()
	const newestFirst = [...posts].sort((a, b) => {
		const time = (post: Post) => Date.parse(post.createdAt) || 0
		return time(b) - time(a)
	})
	for (const post of newestFirst) {
		const key = !post.isPrivateRecipe ? post.recipeId : undefined
		const existing = key ? byRecipe.get(key) : undefined
		if (existing) {
			existing.push(post)
		} else {
			const group = [post]
			groups.push(group)
			if (key) byRecipe.set(key, group)
		}
	}
	return groups
}

const getActivityTitle = (post: Post, fallbackTitle: string) =>
	post.recipeTitle || post.content?.trim() || fallbackTitle

const getPostImage = (post: Post) => post.photoUrls?.[0] || post.photoUrl

function ActivityThumbnail({ src }: { src?: string | null }) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null)
	return (
		<div className='relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-bg-hover text-text-muted'>
			{src && src !== failedSrc ? (
				<Image
					src={src}
					alt=''
					fill
					sizes='56px'
					className='object-cover'
					onError={() => setFailedSrc(src)}
				/>
			) : (
				<ChefHat className='size-5' aria-hidden='true' />
			)}
		</div>
	)
}

const getActivityMeta = (post: Post, t: ReturnType<typeof useTranslations>) => {
	const createdAt = new Date(post.createdAt)
	if (Number.isNaN(createdAt.getTime())) return ''

	const minutesAgo = Math.max(
		0,
		Math.floor((Date.now() - createdAt.getTime()) / 60000),
	)
	if (minutesAgo < 1) return t('recentActivityJustNow')
	if (minutesAgo < 60)
		return t('recentActivityMinutesAgo', { count: minutesAgo })

	const hoursAgo = Math.floor(minutesAgo / 60)
	if (hoursAgo < 24) return t('recentActivityHoursAgo', { count: hoursAgo })

	const daysAgo = Math.floor(hoursAgo / 24)
	return t('recentActivityDaysAgo', { count: daysAgo })
}

function RecentActivityList() {
	const t = useTranslations('dashboard')
	const fallbackActivityTitle = t('recentActivityFallbackTitle')
	const [state, setState] = useState<RecentActivityState>({
		posts: [],
		isLoading: true,
		error: null,
	})
	const [recipeCovers, setRecipeCovers] = useState<Record<string, string>>({})

	useEffect(() => {
		const controller = new AbortController()
		const candidates = new Map<string, string>()
		for (const post of state.posts) {
			if (
				post.recipeId &&
				post.recipeTitle &&
				!post.isPrivateRecipe &&
				!getPostImage(post)
			) {
				candidates.set(post.recipeId, post.recipeTitle)
			}
		}
		setRecipeCovers({})
		if (!candidates.size) return () => controller.abort()

		// Search the published listing rather than opening recipe details, which
		// can record a view. Match IDs, not titles, before using any cover.
		const timeout = setTimeout(
			() => controller.abort(),
			RECENT_ACTIVITY_TIMEOUT_MS,
		)
		void Promise.all(
			Array.from(candidates, async ([id, title]) => {
				try {
					const response = await getAllRecipes(
						{ query: title, size: RECENT_ACTIVITY_LIMIT },
						{ signal: controller.signal },
					)
					const recipe = response.success
						? response.data?.find(
								item => item.id === id && item.recipeStatus === 'PUBLISHED',
							)
						: undefined
					const cover = recipe?.coverImageUrl?.[0]
					return cover ? ([id, cover] as const) : null
				} catch {
					return null
				}
			}),
		)
			.then(results => {
				if (!controller.signal.aborted) {
					setRecipeCovers(
						Object.fromEntries(results.filter(result => result !== null)),
					)
				}
			})
			.finally(() => clearTimeout(timeout))
		return () => {
			clearTimeout(timeout)
			controller.abort()
		}
	}, [state.posts])

	const loadActivity = async () => {
		setState(prev => ({ ...prev, isLoading: true, error: null }))

		try {
			const response = await getFeedPosts(
				{
					page: 0,
					size: RECENT_ACTIVITY_LIMIT,
					mode: 'latest',
				},
				{ timeoutMs: RECENT_ACTIVITY_TIMEOUT_MS },
			)

			if (!response.success) {
				logDevError('[Dashboard] recent activity returned failure:', response)
				setState({
					posts: [],
					isLoading: false,
					error: t('recentActivityError'),
				})
				return
			}

			setState({
				posts: (response.data ?? []).slice(0, RECENT_ACTIVITY_LIMIT),
				isLoading: false,
				error: null,
			})
		} catch (error) {
			logDevError('[Dashboard] recent activity failed:', error)
			setState({
				posts: [],
				isLoading: false,
				error: t('recentActivityError'),
			})
		}
	}

	useEffect(() => {
		void loadActivity()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	return (
		<PremiumSurface
			className='p-4 sm:p-5'
			eyebrow={t('recentActivityEyebrow')}
			chipText={t('recentActivityChip')}
		>
			<div className='mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
				<div>
					<h2 className='text-lg font-bold text-text-primary'>
						{t('recentActivityTitle')}
					</h2>
					<p className='mt-1 max-w-2xl text-sm text-text-secondary'>
						{t('recentActivityDesc')}
					</p>
				</div>
				<Link
					href='/feed'
					className='inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand/80'
				>
					{t('recentActivityViewAll')}
					<ArrowRight className='size-4' />
				</Link>
			</div>

			{state.isLoading && (
				<div className='grid gap-3' aria-live='polite' aria-busy='true'>
					{Array.from({ length: 3 }).map((_, index) => (
						<div
							key={index}
							className='flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3'
						>
							<div className='size-14 animate-pulse rounded-lg bg-bg-hover' />
							<div className='flex-1 space-y-2'>
								<div className='h-4 w-2/3 animate-pulse rounded bg-bg-hover' />
								<div className='h-3 w-1/3 animate-pulse rounded bg-bg-hover' />
							</div>
						</div>
					))}
				</div>
			)}

			{!state.isLoading && state.error && (
				<div
					role='alert'
					className='flex flex-col gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between'
				>
					<div className='flex items-start gap-3'>
						<AlertCircle className='mt-0.5 size-4 shrink-0 text-destructive' />
						<div>
							<p className='text-sm font-semibold text-text-primary'>
								{state.error}
							</p>
							<p className='mt-1 text-sm text-text-secondary'>
								{t('recentActivityErrorDesc')}
							</p>
						</div>
					</div>
					<Button
						type='button'
						variant='outline'
						size='sm'
						onClick={loadActivity}
					>
						<RefreshCw className='size-4' />
						{t('tpRetry')}
					</Button>
				</div>
			)}

			{!state.isLoading && !state.error && state.posts.length === 0 && (
				<div className='rounded-xl border border-border-subtle bg-bg-elevated p-5'>
					<div className='flex items-start gap-3'>
						<div className='grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand'>
							<ChefHat className='size-5' />
						</div>
						<div>
							<h3 className='text-sm font-semibold text-text-primary'>
								{t('recentActivityEmptyTitle')}
							</h3>
							<p className='mt-1 text-sm text-text-secondary'>
								{t('recentActivityEmptyDesc')}
							</p>
							<Link
								href='/explore'
								className='mt-3 inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand/80'
							>
								{t('exploreTrending')}
								<ArrowRight className='size-4' />
							</Link>
						</div>
					</div>
				</div>
			)}

			{!state.isLoading && !state.error && state.posts.length > 0 && (
				<div className='grid gap-3'>
					{groupActivity(state.posts).map(([post, ...others]) => (
						<div key={post.id}>
							<Link
								href={getActivityHref(post)}
								className='group flex min-w-0 items-center gap-3 rounded-xl border border-border-subtle bg-bg-elevated p-3 transition-colors hover:border-brand/30 hover:bg-brand/5'
							>
								<ActivityThumbnail
									src={
										getPostImage(post) ||
										(!post.isPrivateRecipe && post.recipeId
											? recipeCovers[post.recipeId]
											: undefined)
									}
								/>
								<div className='min-w-0 flex-1'>
									<p className='truncate text-sm font-semibold text-text-primary'>
										{getActivityTitle(post, fallbackActivityTitle)}
									</p>
									<div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted'>
										<span>{post.displayName}</span>
										<span className='inline-flex items-center gap-1 tabular-nums'>
											<Clock className='size-3' />
											{getActivityMeta(post, t)}
										</span>
									</div>
								</div>
								<ArrowRight className='size-4 shrink-0 text-text-muted transition-colors group-hover:text-brand' />
							</Link>
							{others.length > 0 && (
								<details className='mt-1 px-3 text-xs text-text-secondary'>
									<summary className='cursor-pointer py-1'>
										{t('recentActivityMorePosts', { count: others.length })}
									</summary>
									{others.map(other => (
										<Link
											key={other.id}
											href={getActivityHref(other)}
											className='block py-1 text-brand hover:underline'
										>
											{other.displayName} · {getActivityMeta(other, t)}
										</Link>
									))}
								</details>
							)}
						</div>
					))}
				</div>
			)}
		</PremiumSurface>
	)
}

function RecentPublicRecipes({ userId }: { userId: string }) {
	const t = useTranslations('dashboard')
	const locale = useLocale()
	const [recipes, setRecipes] = useState<
		{ id: string; title: string; description: string; cover: string }[]
	>([])

	useEffect(() => {
		const controller = new AbortController()
		const timeout = setTimeout(
			() => controller.abort(),
			RECENT_ACTIVITY_TIMEOUT_MS,
		)
		void getAllRecipes(
			{ page: 0, size: 12, sortBy: 'newest' },
			{ signal: controller.signal },
		)
			.then(response => {
				if (!controller.signal.aborted && response.success) {
					const seen = new Set<string>()
					setRecipes(
						(response.data ?? [])
							.flatMap(recipe => {
								const cover = recipe.coverImageUrl?.[0]
								// Search also returns the viewer's own private recipes. Exclude them
								// because the response does not expose visibility.
								if (
									recipe.recipeStatus !== 'PUBLISHED' ||
									!recipe.author?.userId ||
									recipe.author.userId === userId ||
									!cover ||
									seen.has(recipe.id)
								)
									return []
								seen.add(recipe.id)
								return [
									{
										id: recipe.id,
										title: recipe.title,
										description: recipe.description,
										cover,
									},
								]
							})
							.slice(0, 4),
					)
				}
			})
			.catch(() => {})
			.finally(() => clearTimeout(timeout))
		return () => {
			clearTimeout(timeout)
			controller.abort()
		}
	}, [userId])

	if (!recipes.length) return null
	return (
		<PremiumSurface className='p-4 sm:p-5'>
			<div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
				<h2 className='text-lg font-bold text-text-primary'>
					{t('recentPublicRecipes')}
				</h2>
				<Link
					href='/explore'
					className='text-sm font-semibold text-brand hover:underline'
				>
					{t('browsePublicRecipes')}
				</Link>
			</div>
			<div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
				{recipes.map(recipe => (
					<Link
						key={recipe.id}
						href={`/recipes/${recipe.id}`}
						className='group min-w-0'
					>
						<div className='relative aspect-[4/3] overflow-hidden rounded-lg'>
							<Image
								src={recipe.cover}
								alt=''
								fill
								sizes='(min-width: 768px) 25vw, 50vw'
								className='object-cover'
							/>
						</div>
						<p className='mt-2 text-sm font-semibold text-text-primary group-hover:text-brand'>
							{localizedRecipeTitle(recipe.title, locale, recipe.description)}
						</p>
					</Link>
				))}
			</div>
		</PremiumSurface>
	)
}

export default function DashboardPage() {
	const { user, isAuthenticated, isHydrated, isLoading } = useAuth()
	const [pendingSessionCount, setPendingSessionCount] = useState<
		number | undefined
	>()
	const canLoadFriendsCooking =
		isHydrated && !isLoading && isAuthenticated && Boolean(user?.userId)
	const balanceOwnerId = canLoadFriendsCooking ? user?.userId : undefined
	useEffect(() => {
		if (balanceOwnerId) void refreshCookingBalance(balanceOwnerId, 'entry')
	}, [balanceOwnerId])

	useEffect(() => {
		if (!user?.userId) {
			setPendingSessionCount(undefined)
			return
		}

		let cancelled = false
		setPendingSessionCount(undefined)

		const loadPendingSessions = async () => {
			const response = await getPendingSessions({
				timeoutMs: DASHBOARD_SIGNAL_TIMEOUT_MS,
			})
			if (cancelled) return

			if (response.success && Array.isArray(response.data)) {
				setPendingSessionCount(response.data.length)
				return
			}

			logDevError('[Dashboard] pending sessions unavailable:', response)
		}

		void loadPendingSessions()
		return () => {
			cancelled = true
		}
	}, [user?.userId])

	return (
		<PageTransition>
			<MeshGradient className='min-h-full'>
				<PageContainer maxWidth='lg'>
					<div
						data-testid='dashboard-page'
						className={cn('space-y-5 pb-4', 'md:space-y-6 md:pb-8')}
					>
						<DashboardCommandDeck
							stats={user?.statistics}
							hasStreakAtRisk={isStreakAtRisk(user?.statistics)}
							pendingSessionCount={pendingSessionCount}
						/>

						{user?.userId && (
							<RecentPublicRecipes key={user.userId} userId={user.userId} />
						)}

						<SeasonalBanner />

						<SinceLastVisitCard />

						<div>
							<ResumeCookingBanner className='mb-0' />
						</div>

						{canLoadFriendsCooking && <FriendsCookingNow />}

						<ActiveChallengesWidget />

						<div className='grid gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(20rem,0.92fr)]'>
							<div>
								<TonightsPick className='mb-0 h-full' />
							</div>

							<div>
								<RecentActivityList />
							</div>
						</div>
					</div>
				</PageContainer>
			</MeshGradient>
		</PageTransition>
	)
}
