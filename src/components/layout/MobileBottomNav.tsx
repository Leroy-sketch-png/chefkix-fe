'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import {
	Home,
	Compass,
	PlusSquare,
	User,
	Menu,
	Search,
	Target,
	Users,
	Trophy,
	ChefHat,
	Package,
	CalendarDays,
	ShoppingCart,
	MessageCircle,
	Settings,
	X,
	UserPlus,
	BarChart3,
	FolderHeart,
	ScanLine,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
	TRANSITION_SPRING,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
	BUTTON_SUBTLE_TAP,
} from '@/lib/motion'
import { PATHS, isUserProfileRoutePath } from '@/constants'
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogTrigger,
	DialogTitle,
} from '@/components/ui/dialog'
import { useTranslations } from '@/i18n/hooks'
import { useAuth } from '@/hooks/useAuth'

interface NavItem {
	href: string
	icon: React.ComponentType<{ className?: string }>
	labelKey: string
	isCreate?: boolean
	isGetStarted?: boolean
}

/**
 * MobileBottomNav - 5 core items for quick access
 *
 * DESIGN DECISION: Mobile nav has 5 items (iOS/Android standard).
 * Home, Feed, Explore, Create, Profile, More.
 * "More" opens a drawer with secondary nav: Kitchen Scanner, Challenges,
 * Community, Cook Together, Messages, Pantry, Meal Plan, Shopping,
 * Collections, Settings.
 * Notifications are accessible via the Topbar bell icon.
 */
const navItems: NavItem[] = [
	{
		href: '/dashboard',
		icon: Home,
		labelKey: 'home',
	},
	{
		href: '/explore',
		icon: Compass,
		labelKey: 'explore',
	},
	{
		href: '/create',
		icon: PlusSquare,
		labelKey: 'create',
		isCreate: true,
	},
	{
		href: '/profile',
		icon: User,
		labelKey: 'profile',
	},
]

// Guest bottom nav: only public routes + sign-in CTA
const guestNavItems: NavItem[] = [
	{
		href: '/explore',
		icon: Compass,
		labelKey: 'explore',
	},
	{
		href: '/community',
		icon: Users,
		labelKey: 'community',
	},
	{
		href: PATHS.LEADERBOARD,
		icon: Trophy,
		labelKey: 'leaderboard',
	},
	{
		href: PATHS.AUTH.SIGN_UP,
		icon: UserPlus,
		labelKey: 'join',
		isGetStarted: true,
	},
]

const moreMenuItems: NavItem[] = [
	{ href: PATHS.SCAN, icon: ScanLine, labelKey: 'kitchenScanner' },
	{ href: '/challenges', icon: Target, labelKey: 'challenges' },
	{ href: '/community', icon: Users, labelKey: 'community' },
	{ href: PATHS.LEADERBOARD, icon: Trophy, labelKey: 'leaderboard' },
	{ href: '/cook-together', icon: ChefHat, labelKey: 'cookTogether' },
	{ href: '/messages', icon: MessageCircle, labelKey: 'messages' },
	{ href: '/pantry', icon: Package, labelKey: 'pantry' },
	{ href: '/meal-planner', icon: CalendarDays, labelKey: 'mealPlan' },
	{ href: '/shopping-lists', icon: ShoppingCart, labelKey: 'shopping' },
	{ href: PATHS.COLLECTIONS, icon: FolderHeart, labelKey: 'collections' },
	{ href: PATHS.CREATOR, icon: BarChart3, labelKey: 'creator' },
	{ href: '/settings', icon: Settings, labelKey: 'settings' },
]

// Guests can use public kitchen tools without exposing authenticated destinations.
const guestMoreMenuItems: NavItem[] = [
	{ href: PATHS.SCAN, icon: ScanLine, labelKey: 'kitchenScanner' },
]

