'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { motion, AnimatePresence } from 'framer-motion'
import { useCookingStore } from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import { useUiStore } from '@/store/uiStore'
import { getCurrentSession, CookingSession } from '@/services/cookingSession'
import { getRecipeById } from '@/services/recipe'
import { Button } from '@/components/ui/button'
import { Play, X, ChefHat, Clock, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
	TRANSITION_SPRING,
	fadeInUp,
	BUTTON_HOVER,
	BUTTON_TAP,
	DURATION_S,
} from '@/lib/motion'
import Image from 'next/image'
import { logDevError } from '@/lib/dev-log'
import { deriveCookingProgress } from '@/lib/cooking-progress'

interface ResumeCookingBannerProps {
	className?: string
}

const RESUME_BANNER_TIMEOUT_MS = 5000

/**
 * ResumeCookingBanner - Shows when user has an interrupted/paused cooking session
 *
 * RECOVERY.3: Critical UX for session recovery on return visit.
 * - Checks for active sessions on mount
 * - Shows prominent CTA to resume cooking
 * - Displays session progress and recipe info
 */
export const ResumeCookingBanner = ({
	className,
}: ResumeCookingBannerProps) => {
	const t = useTranslations('cooking')
	const tc = useTranslations('common')
	const [pendingSession, setPendingSession] = useState<CookingSession | null>(
		null,
	)
	const [recipeName, setRecipeName] = useState<string>('')
	const [recipeImage, setRecipeImage] = useState<string>('')
	const [pendingOwnerId, setPendingOwnerId] = useState<string | null>(null)
	const [isDismissed, setIsDismissed] = useState(false)
	const [isLoading, setIsLoading] = useState(true)
	const [isResuming, setIsResuming] = useState(false)

	const { session: activeStoreSession, resumeExistingSession } =
		useCookingStore()
	const { expandCookingPanel, cookingMode } = useUiStore()
	const userId = useAuthStore(state => state.user?.userId ?? null)
	const ownerIdRef = useRef(userId)

	// Check for the current owner's pending session; never retain a prior owner's banner.
	useEffect(() => {
		let cancelled = false
		const ownerChanged = ownerIdRef.current !== userId
		ownerIdRef.current = userId
		if (ownerChanged) {
			setPendingSession(null)
			setPendingOwnerId(null)
			setRecipeName('')
			setRecipeImage('')
			setIsDismissed(false)
			setIsResuming(false)
		}
		setIsLoading(true)

		const checkForPendingSession = async () => {
			// Skip if already have an active session in store or cooking UI is open
			if (activeStoreSession || cookingMode !== 'hidden') {
				if (!cancelled) setIsLoading(false)
				return
			}

			try {
				const response = await getCurrentSession({
					timeoutMs: RESUME_BANNER_TIMEOUT_MS,
				})
				if (cancelled) return
				if (
					response.success &&
					response.data &&
					response.data.recipeId && // Guard: ensure recipeId exists
					(response.data.status === 'in_progress' ||
						response.data.status === 'paused')
				) {
					setPendingOwnerId(userId)
					setPendingSession(response.data)

					// Fetch recipe details for display
					const recipeResponse = await getRecipeById(response.data.recipeId, {
						timeoutMs: RESUME_BANNER_TIMEOUT_MS,
					})
					if (!cancelled && recipeResponse.success && recipeResponse.data) {
						setRecipeName(recipeResponse.data.title)
						setRecipeImage(
							recipeResponse.data.coverImageUrl?.[0] ||
								'/placeholder-recipe.svg',
						)
					}
				}
			} catch (error) {
				logDevError('[ResumeCookingBanner] session check failed:', error)
			} finally {
				if (!cancelled) setIsLoading(false)
			}
		}

		checkForPendingSession()
		return () => {
			cancelled = true
		}
	}, [activeStoreSession, cookingMode, userId])

	const handleResume = async () => {
		if (!pendingSession) return

		setIsResuming(true)
		try {
			const success = await resumeExistingSession()
			if (success) {
				expandCookingPanel()
				setPendingSession(null) // Clear banner
			}
		} finally {
			setIsResuming(false)
		}
	}

	const handleDismiss = () => {
		setIsDismissed(true)
	}

	// Calculate progress
	const { currentStep, totalSteps, completedCount, progressPercent } =
		deriveCookingProgress({
			currentStep: pendingSession?.currentStep,
			completedSteps: pendingSession?.completedSteps,
			sessionTotalSteps: pendingSession?.totalSteps,
			recipeTotalSteps: pendingSession?.recipe?.totalSteps,
		})

	// Don't show if loading, dismissed, no pending session, or already cooking
	if (
		isLoading ||
		isDismissed ||
		!pendingSession ||
		pendingOwnerId !== userId ||
		activeStoreSession ||
		cookingMode !== 'hidden'
	) {
		return null
	}

	const isPaused = pendingSession.status === 'paused'

	return (
		<AnimatePresence>
			<motion.div
				className={cn(
					'relative overflow-hidden rounded-2xl border',
					'bg-gradient-to-r from-brand/12 via-brand/6 to-bg-elevated/40',
					'border-brand/25 shadow-glow',
					className,
				)}
				variants={fadeInUp}
				initial='hidden'
				animate='visible'
				exit='hidden'
				transition={TRANSITION_SPRING}
			>
				{/* Dismiss button */}
				<button
					type='button'
					onClick={handleDismiss}
					className='absolute right-3 top-3 z-10 rounded-full p-1.5 text-text-muted hover:bg-bg-elevated hover:text-text-primary transition-colors'
					aria-label={tc('ariaDismiss')}
				>
					<X className='size-4' />
				</button>

				<div className='flex flex-col gap-4 p-4 md:flex-row md:items-center md:gap-6 md:p-5'>
					{/* Recipe image */}
					{recipeImage && (
						<div className='relative size-16 shrink-0 overflow-hidden rounded-xl md:size-20'>
							<Image
								src={recipeImage}
								alt={recipeName}
								fill
								sizes='(max-width: 768px) 64px, 80px'
								className='object-cover'
							/>
							{/* Progress ring overlay */}
							<div className='absolute inset-0 flex items-center justify-center bg-black/30'>
								<div className='flex size-10 items-center justify-center rounded-full bg-white/90 text-xs font-bold text-brand tabular-nums'>
									{progressPercent}%
								</div>
							</div>
						</div>
					)}

					{/* Content */}
					<div className='flex-1 space-y-1'>
						<div className='flex items-center gap-2'>
							{isPaused ? (
								<AlertTriangle className='size-4 text-warning' />
							) : (
								<ChefHat className='size-4 text-brand' />
							)}
							<h3 className='text-base font-semibold text-text-primary'>
								{isPaused ? t('pausedSession') : t('resumeCooking')}
							</h3>
						</div>
						<p className='text-sm text-text-secondary'>
							{recipeName || t('yourRecipe')} —{' '}
							<span className='tabular-nums'>
								{t('stepOf', {
									current: currentStep,
									total: totalSteps,
								})}
							</span>
						</p>
						<div className='flex items-center gap-3 text-xs text-text-muted'>
							<span className='flex items-center gap-1 tabular-nums'>
								<Clock className='size-3' />
								{t('stepsCompleted', { count: completedCount })}
							</span>
						</div>
					</div>

					{/* CTA */}
					<motion.div
						whileHover={BUTTON_HOVER}
						whileTap={BUTTON_TAP}
						className='shrink-0'
					>
						<Button
							onClick={handleResume}
							disabled={isResuming}
							className='w-full gap-2 bg-gradient-to-r from-brand to-brand/85 text-white shadow-glow hover:shadow-glow md:w-auto'
						>
							{isResuming ? (
								<>
									<span className='size-4 animate-spin rounded-full border-2 border-white border-t-transparent' />
									{t('resuming')}
								</>
							) : (
								<>
									<Play className='size-4' />
									{t('resumeCooking')}
								</>
							)}
						</Button>
					</motion.div>
				</div>

				{/* Progress bar */}
				<div className='h-1 w-full bg-brand/10'>
					<motion.div
						className='h-full bg-brand'
						initial={{ width: 0 }}
						animate={{ width: `${progressPercent}%` }}
						transition={{ duration: DURATION_S.slow, ease: 'easeOut' }}
					/>
				</div>
			</motion.div>
		</AnimatePresence>
	)
}
