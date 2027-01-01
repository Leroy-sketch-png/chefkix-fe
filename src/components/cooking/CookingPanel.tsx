'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { getTotalTime } from '@/lib/types/recipe'
import { motion, AnimatePresence } from 'framer-motion'
import Image from 'next/image'
import { recoveryContentForLocale, useCookingStore } from '@/store/cookingStore'
import { DockedConnectionStatus } from './CookConnectionStatus'
import {
	pendingSnapshot,
	subscribePending,
} from '@/lib/cooking/pending-recovery'
import { useSyncExternalStore } from 'react'
import { useAuthStore } from '@/store/authStore'
import { useOwnedCookingView } from '@/hooks/useOwnedCookingView'
import { useUiStore } from '@/store/uiStore'
import { RoomParticipantsBar } from './RoomParticipantsBar'
import { VoiceModeButton } from './VoiceModeButton'
import { VoiceCommandToast } from './VoiceCommandToast'
import { VoiceHelpOverlay } from './VoiceHelpOverlay'
import { KitchenAudioControl } from './KitchenAudioControl'
import { KitchenAudioChoiceDialog } from './KitchenAudioChoiceDialog'
import { useBeforeUnloadWarning } from '@/hooks/useBeforeUnloadWarning'
import { useWakeLock } from '@/hooks/useWakeLock'
import { useRuntimePreferences } from '@/components/providers/RuntimePreferencesProvider'
import { useStepPhotos } from '@/hooks/useStepPhotos'
import {
	localizedRecoveryInstruction,
	localizedStepText,
} from '@/lib/cooking/localized-step'
import { stepIngredientMeasure } from '@/lib/cooking/step-ingredient-measure'
import { reviewedCurrentCitrusInstruction } from '@/lib/cooking/applied-remaining-instructions'
import { swapGuidance } from '@/lib/cooking/swap-guidance'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { useClapDetection } from '@/hooks/useClapDetection'
import { useVoiceMode } from '@/lib/voice'
import {
	TRANSITION_SPRING,
	BUTTON_TAP,
	BUTTON_HOVER,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
} from '@/lib/motion'
import {
	ChevronLeft,
	ChevronRight,
	Square,
	Play,
	Check,
	Zap,
	X,
	Maximize2,
	Clock,
	ChefHat,
	Timer,
	AlertTriangle,
	Loader2,
	ZoomIn,
	ZoomOut,
	BookOpen,
	Camera,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { IngredientCheck } from './IngredientCheck'
import {
	localizedRecipeIngredient,
	localizedRecipeTitle,
	localizedRecipeUnit,
} from '@/lib/recipe-localization'
import { SubstitutionButton } from '@/components/recipe/SubstitutionButton'
import { TimerPauseControls } from './TimerPauseControls'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

const MiniTimer = ({
	seconds,
	isRunning,
	isActive,
	onToggle,
}: {
	seconds: number
	isRunning: boolean
	isActive: boolean
	onToggle: () => void
}) => {
	const t = useTranslations('cooking')
	const minutes = Math.floor(seconds / 60)
	const secs = seconds % 60
	const isUrgent = seconds <= 30 && seconds > 0

	return (
		<button
			type='button'
			onClick={onToggle}
			aria-label={`${seconds === 0 ? t('timerRestart') : isActive ? t('timerStop') : t('timerStart')}: ${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
			className={cn(
				'flex items-center gap-2 rounded-xl px-3 py-2 font-mono tabular-nums text-lg font-bold transition-all',
				isRunning
					? isUrgent
						? 'animate-pulse bg-error/20 text-error'
						: 'bg-brand/20 text-brand'
					: 'bg-bg-elevated text-text-secondary hover:bg-bg-hover',
			)}
		>
			<Timer className='size-4' />
			{String(minutes).padStart(2, '0')}:{String(secs).padStart(2, '0')}
			{seconds === 0 && (
				<span className='font-sans text-xs'>{t('timerComplete')}</span>
			)}
			{isActive ? <Square className='size-4' /> : <Play className='size-4' />}
		</button>
	)
}

const EMPTY_ALLERGEN_FLAGS: string[] = []

const CompactStepDots = ({
	totalSteps,
	currentStep,
	completedSteps,
	onStepClick,
}: {
	totalSteps: number
	currentStep: number
	completedSteps: Set<number>
	onStepClick: (step: number) => void
}) => (
	<div className='flex flex-wrap items-center justify-center gap-1.5'>
		{Array.from({ length: totalSteps }, (_, i) => {
			const stepNum = i + 1
			const isCompleted = completedSteps.has(stepNum)
			const isCurrent = stepNum === currentStep

			return (
				<button
					type='button'
					key={stepNum}
					onClick={() => onStepClick(stepNum)}
					className={cn(
						'grid size-7 place-items-center rounded-xl text-xs font-bold transition-all hover:scale-110',
						isCompleted
							? 'bg-success text-white'
							: isCurrent
								? 'bg-brand text-white shadow-card shadow-brand/30'
								: 'bg-bg-elevated text-text-secondary hover:bg-bg-hover',
					)}
				>
					{isCompleted ? <Check className='size-3.5' /> : stepNum}
				</button>
			)
		})}
	</div>
)

// ============================================
// MAIN DOCKED PANEL COMPONENT
// ============================================

export const CookingPanel = () => {
	const t = useTranslations('cooking')
	const { cookingMode, closeCookingPanel, expandCookingPanel } = useUiStore()
	const currentUserId = useAuthStore(state => state.user?.userId ?? null)
	const currentAllergenFlags = useAuthStore(
		state => state.user?.allergenFlags ?? EMPTY_ALLERGEN_FLAGS,
	)
	const {
		session,
		sessionOwnerId,
		recipe,
		navigateToStep,
		completeStep,
		startTimer,
		skipTimer,
		abandonCooking,
		localTimers,
		recoveryOverlay,
		clearRecoveryOverlay,
		undoSavedRecovery,
		cookChoiceNotes,
		checkedIngredients,
		toggleIngredient,
		// Co-cooking room state
		roomCode,
		participants,
		isInRoom,
	} = useCookingStore()

	// Exit confirmation dialog state
	const [showExitConfirm, setShowExitConfirm] = useState(false)
	const [isNavigating, setIsNavigating] = useState(false)
	const [kitchenMode, setKitchenMode] = useState(false) // Off by default in docked (narrow sidebar)

	// Adaptive instructions: derive default from user proficiency
	const userTitle =
		useAuthStore.getState().user?.statistics?.title ?? 'BEGINNER'
	const defaultDetail =
		userTitle === 'BEGINNER'
			? 'detailed'
			: userTitle === 'AMATEUR'
				? 'standard'
				: 'condensed'
	const [instructionDetail, setInstructionDetail] = useState<
		'detailed' | 'standard' | 'condensed'
	>(defaultDetail)

	const cycleInstructionDetail = useCallback(() => {
		setInstructionDetail(prev =>
			prev === 'detailed'
				? 'standard'
				: prev === 'standard'
					? 'condensed'
					: 'detailed',
		)
	}, [])

	// Warn before browser exit during active cooking (not preview)
	const { isPreviewMode } = useCookingStore()
	const ownsView = useOwnedCookingView(sessionOwnerId, isPreviewMode)
	const hasActiveSession =
		ownsView &&
		session?.status === 'in_progress' &&
		cookingMode !== 'hidden' &&
		!isPreviewMode
	useBeforeUnloadWarning(hasActiveSession, t('cpBeforeUnloadWarning'))
	const { preferences: runtimePreferences, isReady: preferencesReady } =
		useRuntimePreferences()

	// Keep screen awake during cooking (Wave 2: Kitchen Protocol)
	useWakeLock(
		preferencesReady && runtimePreferences.keepScreenOn && hasActiveSession,
	)

	// Voice mode for hands-free cooking (Wave 2: Kitchen Protocol)
	const voice = useVoiceMode()

	// Step photo capture (Wave 2: Kitchen Protocol)
	// Preview is local-only; keep the shared photo store attached to the real
	// session so leaving a preview cannot discard its step-photo drafts.
	const stepPhotos = useStepPhotos(
		isPreviewMode ? undefined : session?.sessionId,
	)
	const clearStepPhotos = stepPhotos.clearPhotos
	const [showPhotoPrompt, setShowPhotoPrompt] = useState(false)
	const [photoStepNumber, setPhotoStepNumber] = useState(0)

	// aria-live announcement for screen readers (Wave 2: Kitchen Protocol)
	const [liveAnnouncement, setLiveAnnouncement] = useState('')

	// Auto-start continuous voice listening in docked mode (Wave 2: Kitchen Protocol)
	useEffect(() => {
		if (hasActiveSession && voice.isSupported && !voice.isContinuous) {
			voice.startContinuous()
		}
		if (!hasActiveSession && voice.isContinuous) {
			voice.stopContinuous()
		}
	}, [hasActiveSession, voice])

	// Derive state (always compute, even if we won't render)
	const currentStepNumber = session?.currentStep ?? 1
	const step = recipe?.steps?.[currentStepNumber - 1]
	const locale = useLocale()
	const localizedRecovery = recoveryContentForLocale(recoveryOverlay, locale)
	const pendingRecovery = useSyncExternalStore(
		subscribePending,
		pendingSnapshot,
		() => null,
	)
	const recoveryInstruction =
		localizedRecovery?.instructions[currentStepNumber - 1]
	const recoveryCue = localizedRecovery?.cues[currentStepNumber - 1]
	const activeRecoveryInstruction = step
		? localizedRecoveryInstruction(
				recoveryInstruction ?? recoveryCue ?? '',
				step.description,
				locale,
			) || null
		: null
	const applicableCookChoices = cookChoiceNotes.filter(
		note =>
			note.sessionId === session?.sessionId &&
			note.recipeId === recipe?.id &&
			note.stepNumber === currentStepNumber &&
			note.ownerId === (isPreviewMode ? null : currentUserId) &&
			(note.screenedFromStepNumber == null ||
				note.screenedFromStepNumber === currentStepNumber) &&
			(!note.screenedPantry ||
				resolveAllergenSafety(
					{
						name: note.substituteIngredient,
						ratio: null,
						notes: '',
						confidenceScore: null,
					},
					currentAllergenFlags,
				).status !== 'blocked'),
	)
	const activeCookChoice =
		applicableCookChoices.length === 1 ? applicableCookChoices[0] : null
	const appliedCookChoiceDetails = (() => {
		if (!step || !activeCookChoice || activeRecoveryInstruction) return null
		const originalName = activeCookChoice.originalIngredient
			.trim()
			.toLowerCase()
		const localMatches = (step.ingredients ?? []).filter(
			item => item.name.trim().toLowerCase() === originalName,
		)
		const recipeMatches = (recipe?.fullIngredientList ?? []).filter(
			item => item.name.trim().toLowerCase() === originalName,
		)
		const sourceIngredient =
			localMatches.length > 0
				? localMatches.length === 1
					? localMatches[0]
					: null
				: recipeMatches.length === 1
					? recipeMatches[0]
					: null
		const measure = sourceIngredient
			? stepIngredientMeasure(
					sourceIngredient,
					recipe?.steps ?? [],
					currentStepNumber,
				)
			: null
		const amount = String(measure?.quantity ?? '')
		const unit = measure?.unit ?? ''
		const guidance = swapGuidance({
			original: activeCookChoice.originalIngredient,
			candidate: activeCookChoice.substituteIngredient,
			step: step.description,
			recipeTitle: recipe?.title ?? '',
			amount,
			unit,
			locale,
		})
		const instruction = reviewedCurrentCitrusInstruction(
			localizedStepText(
				step.description,
				locale,
				recipe?.title,
				recipe?.description,
			),
			locale,
			activeCookChoice.originalIngredient,
			activeCookChoice.substituteIngredient,
			{
				recipeTitle: recipe?.title ?? '',
				step: step.description,
				amount,
				unit,
			},
		)
		return instruction && guidance ? { instruction, guidance } : null
	})()
	const appliedCookChoiceInstruction =
		appliedCookChoiceDetails?.instruction ?? null
	const appliedCookChoiceGuidance = appliedCookChoiceDetails?.guidance ?? null
	const displayedStepInstruction =
		activeRecoveryInstruction ??
		appliedCookChoiceInstruction ??
		(step?.description
			? localizedStepText(
					step.description,
					locale,
					recipe?.title,
					recipe?.description,
				)
			: '')
	const totalSteps = recipe?.steps?.length ?? 0
	const completedSteps = new Set(session?.completedSteps ?? [])
	const progress = totalSteps > 0 ? (completedSteps.size / totalSteps) * 100 : 0

	// Double-clap detection: re-reads current step via TTS (Wave 2: Kitchen Protocol)
	const handleDoubleclap = useCallback(() => {
		if (!step || !voice.hasTTS) return
		const tipsText =
			!activeRecoveryInstruction &&
			instructionDetail === 'detailed' &&
			step.tips
				? t('ttsTipPrefix', {
						tips: localizedStepText(
							step.tips,
							locale,
							recipe?.title,
							recipe?.description,
						),
					})
				: ''
		const speech =
			instructionDetail === 'condensed'
				? t('ttsStepCondensed', {
						stepNumber: step.stepNumber,
						instruction: displayedStepInstruction,
					})
				: t('ttsStepDetailed', {
						stepNumber: step.stepNumber,
						instruction: displayedStepInstruction,
						tips: tipsText,
					})
		void voice.speak(speech, {
			channel: 'user-request',
			dedupeKey: `repeat-step:${session?.sessionId}:${step.stepNumber}`,
			interruption: 'replace-lower-priority',
		})
	}, [
		step,
		voice,
		instructionDetail,
		session?.sessionId,
		t,
		activeRecoveryInstruction,
		locale,
		recipe?.title,
		recipe?.description,
		displayedStepInstruction,
	])

	useClapDetection({
		enabled: hasActiveSession && !voice.isListening && !voice.isSpeaking,
		onDoubleclap: handleDoubleclap,
	})

	// Auto-read step instructions via TTS on navigation (Wave 2: Kitchen Protocol)
	const prevStepRef = useRef(0)
	const photoPromptTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
	useEffect(() => {
		if (!hasActiveSession || !step || cookingMode !== 'docked') return
		if (prevStepRef.current === currentStepNumber) return
		prevStepRef.current = currentStepNumber

		const tipsText =
			!activeRecoveryInstruction &&
			instructionDetail === 'detailed' &&
			step.tips
				? t('ttsTipPrefix', {
						tips: localizedStepText(
							step.tips,
							locale,
							recipe?.title,
							recipe?.description,
						),
					})
				: ''
		const announcement = t('ttsAnnouncement', {
			stepNumber: step.stepNumber,
			totalSteps,
			title: activeRecoveryInstruction
				? ''
				: localizedStepText(
						step.title ?? t('ttsTitleFallback'),
						locale,
						recipe?.title,
						recipe?.description,
					),
			instruction: displayedStepInstruction,
			tips: tipsText,
		})
		setLiveAnnouncement(announcement)

		if (voice.hasTTS) {
			const speech =
				instructionDetail === 'condensed'
					? t('ttsStepCondensed', {
							stepNumber: step.stepNumber,
							instruction: displayedStepInstruction,
						})
					: t('ttsStepDetailed', {
							stepNumber: step.stepNumber,
							instruction: displayedStepInstruction,
							tips: tipsText,
						})
			void voice.speak(speech, {
				channel: 'step-guidance',
				dedupeKey: `step-guidance:${session?.sessionId}:${step.stepNumber}:${instructionDetail}`,
				interruption: 'replace-lower-priority',
			})
		}
	}, [
		hasActiveSession,
		currentStepNumber,
		step,
		cookingMode,
		voice,
		instructionDetail,
		activeRecoveryInstruction,
		locale,
		recipe?.title,
		recipe?.description,
		displayedStepInstruction,
		session?.sessionId,
		totalSteps,
		t,
	])
	// Cleanup timeout refs on unmount
	useEffect(() => {
		return () => {
			clearTimeout(photoPromptTimerRef.current)
		}
	}, [])
	// Timer state
	const activeTimer = localTimers.get(currentStepNumber)
	const timerActive = (activeTimer?.remaining ?? 0) > 0
	const timerRunning = timerActive && !activeTimer?.paused
	const timerRemaining = activeTimer?.remaining ?? step?.timerSeconds ?? 0

	// Timer ticking is now centralized in CookingTimerProvider

	// Handlers
	const handleNextStep = useCallback(async () => {
		if (!recipe || !session || isNavigating) return
		setIsNavigating(true)
		const ownerId = useAuthStore.getState().user?.userId ?? null
		try {
			const completed = await completeStep(currentStepNumber)
			if (completed !== true) return
			const current = useCookingStore.getState()
			if (
				current.session?.sessionId !== session.sessionId ||
				current.recipe?.id !== recipe.id ||
				current.session.currentStep !== currentStepNumber ||
				(useAuthStore.getState().user?.userId ?? null) !== ownerId
			)
				return

			// Show photo capture prompt -- capture step number NOW before navigation changes it
			setPhotoStepNumber(currentStepNumber)
			setShowPhotoPrompt(true)
			clearTimeout(photoPromptTimerRef.current)
			photoPromptTimerRef.current = setTimeout(
				() => setShowPhotoPrompt(false),
				4000,
			)

			if (currentStepNumber < totalSteps) {
				await navigateToStep('next')
			}
		} finally {
			setIsNavigating(false)
		}
	}, [
		currentStepNumber,
		totalSteps,
		completeStep,
		navigateToStep,
		recipe,
		session,
		isNavigating,
	])

	const handlePrevStep = useCallback(async () => {
		if (currentStepNumber > 1 && !isNavigating) {
			setIsNavigating(true)
			try {
				await navigateToStep('previous')
			} finally {
				setIsNavigating(false)
			}
		}
	}, [currentStepNumber, navigateToStep, isNavigating])

	const handleStepClick = useCallback(
		async (stepNum: number) => {
			await navigateToStep('goto', stepNum)
		},
		[navigateToStep],
	)

	const handleTimerToggle = useCallback(() => {
		if (!step?.timerSeconds) return
		if (timerActive) {
			skipTimer(currentStepNumber)
		} else {
			startTimer(currentStepNumber)
		}
	}, [step, currentStepNumber, timerActive, startTimer, skipTimer])

	// When all steps are complete in docked mode, expand to show the rating form
	const handleComplete = useCallback(() => {
		// Expand to fullscreen where the completion modal with rating form will show
		expandCookingPanel()
	}, [expandCookingPanel])

	const handleExitRequest = useCallback(() => {
		setShowExitConfirm(true)
	}, [])

	const handleExitConfirm = useCallback(async () => {
		setShowExitConfirm(false)
		clearStepPhotos()
		await abandonCooking()
		closeCookingPanel()
	}, [abandonCooking, closeCookingPanel, clearStepPhotos])

	const allStepsComplete = completedSteps.size >= totalSteps

	// Early return AFTER all hooks
	if (!ownsView || cookingMode !== 'docked' || !session || !recipe) {
		return null
	}

	return (
		<aside
			data-docked-cook=''
			className='hidden w-right flex-shrink-0 overflow-y-auto border-l border-border-subtle bg-bg-card xl:flex xl:flex-col'
		>
			<div className='sticky top-0 z-10 shrink-0 bg-bg-card'>
				<DockedConnectionStatus />
			</div>
			{/* Header */}
			<div className='bg-brand p-4 text-white'>
				{/* Controls */}
				<div className='mb-3 flex justify-end gap-1'>
					<button
						type='button'
						onClick={() => setKitchenMode(k => !k)}
						className={cn(
							'grid size-10 place-items-center rounded-xl transition-colors',
							kitchenMode ? 'bg-white/40' : 'bg-white/20 hover:bg-white/30',
						)}
						title={kitchenMode ? t('cpKitchenOn') : t('cpKitchenOff')}
						aria-label={kitchenMode ? t('cpKitchenOn') : t('cpKitchenOff')}
					>
						{kitchenMode ? (
							<ZoomOut className='size-4' />
						) : (
							<ZoomIn className='size-4' />
						)}
					</button>
					<button
						type='button'
						onClick={cycleInstructionDetail}
						className={cn(
							'grid size-10 place-items-center rounded-xl transition-colors',
							instructionDetail === 'detailed'
								? 'bg-success/40'
								: instructionDetail === 'condensed'
									? 'bg-warning/40'
									: 'bg-white/20 hover:bg-white/30',
						)}
						title={t('cpInstructions', { detail: instructionDetail })}
						aria-label={t('cpInstructions', { detail: instructionDetail })}
					>
						<BookOpen className='size-4' />
					</button>
					<button
						type='button'
						onClick={expandCookingPanel}
						className='grid size-10 place-items-center rounded-xl bg-white/20 transition-colors hover:bg-white/30'
						title={t('cpExpand')}
						aria-label={t('cpExpand')}
					>
						<Maximize2 className='size-4' />
					</button>
					<button
						type='button'
						onClick={closeCookingPanel}
						className='grid size-10 place-items-center rounded-xl bg-white/20 transition-colors hover:bg-white/30'
						title={t('cpClose')}
						aria-label={t('cpClose')}
					>
						<X className='size-4' />
					</button>
				</div>

				{/* Recipe Info */}
				<div className='flex items-start gap-3'>
					<div className='grid size-10 place-items-center rounded-xl bg-white/20'>
						<ChefHat className='size-5' />
					</div>
					<div className='min-w-0 flex-1'>
						<h3 className='truncate text-sm font-bold'>
							{localizedRecipeTitle(recipe.title, locale, recipe.description)}
						</h3>
						<div className='flex items-center gap-2 text-xs opacity-80'>
							{getTotalTime(recipe) > 0 && (
								<>
									<Clock className='size-3' />
									<span>
										{getTotalTime(recipe)} {t('cpMin')}
									</span>
									<span>•</span>
								</>
							)}
							<Zap className='size-3' />
							<span>{t('cpXp', { xp: recipe.xpReward })}</span>
						</div>
					</div>
				</div>

				{/* Co-cooking participants */}
				{isInRoom && roomCode && (
					<RoomParticipantsBar
						participants={participants}
						roomCode={roomCode}
						currentUserId={useAuthStore.getState().user?.userId}
						totalSteps={totalSteps}
						compact
					/>
				)}

				{/* Progress Bar */}
				<div className='mt-3'>
					<div className='mb-1 flex items-center justify-between text-xs'>
						<span>{t('cpProgress')}</span>
						<span>{Math.round(progress)}%</span>
					</div>
					<div className='h-1.5 overflow-hidden rounded-full bg-white/30'>
						<motion.div
							className='h-full rounded-full bg-white'
							initial={{ scaleX: 0, originX: 0 }}
							animate={{ scaleX: progress / 100 }}
							transition={TRANSITION_SPRING}
							style={{ transformOrigin: 'left' }}
						/>
					</div>
				</div>
			</div>

			{/* Step Navigation Dots */}
			<div className='border-b border-border-subtle bg-bg-elevated p-3'>
				<CompactStepDots
					totalSteps={totalSteps}
					currentStep={currentStepNumber}
					completedSteps={completedSteps}
					onStepClick={handleStepClick}
				/>
			</div>

			{/* Current Step Content */}
			<div className='flex-1 overflow-y-auto p-4'>
				<div className='mb-3 flex items-center justify-between'>
					<span
						className={cn(
							'tabular-nums font-medium uppercase tracking-wide text-text-secondary',
							kitchenMode ? 'text-sm' : 'text-xs',
						)}
					>
						{t('cpStep', { current: currentStepNumber, total: totalSteps })}
					</span>
					{completedSteps.has(currentStepNumber) && (
						<span
							className={cn(
								'flex items-center gap-1 font-medium text-success',
								kitchenMode ? 'text-sm' : 'text-xs',
							)}
						>
							<Check className='size-3' /> {t('cpDone')}
						</span>
					)}
				</div>

				<h4
					className={cn(
						'mb-2 font-bold text-text-primary',
						kitchenMode ? 'text-xl' : 'text-lg',
					)}
				>
					{activeRecoveryInstruction
						? t('recoveryAdjustedStep')
						: localizedStepText(
								step?.title || t('cpStepFallback', { step: currentStepNumber }),
								locale,
								recipe?.title,
								recipe?.description,
							)}
				</h4>

				{/* Step Video (priority) or Image - Critical for visual guidance */}
				{step?.videoUrl ? (
					<div className='relative mb-4 aspect-video overflow-hidden rounded-xl'>
						<video
							src={step.videoUrl}
							poster={step.videoThumbnailUrl || undefined}
							controls
							loop
							muted
							playsInline
							className='h-full w-full object-cover'
						/>
					</div>
				) : step?.imageUrl ? (
					<div className='relative mb-4 aspect-video overflow-hidden rounded-xl'>
						<Image
							src={step.imageUrl}
							alt={
								step.title || t('cpStepFallback', { step: currentStepNumber })
							}
							fill
							sizes='(max-width: 768px) 100vw, 50vw'
							className='object-cover'
						/>
					</div>
				) : null}

				<p
					className={cn(
						'mb-4 leading-relaxed text-text-secondary',
						kitchenMode ? 'text-base' : 'text-sm',
					)}
				>
					{displayedStepInstruction}
				</p>
				{appliedCookChoiceGuidance && !activeRecoveryInstruction && (
					<p className='mb-4 text-sm text-text-secondary'>
						<strong className='block font-semibold text-text-primary'>
							{appliedCookChoiceGuidance.amount}
						</strong>
						{appliedCookChoiceGuidance.change}
					</p>
				)}
				{activeRecoveryInstruction && step?.description && (
					<details className='mb-4 text-sm text-text-secondary'>
						<summary className='cursor-pointer font-medium text-brand'>
							{t('originalRecipeInstruction')}
						</summary>
						<p>
							{localizedStepText(
								step.description,
								locale,
								recipe?.title,
								recipe?.description,
							)}
						</p>
					</details>
				)}

				{/* Tips -- Adaptive: hidden in condensed mode */}
				{step?.tips &&
					!activeRecoveryInstruction &&
					instructionDetail !== 'condensed' && (
						<div
							className={cn(
								'mb-4 rounded-xl p-3',
								instructionDetail === 'detailed'
									? 'border border-bonus/30 bg-bonus/15'
									: 'bg-bonus/10',
								kitchenMode ? 'text-base' : 'text-sm',
							)}
						>
							<span className='mr-2'>💡</span>
							<span className='text-bonus'>
								{localizedStepText(
									step.tips,
									locale,
									recipe?.title,
									recipe?.description,
								)}
							</span>
						</div>
					)}
				{!pendingRecovery &&
				activeRecoveryInstruction &&
				recoveryOverlay?.history.length ? (
					<button
						type='button'
						onClick={
							session?.recoveryDecision
								? undoSavedRecovery
								: clearRecoveryOverlay
						}
						className='mb-4 text-sm font-medium text-text-secondary underline'
					>
						{t('recoveryRevert')}
					</button>
				) : null}

				{/* Timer */}
				{step?.timerSeconds && step.timerSeconds > 0 && (
					<div className='mb-4 flex flex-wrap items-center justify-center gap-2'>
						<MiniTimer
							seconds={timerRemaining}
							isRunning={timerRunning}
							isActive={timerActive}
							onToggle={handleTimerToggle}
						/>
						<TimerPauseControls stepNumber={currentStepNumber} />
					</div>
				)}

				{/* Ingredients Checklist */}
				{step?.ingredients && step.ingredients.length > 0 && (
					<div className='rounded-xl border border-border-subtle/80 bg-gradient-to-br from-bg-card to-bg-elevated/60 p-3'>
						<h5 className='mb-2 flex items-center gap-2 text-sm font-semibold'>
							<span>🧾</span> {t('cpIngredients')}
						</h5>
						<div className='flex flex-col gap-1.5'>
							{step.ingredients.map((ing, idx) => {
								const id = `${currentStepNumber}-${idx}`
								return (
									<div key={id} className='group flex items-center gap-1'>
										<IngredientCheck
											displayName={localizedRecipeIngredient(
												recipe.title,
												recipe.description,
												ing.name,
												locale,
											)}
											displayUnit={localizedRecipeUnit(
												ing.unit ?? '',
												locale,
												ing.name,
											)}
											ingredient={{
												name: ing.name,
												quantity: ing.quantity ?? '',
												unit: ing.unit ?? '',
											}}
											isChecked={!!checkedIngredients[id]}
											onToggle={() => toggleIngredient(id)}
											className='min-w-0 flex-1'
										/>
										<SubstitutionButton
											ingredientName={ing.name}
											recipeTitle={recipe.title}
											recipeIngredients={(recipe.fullIngredientList ?? []).map(
												ingredient => ingredient.name,
											)}
											stepContext={step.description}
											sessionId={session?.sessionId}
											className='size-10 flex-shrink-0 opacity-100'
										/>
									</div>
								)
							})}
						</div>
					</div>
				)}

				{/* Accessibility: aria-live region for step/timer announcements (Wave 2) */}
				<div
					role='status'
					aria-live='assertive'
					aria-atomic='true'
					className='sr-only'
				>
					{liveAnnouncement}
				</div>

				{/* Step Photo Capture -- hidden input + compact prompt (Wave 2: Kitchen Protocol) */}
				<input
					ref={stepPhotos.fileInputRef}
					type='file'
					accept='image/*'
					capture='environment'
					onChange={stepPhotos.onFileChange}
					className='hidden'
					aria-hidden='true'
				/>
				<AnimatePresence>
					{showPhotoPrompt && stepPhotos.totalCount < stepPhotos.maxPhotos && (
						<motion.button
							type='button'
							initial={{ opacity: 0, y: 10, scale: 0.95 }}
							animate={{ opacity: 1, y: 0, scale: 1 }}
							exit={{ opacity: 0, y: 5, scale: 0.95 }}
							transition={TRANSITION_SPRING}
							onClick={() => {
								stepPhotos.captureForStep(photoStepNumber)
								setShowPhotoPrompt(false)
							}}
							className='mx-auto mt-3 flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-1.5 text-sm text-brand transition-colors hover:bg-brand/20 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							<Camera className='size-4' />
							<span>{t('cpSnap')}</span>
							{stepPhotos.totalCount > 0 && (
								<span className='rounded-full bg-brand px-1.5 py-0.5 text-xs font-bold text-white'>
									{stepPhotos.totalCount}/{stepPhotos.maxPhotos}
								</span>
							)}
						</motion.button>
					)}
				</AnimatePresence>
			</div>

			{/* Navigation Footer */}
			<div className='border-t border-border-subtle bg-bg-elevated p-4'>
				{allStepsComplete ? (
					<div className='space-y-2'>
						<motion.button
							type='button'
							onClick={handleComplete}
							whileTap={BUTTON_TAP}
							className='flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 font-bold text-white shadow-warm focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							<Check className='size-5' />
							{t('cpCompleteCooking')}
						</motion.button>
						<button
							type='button'
							onClick={handleExitRequest}
							className='w-full py-2 text-sm text-text-secondary hover:text-error'
						>
							{t('cpExitNoSave')}
						</button>
					</div>
				) : (
					<div className='flex gap-2'>
						<button
							type='button'
							onClick={handlePrevStep}
							disabled={currentStepNumber <= 1 || isNavigating}
							aria-label={t('cpPrevStep')}
							className={cn(
								'grid place-items-center rounded-xl border border-border-subtle bg-bg-card text-text-secondary transition-all hover:bg-bg-hover disabled:opacity-30',
								kitchenMode ? 'size-14' : 'size-12',
							)}
						>
							<ChevronLeft className='size-5' />
						</button>
						<VoiceModeButton voice={voice} />
						<KitchenAudioControl />
						<motion.button
							type='button'
							onClick={handleNextStep}
							disabled={isNavigating}
							whileHover={isNavigating ? undefined : BUTTON_HOVER}
							whileTap={isNavigating ? undefined : BUTTON_TAP}
							className={cn(
								'flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand font-bold text-white transition-opacity focus-visible:ring-2 focus-visible:ring-brand/50',
								kitchenMode ? 'py-4 text-base' : 'py-3',
								isNavigating && 'cursor-wait opacity-80',
							)}
						>
							{isNavigating ? (
								<>
									<Loader2 className='size-5 animate-spin' />
									{t('cpProcessing')}
								</>
							) : currentStepNumber === totalSteps ? (
								<>
									<Check className='size-5' />
									{t('cpFinish')}
								</>
							) : (
								<>
									{t('cpNextStep')}
									<ChevronRight className='size-5' />
								</>
							)}
						</motion.button>
					</div>
				)}
			</div>

			{/* Exit Confirmation Dialog */}
			<Dialog open={showExitConfirm} onOpenChange={setShowExitConfirm}>
				<DialogContent className='max-w-sm'>
					<DialogHeader>
						<div className='mx-auto mb-2 grid size-12 place-items-center rounded-full bg-error/10'>
							<AlertTriangle className='size-6 text-error' />
						</div>
						<DialogTitle className='text-center'>
							{t('cpExitTitle')}
						</DialogTitle>
						<DialogDescription className='text-center'>
							{t('cpExitDesc')}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter className='flex-col gap-2 sm:flex-col'>
						<button
							type='button'
							onClick={handleExitConfirm}
							className='w-full rounded-xl bg-error py-3 font-semibold text-white transition-colors hover:bg-error/90'
						>
							{t('cpExitSession')}
						</button>
						<button
							type='button'
							onClick={() => setShowExitConfirm(false)}
							className='w-full rounded-xl border border-border-subtle bg-bg-elevated py-3 font-semibold text-text-primary transition-colors hover:bg-bg-hover'
						>
							{t('cpContinueCooking')}
						</button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Voice Mode Overlays (Wave 2: Kitchen Protocol) */}
			<VoiceCommandToast event={voice.lastEvent} />
			<VoiceHelpOverlay
				show={voice.showHelp}
				onClose={() => voice.setShowHelp(false)}
			/>
			<KitchenAudioChoiceDialog active={hasActiveSession} />
		</aside>
	)
}
