'use client'

import { motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import {
	localizedRecipeDescription,
	localizedRecipeTitle,
} from '@/lib/recipe-localization'
import { ImageWithFallback as Image } from '@/components/ui/image-with-fallback'
import { ErrorBoundary } from '@/components/providers/ErrorBoundary'
import {
	Clock,
	ChefHat,
	Star,
	Play,
	Bookmark,
	TrendingUp,
	Users,
	RefreshCw,
	History,
	AlertCircle,
	ImageOff,
} from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import {
	TRANSITION_SPRING,
	BUTTON_HOVER,
	BUTTON_TAP,
	BUTTON_SUBTLE_HOVER,
	BUTTON_SUBTLE_TAP,
	CARD_FEED_HOVER,
	CARD_GRID_HOVER,
	CARD_FEATURED_HOVER,
	CARD_HOVER,
	IMAGE_ZOOM_HOVER,
	IMAGE_ZOOM_LARGE_HOVER,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
	BOOKMARK_SLIDE,
	DURATION_S,
} from '@/lib/motion'

// ============================================
// TYPES
// ============================================

import type { Difficulty } from '@/lib/types/gamification'
import { formatCookingTime } from '@/lib/types/recipe'
import { resolveBadgesWithFallback } from '@/lib/data/badgeRegistry'
import { formatPositiveSocialCount } from '@/lib/positive-social-proof'
import { QualityBadge } from './QualityBadge'
import { RECIPE_IMAGE_PLACEHOLDER } from '@/lib/imageSafety'

type QualityTier = 'Foolproof' | 'Great' | 'Good' | 'Fair' | 'Needs Work'

interface RecipeAuthor {
	id: string
	name: string
	avatarUrl: string
	title?: string
	isVerified?: boolean
}

interface RecipeCardBase {
	id: string
	title: string
	description?: string
	imageUrl: string
	author?: RecipeAuthor // Optional - hide if data is unavailable
	cookTimeMinutes: number
	difficulty: Difficulty
	xpReward?: number
	cookCount: number
	rating: number
	// Gamification fields
	skillTags?: string[] // Skills you'll learn (e.g., "Knife Skills", "Sauté")
	badges?: string[] // Badges you can earn (e.g., "First Pasta", "Spice Master")
	// Recipe Quality Score
	qualityTier?: QualityTier // Show Foolproof badge when present
}

interface RecipeCardMastery {
	personalCookCount: number
	masteryLevel: 'novice' | 'apprentice' | 'expert' | 'master'
	masteryPercent: number
	cooksToNextMilestone: number
	totalXpEarned: number
	nextCookXp: number
	nextCookPercent: number
}

interface FeedCardProps extends RecipeCardBase {
	variant: 'feed'
	onCookNow?: () => void
}

interface GridCardProps
	extends Omit<
		RecipeCardBase,
		'cookTimeMinutes' | 'difficulty' | 'cookCount' | 'rating'
	> {
	variant: 'grid'
	cookTimeMinutes?: number
	difficulty?: Difficulty
	cookCount?: number
	rating?: number
	onCook?: () => void
	onSave?: () => void
	isSaved?: boolean
}

interface FeaturedCardProps extends RecipeCardBase {
	variant: 'featured'
	isTrending?: boolean
	onCook?: () => void
}

interface CookedCardProps extends RecipeCardBase {
	variant: 'cooked'
	mastery: RecipeCardMastery
	onCookAgain?: () => void
	onViewHistory?: () => void
}

interface MiniCardProps extends RecipeCardBase {
	variant: 'mini'
	onCook?: () => void
}

type RecipeCardEnhancedProps =
	| FeedCardProps
	| GridCardProps
	| FeaturedCardProps
	| CookedCardProps
	| MiniCardProps

function RecipeCardErrorFallback({
	error,
	onReset,
}: {
	error?: Error
	onReset: () => void
}) {
	const tCommon = useTranslations('common')

	return (
		<div
			role='alert'
			className='flex min-h-[18rem] flex-col justify-between rounded-2xl border border-destructive/20 bg-bg-card p-5 shadow-card'
		>
			<div className='flex items-start gap-3'>
				<div className='rounded-full bg-destructive/10 p-2 text-destructive'>
					<AlertCircle className='size-4' />
				</div>
				<div className='min-w-0'>
					<p className='text-sm font-semibold text-text-primary'>
						{tCommon('somethingWentWrong')}
					</p>
					<p className='mt-1 text-sm text-text-secondary'>
						{error?.message || tCommon('unexpectedError')}
					</p>
				</div>
			</div>
			<button
				type='button'
				onClick={onReset}
				className='mt-4 inline-flex h-10 w-fit items-center justify-center rounded-xl border border-border-subtle px-4 text-sm font-medium text-text-primary transition-colors hover:bg-bg-elevated'
			>
				{tCommon('tryAgain')}
			</button>
		</div>
	)
}

// ============================================
// HELPER COMPONENTS
// ============================================

// XP Badge
const XPBadge = ({
	xp,
	size = 'default',
}: {
	xp: number
	size?: 'default' | 'large'
}) => {
	if (!xp || xp <= 0) return null
	return (
		<div
			className={cn(
				'recipe-xp-badge absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-gradient-to-r from-brand to-brand/80 font-bold text-white shadow-badge backdrop-blur-sm',
				size === 'large' ? 'px-4 py-2 text-base' : 'px-2.5 py-1 text-xs',
			)}
		>
			<span className={size === 'large' ? 'text-base' : 'text-xs'}>⚡</span>
			<span className='tabular-nums'>{xp} XP</span>
		</div>
	)
}

// Difficulty colors (using backend Title Case keys)
const difficultyConfig: Record<Difficulty, { bgColor: string }> = {
	Beginner: { bgColor: 'bg-success' },
	Intermediate: { bgColor: 'bg-warning' },
	Advanced: { bgColor: 'bg-error' },
	Expert: { bgColor: 'bg-xp' },
}

// Difficulty indicator with dots
const DifficultyIndicator = ({
	difficulty,
	showLabel = true,
}: {
	difficulty: Difficulty
	showLabel?: boolean
}) => {
	const t = useTranslations('recipe')
	const config = difficultyConfig[difficulty] ?? difficultyConfig.Beginner

	return (
		<div className='absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm ring-1 ring-white/10'>
			<span className={cn('size-1.5 rounded-full', config.bgColor)} />
			{showLabel && (
				<span>{difficulty ? t(`diff${difficulty}`) : t('diffBeginner')}</span>
			)}
		</div>
	)
}

// Difficulty ribbon (for grid card)
const DifficultyRibbon = ({ difficulty }: { difficulty: Difficulty }) => {
	const t = useTranslations('recipe')
	const config = difficultyConfig[difficulty] ?? difficultyConfig.Beginner

	return (
		<div
			className={cn(
				'absolute -right-8 top-3 rotate-45 px-10 py-1.5 text-2xs font-bold uppercase tracking-wide text-white',
				config.bgColor,
			)}
		>
			{difficulty ? t(`diff${difficulty}`) : t('diffBeginner')}
		</div>
	)
}

// Cook count badge
const CookCountBadge = ({
	count,
	position = 'bottom-right',
}: {
	count: number
	position?: 'bottom-right' | 'bottom-left'
}) => {
	const formatted =
		count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count.toString()

	return (
		<div
			className={cn(
				'absolute flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white',
				position === 'bottom-right' ? 'bottom-3 right-3' : 'bottom-3 left-3',
			)}
		>
			<Users className='size-3.5' />
			<span>{formatted}</span>
		</div>
	)
}

// Mastery badge
const MasteryBadge = ({
	level,
}: {
	level: 'novice' | 'apprentice' | 'expert' | 'master'
}) => {
	const config = {
		novice: { emoji: '🥉', gradient: 'from-text-muted to-text-muted' },
		apprentice: { emoji: '🥈', gradient: 'from-info to-info' },
		expert: { emoji: '🥇', gradient: 'from-gold to-level' },
		master: { emoji: '👑', gradient: 'from-xp to-bonus' },
	}

	return (
		<div
			className={cn(
				'absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-gradient-to-br px-3 py-2 text-xs font-bold text-white shadow-warm',
				`${config[level].gradient}`,
			)}
		>
			<span className='text-base'>{config[level].emoji}</span>
			<span className='capitalize'>{level}</span>
		</div>
	)
}

const formatSkillLabel = (skill: string) =>
	skill
		.replace(/[-_]/g, ' ')
		.trim()
		.replace(/\b\w/g, char => char.toUpperCase())

// Skill tags row - shows skills you'll learn
const SkillTagsRow = ({
	skills,
	maxVisible = 2,
	size = 'default',
}: {
	skills?: string[]
	maxVisible?: number
	size?: 'default' | 'small'
}) => {
	if (!skills || skills.length === 0) return null

	const visibleSkills = skills.slice(0, maxVisible)
	const remaining = skills.length - maxVisible

	return (
		<div className='flex flex-wrap items-center gap-1.5'>
			{visibleSkills.map(skill => {
				const skillLabel = formatSkillLabel(skill)

				return (
					<span
						key={skill}
						className={cn(
							'rounded-full bg-brand/10 font-medium text-brand',
							size === 'small' ? 'px-2 py-0.5 text-2xs' : 'px-2.5 py-1 text-xs',
						)}
					>
						{skillLabel}
					</span>
				)
			})}
			{remaining > 0 && (
				<span
					className={cn(
						'rounded-full bg-border font-medium text-text-muted',
						size === 'small' ? 'px-2 py-0.5 text-2xs' : 'px-2.5 py-1 text-xs',
					)}
				>
					+{remaining} more
				</span>
			)}
		</div>
	)
}

// Rarity-based badge styling (matches design system)
const RARITY_STYLES: Record<string, string> = {
	COMMON: 'bg-border/50 text-text-secondary',
	UNCOMMON: 'bg-success/15 text-success',
	RARE: 'bg-info/15 text-info',
	EPIC: 'bg-accent-purple/15 text-accent-purple',
	LEGENDARY: 'bg-gold/20 text-gold',
}

// Badge preview - shows badges you can unlock (uses proper badge registry)
const BadgePreview = ({
	badges,
	maxVisible = 2,
}: {
	badges?: string[]
	maxVisible?: number
}) => {
	if (!badges || badges.length === 0) return null

	// Resolve badge names to full badge objects with metadata
	const resolvedBadges = resolveBadgesWithFallback(badges)
	const visibleBadges = resolvedBadges.slice(0, maxVisible)
	const remaining = resolvedBadges.length - maxVisible

	return (
		<div className='flex items-center gap-1'>
			<span className='text-xs'>🏆</span>
			<div className='flex items-center gap-1'>
				{visibleBadges.map(badge => (
					<span
						key={badge.id}
						className={cn(
							'flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-medium',
							RARITY_STYLES[badge.rarity] || RARITY_STYLES.COMMON,
						)}
						title={`${badge.name} (${badge.rarity})`}
					>
						<span>{badge.icon}</span>
						<span className='max-w-16 truncate'>{badge.name}</span>
					</span>
				))}
				{remaining > 0 && (
					<span className='rounded-full bg-border px-1.5 py-0.5 text-2xs font-medium text-text-muted'>
						+{remaining}
					</span>
				)}
			</div>
		</div>
	)
}

// ============================================
// VARIANT: FEED CARD
// ============================================

const FeedCard = ({
	id,
	title,
	imageUrl,
	author,
	cookTimeMinutes,
	difficulty,
	xpReward,
	cookCount,
	rating,
	skillTags,
	badges,
	qualityTier,
	onCookNow,
}: FeedCardProps) => {
	const t = useTranslations('recipe')
	const formattedCookCount = formatPositiveSocialCount(cookCount ?? 0)
	return (
		<motion.article
			whileHover={CARD_FEED_HOVER}
			transition={TRANSITION_SPRING}
			className='relative overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-card transition-all duration-300 hover:border-border-medium hover:shadow-warm'
		>
			<div className='h-full w-full'>
				<Link
					href={`/recipes/${id}`}
					className='block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg rounded-2xl'
				>
					{/* Image - using Next.js Image wrapped in motion.div for optimization */}
					<motion.div
						className='relative aspect-video overflow-hidden'
						whileHover={IMAGE_ZOOM_HOVER}
						transition={TRANSITION_SPRING}
					>
						<Image
							src={imageUrl}
							alt={title}
							fallbackType='recipe'
							fill
							className='object-cover transition-transform duration-500'
							sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
						/>
						{/* Scrim — top fade for XP badge readability, bottom fade for card blend */}
						<div className='pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/25 to-transparent' />
						<div className='pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent' />
					</motion.div>

					{/* Content */}
					<div className='p-4'>
						<h3 className='mb-2 text-lg font-serif font-bold'>{title}</h3>

						{/* Skills you'll learn */}
						{skillTags && skillTags.length > 0 && (
							<div className='mb-2'>
								<SkillTagsRow skills={skillTags} maxVisible={3} size='small' />
							</div>
						)}

						<div className='mb-3 flex items-center gap-2.5 text-sm text-text-muted'>
							{author && (
								<>
									<span className='flex items-center gap-1.5'>
										<Image
											src={author.avatarUrl}
											alt={author.name}
											fallbackType='avatar'
											width={24}
											height={24}
											className='size-6 rounded-full'
										/>
										{author.name}
									</span>
									<span className='text-border'>•</span>
								</>
							)}
							<span className='flex items-center gap-1'>
								<Clock className='size-3.5' />
								{formatCookingTime(cookTimeMinutes)}
							</span>
						</div>

						<div className='flex items-center justify-between gap-4'>
							<div className='flex gap-4'>
								{formattedCookCount && (
									<span className='flex items-center gap-1.5 text-sm text-success tabular-nums'>
										<ChefHat className='size-4' />
										{formattedCookCount} {t('cookedCount')}
									</span>
								)}
								{rating > 0 && (
									<span className='flex items-center gap-1.5 text-sm text-warning tabular-nums'>
										<Star className='size-4' />
										{rating.toFixed(1)}
									</span>
								)}
							</div>
							{/* Badges you can unlock */}
							{badges && badges.length > 0 && (
								<BadgePreview badges={badges} maxVisible={1} />
							)}
						</div>
					</div>
				</Link>

				{/* Cook now button */}
				<motion.button
					type='button'
					onClick={onCookNow}
					whileHover={BUTTON_HOVER}
					whileTap={BUTTON_TAP}
					className='absolute bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<Play className='size-4' />
					{t('cookNow')}
				</motion.button>
			</div>
		</motion.article>
	)
}

// ============================================
// VARIANT: GRID CARD
// ============================================

const GridCard = ({
	id,
	title,
	description,
	imageUrl,
	author,
	cookTimeMinutes,
	difficulty,
	xpReward,
	cookCount,
	rating,
	skillTags,
	badges,
	qualityTier,
	onCook,
	onSave,
	isSaved,
}: GridCardProps) => {
	const t = useTranslations('recipe')
	const formattedCookCount = formatPositiveSocialCount(cookCount ?? 0)
	const hasRating = rating !== undefined && rating > 0
	const hasStats =
		cookTimeMinutes !== undefined || Boolean(formattedCookCount) || hasRating
	const hasRecipePhoto = imageUrl !== RECIPE_IMAGE_PLACEHOLDER

	return (
		<motion.article
			whileHover={CARD_GRID_HOVER}
			transition={TRANSITION_SPRING}
			className='group/recipe overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-card transition-all duration-300 hover:border-border-medium hover:shadow-warm'
		>
			<div className='h-full w-full'>
				<Link
					href={`/recipes/${id}`}
					className='block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg rounded-2xl'
				>
					{/* Image - using Next.js Image wrapped in motion.div for optimization */}
					<motion.div
						className={cn(
							'explore-recipe-image relative overflow-hidden sm:aspect-[4/3]',
							hasRecipePhoto ? 'aspect-[4/3]' : 'aspect-[2.2/1]',
						)}
						whileHover={IMAGE_ZOOM_LARGE_HOVER}
						transition={TRANSITION_SPRING}
					>
						{hasRecipePhoto && (
							<>
								<div className='pointer-events-none absolute inset-x-0 top-0 z-10 h-14 bg-gradient-to-b from-black/30 to-transparent' />
								<div className='pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-black/40 to-transparent' />
							</>
						)}
						{hasRecipePhoto ? (
							<Image
								src={imageUrl}
								alt={title}
								fallbackType='recipe'
								fill
								className='object-cover'
								sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
							/>
						) : (
							<div
								role='img'
								aria-label={`${title}: ${t('imageUnavailable')}`}
								className='absolute inset-0 flex items-center justify-center gap-2 bg-bg-elevated text-text-muted'
							>
								<ImageOff className='size-5' aria-hidden='true' />
								<span className='text-xs font-medium'>
									{t('imageUnavailable')}
								</span>
							</div>
						)}
						<XPBadge xp={xpReward} />
						{/* Difficulty indicator - subtle pill instead of ribbon per design feedback */}
						{difficulty && (
							<DifficultyIndicator difficulty={difficulty} showLabel />
						)}
						{/* Quality badge - only show Foolproof tier */}
						{qualityTier === 'Foolproof' && (
							<div className='absolute right-3 top-3'>
								<QualityBadge
									tier='Foolproof'
									size='sm'
									showLabel
									showScore={false}
									animate={false}
								/>
							</div>
						)}
					</motion.div>

					{/* Content */}
					<div className='explore-recipe-content p-4'>
						<h3 className='mb-1.5 text-label font-semibold leading-snug tracking-tight text-text-primary'>
							{title}
						</h3>
						{description && (
							<p className='mb-2 line-clamp-2 text-sm leading-relaxed text-text-muted'>
								{description}
							</p>
						)}

						{/* Skills & Badges - compact row to reduce vertical space */}
						{(skillTags?.length || badges?.length) && (
							<div className='mb-2 flex flex-wrap items-center gap-x-3 gap-y-1'>
								{skillTags && skillTags.length > 0 && (
									<SkillTagsRow
										skills={skillTags}
										maxVisible={2}
										size='small'
									/>
								)}
								{badges && badges.length > 0 && (
									<BadgePreview badges={badges} maxVisible={1} />
								)}
							</div>
						)}

						{/* Stats row only exists when the source supplied proof. */}
						{hasStats && (
							<div className='mb-3 flex items-center justify-between text-sm text-text-muted'>
								<div className='flex items-center gap-3'>
									{cookTimeMinutes !== undefined && (
										<span className='flex items-center gap-1'>
											<Clock className='size-3.5' />
											{formatCookingTime(cookTimeMinutes)}
										</span>
									)}
									{formattedCookCount && (
										<span className='flex items-center gap-1 text-success tabular-nums'>
											<ChefHat className='size-3.5' />
											{formattedCookCount}
										</span>
									)}
								</div>
								{rating !== undefined && rating > 0 && (
									<span className='flex items-center gap-1 text-warning tabular-nums'>
										⭐ {rating.toFixed(1)}
									</span>
								)}
							</div>
						)}

						{/* Author - only show if valid author data exists */}
						{author && (
							<div className='mb-4 flex items-center gap-2 text-sm'>
								<Image
									src={author.avatarUrl}
									alt={author.name}
									fallbackType='avatar'
									width={28}
									height={28}
									className='size-7 rounded-full'
								/>
								<span>{author.name}</span>
								{author.isVerified && (
									<span className='rounded-full bg-success px-1.5 py-0.5 text-2xs text-white'>
										✓
									</span>
								)}
							</div>
						)}
					</div>
				</Link>

				{/* Actions - more subtle, card is already clickable */}
				<div className='flex gap-2 border-t border-border-subtle/60 px-4 py-3'>
					<motion.button
						type='button'
						onClick={e => {
							e.preventDefault()
							e.stopPropagation()
							onCook?.()
						}}
						whileHover={BUTTON_HOVER}
						whileTap={BUTTON_TAP}
						className='flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand py-2 text-sm font-semibold text-white shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						<Play className='size-4' />
						{t('startCooking')}
					</motion.button>
					<motion.button
						type='button'
						onClick={e => {
							e.preventDefault()
							e.stopPropagation()
							onSave?.()
						}}
						whileHover={BUTTON_SUBTLE_HOVER}
						whileTap={BUTTON_SUBTLE_TAP}
						transition={TRANSITION_SPRING}
						aria-label={isSaved ? t('removeFromSaved') : t('saveRecipe')}
						className={cn(
							'flex size-9 items-center justify-center rounded-xl transition-all focus-visible:ring-2 focus-visible:ring-brand/50',
							isSaved
								? 'bg-gold/15 text-gold'
								: 'text-text-muted hover:bg-gold/10 hover:text-gold',
						)}
					>
						<motion.div
							variants={BOOKMARK_SLIDE}
							animate={isSaved ? 'saved' : 'unsaved'}
							initial={false}
						>
							<Bookmark className={cn('size-5', isSaved && 'fill-current')} />
						</motion.div>
					</motion.button>
				</div>
			</div>
		</motion.article>
	)
}

// ============================================
// VARIANT: FEATURED CARD
// ============================================

const FeaturedCard = ({
	id,
	title,
	description,
	imageUrl,
	author,
	cookTimeMinutes,
	difficulty,
	xpReward,
	cookCount,
	rating,
	skillTags,
	badges,
	isTrending,
	onCook,
}: FeaturedCardProps) => {
	const t = useTranslations('recipe')
	const formattedCookCount = formatPositiveSocialCount(cookCount)
	return (
		<motion.article
			whileHover={CARD_FEATURED_HOVER}
			transition={TRANSITION_SPRING}
			className='overflow-hidden rounded-2xl shadow-warm'
		>
			<div className='h-full w-full'>
				<Link
					href={`/recipes/${id}`}
					className='block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg rounded-2xl'
				>
					<div className='relative aspect-video min-h-panel-md'>
						<Image
							src={imageUrl}
							alt={title}
							fallbackType='recipe'
							fill
							sizes='(max-width: 768px) 100vw, 50vw'
							className='object-cover'
						/>
						{/* Gradient overlay */}
						<div className='pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent' />

						{/* Trending badge */}
						{isTrending && (
							<div className='absolute left-5 top-5 flex items-center gap-1.5 rounded-full bg-gradient-to-br from-error to-error/80 px-4 py-2.5 text-sm font-bold text-white'>
								<TrendingUp className='size-4' />
								{t('trending')}
							</div>
						)}

						{/* XP + Difficulty badges */}
						<div className='absolute right-5 top-5 flex flex-col items-end gap-2.5'>
							{xpReward != null && xpReward > 0 && (
								<div className='flex items-center gap-1.5 rounded-full bg-gradient-to-br from-success to-success/80 px-4 py-2.5 text-base font-bold text-white shadow-warm shadow-success/40'>
									<span className='text-lg'>⚡</span>
									<span className='tabular-nums'>{xpReward} XP</span>
								</div>
							)}
							<div
								className={cn(
									'rounded-full px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-white',
									(difficultyConfig[difficulty] ?? difficultyConfig.Beginner)
										.bgColor,
								)}
							>
								{t('difficultyChallenge', {
									difficulty: difficulty
										? t(`diff${difficulty}`)
										: t('diffBeginner'),
								})}
							</div>
						</div>

						{/* Content overlay */}
						<div className='absolute inset-x-0 bottom-0 z-10 p-6 md:p-8'>
							<h3 className='mb-3 text-xl font-bold tracking-tight text-white drop-shadow-md md:text-2xl'>
								{title}
							</h3>
							{description && (
								<p className='mb-4 max-w-lg text-sm text-white/80 md:text-base'>
									{description}
								</p>
							)}

							{/* Skills you'll learn */}
							{skillTags && skillTags.length > 0 && (
								<div className='mb-4 flex flex-wrap gap-2'>
									{skillTags.slice(0, 4).map(skill => (
										<span
											key={skill}
											className='rounded-full bg-white/20 px-3 py-1 text-xs font-medium text-white'
										>
											{skill}
										</span>
									))}
								</div>
							)}

							{/* Badges you can unlock */}
							{badges && badges.length > 0 && (
								<div className='mb-4 flex items-center gap-2'>
									<span className='text-sm'>🏆</span>
									<div className='flex gap-1.5'>
										{badges.slice(0, 2).map(badge => (
											<span
												key={badge}
												className='rounded-full bg-gold/30 px-2.5 py-1 text-xs font-medium text-gold'
											>
												{badge}
											</span>
										))}
										{badges.length > 2 && (
											<span className='rounded-full bg-white/20 px-2 py-1 text-xs font-medium text-white/70'>
												+{badges.length - 2}
											</span>
										)}
									</div>
								</div>
							)}

							{/* Stats */}
							<div className='mb-5 flex flex-wrap gap-4 md:gap-6'>
								{formattedCookCount && (
									<span className='flex items-center gap-1.5 text-sm text-white/90'>
										<ChefHat className='size-4' />
										{formattedCookCount} {t('cookedCount')}
									</span>
								)}
								{rating > 0 && (
									<span className='flex items-center gap-1.5 text-sm text-white/90'>
										<Star className='size-4' />
										{rating.toFixed(1)}
									</span>
								)}
								<span className='flex items-center gap-1.5 text-sm text-white/90'>
									<Clock className='size-4' />
									{formatCookingTime(cookTimeMinutes)}
								</span>
							</div>

							{/* Author - only show if valid author data */}
							{author && (
								<div className='mb-6 flex items-center gap-3.5'>
									<Image
										src={author.avatarUrl}
										alt={author.name}
										fallbackType='avatar'
										width={48}
										height={48}
										className='size-12 rounded-full border-2 border-white/30'
									/>
									<div className='flex flex-col'>
										<span className='font-bold text-white'>{author.name}</span>
										{author.title && (
											<span className='text-sm text-white/70'>
												{author.title}
											</span>
										)}
									</div>
								</div>
							)}

							{/* CTA */}
							<motion.button
								type='button'
								onClick={e => {
									e.preventDefault()
									onCook?.()
								}}
								whileHover={BUTTON_HOVER}
								whileTap={BUTTON_TAP}
								transition={TRANSITION_SPRING}
								className='inline-flex items-center gap-2.5 rounded-2xl bg-brand px-6 py-4 text-base font-bold text-white shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow md:px-8 md:text-lg focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								<Play className='size-5 md:size-6' />
								{t('startCooking')}
								{xpReward != null && xpReward > 0 && (
									<span className='rounded-full bg-white/20 px-3 py-1 text-sm font-semibold max-md:hidden'>
										{t('earnXp', { xp: xpReward })}
									</span>
								)}
							</motion.button>
						</div>
					</div>
				</Link>
			</div>
		</motion.article>
	)
}

// ============================================
// VARIANT: COOKED CARD (With Mastery)
// ============================================

const CookedCard = ({
	id,
	title,
	imageUrl,
	mastery,
	onCookAgain,
	onViewHistory,
}: CookedCardProps) => {
	const t = useTranslations('recipe')
	return (
		<motion.article
			whileHover={CARD_FEED_HOVER}
			transition={TRANSITION_SPRING}
			className='overflow-hidden rounded-2xl border border-xp/25 bg-bg-card shadow-card transition-all duration-300 hover:border-xp/45 hover:shadow-warm'
		>
			<div className='h-full w-full'>
				<Link
					href={`/recipes/${id}`}
					className='block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg rounded-2xl'
				>
					{/* Image */}
					<div className='relative aspect-video overflow-hidden'>
						<Image
							src={imageUrl}
							alt={title}
							fallbackType='recipe'
							fill
							sizes='(max-width: 768px) 100vw, 33vw'
							className='object-cover'
						/>
						<MasteryBadge level={mastery.masteryLevel} />
						<div className='absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold tabular-nums text-white'>
							{t('cookedTimes', { count: mastery.personalCookCount })}
						</div>
					</div>

					{/* Content */}
					<div className='p-4'>
						<h3 className='mb-3.5 text-label font-semibold leading-snug tracking-tight text-text-primary'>
							{title}
						</h3>

						{/* Mastery progress */}
						<div className='mb-4'>
							<div className='mb-2 flex items-center justify-between text-xs'>
								<span className='font-semibold text-xp'>{t('mastery')}</span>
								<span className='text-text-muted'>
									{t('moreCooksToMilestone', {
										count: mastery.cooksToNextMilestone,
									})}
								</span>
							</div>
							<div className='relative mb-2 h-2 overflow-hidden rounded-full bg-border'>
								<motion.div
									initial={{ width: 0 }}
									animate={{ width: `${mastery.masteryPercent}%` }}
									transition={{ duration: DURATION_S.slow }}
									className='h-full rounded-full bg-gradient-xp'
								/>
							</div>
							<div className='flex justify-between text-xs'>
								{[1, 3, 7, 25].map(milestone => (
									<span
										key={milestone}
										className={cn(
											'rounded-full px-2 py-0.5',
											mastery.personalCookCount >= milestone
												? 'bg-xp/20 text-xp'
												: mastery.personalCookCount === milestone - 1
													? 'bg-xp text-white'
													: 'bg-border text-text-muted',
										)}
									>
										{milestone}
									</span>
								))}
							</div>
						</div>

						{/* XP summary */}
						<div className='mb-4 flex items-center justify-between rounded-xl bg-success/10 px-3 py-2.5 text-sm'>
							<span className='font-bold tabular-nums text-success'>
								{t('xpEarned', { xp: mastery.totalXpEarned })}
							</span>
							<span className='tabular-nums text-text-muted'>
								{t('nextCookXp', {
									xp: mastery.nextCookXp,
									percent: mastery.nextCookPercent,
								})}
							</span>
						</div>
					</div>
				</Link>

				{/* Actions */}
				<div className='flex gap-2 border-t border-border-subtle/60 px-4 py-3'>
					<motion.button
						type='button'
						onClick={onCookAgain}
						whileHover={BUTTON_HOVER}
						whileTap={BUTTON_TAP}
						className='flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-xp py-2.5 text-sm font-bold text-white shadow-warm transition-all hover:bg-xp/90 hover:shadow-glow focus-visible:ring-2 focus-visible:ring-xp/50'
					>
						<RefreshCw className='size-4' />
						{t('cookAgain')}
					</motion.button>
					<motion.button
						type='button'
						onClick={onViewHistory}
						whileHover={BUTTON_SUBTLE_HOVER}
						whileTap={BUTTON_SUBTLE_TAP}
						transition={TRANSITION_SPRING}
						className='flex size-9 items-center justify-center rounded-xl border border-border-medium bg-bg-elevated text-text-muted hover:border-xp/30 hover:bg-xp/10 hover:text-xp focus-visible:ring-2 focus-visible:ring-xp/50'
						aria-label={t('viewCookingHistory')}
					>
						<History className='size-4' />
					</motion.button>
				</div>
			</div>
		</motion.article>
	)
}

// ============================================
// VARIANT: MINI CARD (Horizontal)
// ============================================

const MiniCard = ({
	id,
	title,
	imageUrl,
	xpReward,
	cookTimeMinutes,
	difficulty,
	onCook,
}: MiniCardProps) => {
	const t = useTranslations('recipe')
	return (
		<motion.article
			whileHover={{ y: -2 }}
			transition={TRANSITION_SPRING}
			className='flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-card p-3 shadow-card transition-all duration-200 hover:border-brand/30 hover:shadow-warm'
		>
			<Link
				href={`/recipes/${id}`}
				className='flex flex-1 items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-xl'
			>
				<Image
					src={imageUrl}
					alt={title}
					fallbackType='recipe'
					width={56}
					height={56}
					className='size-14 flex-shrink-0 rounded-xl object-cover'
				/>
				<div className='min-w-0 flex-1'>
					<h4 className='mb-1 truncate text-caption font-semibold leading-tight text-text-primary'>
						{title}
					</h4>
					<div className='flex items-center gap-2.5 text-xs'>
						{xpReward != null && xpReward > 0 && (
							<span className='font-semibold tabular-nums text-success'>
								⚡ {xpReward} XP
							</span>
						)}
						<span className='text-text-muted'>{cookTimeMinutes} min</span>
						<span
							className={cn(
								'rounded-xl px-2 py-0.5 font-semibold',
								difficulty === 'Beginner' && 'bg-success/10 text-success',
								difficulty === 'Intermediate' && 'bg-warning/10 text-warning',
								difficulty === 'Advanced' && 'bg-error/10 text-error',
								difficulty === 'Expert' && 'bg-xp/10 text-xp',
							)}
						>
							{difficulty ? t(`diff${difficulty}`) : t('diffBeginner')}
						</span>
					</div>
				</div>
			</Link>
			<motion.button
				type='button'
				onClick={onCook}
				whileHover={ICON_BUTTON_HOVER}
				whileTap={ICON_BUTTON_TAP}
				transition={TRANSITION_SPRING}
				aria-label={t('startCookingLabel')}
				className='flex size-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow focus-visible:ring-2 focus-visible:ring-brand/50'
			>
				<Play className='size-4' />
			</motion.button>
		</motion.article>
	)
}

// ============================================
// MAIN EXPORT
// ============================================

const RecipeCardEnhancedContent = (props: RecipeCardEnhancedProps) => {
	switch (props.variant) {
		case 'feed':
			return <FeedCard {...props} />
		case 'grid':
			return <GridCard {...props} />
		case 'featured':
			return <FeaturedCard {...props} />
		case 'cooked':
			return <CookedCard {...props} />
		case 'mini':
			return <MiniCard {...props} />
		default:
			return null
	}
}

export const RecipeCardEnhanced = (props: RecipeCardEnhancedProps) => {
	const locale = useLocale()
	const description = 'description' in props ? props.description : undefined
	// Translate reviewed source text only. IDs, callbacks and request data remain
	// the original values; a same-title user recipe is not a seed match.
	const displayProps =
		description == null
			? props
			: {
					...props,
					title: localizedRecipeTitle(props.title, locale, description),
					description: localizedRecipeDescription(
						props.title,
						description,
						locale,
					),
				}
	return (
		<ErrorBoundary
			fallbackRender={({ error, onReset }) => (
				<RecipeCardErrorFallback error={error} onReset={onReset} />
			)}
		>
			<RecipeCardEnhancedContent {...displayProps} />
		</ErrorBoundary>
	)
}

// Export individual variants for direct use
export { FeedCard, GridCard, FeaturedCard, CookedCard, MiniCard }
