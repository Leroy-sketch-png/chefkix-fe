'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Portal } from '@/components/ui/portal'
import { DockedConnectionStatus } from './CookConnectionStatus'
import { useCookingStore } from '@/store/cookingStore'
import { useOwnedCookingView } from '@/hooks/useOwnedCookingView'
import { useUiStore } from '@/store/uiStore'
import { ChevronUp, Pause, Play, X, Timer, ChefHat } from 'lucide-react'
import { cn } from '@/lib/utils'
import { deriveCookingProgress } from '@/lib/cooking-progress'
import { getDisplayCookingTimer } from '@/lib/cooking/timer-display'
import { localizedRecipeTitle } from '@/lib/recipe-localization'
import { useLocale, useTranslations } from 'next-intl'
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogDescription,
	DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

export const MiniCookingBar = () => {
	const locale = useLocale()
	const t = useTranslations('cooking')
	const { cookingMode, setCookingMode, closeCookingPanel } = useUiStore()
	const {
		session,
		sessionOwnerId,
		isPreviewMode,
		recipe,
		localTimers,
		pauseCooking,
		resumeCooking,
		abandonCooking,
	} = useCookingStore()
	const ownsView = useOwnedCookingView(sessionOwnerId, isPreviewMode)
	const [showExitConfirm, setShowExitConfirm] = useState(false)
	const [isAbandoning, setIsAbandoning] = useState(false)

	// Mini mode stays reachable at every viewport. Docked mode uses this bar only
	// below xl, where the desktop CookingPanel is unavailable.
	const isActiveSession =
		ownsView &&
		session &&
		session.status !== 'completed' &&
		session.status !== 'abandoned'
	const isVisible =
		(cookingMode === 'mini' || cookingMode === 'docked') &&
		isActiveSession &&
		recipe

	// Timer ticking is now centralized in CookingTimerProvider

	// Get first active timer for display
	const firstTimer = getDisplayCookingTimer(localTimers)
	const timerSeconds = firstTimer?.[1]?.remaining ?? 0
	const timerMinutes = Math.floor(timerSeconds / 60)
	const timerSecs = timerSeconds % 60
	const hasActiveTimer = timerSeconds > 0
	const hasFinishedTimer = !!firstTimer && timerSeconds === 0

	const { currentStep, totalSteps, progressPercent } = deriveCookingProgress({
		currentStep: session?.currentStep,
		completedSteps: session?.completedSteps,
		sessionTotalSteps: session?.totalSteps,
		recipeTotalSteps: recipe?.steps?.length,
	})
	const isPaused = session?.status === 'paused'

	const handleExpand = () => {
		// Always expand to fullscreen from mini bar
		// On xl+ screens, the CookingPanel is visible and user can use that
		// Expanding gives the focused cooking experience regardless of screen size
		setCookingMode('expanded')
	}

	const handlePlayPause = async () => {
		try {
			if (isPaused) {
				await resumeCooking()
			} else {
				await pauseCooking()
			}
		} catch {
			toast.error(t('failedUpdate'))
		}
	}

	return (
		<>
			<AnimatePresence>
				{isVisible && (
					<Portal>
						<motion.div
							key='mini-cooking-bar'
							data-docked-cook=''
							initial={{ y: 100, opacity: 0 }}
							animate={{ y: 0, opacity: 1 }}
							exit={{ y: 100, opacity: 0 }}
							transition={{ type: 'spring', stiffness: 300, damping: 30 }}
							className={cn(
								'fixed inset-x-0 bottom-18 z-sticky border-t border-border-subtle/60 bg-gradient-to-r from-bg-card/95 via-bg-card/97 to-bg-card/95 shadow-lg backdrop-blur-xl md:bottom-0',
								cookingMode === 'docked' && 'xl:hidden',
							)}
						>
							<DockedConnectionStatus />
							<div className='flex items-center gap-3 px-4 py-3'>
								{/* Recipe Info */}
								<button
									type='button'
									onClick={handleExpand}
									className='flex min-w-0 flex-1 items-center gap-3'
								>
									<div className='grid size-10 flex-shrink-0 place-items-center rounded-xl bg-gradient-hero text-white shadow-card'>
										<ChefHat className='size-5' />
									</div>
									<div className='min-w-0 flex-1 text-left'>
										<h4 className='truncate text-sm font-bold text-text-primary'>
											{localizedRecipeTitle(
												recipe.title,
												locale,
												recipe.description,
											)}
										</h4>
										<p className='text-xs text-text-secondary'>
											{t('stepOf', { current: currentStep, total: totalSteps })}
											{(hasActiveTimer || hasFinishedTimer) && (
												<>
													{' '}
													• <Timer className='inline size-3' />{' '}
													{hasFinishedTimer
														? t('timerComplete')
														: `${String(timerMinutes).padStart(2, '0')}:${String(timerSecs).padStart(2, '0')}`}
												</>
											)}
										</p>
									</div>
								</button>

								{/* Controls */}
								<div className='flex items-center gap-2'>
									{/* Play/Pause */}
									<button
										type='button'
										onClick={handlePlayPause}
										title={isPaused ? t('resumeCooking') : t('pauseSession')}
										aria-label={
											isPaused ? t('resumeCooking') : t('pauseSession')
										}
										className={cn(
											'grid size-10 place-items-center rounded-full transition-all',
											isPaused
												? 'bg-brand text-white'
												: 'bg-bg-elevated text-text-secondary hover:bg-bg-hover',
										)}
									>
										{isPaused ? (
											<Play className='size-5' />
										) : (
											<Pause className='size-5' />
										)}
									</button>

									{/* Expand */}
									<button
										type='button'
										onClick={handleExpand}
										title={t('expandFull')}
										aria-label={t('expandFull')}
										className='grid size-10 place-items-center rounded-full bg-bg-elevated text-text-secondary transition-all hover:bg-bg-hover'
									>
										<ChevronUp className='size-5' />
									</button>

									{/* Close - Shows confirmation dialog */}
									<button
										type='button'
										onClick={() => setShowExitConfirm(true)}
										title={t('endSession')}
										aria-label={t('endSession')}
										className='grid size-10 place-items-center rounded-full bg-bg-elevated text-text-secondary transition-all hover:bg-error/20 hover:text-error'
									>
										<X className='size-5' />
									</button>
								</div>
							</div>

							{/* Progress Bar */}
							<div className='h-1 bg-border'>
								<motion.div
									className='h-full bg-gradient-hero'
									initial={{ scaleX: 0 }}
									animate={{
										scaleX: progressPercent / 100,
									}}
									style={{ transformOrigin: 'left' }}
								/>
							</div>
						</motion.div>
					</Portal>
				)}
			</AnimatePresence>

			{/* Exit Confirmation Dialog */}
			<Dialog open={showExitConfirm} onOpenChange={setShowExitConfirm}>
				<DialogContent className='sm:max-w-md'>
					<DialogHeader>
						<DialogTitle>{t('leaveSession')}</DialogTitle>
						<DialogDescription>
							{t('leaveDescription', { title: recipe?.title || '' })}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter className='flex flex-col gap-2 sm:flex-row'>
						<Button
							variant='outline'
							onClick={() => {
								closeCookingPanel()
								setShowExitConfirm(false)
							}}
							className='w-full sm:w-auto'
						>
							{t('minimize')}
						</Button>
						<Button
							variant='destructive'
							disabled={isAbandoning}
							onClick={async () => {
								setIsAbandoning(true)
								try {
									await abandonCooking()
									closeCookingPanel()
									setShowExitConfirm(false)
								} catch {
									setIsAbandoning(false)
								}
							}}
							className='w-full sm:w-auto'
						>
							{t('abandonSession')}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