export const MobileBottomNav = () => {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const router = useRouter()
	const [showMore, setShowMore] = useState(false)
	const [drawerQuery, setDrawerQuery] = useState('')
	const t = useTranslations('nav')
	const { isAuthenticated } = useAuth()
	const currentPath = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
	const guestSignUpHref = `${PATHS.AUTH.SIGN_UP}?returnTo=${encodeURIComponent(currentPath)}`

	// Use different nav items for guests vs authenticated users
	const activeNavItems = isAuthenticated ? navItems : guestNavItems
	const activeMoreMenuItems = isAuthenticated
		? moreMenuItems
		: guestMoreMenuItems

	const isActive = (href: string) => {
		if (href === '/dashboard') return pathname === '/dashboard'
		if (href === '/explore') {
			return (
				pathname === '/explore' ||
				pathname?.startsWith('/explore/') ||
				pathname === '/search' ||
				pathname?.startsWith('/search/')
			)
		}
		if (href === '/profile') {
			return (
				pathname === href ||
				pathname?.startsWith(href + '/') ||
				isUserProfileRoutePath(pathname)
			)
		}
		return pathname === href || pathname?.startsWith(href + '/')
	}

	// Check if any "more" route is active (highlight More icon)
	const isMoreActive = activeMoreMenuItems.some(
		item => pathname === item.href || pathname?.startsWith(item.href + '/'),
	)

	const groupedMoreMenu = [
		{
			headingKey: 'moreGroupCooking',
			items: activeMoreMenuItems.filter(item =>
				[
					PATHS.SCAN,
					'/cook-together',
					'/pantry',
					'/meal-planner',
					'/shopping-lists',
					PATHS.COLLECTIONS,
				].includes(item.href),
			),
		},
		{
			headingKey: 'moreGroupSocial',
			items: activeMoreMenuItems.filter(item =>
				['/community', '/challenges', PATHS.LEADERBOARD, '/messages'].includes(
					item.href,
				),
			),
		},
		{
			headingKey: 'moreGroupAccount',
			items: activeMoreMenuItems.filter(item =>
				[PATHS.CREATOR, '/settings'].includes(item.href),
			),
		},
	]

	const normalizedQuery = drawerQuery.trim().toLowerCase()
	const filteredGroupedMenu = groupedMoreMenu
		.map(group => ({
			...group,
			items: group.items.filter(item => {
				if (!normalizedQuery) return true
				return t(item.labelKey).toLowerCase().includes(normalizedQuery)
			}),
		}))
		.filter(group => group.items.length > 0)

	return (
		<>
			<nav
				className='fixed bottom-0 left-0 right-0 z-sticky flex min-h-[calc(var(--h-mobile-nav)+env(safe-area-inset-bottom))] items-start justify-around border-t border-border-subtle/70 bg-bg-card/80 px-2 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 shadow-glow backdrop-blur-2xl supports-[backdrop-filter]:bg-bg-card/70 md:hidden'
				aria-label={t('ariaMobileNavigation')}
			>
				<div
					aria-hidden
					className='pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border-subtle/60 to-transparent'
				/>
				{activeNavItems.map(item => {
					const Icon = item.icon
					const href =
						!isAuthenticated && item.href === PATHS.AUTH.SIGN_UP
							? guestSignUpHref
							: item.href
					const active = isActive(item.href)
					const label = t(item.labelKey)
					const displayLabel =
						item.href === PATHS.LEADERBOARD
							? t('leaderboardShort')
							: item.labelKey === 'community'
								? t('communityShort')
								: label

					// Special handling for the elevated Create button.
					if (item.isCreate) {
						return (
							<div
								key={item.href}
								className='relative -mt-1.5 flex max-w-20 flex-1 flex-col items-center justify-center gap-1 self-start'
							>
								<motion.div
									whileHover={ICON_BUTTON_HOVER}
									whileTap={{ scale: 0.88 }}
									transition={TRANSITION_SPRING}
									className='relative'
								>
									<Link
										href={href}
										aria-label={label}
										className='flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-white shadow-card transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
									>
										<Icon className='size-5' />
									</Link>
								</motion.div>
								<span className='text-2xs font-semibold leading-tight text-text-secondary'>
									{label}
								</span>
							</div>
						)
					}

					// Special handling for the guest conversion CTA.
					if (item.isGetStarted) {
						return (
							<div
								key={item.href}
								className='relative -mt-1 flex min-w-0 flex-1 basis-0 items-center justify-center self-start'
							>
								<motion.div
									whileHover={ICON_BUTTON_HOVER}
									whileTap={{ scale: 0.88 }}
									transition={TRANSITION_SPRING}
									className='w-full'
								>
									<Link
										href={href}
										aria-label={t('signUp')}
										className='flex h-11 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg bg-brand px-1 text-white shadow-card transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
									>
										<Icon className='size-3.5 shrink-0' />
										<span className='max-w-full whitespace-normal text-center text-[11px] font-semibold leading-tight'>
											{label}
										</span>
									</Link>
								</motion.div>
							</div>
						)
					}

					return (
						<Link
							key={item.href}
							href={href}
							aria-label={label}
							aria-current={active ? 'page' : undefined}
							className={cn(
								'group relative flex min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-all duration-200',
								isAuthenticated && 'max-w-20',
								active
									? 'bg-brand/10 text-brand shadow-glow'
									: 'text-text-secondary hover:bg-bg-elevated/70',
							)}
						>
							{/* Active indicator dot */}
							<motion.div
								className='absolute -top-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-brand'
								initial={false}
								animate={{ scale: active ? 1 : 0, opacity: active ? 1 : 0 }}
								transition={TRANSITION_SPRING}
							/>

							<motion.div
								className='relative'
								whileHover={ICON_BUTTON_HOVER}
								whileTap={ICON_BUTTON_TAP}
								transition={TRANSITION_SPRING}
							>
								<Icon
									className={cn(
										'size-5 transition-all duration-300',
										active && 'drop-shadow-glow',
									)}
								/>
							</motion.div>
							<span className='max-w-full truncate text-[11px] font-semibold leading-tight max-[319px]:text-[10px]'>
								{displayLabel}
							</span>
						</Link>
					)
				})}

				{/* More exposes only public tools to guests and the full menu to members. */}
				{activeMoreMenuItems.length > 0 && (
					<Dialog
						open={showMore}
						onOpenChange={open => {
							setShowMore(open)
							if (!open) setDrawerQuery('')
						}}
					>
						<DialogTrigger asChild>
							<button
								type='button'
								aria-label={t('more')}
								onClick={() => setDrawerQuery('')}
								className={cn(
									'group relative flex min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
									isMoreActive
										? 'bg-brand/10 text-brand shadow-glow'
										: 'text-text-secondary hover:bg-bg-elevated/70',
								)}
							>
								<motion.div
									className='absolute -top-1 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-brand'
									initial={false}
									animate={{
										scale: isMoreActive ? 1 : 0,
										opacity: isMoreActive ? 1 : 0,
									}}
									transition={TRANSITION_SPRING}
								/>
								<motion.div
									whileHover={ICON_BUTTON_HOVER}
									whileTap={ICON_BUTTON_TAP}
									transition={TRANSITION_SPRING}
									className='relative'
								>
									<Menu
										className={cn(
											'size-5 transition-all duration-300',
											isMoreActive && 'drop-shadow-glow',
										)}
									/>
								</motion.div>
								<span className='text-[10px] font-semibold leading-tight'>
									{t('more')}
								</span>
							</button>
						</DialogTrigger>
						<DialogContent
							showClose={false}
							overlayClassName='bg-black/50 md:hidden'
							className='!left-0 !top-auto !bottom-0 !translate-x-0 !translate-y-0 block w-full max-w-none gap-0 overflow-hidden border-0 bg-transparent p-0 shadow-none data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full md:hidden'
						>
							<DialogTitle className='sr-only'>{t('more')}</DialogTitle>
							<div className='relative overflow-hidden rounded-t-3xl border-t border-border-subtle/80 bg-gradient-to-b from-bg-card via-bg-card to-bg-elevated/70 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-warm ring-1 ring-white/10 backdrop-blur-xl sm:rounded-t-3xl'>
								<div className='pointer-events-none absolute -left-8 -top-16 size-28 rounded-full bg-brand/10 blur-3xl' />
								<div className='pointer-events-none absolute -right-8 -bottom-14 size-28 rounded-full bg-xp/10 blur-3xl' />
								<div className='relative flex items-center justify-between px-5 py-4'>
									<span className='text-lg font-bold text-text-primary'>
										{t('more')}
									</span>
									<DialogClose asChild>
										<button
											type='button'
											aria-label={t('ariaCloseMenu')}
											className='grid size-8 place-items-center rounded-xl text-text-muted transition-colors hover:bg-bg-elevated hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											<X className='size-5' />
										</button>
									</DialogClose>
								</div>
								<div className='px-4 pb-3'>
									<div className='relative'>
										<Search className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted' />
										<input
											type='text'
											value={drawerQuery}
											onChange={event => setDrawerQuery(event.target.value)}
											placeholder={t('moreQuickJumpPlaceholder')}
											className='h-10 w-full rounded-xl border border-border-medium bg-bg-elevated pl-9 pr-3 text-sm text-text-primary outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/30'
										/>
									</div>
								</div>
								<div className='relative max-h-[60vh] space-y-4 overflow-y-auto px-4'>
									{filteredGroupedMenu.length === 0 && (
										<div className='rounded-xl border border-border-subtle bg-bg-elevated/60 p-3 text-sm text-text-muted'>
											{t('moreNoMatches')}
										</div>
									)}
									{filteredGroupedMenu.map(group => (
										<section key={group.headingKey}>
											<p className='mb-2 text-xs font-bold uppercase tracking-widest text-text-muted'>
												{t(group.headingKey)}
											</p>
											<div className='grid grid-cols-3 gap-2 sm:grid-cols-4'>
												{group.items.map(item => {
													const Icon = item.icon
													const active = isActive(item.href)
													return (
														<button
															type='button'
															key={item.href}
															aria-current={active ? 'page' : undefined}
															onClick={() => {
																setShowMore(false)
																setDrawerQuery('')
																router.push(item.href)
															}}
															className={cn(
																'flex flex-col items-center gap-2 rounded-xl border border-transparent p-3 transition-all focus-visible:ring-2 focus-visible:ring-brand/50',
																active
																	? 'border-brand/20 bg-brand/10 text-brand shadow-card'
																	: 'text-text-secondary hover:border-border-subtle hover:bg-bg-elevated/70',
															)}
														>
															<Icon className='size-5' />
															<span className='text-xs font-medium'>
																{t(item.labelKey)}
															</span>
														</button>
													)
												})}
											</div>
										</section>
									))}
								</div>
							</div>
						</DialogContent>
					</Dialog>
				)}
			</nav>
		</>
	)
}

// ============================================================================
// Mobile Tab Bar Component (for category switching within pages)
// ============================================================================

interface TabItem {
	id: string
	icon: React.ComponentType<{ className?: string }>
	label: string
}

interface MobileTabBarProps {
	tabs: TabItem[]
	activeTab: string
	onTabChange: (tabId: string) => void
	className?: string
}

export const MobileTabBar = ({
	tabs,
	activeTab,
	onTabChange,
	className,
}: MobileTabBarProps) => {
	return (
		<div
			className={cn(
				'sticky top-mobile-header z-sticky flex flex-nowrap gap-2 overflow-x-auto hkx-x-rail border-b border-border-subtle/70 bg-bg-card/80 p-2 backdrop-blur-2xl supports-[backdrop-filter]:bg-bg-card/70 md:hidden',
				className,
			)}
		>
			{tabs.map(tab => {
				const Icon = tab.icon
				return (
					<motion.button
						type='button'
						key={tab.id}
						onClick={() => onTabChange(tab.id)}
						whileTap={BUTTON_SUBTLE_TAP}
						transition={TRANSITION_SPRING}
						className={cn(
							'flex flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
							activeTab === tab.id
								? 'bg-brand text-white'
								: 'text-text-secondary hover:bg-bg-elevated',
						)}
					>
						<Icon className='size-4' />
						<span>{tab.label}</span>
					</motion.button>
				)
			})}
		</div>
	)
}
