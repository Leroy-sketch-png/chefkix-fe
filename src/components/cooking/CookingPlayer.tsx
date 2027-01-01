'use client'

import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Portal } from '@/components/ui/portal'
import { LocaleSwitcher } from '@/components/layout/LocaleSwitcher'
import { useUiStore } from '@/store/uiStore'
import { logDevWarn } from '@/lib/dev-log'
import { useCookingStore } from '@/store/cookingStore'
import type {
	CookChoiceAdjustment,
	CookChoiceNote,
	KitchenInteractionMode,
	PendingCookChoice,
} from '@/store/cookingStore'
import { useAuthStore } from '@/store/authStore'
import { useOwnedCookingView } from '@/hooks/useOwnedCookingView'
import {
	COOKING_TIMER_COMPLETED_EVENT,
	type CookingTimerCompleted,
} from '@/lib/cooking/timer-events'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { useLocale, useTranslations } from 'next-intl'
import { getTotalTime } from '@/lib/types/recipe'
import { RoomParticipantsBar } from './RoomParticipantsBar'
import { RoomReactionControl } from './RoomReactionControl'
import { useCelebration } from '@/components/providers/CelebrationProvider'
import { useReducedMotionPreference } from '@/components/providers/ReducedMotionProvider'
import { useRuntimePreferences } from '@/components/providers/RuntimePreferencesProvider'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { diag } from '@/lib/diagnostics'
import { useBeforeUnloadWarning } from '@/hooks/useBeforeUnloadWarning'
import { useRoomSocket } from '@/hooks/useRoomSocket'
import { toast } from 'sonner'
import { shouldTriggerMilestone } from '@/lib/confetti'
import {
	Sparkles,
	User,
	Clock,
	BarChart2,
	X,
	ChevronLeft,
	ChevronRight,
	Play,
	Square,
	RotateCcw,
	Check,
	Zap,
	Trophy,
	Loader2,
	AlertCircle,
	LogOut,
	ZoomIn,
	ZoomOut,
	BookOpen,
	ListChecks,
	ScanLine,
	Camera,
	Hand,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
	choiceAppliesToLaterStep,
	screenedChoiceStepNumbers,
	screenedFillingContinuation,
	screenedFillingInstruction,
	verifiedFillingContinuationInstruction,
	verifiedFillingSourceGuidance,
} from '@/lib/cooking/cook-choice-adaptation'
import { deriveSwapGuidance, swapGuidance } from '@/lib/cooking/swap-guidance'
import { stepIngredientMeasure } from '@/lib/cooking/step-ingredient-measure'
import {
	appliedRemainingInstructions,
	reviewedCurrentCitrusInstruction,
} from '@/lib/cooking/applied-remaining-instructions'
import {
	localizedRecoveryInstruction,
	localizedStepText,
} from '@/lib/cooking/localized-step'
import {
	collectRecoveryIngredients,
	effectiveRecoveryInstruction,
} from '@/lib/cooking/step-recovery'
import { PATHS } from '@/constants/paths'
import {
	getSavedUseIngredientDisplay,
	getSavedUseSourceTranslationKey,
} from '@/lib/saved-use-source-translation'
import { SessionRatingForm } from './SessionRatingForm'
import { SubstitutionOutcomeCard } from './SubstitutionOutcomeCard'
import { IngredientCheck } from './IngredientCheck'
import { SubstitutionButton } from '@/components/recipe/SubstitutionButton'
import { CookingSubstitutionButton } from './CookingSubstitutionButton'
import { CookStepRecoveryPanel } from './CookStepRecoveryPanel'
import { TimerPauseControls } from './TimerPauseControls'
import { useCookStepRecovery } from './useCookStepRecovery'
import { adaptedDisplayInstruction, StepV2Renderer } from './StepV2Renderer'
import { PendingCookChoicePrompt } from './PendingCookChoicePrompt'
import { CreatorPreviewStepVariations } from './CreatorPreviewStepVariations'
import { usePendingCookChoiceTargetStep } from './usePendingCookChoiceTargetStep'
import type { StepRenderMode } from './StepV2Renderer'
import {
	localizedRecipeDifficulty,
	localizedRecipeIngredient,
	localizedRecipeTitle,
	localizedRecipeUnit,
} from '@/lib/recipe-localization'
import { VoiceModeButton } from './VoiceModeButton'
import { VoiceCommandToast } from './VoiceCommandToast'
import { VoiceHelpOverlay } from './VoiceHelpOverlay'
import { KitchenAudioControl } from './KitchenAudioControl'
import { KitchenAudioChoiceDialog } from './KitchenAudioChoiceDialog'
import { CookConnectionStatus } from './CookConnectionStatus'
import { AiAssistPanel } from './AiAssistPanel'
import { FullIngredientListDialog } from './FullIngredientListDialog'
import { handleCookingPlayerKeyboardEvent } from './cookingPlayerKeyboard'
import { AnimatedNumber } from '@/components/ui/animated-number'
import { useVoiceMode } from '@/lib/voice'
import { useWakeLock } from '@/hooks/useWakeLock'
import { useStepPhotos } from '@/hooks/useStepPhotos'
import { canOfferStepPhotoPrompt } from '@/lib/step-photo-prompt'
import { claimFirstCookCelebration } from '@/lib/first-cook-celebration'
import {
	getPostDeadlineDays,
	getPostDeadlineHours,
} from '@/lib/cooking-reward-presentation'
import { useClapDetection } from '@/hooks/useClapDetection'
import {
	submitSubstitutionFeedback,
	type SubstitutionFeedbackChoice,
	type SubstitutionFeedbackCommand,
	type SubstitutionFeedbackRequest,
	type SubstitutionTasteFeedback,
} from '@/services/cookingSession'
import {
	TRANSITION_SPRING,
	BUTTON_HOVER,
	BUTTON_TAP,
	BUTTON_SUBTLE_HOVER,
	BUTTON_SUBTLE_TAP,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
	TIMER_URGENT,
	OVERLAY_BACKDROP,
	CELEBRATION_MODAL,
	DURATION_S,
} from '@/lib/motion'

const EMPTY_ALLERGEN_FLAGS: string[] = []

const modalVariants = {
	hidden: { opacity: 0, scale: 0.9, y: 50 },
	visible: {
		opacity: 1,
		scale: 1,
		y: 0,
		transition: { type: 'spring' as const, stiffness: 300, damping: 25 },
	},
	exit: {
		opacity: 0,
		scale: 0.95,
		y: 20,
		transition: { duration: DURATION_S.normal },
	},
}

const stepVariants = {
	enter: (direction: number) => ({
		x: direction > 0 ? 300 : -300,
		opacity: 0,
		scale: 0.9,
	}),
	center: {
		x: 0,
		opacity: 1,
		scale: 1,
		transition: { type: 'spring' as const, stiffness: 300, damping: 30 },
	},
	exit: (direction: number) => ({
		x: direction < 0 ? 300 : -300,
		opacity: 0,
		scale: 0.9,
		transition: { duration: DURATION_S.normal },
	}),
}

interface SessionSubstitutionFeedbackDraft {
	ownerId: string | null
	sessionId: string
	recipeId: string
	stepNumber: number
	originalIngredient: string
	substituteIngredient?: string
	choice: SubstitutionFeedbackChoice
	technique?: string
	candidateReceipt?: string
	suggestionId?: string
	modelNote?: string
	supersededByCookChoice?: boolean
}

// Step Progress Dots (Interactive)
const StepDots = ({
	totalSteps,
	currentStep,
	completedSteps,
	onStepClick,
	className,
}: {
	totalSteps: number
	currentStep: number
	completedSteps: Set<number>
	onStepClick?: (stepNumber: number) => void
	className?: string
}) => {
	const t = useTranslations('cooking')
	return (
		<div
			className={cn(
				'flex min-w-0 max-w-full items-center gap-1.5 overflow-x-auto hkx-x-rail px-1 md:max-w-step-dots-lg',
				className,
			)}
			role='tablist'
			aria-label={t('ariaRecipeSteps')}
		>
			{Array.from({ length: totalSteps }, (_, i) => {
				const stepNum = i + 1
				const isCompleted = completedSteps.has(stepNum)
				const isCurrent = stepNum === currentStep

				return (
					<motion.button
						type='button'
						key={stepNum}
						role='tab'
						aria-selected={isCurrent}
						aria-label={t(isCompleted ? 'stepNumCompleted' : 'stepNum', {
							step: stepNum,
						})}
						onClick={() => onStepClick?.(stepNum)}
						whileHover={ICON_BUTTON_HOVER}
						whileTap={ICON_BUTTON_TAP}
						initial={false}
						animate={{
							scale: isCurrent ? 1.05 : 1,
						}}
						transition={TRANSITION_SPRING}
						className={cn(
							'relative grid flex-shrink-0 place-items-center rounded-xl text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
							// 44px minimum touch targets for accessibility
							isCurrent
								? 'h-11 w-14 bg-white text-brand shadow-card'
								: isCompleted
									? 'size-11 bg-success text-white'
									: 'size-11 bg-white/20 text-white/70 hover:bg-white/30 hover:text-white',
						)}
						title={t(isCompleted ? 'stepNumCompleted' : 'stepNum', {
							step: stepNum,
						})}
					>
						{isCompleted && !isCurrent ? <Check className='size-4' /> : stepNum}
					</motion.button>
				)
			})}
		</div>
	)
}

// Display only; timer transitions and notifications are owned centrally.
const StepTimer = ({
	seconds,
	isRunning,
	isPaused = false,
	onToggle,
	kitchenMode = false,
	compact = false,
}: {
	seconds: number
	isRunning: boolean
	isPaused?: boolean
	onToggle: () => void
	kitchenMode?: boolean
	compact?: boolean
}) => {
	const isUrgent = seconds <= 30 && seconds > 0
	const isComplete = seconds === 0

	const t = useTranslations('cooking')
	const minutes = Math.floor(seconds / 60)
	const secs = seconds % 60
	const display = `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`

	return (
		<motion.div
			animate={isUrgent && isRunning ? TIMER_URGENT.animate : undefined}
			role='timer'
			aria-live='polite'
			aria-label={`${t('cpTimerLabel')}: ${display}. ${isComplete ? t('cpTimerComplete') : isRunning ? t('cpTimerRunning') : t('cpTimerPaused')}`}
			className={cn(
				'relative mx-auto flex items-center justify-between gap-2 rounded-xl px-3 py-2',
				!compact && 'sm:flex-col sm:gap-2 sm:rounded-2xl sm:px-8 sm:py-4',
				compact &&
					'w-full max-w-md sm:flex-row sm:gap-3 sm:rounded-xl sm:px-4 sm:py-2',
				isComplete
					? 'bg-success/15 text-success'
					: isUrgent
						? 'bg-error/15 text-error'
						: 'bg-streak/10 text-streak',
			)}
		>
			{/* Glow effect when urgent */}
			{isUrgent && isRunning && (
				<motion.div
					className='absolute inset-0 rounded-2xl bg-error/20'
					animate={{ opacity: [0.3, 0.6, 0.3] }}
					transition={{ duration: 0.8, repeat: Infinity }}
				/>
			)}

			<span
				className={cn(
					'relative z-10 font-semibold uppercase tracking-wider opacity-70',
					compact
						? 'text-[10px] sm:text-xs'
						: kitchenMode
							? 'text-xs sm:text-sm'
							: 'text-xs',
				)}
			>
				{isComplete
					? t('timerComplete')
					: isRunning
						? t('timerRunning')
						: t('timerPaused')}
			</span>

			<div className='relative z-10 flex items-center gap-2 sm:gap-4'>
				<motion.button
					type='button'
					onClick={onToggle}
					whileHover={ICON_BUTTON_HOVER}
					whileTap={ICON_BUTTON_TAP}
					aria-label={
						isComplete
							? t('timerRestart')
							: isRunning || isPaused
								? t('timerStop')
								: t('timerStart')
					}
					className={cn(
						'grid place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
						compact
							? 'size-9 sm:size-10'
							: kitchenMode
								? 'size-12 sm:size-16'
								: 'size-11 sm:size-12',
						isComplete
							? 'bg-success text-white'
							: isRunning
								? 'bg-streak text-white'
								: 'bg-border text-text-secondary hover:bg-border-medium',
					)}
				>
					{isComplete ? (
						<RotateCcw className='size-5' />
					) : isRunning || isPaused ? (
						<Square className='size-5' />
					) : (
						<Play className='ml-0.5 size-5' />
					)}
				</motion.button>

				<motion.span
					key={seconds}
					initial={{ scale: 1.1, opacity: 0.5 }}
					animate={{ scale: 1, opacity: 1 }}
					className={cn(
						'relative z-10 font-mono font-bold tabular-nums',
						compact
							? 'text-xl sm:text-2xl'
							: kitchenMode
								? 'text-2xl sm:text-6xl'
								: 'text-2xl sm:text-4xl',
					)}
				>
					{display}
				</motion.span>
			</div>
		</motion.div>
	)
}

// Animated Ingredient Checkbox
const XpPreview = ({ xp, className }: { xp: number; className?: string }) => (
	<motion.div
		initial={{ scale: 0.8, opacity: 0 }}
		animate={{ scale: 1, opacity: 1 }}
		className={cn(
			'flex items-center gap-1.5 rounded-full bg-gradient-xp px-3 py-1.5 text-sm font-bold text-white shadow-card shadow-xp/30',
			className,
		)}
	>
		<Zap className='size-4' />
		<span className='tabular-nums'>
			+<AnimatedNumber value={xp} duration={0.8} /> XP
		</span>
	</motion.div>
)

const MODE_CONFIG: Record<
	KitchenInteractionMode,
	{ labelKey: string; icon: string; bg: string; text: string }
> = {
	PREP: {
		labelKey: 'modePrep',
		icon: '📋',
		bg: 'bg-brand/20',
		text: 'text-brand',
	},
	ACTIVE: {
		labelKey: 'modeActive',
		icon: '🔥',
		bg: 'bg-success/20',
		text: 'text-success',
	},
	MESSY_HANDS: {
		labelKey: 'modeMessy',
		icon: '🙌',
		bg: 'bg-warning/25',
		text: 'text-warning',
	},
	MONITORING: {
		labelKey: 'modeMonitoring',
		icon: '👀',
		bg: 'bg-streak/20',
		text: 'text-streak',
	},
	COMPLETION: {
		labelKey: 'modeCompletion',
		icon: '🏆',
		bg: 'bg-xp/20',
		text: 'text-xp',
	},
}

/**
 * ModeIndicatorBadge — Shows current Kitchen Protocol interaction mode.
 * Animates on mode change so users notice the transition.
 */
const ModeIndicatorBadge = ({
	mode,
	className,
}: {
	mode: KitchenInteractionMode | null
	className?: string
}) => {
	const t = useTranslations('cooking')
	if (!mode || mode === 'ACTIVE') return null // ACTIVE is the default — no badge needed

	const config = MODE_CONFIG[mode]
	return (
		<AnimatePresence mode='wait'>
			<motion.div
				key={mode}
				initial={{ opacity: 0, scale: 0.8, y: -4 }}
				animate={{ opacity: 1, scale: 1, y: 0 }}
				exit={{ opacity: 0, scale: 0.8, y: -4 }}
				transition={TRANSITION_SPRING}
				className={cn(
					'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
					config.bg,
					config.text,
					className,
				)}
			>
				<span>{config.icon}</span>
				<span>{t(config.labelKey)}</span>
			</motion.div>
		</AnimatePresence>
	)
}

// Active Timers Badge - Shows all running timers from all steps
const ActiveTimersBadge = ({
	localTimers,
	currentStepNumber,
	onJumpToStep,
	compact = false,
}: {
	localTimers: Map<number, { remaining: number; startedAt: number }>
	currentStepNumber: number
	onJumpToStep: (stepNumber: number) => void
	compact?: boolean
}) => {
	const t = useTranslations('cooking')
	// Filter out the current step's timer (already shown in main UI)
	const otherTimers = Array.from(localTimers.entries()).filter(
		([stepNum]) => stepNum !== currentStepNumber,
	)

	if (otherTimers.length === 0) return null

	const formatTime = (seconds: number) => {
		const mins = Math.floor(seconds / 60)
		const secs = seconds % 60
		return `${mins}:${secs.toString().padStart(2, '0')}`
	}

	return (
		<motion.div
			initial={{ opacity: 0, y: -10 }}
			animate={{ opacity: 1, y: 0 }}
			className={cn(
				'flex items-center gap-2',
				compact
					? 'relative col-span-3 row-start-3 mx-auto max-w-full flex-wrap justify-center sm:absolute sm:left-1/2 sm:top-4 sm:col-span-1 sm:row-start-auto sm:mx-0 sm:-translate-x-1/2'
					: 'absolute left-1/2 top-4 z-sticky -translate-x-1/2',
			)}
		>
			{otherTimers.map(([stepNum, timer]) => {
				const isUrgent = timer.remaining > 0 && timer.remaining <= 30
				return (
					<motion.button
						type='button'
						key={stepNum}
						onClick={() => onJumpToStep(stepNum)}
						whileHover={BUTTON_SUBTLE_HOVER}
						whileTap={BUTTON_SUBTLE_TAP}
						animate={
							isUrgent
								? {
										backgroundColor: [
											'rgba(239,68,68,0.2)',
											'rgba(239,68,68,0.4)',
											'rgba(239,68,68,0.2)',
										],
									}
								: undefined
						}
						transition={
							isUrgent ? { duration: 0.8, repeat: Infinity } : undefined
						}
						className={cn(
							'flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold backdrop-blur-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
							isUrgent
								? 'bg-error/20 text-error hover:bg-error/30'
								: 'bg-white/20 text-white hover:bg-white/30',
						)}
						title={t('titleJumpToStep', { step: stepNum })}
						aria-label={`${t('titleJumpToStep', { step: stepNum })}: ${timer.remaining === 0 ? t('timerComplete') : formatTime(timer.remaining)}`}
					>
						<Clock className='size-3' />
						<span>{t('step', { stepNum })}</span>
						<span className='font-mono'>
							{timer.remaining === 0
								? t('timerComplete')
								: formatTime(timer.remaining)}
						</span>
					</motion.button>
				)
			})}
		</motion.div>
	)
}

export const CookingPlayer = () => {
	const pathname = usePathname()
	const isRoomRoute = pathname === '/cook-together/room'
	const { cookingMode, closeCookingPanel } = useUiStore()
	const { shouldReduceMotion: prefersReducedMotion } =
		useReducedMotionPreference()
	const t = useTranslations('cooking')
	const locale = useLocale()
	// The in-player ingredient scanner is a real destination, not a backdrop
	// behind the fullscreen player. Keep cooking state mounted in the store and
	// let browser Back reveal the same step again.
	const isOpen = cookingMode === 'expanded' && pathname !== PATHS.SCAN
	const { showImmediateRewards, showLevelUp, showFirstCook } = useCelebration()

	// Cooking store state
	const {
		session,
		sessionOwnerId,
		recipe,
		isLoading,
		error,
		navigateToStep,
		completeStep,
		startTimer,
		skipTimer,
		completeCooking,
		abandonCooking,
		localTimers,
		getTimerRemaining,
		clearAllTimers,
		clearSession,
		checkedIngredients,
		toggleIngredient,
		isPreviewMode,
		cookChoiceNotes,
		pendingCookChoice,
		selectSavedUseForCooking,
		clearPendingCookChoice,
		recordCookChoiceNote,
		removeCookChoiceNote,
		exitPreview,
		interactionMode,
		setInteractionMode,
		stepRenderMode,
		setStepRenderMode,
		// Co-cooking room state
		roomCode,
		participants,
		isInRoom,
	} = useCookingStore()
	const ownsView = useOwnedCookingView(sessionOwnerId, isPreviewMode)

	// Co-cooking WebSocket: send real-time events to room participants
	// Room page handles incoming events; CookingPlayer only SENDS
	const {
		sendStepNavigated,
		sendStepCompleted,
		sendTimerStarted,
		sendTimerCompleted,
		sendReaction,
		sendSessionCompleted,
		isConnected: isRoomConnected,
	} = useRoomSocket({
		roomCode: isInRoom && isRoomRoute ? roomCode : null,
		onEvent: () => {}, // Room page handles incoming events
		enabled: isInRoom && isRoomRoute && !isPreviewMode,
	})

	useEffect(() => {
		if (!isInRoom || !isRoomRoute || !roomCode) return
		const onTimerCompleted = (event: Event) => {
			const detail = (event as CustomEvent<CookingTimerCompleted>).detail
			const current = useCookingStore.getState()
			if (
				!detail ||
				detail.roomCode !== roomCode ||
				current.session?.sessionId !== detail.sessionId ||
				useAuthStore.getState().user?.userId !== detail.ownerId
			)
				return
			sendTimerCompleted(detail.stepNumber)
		}
		window.addEventListener(COOKING_TIMER_COMPLETED_EVENT, onTimerCompleted)
		return () =>
			window.removeEventListener(
				COOKING_TIMER_COMPLETED_EVENT,
				onTimerCompleted,
			)
	}, [isInRoom, isRoomRoute, roomCode, sendTimerCompleted])

	// Warn users before leaving page during active cooking session (skip in preview)
	const hasActiveSession =
		ownsView && session?.status === 'in_progress' && isOpen && !isPreviewMode
	useBeforeUnloadWarning(hasActiveSession, t('beforeUnloadWarning'))

	// Local UI state
	const [direction, setDirection] = useState(0) // -1 = back, 1 = forward
	const [showCompletion, setShowCompletion] = useState(false)
	const [showAbandonConfirm, setShowAbandonConfirm] = useState(false)
	const [showAiAssist, setShowAiAssist] = useState(false)
	const [substitutionFeedbacks, setSubstitutionFeedbacks] = useState<
		SessionSubstitutionFeedbackDraft[]
	>([])
	const currentUserId = useAuthStore(state => state.user?.userId ?? null)
	const [substitutionTasteFeedback, setSubstitutionTasteFeedback] = useState<
		SubstitutionTasteFeedback | undefined
	>()
	const currentSessionIdRef = useRef(session?.sessionId)
	const currentRecipeIdRef = useRef(recipe?.id)
	currentSessionIdRef.current = session?.sessionId
	currentRecipeIdRef.current = recipe?.id

	useEffect(() => {
		setSubstitutionFeedbacks([])
		setSubstitutionTasteFeedback(undefined)
	}, [session?.sessionId, recipe?.id, currentUserId])
	const [showIngredientList, setShowIngredientList] = useState(false)
	const ingredientDialogEscapeEvents = useRef(new WeakSet<KeyboardEvent>())
	const [isNavigating, setIsNavigating] = useState(false)
	const [kitchenMode, setKitchenMode] = useState(true) // Auto-enabled: 28px+ text, 64px+ targets
	const [liveAnnouncement, setLiveAnnouncement] = useState('') // aria-live region text

	useEffect(() => {
		if (!isOpen) setShowIngredientList(false)
	}, [isOpen])

	// Auto-enable kitchen-distance mode when entering MESSY_HANDS
	useEffect(() => {
		if (interactionMode === 'MESSY_HANDS') setKitchenMode(true)
	}, [interactionMode])

	// Adaptive recipe instructions (Wave 2): adjust detail level based on user proficiency
	// BEGINNER → detailed (tips expanded, TTS reads tips), AMATEUR → standard, SEMIPRO/PRO → condensed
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

	// Step photo capture (Wave 2: Kitchen Protocol)
	// Preview is local-only; do not let its temporary session claim the single
	// photo-store slot from a real cook that will be restored on preview exit.
	const stepPhotos = useStepPhotos(
		isPreviewMode ? undefined : session?.sessionId,
	)
	const [showPhotoPrompt, setShowPhotoPrompt] = useState(false)
	const [photoStepNumber, setPhotoStepNumber] = useState(0) // Tracks which step was just completed (for photo prompt)
	const [completionPhotoCaptureEnabled, setCompletionPhotoCaptureEnabled] =
		useState(false)

	// Focus traps for modal accessibility
	const completionTrapRef = useFocusTrap<HTMLDivElement>(showCompletion)
	const abandonTrapRef = useFocusTrap<HTMLDivElement>(showAbandonConfirm)

	// Effective step render mode: kitchenMode overrides, then instructionDetail maps
	const effectiveRenderMode: StepRenderMode = useMemo(() => {
		if (kitchenMode) return 'kitchen'
		if (instructionDetail === 'condensed') return 'quick'
		return 'full'
	}, [kitchenMode, instructionDetail])

	// Sync store with effective mode (for persistence across sessions)
	useEffect(() => {
		if (stepRenderMode !== effectiveRenderMode) {
			setStepRenderMode(effectiveRenderMode)
		}
	}, [effectiveRenderMode, stepRenderMode, setStepRenderMode])

	const { preferences: runtimePreferences, isReady: preferencesReady } =
		useRuntimePreferences()

	// Keep screen awake during cooking (Wave 2: Kitchen Protocol)
	useWakeLock(
		preferencesReady &&
			runtimePreferences.keepScreenOn &&
			isOpen &&
			!isPreviewMode &&
			!!session &&
			session.status === 'in_progress',
	)

	// Derive current step data from session and recipe
	const currentStepNumber = session?.currentStep ?? 1
	const step = recipe?.steps?.[currentStepNumber - 1]
	const totalSteps = recipe?.steps?.length ?? 0
	const completedSteps = useMemo(
		() => new Set(session?.completedSteps ?? []),
		[session?.completedSteps],
	)
	const progress = totalSteps > 0 ? (completedSteps.size / totalSteps) * 100 : 0

	const currentAllergenFlags = useAuthStore(
		state => state.user?.allergenFlags ?? EMPTY_ALLERGEN_FLAGS,
	)
	const isChoiceBlockedByCurrentProfile = useCallback(
		(substituteIngredient: string) =>
			resolveAllergenSafety(
				{
					name: substituteIngredient,
					ratio: null,
					notes: '',
					confidenceScore: null,
				},
				currentAllergenFlags,
			).status === 'blocked',
		[currentAllergenFlags],
	)
	const currentCookChoiceNotes = useMemo(
		() =>
			cookChoiceNotes.filter(
				note =>
					note.sessionId === session?.sessionId &&
					note.recipeId === recipe?.id &&
					note.ownerId === (isPreviewMode ? null : currentUserId) &&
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
			),
		[
			cookChoiceNotes,
			session?.sessionId,
			recipe?.id,
			isPreviewMode,
			currentAllergenFlags,
			currentUserId,
		],
	)
	const applicablePendingCookChoice = useMemo(() => {
		if (
			!pendingCookChoice ||
			!session ||
			!recipe ||
			pendingCookChoice.recipeId !== recipe.id ||
			pendingCookChoice.ownerId !== currentUserId ||
			!['in_progress', 'paused'].includes(session.status)
		) {
			return null
		}
		return pendingCookChoice
	}, [pendingCookChoice, session, recipe, currentUserId])
	const pendingCookChoiceTargetStep = usePendingCookChoiceTargetStep(
		applicablePendingCookChoice,
		session?.sessionId,
		currentStepNumber,
		recipe?.steps,
	)
	const pendingCookChoiceSafety = useMemo(
		() =>
			applicablePendingCookChoice
				? resolveAllergenSafety(
						{
							name: applicablePendingCookChoice.substituteIngredient,
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
						currentAllergenFlags,
					)
				: null,
		[applicablePendingCookChoice, currentAllergenFlags],
	)
	const fillingContinuationForFeedback = useCallback(
		(feedback: SessionSubstitutionFeedbackDraft, target: number) => {
			const candidate = feedback.substituteIngredient
			const targetStep = recipe?.steps?.find(item => item.stepNumber === target)
			if (
				!currentUserId ||
				feedback.ownerId !== currentUserId ||
				!candidate ||
				!targetStep ||
				resolveAllergenSafety(
					{ name: candidate, ratio: null, notes: '', confidenceScore: null },
					currentAllergenFlags,
				).status === 'blocked' ||
				hasBatterLiquidConflict(
					feedback.originalIngredient,
					candidate,
					targetStep.description,
				)
			)
				return null
			return verifiedFillingContinuationInstruction(
				feedback.stepNumber,
				target,
				recipe?.steps ?? [],
				feedback.originalIngredient,
				candidate,
				recipe?.title ?? '',
				locale,
			)
		},
		[currentUserId, currentAllergenFlags, recipe?.steps, recipe?.title, locale],
	)
	const activeStepSubstitutions = useMemo(() => {
		if (!step) return []
		return substitutionFeedbacks.filter(fb => {
			const appliesToCurrentStep =
				fb.stepNumber === currentStepNumber ||
				!!fillingContinuationForFeedback(fb, currentStepNumber) ||
				choiceAppliesToLaterStep(
					fb.stepNumber,
					currentStepNumber,
					step.ingredients,
					fb.originalIngredient,
					step.description,
				)
			return (
				!fb.supersededByCookChoice &&
				fb.ownerId === currentUserId &&
				fb.choice === 'accept' &&
				appliesToCurrentStep &&
				!!fb.substituteIngredient &&
				!isChoiceBlockedByCurrentProfile(fb.substituteIngredient)
			)
		})
	}, [
		substitutionFeedbacks,
		currentStepNumber,
		step,
		currentUserId,
		fillingContinuationForFeedback,
		isChoiceBlockedByCurrentProfile,
	])
	const activeStepCookChoiceNotes = useMemo(() => {
		const hasLiveFeedback = (note: CookChoiceNote) =>
			note.persistedProviderChoice === true &&
			substitutionFeedbacks.some(
				feedback =>
					feedback.ownerId === currentUserId &&
					feedback.sessionId === session?.sessionId &&
					feedback.recipeId === recipe?.id &&
					feedback.choice === 'accept' &&
					!feedback.supersededByCookChoice &&
					feedback.stepNumber === note.stepNumber &&
					feedback.originalIngredient === note.originalIngredient &&
					feedback.substituteIngredient === note.substituteIngredient,
			)
		const notes = currentCookChoiceNotes.filter(
			note => note.stepNumber === currentStepNumber && !hasLiveFeedback(note),
		)
		// Restore continuity from the accepted source even if an older session
		// did not persist notes for the following wrap and pan steps.
		for (const note of currentCookChoiceNotes) {
			if (
				hasLiveFeedback(note) ||
				!note.screenedPantry ||
				note.screenedFromStepNumber !== note.stepNumber ||
				notes.some(
					item => item.originalIngredient === note.originalIngredient,
				) ||
				!screenedFillingContinuation(
					note.stepNumber,
					currentStepNumber,
					recipe?.steps ?? [],
					note.originalIngredient,
				)
			)
				continue
			notes.push({ ...note, stepNumber: currentStepNumber })
		}
		return notes
	}, [
		currentCookChoiceNotes,
		currentStepNumber,
		recipe?.steps,
		recipe?.id,
		session?.sessionId,
		substitutionFeedbacks,
		currentUserId,
	])
	// Read-only guidance may be shown for a restored current step even if it
	// was completed. Recording new choices and navigation retain their guards.
	const guidanceForCurrentStep = useCallback(
		(
			originalIngredient: string,
			substituteIngredient: string,
			stepNumber: number,
			screenedFromStepNumber?: number,
		) => {
			if (
				!step ||
				!session?.sessionId ||
				isPreviewMode ||
				showCompletion ||
				(session.status !== 'in_progress' && session.status !== 'paused') ||
				stepNumber !== currentStepNumber
			)
				return null
			const matchingIngredients = (step.ingredients ?? []).filter(
				ingredient =>
					ingredient.name.normalize('NFC').trim().toLocaleLowerCase() ===
					originalIngredient.normalize('NFC').trim().toLocaleLowerCase(),
			)
			if (
				resolveAllergenSafety(
					{
						name: substituteIngredient,
						ratio: null,
						notes: '',
						confidenceScore: null,
					},
					currentAllergenFlags,
				).status === 'blocked'
			)
				return null
			if (screenedFromStepNumber != null) {
				if (screenedFromStepNumber !== stepNumber) {
					const steps = recipe?.steps ?? []
					const continuation = screenedFillingContinuation(
						screenedFromStepNumber,
						stepNumber,
						steps,
						originalIngredient,
					)
					if (continuation) {
						const source = steps.find(
							item => item.stepNumber === screenedFromStepNumber,
						)
						const verified =
							source &&
							swapGuidance({
								original: originalIngredient,
								candidate: substituteIngredient,
								step: `${source.title}. ${source.description}`,
								recipeTitle: recipe?.title ?? '',
								amount: '',
								unit: '',
								locale,
							})
						const action =
							verified &&
							screenedFillingInstruction(
								continuation,
								step.description,
								substituteIngredient,
								locale,
							)
						return action ? { amount: '', change: '', action } : null
					}
					return null
				}
				const recipeMatches = (recipe?.fullIngredientList ?? []).filter(
					item =>
						item.name.trim().toLowerCase() ===
						originalIngredient.trim().toLowerCase(),
				)
				const measureSource =
					matchingIngredients.length === 1
						? matchingIngredients[0]
						: recipeMatches.length === 1
							? recipeMatches[0]
							: null
				const measure = measureSource
					? stepIngredientMeasure(
							measureSource,
							recipe?.steps ?? [],
							stepNumber,
						)
					: null
				// A screened pantry choice carries an explicit source step. Some
				// published recipes keep the ingredient and amount in the structured
				// full list while the step prose names only the cooking operation
				// (for example, "Nướng 6 phút mỗi mặt..."). Use that source only
				// when the accepted choice points at this exact step and no other
				// step contains an explicit occurrence; never infer an allocation
				// from an ungrounded recipe total.
				const screenedSourceMeasure =
					!measure &&
					screenedFromStepNumber === stepNumber &&
					matchingIngredients.length === 0 &&
					recipeMatches.length === 1 &&
					recipeMatches[0].quantity != null &&
					recipeMatches[0].unit?.trim() &&
					!(recipe?.steps ?? []).some(item =>
						item.stepNumber !== stepNumber &&
						(item.ingredients ?? []).some(
							ingredient =>
								ingredient.name.trim().toLowerCase() ===
								originalIngredient.trim().toLowerCase(),
						),
					)
					? { quantity: recipeMatches[0].quantity, unit: recipeMatches[0].unit }
					: null
				const groundedMeasure = measure ?? screenedSourceMeasure
				const input = {
					original: originalIngredient,
					candidate: substituteIngredient,
					step: step.description,
					recipeTitle: recipe?.title ?? '',
					amount: String(groundedMeasure?.quantity ?? ''),
					unit: groundedMeasure?.unit ?? '',
					locale,
				}
				return (
					swapGuidance(input) ??
					deriveSwapGuidance({
						original: originalIngredient,
						replacement: substituteIngredient,
						step: step.description,
						quantity: groundedMeasure?.quantity ?? null,
						unit: groundedMeasure?.unit ?? null,
						locale,
						recipeTitle: recipe?.title,
					}) ??
					(/^(?:prepare|make) (?:the )?filling$/iu.test(
						step.title?.trim() ?? '',
					)
						? swapGuidance({
								...input,
								step: `${step.title}. ${step.description}`,
							})
						: null)
				)
			}
			const fillingGuidance = verifiedFillingSourceGuidance(
				stepNumber,
				recipe?.steps ?? [],
				originalIngredient,
				substituteIngredient,
				recipe?.title ?? '',
				locale,
			)
			if (fillingGuidance) return fillingGuidance
			const recipeMatches = (recipe?.fullIngredientList ?? []).filter(
				item =>
					item.name.trim().toLowerCase() ===
					originalIngredient.trim().toLowerCase(),
			)
			const measureSource =
				matchingIngredients.length === 1
					? matchingIngredients[0]
					: recipeMatches.length === 1
						? recipeMatches[0]
						: null
			const measure = measureSource
				? stepIngredientMeasure(measureSource, recipe?.steps ?? [], stepNumber)
				: null
			if (measure) {
				const reviewed = swapGuidance({
					original: originalIngredient,
					candidate: substituteIngredient,
					step: step.description,
					recipeTitle: recipe?.title ?? '',
					amount: String(measure.quantity),
					unit: measure.unit,
					locale,
				})
				if (reviewed) return reviewed
			}
			if (matchingIngredients.length !== 1) return null
			const ingredient = matchingIngredients[0]
			return deriveSwapGuidance({
				original: originalIngredient,
				replacement: substituteIngredient,
				step: step.description,
				quantity: ingredient.quantity ?? null,
				unit: ingredient.unit ?? null,
				locale,
				recipeTitle: recipe?.title,
			})
		},
		[
			step,
			session?.sessionId,
			session?.status,
			isPreviewMode,
			showCompletion,
			currentStepNumber,
			currentAllergenFlags,
			locale,
			recipe?.title,
			recipe?.fullIngredientList,
			recipe?.steps,
		],
	)
	const activeStepCookChoiceActions = useMemo(() => {
		return [
			...activeStepSubstitutions.map(feedback => ({
				originalIngredient: feedback.originalIngredient,
				substituteIngredient: feedback.substituteIngredient!,
				modelNote: feedback.modelNote,
				inlineAction: (() => {
					const continuation = fillingContinuationForFeedback(
						feedback,
						currentStepNumber,
					)
					const guidance = guidanceForCurrentStep(
						feedback.originalIngredient,
						feedback.substituteIngredient!,
						continuation ? currentStepNumber : feedback.stepNumber,
						continuation ? feedback.stepNumber : undefined,
					)
					return guidance
						? {
								amount: guidance.amount,
								action: guidance.action,
								continuation: !!continuation,
								verifiedFilling:
									feedback.stepNumber === currentStepNumber &&
									!!verifiedFillingSourceGuidance(
										feedback.stepNumber,
										recipe?.steps ?? [],
										feedback.originalIngredient,
										feedback.substituteIngredient!,
										recipe?.title ?? '',
										locale,
									),
							}
						: undefined
				})(),
				adaptedFromStepNumber:
					feedback.stepNumber < currentStepNumber
						? feedback.stepNumber
						: undefined,
			})),
			...activeStepCookChoiceNotes.map(note => ({
				originalIngredient: note.originalIngredient,
				substituteIngredient: note.substituteIngredient,
				adjustment: note.adjustment,
				inlineAction: (() => {
					if (note.adjustment) return undefined
					const guidance = guidanceForCurrentStep(
						note.originalIngredient,
						note.substituteIngredient,
						note.stepNumber,
						note.screenedFromStepNumber ??
							(note.screenedPantry ? note.stepNumber : undefined),
					)
					return guidance
						? {
								amount: guidance.amount,
								change: guidance.change,
								action: guidance.action,
								continuation:
									note.screenedFromStepNumber != null &&
									note.screenedFromStepNumber !== note.stepNumber,
								verifiedFilling:
									(note.screenedFromStepNumber == null ||
										note.screenedFromStepNumber === note.stepNumber) &&
									!!verifiedFillingSourceGuidance(
										note.stepNumber,
										recipe?.steps ?? [],
										note.originalIngredient,
										note.substituteIngredient,
										recipe?.title ?? '',
										locale,
									),
							}
						: undefined
				})(),
				savedUseContext: note.savedUseContext,
				cookOwned: true,
				authoredVariation: note.authoredVariation,
				adaptedFromStepNumber:
					note.screenedFromStepNumber != null &&
					note.screenedFromStepNumber !== note.stepNumber
						? note.screenedFromStepNumber
						: undefined,
			})),
		]
	}, [
		activeStepSubstitutions,
		activeStepCookChoiceNotes,
		currentStepNumber,
		guidanceForCurrentStep,
		fillingContinuationForFeedback,
		recipe?.steps,
		recipe?.title,
		locale,
	])
	// Recovery never replaces a step owned by an existing cook choice. Include
	// those choices in context so later instructions can respect them.
	const recoveryContext = useMemo(() => {
		const protectedIndices = new Set<number>()
		const swaps = new Set<string>()
		const hasLiveFeedbackForNote = (note: CookChoiceNote) =>
			note.persistedProviderChoice === true &&
			substitutionFeedbacks.some(
				feedback =>
					feedback.ownerId === currentUserId &&
					feedback.sessionId === session?.sessionId &&
					feedback.recipeId === recipe?.id &&
					feedback.choice === 'accept' &&
					!feedback.supersededByCookChoice &&
					feedback.stepNumber === note.stepNumber &&
					feedback.originalIngredient === note.originalIngredient &&
					feedback.substituteIngredient === note.substituteIngredient,
			)
		for (const note of currentCookChoiceNotes) {
			if (isChoiceBlockedByCurrentProfile(note.substituteIngredient)) continue
			swaps.add(`${note.originalIngredient} -> ${note.substituteIngredient}`)
		}
		for (const feedback of substitutionFeedbacks) {
			if (
				feedback.ownerId === currentUserId &&
				feedback.sessionId === session?.sessionId &&
				feedback.recipeId === recipe?.id &&
				!feedback.supersededByCookChoice &&
				feedback.choice === 'accept' &&
				feedback.substituteIngredient &&
				!isChoiceBlockedByCurrentProfile(feedback.substituteIngredient)
			)
				swaps.add(
					`${feedback.originalIngredient} -> ${feedback.substituteIngredient}`,
				)
		}
		const steps = (recipe?.steps ?? []).map((item, index) => {
			const choices: { original: string; substitute: string }[] = []
			for (const note of currentCookChoiceNotes) {
				if (hasLiveFeedbackForNote(note)) continue
				if (isChoiceBlockedByCurrentProfile(note.substituteIngredient)) continue
				if (
					note.stepNumber === item.stepNumber ||
					choiceAppliesToLaterStep(
						note.stepNumber,
						item.stepNumber,
						item.ingredients,
						note.originalIngredient,
						item.description,
					) ||
					(note.screenedPantry &&
						screenedFillingContinuation(
							note.stepNumber,
							item.stepNumber,
							recipe?.steps ?? [],
							note.originalIngredient,
						))
				) {
					choices.push({
						original: note.originalIngredient,
						substitute: note.substituteIngredient,
					})
				}
			}
			for (const feedback of substitutionFeedbacks) {
				if (
					feedback.ownerId !== currentUserId ||
					feedback.sessionId !== session?.sessionId ||
					feedback.recipeId !== recipe?.id ||
					feedback.supersededByCookChoice ||
					feedback.choice !== 'accept' ||
					!feedback.substituteIngredient ||
					isChoiceBlockedByCurrentProfile(feedback.substituteIngredient)
				)
					continue
				if (
					feedback.stepNumber === item.stepNumber ||
					choiceAppliesToLaterStep(
						feedback.stepNumber,
						item.stepNumber,
						item.ingredients,
						feedback.originalIngredient,
						item.description,
					) ||
					!!fillingContinuationForFeedback(feedback, item.stepNumber)
				) {
					choices.push({
						original: feedback.originalIngredient,
						substitute: feedback.substituteIngredient,
					})
				}
			}
			if (choices.length) protectedIndices.add(index)
			return {
				step_index: index,
				// The policy checks exact ingredient identities. Do not send display
				// translations in place of the source instruction or ingredient names.
				instruction: effectiveRecoveryInstruction(item.description, choices),
			}
		})
		// A non-contiguous recipe cannot safely be mapped to the wire indices.
		const contiguous = (recipe?.steps ?? []).every(
			(item, index) =>
				item.stepNumber === index + 1 &&
				typeof item.description === 'string' &&
				!!item.description.trim(),
		)
		return {
			steps: contiguous ? steps : [],
			protectedIndices,
			swaps: [...swaps],
		}
	}, [
		recipe?.steps,
		currentCookChoiceNotes,
		substitutionFeedbacks,
		currentUserId,
		session?.sessionId,
		recipe?.id,
		fillingContinuationForFeedback,
		isChoiceBlockedByCurrentProfile,
	])
	const recovery = useCookStepRecovery({
		enabled:
			!isPreviewMode &&
			!isInRoom &&
			!showCompletion &&
			(session?.status === 'in_progress' || session?.status === 'paused') &&
			sessionOwnerId === currentUserId,
		active: isOpen && session?.status === 'in_progress',
		ownerId: currentUserId,
		sessionId: session?.sessionId,
		recipeId: recipe?.id,
		currentIndex: currentStepNumber - 1,
		steps: recoveryContext.steps,
		ingredients: collectRecoveryIngredients(
			recipe?.fullIngredientList,
			recipe?.steps ?? [],
		),
		allergenFlags: currentAllergenFlags,
		appliedSwaps: recoveryContext.swaps,
		protectedIndices: recoveryContext.protectedIndices,
		locale,
	})
	const recoveryInstruction = recovery.instructions[currentStepNumber - 1]
	const displayedRecoveryInstruction = recoveryInstruction
		? localizedRecoveryInstruction(
				recoveryInstruction,
				step.description,
				locale,
			)
		: null
	const recoveryCue = recovery.cues[currentStepNumber - 1]
	const displayedRecoveryCue = recoveryCue
		? localizedRecoveryInstruction(recoveryCue, step.description, locale)
		: null
	const displayedActiveRecoveryInstruction =
		displayedRecoveryInstruction ?? displayedRecoveryCue
	// The recipe can own the amount even if the step only names the ingredient.
	// Use the same allocation rules for the player, speech and swap preview.
	const activeSwapMeasure = useMemo(() => {
		if (!step || activeStepCookChoiceActions.length !== 1) return null
		const name = activeStepCookChoiceActions[0].originalIngredient
			.trim()
			.toLowerCase()
		const local = (step.ingredients ?? []).filter(
			item => item.name.trim().toLowerCase() === name,
		)
		const matches = local.length
			? local
			: (recipe?.fullIngredientList ?? []).filter(
					item => item.name.trim().toLowerCase() === name,
				)
		return matches.length === 1
			? stepIngredientMeasure(matches[0], recipe?.steps ?? [], step.stepNumber)
			: null
	}, [
		step,
		activeStepCookChoiceActions,
		recipe?.fullIngredientList,
		recipe?.steps,
	])
	const activeGuidedInstruction = useMemo(() => {
		if (displayedActiveRecoveryInstruction)
			return displayedActiveRecoveryInstruction
		if (!step || activeStepCookChoiceActions.length !== 1) return null
		const choice = activeStepCookChoiceActions[0]
		if (
			!choice.inlineAction ||
			hasBatterLiquidConflict(
				choice.originalIngredient,
				choice.substituteIngredient,
				step.description,
			)
		)
			return null
		if (choice.adaptedFromStepNumber != null) {
			const amount = choice.inlineAction.amount
			const instructions = appliedRemainingInstructions({
				steps: recipe?.steps ?? [],
				completedStepNumbers: completedSteps,
				choice: {
					sourceStepNumber: choice.adaptedFromStepNumber,
					original: choice.originalIngredient,
					substitute: choice.substituteIngredient,
					amountsByStep: amount ? { [step.stepNumber]: amount } : undefined,
				},
				locale,
				recipeTitle: recipe?.title,
				recipeDescription: recipe?.description,
			})
			if (instructions[step.stepNumber]) return instructions[step.stepNumber]
		}
		return (
			adaptedDisplayInstruction(
				step.description,
				locale,
				choice.originalIngredient,
				choice.substituteIngredient,
			) ??
			reviewedCurrentCitrusInstruction(
				localizedStepText(
					step.description,
					locale,
					recipe?.title,
					recipe?.description,
				),
				locale,
				choice.originalIngredient,
				choice.substituteIngredient,
				activeSwapMeasure
					? {
							recipeTitle: recipe?.title ?? '',
							step: step.description,
							amount: String(activeSwapMeasure.quantity),
							unit: activeSwapMeasure.unit,
						}
					: undefined,
			) ??
			choice.inlineAction.action
		)
	}, [
		step,
		activeStepCookChoiceActions,
		activeSwapMeasure,
		locale,
		displayedActiveRecoveryInstruction,
		recipe?.steps,
		recipe?.title,
		recipe?.description,
		completedSteps,
	])
	const cookChoiceNoteForStep = useCallback(
		(stepNumber: number, readsAdaptedInstruction = false) => {
			const targetStep = recipe?.steps?.find(
				candidate => candidate.stepNumber === stepNumber,
			)
			const stepDescription = targetStep?.description
			const guidedNote = (
				originalIngredient: string,
				substituteIngredient: string,
				choiceStep: number,
				screenedFromStepNumber?: number,
			) => {
				if (choiceStep !== stepNumber) return null
				const guidance = guidanceForCurrentStep(
					originalIngredient,
					substituteIngredient,
					choiceStep,
					screenedFromStepNumber,
				)
				if (!guidance) return null
				if (
					screenedFromStepNumber != null &&
					screenedFromStepNumber !== choiceStep
				)
					return [
						t('cookChoiceGuidedInstruction', {
							substitute: getSavedUseIngredientDisplay(
								locale,
								substituteIngredient,
								key => t(key),
							),
							original: getSavedUseIngredientDisplay(
								locale,
								originalIngredient,
								key => t(key),
							),
						}),
						guidance.action,
					].join(' ')
				const adapted =
					readsAdaptedInstruction ||
					(stepDescription &&
						adaptedDisplayInstruction(
							stepDescription,
							locale,
							originalIngredient,
							substituteIngredient,
						))
				return [
					t('cookChoiceGuidedInstruction', {
						substitute: getSavedUseIngredientDisplay(
							locale,
							substituteIngredient,
							key => t(key),
						),
						original: getSavedUseIngredientDisplay(
							locale,
							originalIngredient,
							key => t(key),
						),
					}),
					guidance.amount,
					guidance.change,
					adapted ? null : guidance.action,
					adapted ? null : t('spokenOriginalRecipeFollows'),
				]
					.filter(Boolean)
					.join(' ')
			}
			const choices = substitutionFeedbacks.filter(
				feedback =>
					!feedback.supersededByCookChoice &&
					feedback.choice === 'accept' &&
					feedback.ownerId === currentUserId &&
					!!feedback.substituteIngredient &&
					(feedback.stepNumber === stepNumber ||
						!!fillingContinuationForFeedback(feedback, stepNumber) ||
						choiceAppliesToLaterStep(
							feedback.stepNumber,
							stepNumber,
							targetStep?.ingredients,
							feedback.originalIngredient,
							stepDescription,
						)) &&
					!hasBatterLiquidConflict(
						feedback.originalIngredient,
						feedback.substituteIngredient,
						stepDescription,
					),
			)
			const suggestedNotes = choices.map(
				feedback =>
					guidedNote(
						feedback.originalIngredient,
						feedback.substituteIngredient!,
						fillingContinuationForFeedback(feedback, stepNumber)
							? stepNumber
							: feedback.stepNumber,
						fillingContinuationForFeedback(feedback, stepNumber)
							? feedback.stepNumber
							: undefined,
					) ??
					t('spokenCookChoiceSelectedAlternative', {
						substitute: getSavedUseIngredientDisplay(
							locale,
							feedback.substituteIngredient!,
							key => t(key),
						),
						original: getSavedUseIngredientDisplay(
							locale,
							feedback.originalIngredient,
							key => t(key),
						),
					}),
			)
			const ownNotes = (
				stepNumber === currentStepNumber
					? activeStepCookChoiceNotes
					: currentCookChoiceNotes
			)
				.filter(
					note =>
						note.stepNumber === stepNumber &&
						!hasBatterLiquidConflict(
							note.originalIngredient,
							note.substituteIngredient,
							stepDescription,
						),
				)
				.map(note => {
					if (note.authoredVariation) {
						return t('spokenAuthoredVariation', {
							original: note.authoredVariation.originalForm,
							alternative: note.authoredVariation.alternativeForm,
							instruction: note.authoredVariation.instruction,
						})
					}
					if (!note.adjustment) {
						const guidance = guidedNote(
							note.originalIngredient,
							note.substituteIngredient,
							note.stepNumber,
							note.screenedFromStepNumber ??
								(note.screenedPantry ? note.stepNumber : undefined),
						)
						if (guidance) return guidance
					}
					const action = t('spokenOwnCookChoiceAction', {
						substitute: getSavedUseIngredientDisplay(
							locale,
							note.substituteIngredient,
							key => t(key),
						),
						original: getSavedUseIngredientDisplay(
							locale,
							note.originalIngredient,
							key => t(key),
						),
					})
					const savedContextKey = note.savedUseContext
						? getSavedUseSourceTranslationKey('context', note.savedUseContext)
						: null
					const savedContext = note.savedUseContext
						? locale.split('-')[0] === 'vi' && savedContextKey
							? t(savedContextKey)
							: note.savedUseContext
						: undefined
					const spokenSavedContext = savedContext
						? t('spokenCookChoiceSavedContext', { context: savedContext })
						: ''
					const adjustment = note.adjustment ?? {
						amount: { status: 'unspecified' as const },
						method: { status: 'unspecified' as const },
						timing: { status: 'unspecified' as const },
					}
					const details = (['amount', 'method', 'timing'] as const).map(
						field => {
							const detail = adjustment[field]
							const capitalized = `${field[0].toUpperCase()}${field.slice(1)}`
							const valueKey =
								detail.status === 'adjusted'
									? 'cookChoiceDetailAdjustedValue'
									: detail.status === 'unchanged'
										? 'cookChoiceDetailUnchangedValue'
										: 'cookChoiceDetailUnspecifiedValue'
							return t('spokenCookChoiceDetail', {
								field: t(`cookChoice${capitalized}Label`),
								value: t(valueKey, { value: detail.value ?? '' }),
							})
						},
					)
					return `${action} ${spokenSavedContext} ${t('spokenCookChoiceAdjustment', { details: details.join('. ') })}`.trim()
				})
			const notes = [...suggestedNotes, ...ownNotes]
			return notes.length > 0 ? notes.join(' ') : undefined
		},
		[
			substitutionFeedbacks,
			currentUserId,
			fillingContinuationForFeedback,
			currentCookChoiceNotes,
			activeStepCookChoiceNotes,
			currentStepNumber,
			locale,
			recipe?.steps,
			t,
			guidanceForCurrentStep,
		],
	)

	// Voice rereads lead with the cook's step-scoped action, then read the unchanged recipe instruction.
	const voice = useVoiceMode({ getStepNote: cookChoiceNoteForStep })

	// Auto-start continuous voice listening when cooking (Wave 2: Kitchen Protocol)
	// Enables hands-free commands without pushing any button
	useEffect(() => {
		if (
			isOpen &&
			!isPreviewMode &&
			session?.status === 'in_progress' &&
			voice.isSupported &&
			!voice.isContinuous
		) {
			voice.startContinuous()
		}
		if ((!isOpen || isPreviewMode) && voice.isContinuous) {
			voice.stopContinuous()
		}
	}, [
		isOpen,
		isPreviewMode,
		session?.status,
		voice.isSupported,
		voice.isContinuous,
		voice.startContinuous,
		voice.stopContinuous,
		voice,
	])

	// Double-clap detection: re-reads current step via TTS (Wave 2: Kitchen Protocol)
	// Hands-free wake — clap twice to hear the current step again
	// Respects instructionDetail: detailed includes tips, condensed reads title only
	const handleDoubleclap = useCallback(() => {
		if (!step || !voice.hasTTS) return
		const tipsText =
			!activeGuidedInstruction && instructionDetail === 'detailed' && step.tips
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
						instruction:
							activeGuidedInstruction ??
							localizedStepText(
								step.title || step.description,
								locale,
								recipe?.title,
								recipe?.description,
							),
					})
				: t('ttsStepDetailed', {
						stepNumber: step.stepNumber,
						instruction:
							activeGuidedInstruction ??
							localizedStepText(
								step.description,
								locale,
								recipe?.title,
								recipe?.description,
							),
						tips: tipsText,
					})
		const choiceNote = cookChoiceNoteForStep(
			step.stepNumber,
			Boolean(activeGuidedInstruction),
		)
		void voice.speak(choiceNote ? `${choiceNote} ${speech}` : speech, {
			channel: 'user-request',
			dedupeKey: `repeat-step:${session?.sessionId}:${step.stepNumber}`,
			interruption: 'replace-lower-priority',
		})
	}, [
		step,
		voice,
		instructionDetail,
		locale,
		activeGuidedInstruction,
		recipe?.title,
		recipe?.description,
		session?.sessionId,
		t,
		cookChoiceNoteForStep,
	])

	useClapDetection({
		enabled:
			isOpen &&
			!isPreviewMode &&
			!!session &&
			session.status === 'in_progress' &&
			!voice.isListening &&
			!voice.isSpeaking,
		onDoubleclap: handleDoubleclap,
	})

	// Log when cooking player opens with recipe data
	useEffect(() => {
		if (isOpen && recipe) {
			diag.snapshot('cooking', 'PLAYER_OPENED', {
				recipeId: recipe.id,
				recipeTitle: recipe.title,
				coverImage: recipe.coverImageUrl?.[0] ?? 'NO_COVER_IMAGE',
				totalSteps,
				stepsWithImages: recipe.steps?.map((s, i) => ({
					stepNum: i + 1,
					hasImage: !!s.imageUrl,
					imageUrl: s.imageUrl ?? null,
				})),
				sessionId: session?.sessionId,
				sessionStatus: session?.status,
			})
		}
	}, [isOpen, recipe, totalSteps, session])

	// Auto-read step instructions via TTS on navigation (Wave 2: Kitchen Protocol)
	// Uses a ref to track previous step — speaks when step CHANGES, INCLUDING Step 1 on open
	// Adaptive: 'detailed' mode includes tips in TTS, 'condensed' reads only core instruction
	const prevStepRef = useRef(0) // Start at 0 so Step 1 is auto-read on first open
	useEffect(() => {
		if (!isOpen || !step || showCompletion) return

		const tipsText =
			!activeGuidedInstruction && instructionDetail === 'detailed' && step.tips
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
			title:
				!activeGuidedInstruction && step.title
					? localizedStepText(
							step.title,
							locale,
							recipe?.title,
							recipe?.description,
						)
					: '',
			instruction:
				activeGuidedInstruction ??
				localizedStepText(
					step.description,
					locale,
					recipe?.title,
					recipe?.description,
				),
			tips: tipsText,
		})
		const choiceNote = cookChoiceNoteForStep(
			step.stepNumber,
			Boolean(activeGuidedInstruction),
		)
		const announcementWithChoice = choiceNote
			? activeGuidedInstruction
				? `${choiceNote} ${activeGuidedInstruction}`
				: `${choiceNote} ${announcement}`
			: announcement
		// Update aria-live region for screen readers
		setLiveAnnouncement(announcementWithChoice)

		// Restored choices can arrive after the step. Refresh accessible text
		// without speaking again unless navigation actually occurred.
		if (prevStepRef.current === currentStepNumber) return
		prevStepRef.current = currentStepNumber

		if (voice.hasTTS) {
			const speech =
				instructionDetail === 'condensed'
					? t('ttsStepCondensed', {
							stepNumber: step.stepNumber,
							instruction:
								activeGuidedInstruction ??
								localizedStepText(
									step.title || step.description,
									locale,
									recipe?.title,
									recipe?.description,
								),
						})
					: t('ttsStepDetailed', {
							stepNumber: step.stepNumber,
							instruction:
								activeGuidedInstruction ??
								localizedStepText(
									step.description,
									locale,
									recipe?.title,
									recipe?.description,
								),
							tips: tipsText,
						})
			void voice.speak(choiceNote ? `${choiceNote} ${speech}` : speech, {
				channel: 'step-guidance',
				dedupeKey: `step-guidance:${session?.sessionId}:${step.stepNumber}:${instructionDetail}`,
				interruption: 'replace-lower-priority',
			})
		}
	}, [
		isOpen,
		currentStepNumber,
		step,
		showCompletion,
		voice,
		instructionDetail,
		locale,
		activeGuidedInstruction,
		session?.sessionId,
		totalSteps,
		recipe?.title,
		recipe?.description,
		t,
		cookChoiceNoteForStep,
	])

	// PREP stays available for review until the cook starts or completes a step.
	const photoPromptTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	)

	// Exit PREP immediately on first step completion
	const prevCompletedCountRef = useRef(0)
	useEffect(() => {
		const count = session?.completedSteps?.length ?? 0
		if (count > prevCompletedCountRef.current && interactionMode === 'PREP') {
			setInteractionMode('ACTIVE')
		}
		prevCompletedCountRef.current = count
	}, [session?.completedSteps?.length, interactionMode, setInteractionMode])

	// TRANSITION 2: ACTIVE ↔ MONITORING
	// Finished timers remain in the store, but no longer require monitoring.
	// MESSY_HANDS takes priority — if user set messy hands, timer start does NOT override it.
	const hasRunningTimers = Array.from(localTimers.values()).some(
		timer => timer.remaining > 0 && !timer.paused,
	)
	const hasFinishedTimers = Array.from(localTimers.values()).some(
		timer => timer.remaining === 0,
	)
	const runningTimerStarts = useRef(new Map<number, number>())
	useEffect(() => {
		const starts = new Map<number, number>()
		let timerStarted = false
		for (const [stepNumber, timer] of localTimers) {
			if (timer.remaining <= 0 || timer.paused) continue
			starts.set(stepNumber, timer.startedAt)
			if (runningTimerStarts.current.get(stepNumber) !== timer.startedAt)
				timerStarted = true
		}
		runningTimerStarts.current = starts
		if (timerStarted && interactionMode === 'ACTIVE') {
			setInteractionMode('MONITORING')
		} else if (!hasRunningTimers && interactionMode === 'MONITORING') {
			setInteractionMode('ACTIVE')
		}
	}, [hasRunningTimers, interactionMode, localTimers, setInteractionMode])

	// TRANSITION 3: Any → COMPLETION
	// When the completion modal opens, reflect it in the interaction mode.
	useEffect(() => {
		if (showCompletion && interactionMode !== 'COMPLETION') {
			setInteractionMode('COMPLETION')
		}
	}, [showCompletion, interactionMode, setInteractionMode])

	// TRANSITION 4: Auto-enable continuous voice in MESSY_HANDS mode
	// MESSY_HANDS = voice is primary; ensure it's always listening.
	useEffect(() => {
		if (
			!isPreviewMode &&
			interactionMode === 'MESSY_HANDS' &&
			voice.isSupported &&
			!voice.isContinuous
		) {
			voice.startContinuous()
		}
	}, [
		isPreviewMode,
		interactionMode,
		voice.isSupported,
		voice.isContinuous,
		voice.startContinuous,
		voice,
	])

	// TRANSITION 5: Auto MESSY_HANDS heuristic
	// If user doesn't touch the screen for 45s during ACTIVE cooking, they likely
	// have messy/wet/occupied hands. Auto-enter MESSY_HANDS so voice becomes primary.
	// Resets on any touch/click/pointer event on the cooking player container.
	const messyHandsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	)
	const lastTouchRef = useRef<number>(Date.now())

	const resetMessyHandsTimer = useCallback(() => {
		lastTouchRef.current = Date.now()
		if (messyHandsTimeoutRef.current) {
			clearTimeout(messyHandsTimeoutRef.current)
			messyHandsTimeoutRef.current = null
		}
		if (interactionMode === 'ACTIVE') {
			messyHandsTimeoutRef.current = setTimeout(() => {
				const store = useCookingStore.getState()
				if (store.interactionMode === 'ACTIVE') {
					toast(t('handsBusyTitle'), {
						description: t('handsBusyDesc'),
						action: {
							label: t('enableVoiceMode'),
							onClick: () => {
								useCookingStore.getState().setInteractionMode('MESSY_HANDS')
							},
						},
						duration: 6000,
					})
				}
			}, 45_000)
		}
	}, [interactionMode, t])

	useEffect(() => {
		if (!isOpen || interactionMode !== 'ACTIVE') {
			if (messyHandsTimeoutRef.current) {
				clearTimeout(messyHandsTimeoutRef.current)
				messyHandsTimeoutRef.current = null
			}
			return
		}

		// Start the timer when entering ACTIVE mode
		messyHandsTimeoutRef.current = setTimeout(() => {
			const store = useCookingStore.getState()
			if (store.interactionMode === 'ACTIVE') {
				toast(t('handsBusyTitle'), {
					description: t('handsBusyDesc'),
					duration: 6000,
					action: {
						label: t('enableVoiceMode'),
						onClick: () => {
							useCookingStore.getState().setInteractionMode('MESSY_HANDS')
						},
					},
				})
			}
		}, 45_000)

		// Listen for touch/pointer/click events on document to reset timer
		const handler = () => resetMessyHandsTimer()
		document.addEventListener('pointerdown', handler, { passive: true })
		document.addEventListener('touchstart', handler, { passive: true })

		return () => {
			if (messyHandsTimeoutRef.current) {
				clearTimeout(messyHandsTimeoutRef.current)
				messyHandsTimeoutRef.current = null
			}
			document.removeEventListener('pointerdown', handler)
			document.removeEventListener('touchstart', handler)
		}
	}, [isOpen, interactionMode, setInteractionMode, resetMessyHandsTimer, t])

	// Cleanup photo prompt and auto-timer start refs on unmount
	useEffect(() => {
		return () => {
			if (photoPromptTimeoutRef.current)
				clearTimeout(photoPromptTimeoutRef.current)
		}
	}, [])

	// Handlers - defined before useEffects that reference them
	const handleNextStep = useCallback(async () => {
		if (!recipe || !session || isNavigating) return

		// GUARD: Don't navigate if completion modal is showing
		if (showCompletion) return

		setIsNavigating(true)
		const ownerId = useAuthStore.getState().user?.userId ?? null

		try {
			diag.action('cooking', 'STEP_NEXT_CLICK', {
				currentStep: currentStepNumber,
				totalSteps,
				stepHasTimer: !!step?.timerSeconds,
			})

			// Complete current step first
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

			// Keep milestone feedback concise during the active cooking session.
			const newCompletedCount = completedSteps.size + 1
			if (shouldTriggerMilestone(newCompletedCount, totalSteps)) {
				const remaining = totalSteps - newCompletedCount
				const message =
					remaining === 1
						? t('almostThere')
						: remaining === 0
							? t('allStepsDone')
							: t('stepsProgress', {
									done: newCompletedCount,
									total: totalSteps,
								})
				toast.success(message, { duration: 2000 })
			}

			// Show photo capture prompt — capture step number NOW before navigation changes it
			setPhotoStepNumber(currentStepNumber)
			setShowPhotoPrompt(true)
			if (photoPromptTimeoutRef.current)
				clearTimeout(photoPromptTimeoutRef.current)
			photoPromptTimeoutRef.current = setTimeout(
				() => setShowPhotoPrompt(false),
				4000,
			)

			// Broadcast to co-cooking room
			if (isInRoom)
				sendStepCompleted(currentStepNumber, [
					...completedSteps,
					currentStepNumber,
				])

			if (currentStepNumber < totalSteps) {
				setDirection(1)
				await navigateToStep('next')

				// Broadcast navigation to co-cooking room
				if (isInRoom) sendStepNavigated(currentStepNumber + 1)
			} else {
				// Session complete!
				// CRITICAL: Clear all timers immediately to prevent zombie timer ticks
				clearAllTimers()

				if (isPreviewMode) {
					// Preview: skip rating form entirely — just show feedback and exit
					toast.success(t('previewComplete'), {
						icon: '🎬',
					})
					exitPreview()
					stepPhotos.clearPhotos()
					closeCookingPanel()
					return
				}

				setCompletionPhotoCaptureEnabled(
					canOfferStepPhotoPrompt(interactionMode),
				)
				diag.modal('cooking', 'COMPLETION_MODAL', true, 'all_steps_done')
				setShowCompletion(true)
			}
		} finally {
			setIsNavigating(false)
		}
	}, [
		currentStepNumber,
		totalSteps,
		completeStep,
		navigateToStep,
		completedSteps,
		recipe,
		session,
		stepPhotos,
		step,
		showCompletion,
		clearAllTimers,
		isInRoom,
		sendStepCompleted,
		sendStepNavigated,
		isNavigating,
		isPreviewMode,
		interactionMode,
		exitPreview,
		closeCookingPanel,
		t,
	])

	const handlePrevStep = useCallback(async () => {
		// GUARD: Don't navigate if completion modal is showing or already navigating
		if (showCompletion || isNavigating) return

		if (currentStepNumber > 1) {
			setIsNavigating(true)
			try {
				diag.action('cooking', 'STEP_PREV_CLICK', {
					currentStep: currentStepNumber,
					goingTo: currentStepNumber - 1,
				})
				setDirection(-1)
				await navigateToStep('previous')

				// Broadcast to co-cooking room
				if (isInRoom) sendStepNavigated(currentStepNumber - 1)
			} finally {
				setIsNavigating(false)
			}
		}
	}, [
		currentStepNumber,
		navigateToStep,
		showCompletion,
		isNavigating,
		isInRoom,
		sendStepNavigated,
	])

	const handleStepClick = useCallback(
		async (stepNumber: number) => {
			// GUARD: Don't navigate if completion modal is showing
			if (showCompletion) return

			if (stepNumber === currentStepNumber) return
			diag.action('cooking', 'STEP_DOT_CLICK', {
				fromStep: currentStepNumber,
				toStep: stepNumber,
			})
			setDirection(stepNumber > currentStepNumber ? 1 : -1)
			await navigateToStep('goto', stepNumber)

			// Broadcast to co-cooking room
			if (isInRoom) sendStepNavigated(stepNumber)
		},
		[
			currentStepNumber,
			navigateToStep,
			showCompletion,
			isInRoom,
			sendStepNavigated,
		],
	)

	// Timer ticking is handled by CookingTimerProvider (centralized)
	// NO setInterval here — we removed the duplicate to prevent 2x speed ticking

	// Keyboard navigation
	// CRITICAL: Disabled when completion modal or abandon confirm is showing
	useEffect(() => {
		const rememberIngredientDialogEscape = (e: KeyboardEvent) => {
			if (showIngredientList && e.key === 'Escape') {
				ingredientDialogEscapeEvents.current.add(e)
			}
		}

		const handleKeyDown = (e: KeyboardEvent) => {
			// Radix closes the dialog before this window-bubble listener runs.
			// Preserve the fact that this Escape belonged to the dialog.
			if (ingredientDialogEscapeEvents.current.has(e)) {
				ingredientDialogEscapeEvents.current.delete(e)
				return
			}

			handleCookingPlayerKeyboardEvent(
				e,
				{
					isOpen,
					hasRecipe: !!recipe,
					showCompletion,
					showAbandonConfirm,
					showAiAssist,
					showIngredientList,
					showVoiceHelp: voice.showHelp,
					hasOpenModal: document.querySelector('[aria-modal="true"]') !== null,
				},
				{
					closePlayer: closeCookingPanel,
					closeAbandonConfirm: () => setShowAbandonConfirm(false),
					nextStep: handleNextStep,
					previousStep: handlePrevStep,
					toggleMode: () => {
						// Cycle rendering mode: full → quick → kitchen → full
						if (kitchenMode) {
							setKitchenMode(false)
							setInstructionDetail('detailed')
						} else if (instructionDetail === 'condensed') {
							setKitchenMode(true)
						} else {
							setKitchenMode(false)
							setInstructionDetail('condensed')
						}
					},
				},
			)
		}

		window.addEventListener('keydown', rememberIngredientDialogEscape, true)
		window.addEventListener('keydown', handleKeyDown)
		return () => {
			window.removeEventListener(
				'keydown',
				rememberIngredientDialogEscape,
				true,
			)
			window.removeEventListener('keydown', handleKeyDown)
		}
	}, [
		isOpen,
		recipe,
		closeCookingPanel,
		handleNextStep,
		handlePrevStep,
		showCompletion,
		showAiAssist,
		showIngredientList,
		showAbandonConfirm,
		voice.showHelp,
		kitchenMode,
		instructionDetail,
	])

	const handleTimerToggle = useCallback(() => {
		if (!step?.timerSeconds) return

		const activeTimer = localTimers.get(currentStepNumber)
		if (activeTimer && activeTimer.remaining > 0) {
			diag.action('cooking', 'TIMER_SKIP', {
				stepNumber: currentStepNumber,
				remainingSeconds: activeTimer.remaining,
			})
			// Timer is running, skip it
			skipTimer(currentStepNumber)
		} else {
			diag.action('cooking', 'TIMER_START', {
				stepNumber: currentStepNumber,
				timerSeconds: step.timerSeconds,
			})
			// Start timer
			startTimer(currentStepNumber)

			// Broadcast timer start to co-cooking room
			if (isInRoom) sendTimerStarted(currentStepNumber, step.timerSeconds!)
		}
	}, [
		step,
		currentStepNumber,
		localTimers,
		startTimer,
		skipTimer,
		isInRoom,
		sendTimerStarted,
	])

	const handleSubstitutionChoice = useCallback(
		async (
			feedback: Omit<
				SessionSubstitutionFeedbackDraft,
				'stepNumber' | 'ownerId' | 'sessionId' | 'recipeId'
			>,
			stepNumber: number,
			screenedPantry?: true,
		): Promise<boolean> => {
			const sessionId = session?.sessionId
			const recipeId = recipe?.id
			if (!sessionId || !recipeId) return false
			if (screenedPantry) {
				const state = useCookingStore.getState()
				const auth = useAuthStore.getState()
				const candidate = feedback.substituteIngredient?.trim()
				const source = state.recipe?.steps?.find(
					item => item.stepNumber === stepNumber,
				)
				const completed = new Set(state.session?.completedSteps ?? [])
				if (
					feedback.choice !== 'accept' ||
					!candidate ||
					!source ||
					!auth.isAuthenticated ||
					!currentUserId ||
					auth.user?.userId !== currentUserId ||
					state.isPreviewMode ||
					state.session?.sessionId !== sessionId ||
					state.recipe?.id !== recipeId ||
					!['in_progress', 'paused'].includes(state.session.status) ||
					stepNumber < currentStepNumber ||
					completed.has(stepNumber) ||
					resolveAllergenSafety(
						{ name: candidate, ratio: null, notes: '', confidenceScore: null },
						auth.user?.allergenFlags,
					).status === 'blocked' ||
					hasBatterLiquidConflict(
						feedback.originalIngredient,
						candidate,
						source.description,
					)
				)
					return false
				const targets = screenedChoiceStepNumbers(
					stepNumber,
					feedback.originalIngredient,
					state.recipe.steps ?? [],
					completed,
				)
				let recorded = false
				for (const target of targets) {
					const targetStep = state.recipe.steps?.find(
						item => item.stepNumber === target,
					)
					const continuation = screenedFillingContinuation(
						stepNumber,
						target,
						state.recipe.steps ?? [],
						feedback.originalIngredient,
					)
					if (
						!targetStep ||
						(continuation &&
							!swapGuidance({
								original: feedback.originalIngredient,
								candidate,
								step: `${source.title}. ${source.description}`,
								recipeTitle: state.recipe.title,
								amount: '',
								unit: '',
								locale,
							})) ||
						hasBatterLiquidConflict(
							feedback.originalIngredient,
							candidate,
							targetStep.description,
						)
					)
						continue
					const saved = recordCookChoiceNote({
						sessionId,
						recipeId,
						stepNumber: target,
						originalIngredient: feedback.originalIngredient,
						substituteIngredient: candidate,
						screenedPantry: true,
						screenedFromStepNumber: stepNumber,
					})
					if (target === stepNumber) recorded = saved
				}
				if (recorded) toast.info(t('substitutionSelectedLocally'))
				return recorded
			}
			if (
				feedback.choice === 'accept' &&
				feedback.substituteIngredient &&
				hasBatterLiquidConflict(
					feedback.originalIngredient,
					feedback.substituteIngredient,
					recipe?.steps?.find(candidate => candidate.stepNumber === stepNumber)
						?.description,
				)
			)
				return false

			let feedbackAcknowledged = false
			if (feedback.candidateReceipt && feedback.substituteIngredient) {
				const isAccepted = feedback.choice === 'accept'
				const clientFeedbackId = feedback.suggestionId
					? `sub:${feedback.suggestionId}:${feedback.choice}`
					: `cooking:${sessionId}:${stepNumber}:${feedback.originalIngredient}:${Date.now()}`

				const command: SubstitutionFeedbackCommand = {
					clientFeedbackId,
					originalIngredient: feedback.originalIngredient,
					substituteIngredient: feedback.substituteIngredient,
					candidateReceipt: feedback.candidateReceipt,
					accepted: isAccepted,
					technique: feedback.technique,
					cuisine: recipe?.cuisineType || undefined,
				}

				try {
					const response = await submitSubstitutionFeedback(sessionId, command)
					if (
						currentSessionIdRef.current !== sessionId ||
						currentRecipeIdRef.current !== recipeId
					)
						return false
					if (!response.success) {
						toast.error(response.message || t('substitutionFeedbackFailed'))
						return false
					}
					feedbackAcknowledged = true
				} catch {
					if (
						currentSessionIdRef.current !== sessionId ||
						currentRecipeIdRef.current !== recipeId
					)
						return false
					toast.error(t('substitutionFeedbackFailed'))
					return false
				}
			}

			const liveAuth = useAuthStore.getState()
			if (
				currentSessionIdRef.current !== sessionId ||
				currentRecipeIdRef.current !== recipeId ||
				!liveAuth.isAuthenticated ||
				(liveAuth.user?.userId ?? null) !== currentUserId ||
				(feedback.choice === 'accept' &&
					feedback.substituteIngredient &&
					resolveAllergenSafety(
						{
							name: feedback.substituteIngredient,
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
						liveAuth.user?.allergenFlags,
					).status === 'blocked')
			)
				return false

			// Accepted signed/provider choices must survive a remount and a cold
			// tab. The feedback POST is the server audit trail, but the player also
			// needs the same cook-owned local note used by screened pantry choices
			// to restore the adapted instruction without replaying AI.
			let persistedAcceptedChoice = false
			if (feedback.choice === 'accept' && feedback.substituteIngredient) {
				persistedAcceptedChoice = recordCookChoiceNote({
					sessionId,
					recipeId,
					stepNumber,
					originalIngredient: feedback.originalIngredient,
					substituteIngredient: feedback.substituteIngredient,
					persistedProviderChoice: true,
				})
				if (!persistedAcceptedChoice) {
					toast.error(t('substitutionFeedbackFailed'))
					return false
				}
			}
			setSubstitutionFeedbacks(previous => [
				...previous.filter(
					item =>
						item.stepNumber !== stepNumber ||
						item.originalIngredient !== feedback.originalIngredient,
				),
				{
					...feedback,
					ownerId: currentUserId,
					sessionId,
					recipeId,
					stepNumber,
					supersededByCookChoice: false,
				},
			])
			if (feedbackAcknowledged) {
				toast.success(t('substitutionRecorded'))
			} else {
				const localMessage =
					feedback.choice === 'accept'
						? 'substitutionSelectedLocally'
						: feedback.choice === 'skip'
							? 'substitutionSkippedLocally'
							: 'substitutionRejectedLocally'
				toast.info(t(localMessage))
			}
			return true
		},
		[
			session?.sessionId,
			recipe?.id,
			recipe?.steps,
			recipe?.cuisineType,
			recordCookChoiceNote,
			currentUserId,
			currentStepNumber,
			locale,
			t,
		],
	)

	const handleOwnCookChoice = useCallback(
		(
			originalIngredient: string,
			substituteIngredient: string,
			stepNumber: number,
			adjustment?: CookChoiceAdjustment,
			authoredVariation?: NonNullable<PendingCookChoice['authoredVariation']>,
			savedUseContext?: string,
		): boolean => {
			const sessionId = session?.sessionId
			const recipeId = recipe?.id
			const substitute = substituteIngredient.trim()
			if (!sessionId || !recipeId || !substitute) return false
			const recorded = recordCookChoiceNote({
				sessionId,
				recipeId,
				stepNumber,
				originalIngredient,
				substituteIngredient: substitute,
				adjustment,
				authoredVariation,
				savedUseContext: savedUseContext?.trim() || undefined,
			})
			if (!recorded) return false

			setSubstitutionFeedbacks(previous =>
				previous.map(feedback =>
					feedback.choice === 'accept' &&
					feedback.stepNumber === stepNumber &&
					feedback.originalIngredient === originalIngredient
						? { ...feedback, supersededByCookChoice: true }
						: feedback,
				),
			)
			toast.success(t('ownCookChoiceRecorded'))
			return true
		},
		[session?.sessionId, recipe?.id, recordCookChoiceNote, t],
	)

	const handleQueueIngredientDialogChoice = useCallback(
		(
			originalIngredient: string,
			substituteIngredient: string,
			targetStepNumber: number,
			savedUseContext?: string,
			verifySelection?: () => Promise<boolean>,
		): boolean => {
			if (!recipe?.id || !session?.sessionId) return false
			return selectSavedUseForCooking({
				recipeId: recipe.id,
				originalIngredient,
				substituteIngredient,
				targetStepNumber,
				context: savedUseContext,
				...(verifySelection ? { verifySelection } : {}),
			})
		},
		[recipe?.id, session?.sessionId, selectSavedUseForCooking],
	)

	const checkingPending = useRef(false)
	const handleApplyPendingCookChoice = useCallback(
		async (adjustment: CookChoiceAdjustment) => {
			if (
				!applicablePendingCookChoice ||
				!recipe ||
				pendingCookChoiceSafety?.status === 'blocked' ||
				pendingCookChoiceTargetStep == null ||
				currentStepNumber !== pendingCookChoiceTargetStep ||
				hasBatterLiquidConflict(
					applicablePendingCookChoice.originalIngredient,
					applicablePendingCookChoice.substituteIngredient,
					step?.description,
				)
			)
				return
			const verify = applicablePendingCookChoice.verifySelection
			if (verify) {
				if (checkingPending.current) return
				checkingPending.current = true
				let approved = false
				try {
					approved = await verify()
				} catch { approved = false }
				finally { checkingPending.current = false }
				const latest = useCookingStore.getState()
				if (!approved || latest.pendingCookChoice !== applicablePendingCookChoice ||
					latest.session?.sessionId !== session?.sessionId ||
					latest.session?.currentStep !== pendingCookChoiceTargetStep ||
					!['in_progress', 'paused'].includes(latest.session?.status ?? '')) {
					toast.error(locale.startsWith('vi') ? 'Không thể xác minh lại. Hãy mở lại phần thay nguyên liệu.' : 'Cannot verify this choice. Reopen substitutions.')
					return
				}
			}
			const recorded = handleOwnCookChoice(
				applicablePendingCookChoice.originalIngredient,
				applicablePendingCookChoice.substituteIngredient,
				pendingCookChoiceTargetStep,
				adjustment,
				applicablePendingCookChoice.authoredVariation,
				applicablePendingCookChoice.context,
			)
			if (recorded) clearPendingCookChoice(recipe.id)
		},
		[
			applicablePendingCookChoice,
			locale,
			session?.sessionId,
			pendingCookChoiceSafety?.status,
			recipe,
			handleOwnCookChoice,
			currentStepNumber,
			step?.description,
			pendingCookChoiceTargetStep,
			clearPendingCookChoice,
		],
	)

	const handleUndoCookChoice = useCallback(
		(originalIngredient: string) => {
			if (!session?.sessionId || !recipe?.id) return
			const selected = activeStepCookChoiceNotes.find(
				note =>
					note.stepNumber === currentStepNumber &&
					note.originalIngredient === originalIngredient,
			)
			const undoContinuation =
				selected?.screenedFromStepNumber != null &&
				!!screenedFillingContinuation(
					selected.screenedFromStepNumber,
					currentStepNumber,
					recipe.steps ?? [],
					originalIngredient,
				)
			const targets = selected?.screenedPantry
				? currentCookChoiceNotes.filter(
						note =>
							note.screenedPantry &&
							note.originalIngredient === originalIngredient &&
							note.screenedFromStepNumber === selected.screenedFromStepNumber &&
							(!completedSteps.has(note.stepNumber) ||
								(undoContinuation &&
									note.stepNumber === selected.screenedFromStepNumber)),
					)
				: [{ stepNumber: currentStepNumber }]
			for (const target of targets) {
				const targetNote = currentCookChoiceNotes.find(
					note =>
						note.stepNumber === target.stepNumber &&
						note.originalIngredient === originalIngredient,
				)
				if (!targetNote) continue
				removeCookChoiceNote({
					sessionId: session.sessionId,
					recipeId: recipe.id,
					stepNumber: target.stepNumber,
					originalIngredient,
					substituteIngredient: targetNote.substituteIngredient,
				})
			}
			setSubstitutionFeedbacks(previous =>
				previous.map(feedback =>
					feedback.stepNumber === currentStepNumber &&
					feedback.originalIngredient === originalIngredient
						? { ...feedback, supersededByCookChoice: false }
						: feedback,
				),
			)
		},
		[
			session?.sessionId,
			recipe?.id,
			currentStepNumber,
			removeCookChoiceNote,
			currentCookChoiceNotes,
			activeStepCookChoiceNotes,
			completedSteps,
			recipe?.steps,
		],
	)

	const submitSessionSubstitutionOutcomes = useCallback(
		async (rating?: number) => {
			if (!session?.sessionId || substitutionFeedbacks.length === 0) return

			const receiptedFeedbacks = substitutionFeedbacks.filter(
				fb =>
					!fb.supersededByCookChoice &&
					fb.candidateReceipt &&
					fb.substituteIngredient,
			)
			if (receiptedFeedbacks.length === 0) return

			const results = await Promise.allSettled(
				receiptedFeedbacks.map(feedback => {
					const isAccepted = feedback.choice === 'accept'
					const clientFeedbackId = feedback.suggestionId
						? `outcome:${feedback.suggestionId}:${session.sessionId}`
						: `outcome:${session.sessionId}:${feedback.originalIngredient}:${Date.now()}`

					return submitSubstitutionFeedback(session.sessionId, {
						clientFeedbackId,
						originalIngredient: feedback.originalIngredient,
						substituteIngredient: feedback.substituteIngredient!,
						candidateReceipt: feedback.candidateReceipt!,
						accepted: isAccepted,
						technique: feedback.technique,
						cuisine: recipe?.cuisineType || undefined,
						userRating: rating,
					})
				}),
			)

			if (
				results.some(
					result => result.status === 'rejected' || !result.value.success,
				)
			) {
				toast.warning(t('substitutionFeedbackFailed'))
			}
		},
		[session, substitutionFeedbacks, recipe?.cuisineType, t],
	)

	const [isCompletingSession, setIsCompletingSession] = useState(false)
	const completingSessionRef = useRef(false)

	const handleComplete = useCallback(
		async (rating?: number, notes?: string) => {
			// Preview mode — no real completion, just close
			if (isPreviewMode) {
				toast.success(t('previewComplete'))
				stepPhotos.clearPhotos()
				exitPreview()
				closeCookingPanel()
				setShowCompletion(false)
				return
			}

			// Guard against double-completion
			if (completingSessionRef.current || session?.status === 'completed') {
				diag.warn('cooking', 'COMPLETE_DOUBLE_CLICK_BLOCKED', {
					isCompletingSession,
					sessionStatus: session?.status,
				})
				logDevWarn('[handleComplete] Already completing or completed, ignoring')
				return
			}

			diag.action('cooking', 'COMPLETE_SESSION_SUBMIT', {
				rating,
				hasNotes: !!notes,
				sessionId: session?.sessionId,
				completedSteps: session?.completedSteps?.length ?? 0,
				totalSteps,
			})

			completingSessionRef.current = true
			setIsCompletingSession(true)
			const ownerId = useAuthStore.getState().user?.userId
			const sessionId = session?.sessionId
			const capturedStepPhotos =
				stepPhotos.ownerId === ownerId ? stepPhotos.getFiles() : []
			const isCurrentOwner = () => {
				const auth = useAuthStore.getState()
				return (
					!!ownerId &&
					auth.isAuthenticated &&
					!auth.isLoggingOut &&
					auth.user?.userId === ownerId
				)
			}
			const isCurrentCook = () => {
				const current = useCookingStore.getState().session
				return (
					isCurrentOwner() && !!sessionId && current?.sessionId === sessionId
				)
			}
			const canPresentReceipt = () => {
				const current = useCookingStore.getState().session
				// Timer cleanup can erase the terminal session before this consumer
				// resumes. Only an exact successful receipt may outlive that cleanup.
				return isCurrentOwner() && (!current || current.sessionId === sessionId)
			}
			try {
				const completionResult = await completeCooking(rating, notes)

				if (!completionResult) {
					if (!isCurrentCook()) return
					// Get error from store and show toast
					const errorMsg = useCookingStore.getState().error
					diag.error('cooking', 'COMPLETE_SESSION_FAILED', {
						error: errorMsg,
						sessionId: session?.sessionId,
					})
					toast.error(errorMsg || t('failedComplete'))
					return
				}
				if (
					!ownerId ||
					!sessionId ||
					completionResult.sessionId !== sessionId ||
					!canPresentReceipt()
				)
					return

				await submitSessionSubstitutionOutcomes(rating)
				if (!canPresentReceipt()) return

				// Broadcast session completion to co-cooking room
				if (isInRoom) sendSessionCompleted(rating)

				diag.response(
					'cooking',
					'COMPLETE_SESSION_SUCCESS',
					{
						baseXpAwarded: completionResult.baseXpAwarded,
						pendingXp: completionResult.pendingXp,
						leveledUp: completionResult.leveledUp,
						oldLevel: completionResult.oldLevel,
						newLevel: completionResult.newLevel,
					},
					true,
				)

				// Check for level-up and celebrate FIRST (before rewards modal)
				if (
					completionResult.leveledUp &&
					completionResult.oldLevel &&
					completionResult.newLevel
				) {
					diag.action('cooking', 'LEVEL_UP_CELEBRATION', {
						oldLevel: completionResult.oldLevel,
						newLevel: completionResult.newLevel,
					})
					showLevelUp({
						oldLevel: completionResult.oldLevel,
						newLevel: completionResult.newLevel,
					})
					// Sequence delay: let level-up celebration animate before showing rewards
					await new Promise(resolve => setTimeout(resolve, 1000))
					if (!canPresentReceipt()) return
				}

				diag.modal('cooking', 'REWARDS_MODAL', true, 'session_completed')
				// Keep completion usable during a rolling deploy. Missing delivery facts
				// must degrade to the conservative "processing" state, never "earned".
				const recipeXpAwarded =
					completionResult.recipeXpAwarded ?? completionResult.baseXpAwarded
				const completedChallengeRewards =
					completionResult.completedChallengeRewards ?? []

				// First cook gets the richer journey modal. The account-scoped gate also
				// protects against stale stats without coupling shared-device accounts.
				const stats = useAuthStore.getState().user?.statistics
				// recipesCooked may be 0 for pre-migration users; fall back to
				// completionCount (same pattern as UserProfile.tsx)
				const recipesCooked =
					stats?.recipesCooked ?? stats?.completionCount ?? 0
				const isFirstCook = claimFirstCookCelebration(ownerId, recipesCooked)

				if (isFirstCook) {
					showFirstCook({
						ownerId,
						sessionId,
						recipeName: recipe?.title ?? t('recipeFallback'),
						recipeImageUrl: recipe?.coverImageUrl?.[0] ?? '',
						xpEarned: completionResult.baseXpAwarded,
						xpDeliveryStatus: completionResult.xpDeliveryStatus ?? 'QUEUED',
						pendingXp: completionResult.pendingXp,
						postDeadlineDays: getPostDeadlineDays(
							completionResult.completedAt,
							completionResult.postDeadline,
						),
						stepPhotos: capturedStepPhotos,
					})
				} else {
					showImmediateRewards({
						ownerId,
						sessionId,
						recipeName: recipe?.title ?? t('recipeFallback'),
						recipeImageUrl: recipe?.coverImageUrl?.[0],
						immediateXp: completionResult.baseXpAwarded,
						recipeXpAwarded,
						coOpBonusXp: completionResult.coOpBonusXp ?? 0,
						pendingXp: completionResult.pendingXp,
						completedChallengeRewards,
						xpDeliveryStatus: completionResult.xpDeliveryStatus ?? 'QUEUED',
						xpMultiplier: completionResult.xpMultiplier,
						xpMultiplierReason: completionResult.xpMultiplierReason,
						xpBreakdown: completionResult.xpBreakdown,
						postDeadlineHours: getPostDeadlineHours(
							completionResult.completedAt,
							completionResult.postDeadline,
						),
						stepPhotos: capturedStepPhotos,
					})
				}
				stepPhotos.clearPhotos()

				setShowCompletion(false)
				setCompletionPhotoCaptureEnabled(false)
				closeCookingPanel()
				// Clean up session/recipe from store now that UI is closed
				clearSession()
			} finally {
				if (!isCurrentCook()) {
					setShowCompletion(false)
					setCompletionPhotoCaptureEnabled(false)
				}
				completingSessionRef.current = false
				setIsCompletingSession(false)
			}
		},
		[
			completeCooking,
			closeCookingPanel,
			clearSession,
			showImmediateRewards,
			showLevelUp,
			showFirstCook,
			stepPhotos,
			recipe,
			session,
			isCompletingSession,
			isInRoom,
			sendSessionCompleted,
			isPreviewMode,
			exitPreview,
			totalSteps,
			submitSessionSubstitutionOutcomes,
			t,
		],
	)

	const handleAbandon = useCallback(async () => {
		stepPhotos.clearPhotos()
		if (isPreviewMode) {
			exitPreview()
			closeCookingPanel()
			setShowAbandonConfirm(false)
			return
		}
		diag.action('cooking', 'ABANDON_CONFIRMED', {
			sessionId: session?.sessionId,
			currentStep: currentStepNumber,
			completedSteps: session?.completedSteps?.length ?? 0,
		})
		setShowAbandonConfirm(false)
		await abandonCooking()
		closeCookingPanel()
	}, [
		abandonCooking,
		closeCookingPanel,
		session,
		currentStepNumber,
		isPreviewMode,
		exitPreview,
		stepPhotos,
	])

	if (!isOpen || !ownsView) return null
	// A successful completion may be handing its receipt to the share dialog
	// while the timer provider clears the old session or starts a restore.
	if (isCompletingSession && (!session || !recipe)) return null

	// Loading state - no session yet
	if (isLoading) {
		return (
			<Portal>
				<AnimatePresence mode='wait'>
					<motion.div
						key='cooking-player-loading'
						variants={OVERLAY_BACKDROP}
						initial='hidden'
						animate='visible'
						exit='exit'
						className='fixed inset-0 z-modal flex items-center justify-center bg-black/70 p-4 backdrop-blur-md'
					>
						<div className='flex flex-col items-center gap-4 text-white'>
							<motion.span
								animate={{ rotate: [0, 10, -10, 0] }}
								transition={{
									duration: 1.5,
									repeat: Infinity,
									ease: 'easeInOut',
								}}
								className='text-5xl'
							>
								👨‍🍳
							</motion.span>
							<p className='text-lg font-medium'>{t('startingSession')}</p>
						</div>
					</motion.div>
				</AnimatePresence>
			</Portal>
		)
	}

	if (error || !session || !recipe) {
		return (
			<Portal>
				<AnimatePresence mode='wait'>
					<motion.div
						key='cooking-player-error'
						variants={OVERLAY_BACKDROP}
						initial='hidden'
						animate='visible'
						exit='exit'
						className='fixed inset-0 z-modal flex items-center justify-center bg-black/70 p-4 backdrop-blur-md'
					>
						<motion.div
							variants={prefersReducedMotion ? undefined : modalVariants}
							initial='hidden'
							animate='visible'
							exit='exit'
							className='max-w-md rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/70 p-8 text-center shadow-modal ring-1 ring-white/10'
						>
							<AlertCircle className='mx-auto mb-4 size-12 text-error' />
							<h2 className='mb-2 text-xl font-bold text-text-primary'>
								{error || t('noActiveSession')}
							</h2>
							<p className='mb-6 text-text-secondary'>
								{t('startFromRecipePage')}
							</p>
							<motion.button
								type='button'
								onClick={closeCookingPanel}
								whileHover={BUTTON_HOVER}
								whileTap={BUTTON_TAP}
								className='rounded-full bg-brand px-8 py-3 font-bold text-white focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{t('close')}
							</motion.button>
						</motion.div>
					</motion.div>
				</AnimatePresence>
			</Portal>
		)
	}

	// Get timer state for current step
	const activeTimer = localTimers.get(currentStepNumber)
	const timerRunning = (activeTimer?.remaining ?? 0) > 0 && !activeTimer?.paused
	const timerRemaining = activeTimer?.remaining ?? step?.timerSeconds ?? 0
	const fullIngredients = recipe.fullIngredientList ?? []
	const hasFullIngredients = fullIngredients.length > 0
	const isPrepMode = interactionMode === 'PREP'

	return (
		<Portal>
			<AnimatePresence mode='wait'>
				{isOpen && (
					<motion.div
						key='cooking-player-overlay'
						data-expanded-cook=''
						variants={OVERLAY_BACKDROP}
						initial='hidden'
						animate='visible'
						exit='exit'
						className='fixed inset-0 z-modal flex items-center justify-center bg-black/70 p-0 backdrop-blur-md sm:p-6'
					>
						<div className='h-full w-full max-w-modal-2xl overflow-hidden sm:max-h-modal sm:rounded-2xl'>
							<motion.div
								variants={prefersReducedMotion ? undefined : modalVariants}
								initial='hidden'
								animate='visible'
								exit='exit'
								className='flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-bg-card via-bg-card to-bg-elevated/80 shadow-2xl sm:rounded-2xl sm:ring-1 sm:ring-white/10'
							>
								{/* Preview Mode Banner */}
								{isPreviewMode && (
									<div className='flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-warning/10 px-2 py-1 text-xs sm:gap-2 sm:px-4 sm:py-1.5 sm:text-sm dark:bg-warning/20'>
										<Sparkles className='size-3.5 text-warning' />
										<span className='font-medium text-warning'>
											{t('previewMode')}
										</span>
										<span className='text-warning/70'>
											{t('previewModeDesc')}
										</span>
									</div>
								)}

								<CookConnectionStatus
									pending={recovery.pending}
									undo={recovery.undoPending}
									retry={recovery.retryPending}
								/>

								{/* MESSY HANDS mode banner — voice is primary, big dismiss CTA */}
								<AnimatePresence>
									{interactionMode === 'MESSY_HANDS' && (
										<motion.div
											initial={{ height: 0, opacity: 0 }}
											animate={{ height: 'auto', opacity: 1 }}
											exit={{ height: 0, opacity: 0 }}
											className='flex items-center justify-between overflow-hidden bg-warning/15 px-4 py-2 border-b border-warning/20'
										>
											<div className='flex items-center gap-2 text-sm font-medium text-warning'>
												<span>🙌</span>
												<span>{t('messyHandsActive')}</span>
											</div>
											<motion.button
												type='button'
												onClick={() => setInteractionMode('ACTIVE')}
												whileHover={BUTTON_HOVER}
												whileTap={BUTTON_TAP}
												className='flex items-center gap-1.5 rounded-full bg-warning/20 px-3 py-1 text-xs font-semibold text-warning hover:bg-warning/30 focus-visible:ring-2 focus-visible:ring-brand/50'
											>
												<Hand className='size-3.5' /> {t('cleanHands')}
											</motion.button>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Header */}
								<div
									data-testid='cooking-player-header'
									className={cn(
										'relative overflow-hidden bg-brand text-white',
										isPrepMode
											? 'px-3 py-3 sm:p-6'
											: 'grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-3 py-2 sm:block sm:min-h-0 sm:p-6',
									)}
								>
									{/* Active Timers from other steps */}
									<ActiveTimersBadge
										localTimers={localTimers}
										currentStepNumber={currentStepNumber}
										onJumpToStep={handleStepClick}
										compact={!isPrepMode}
									/>

									{/* AI Assist Button + Mode Indicator */}
									<div
										className={cn(
											'z-20 flex items-center gap-1 sm:gap-2',
											isPrepMode
												? 'absolute left-3 top-3 sm:left-4 sm:top-4'
												: 'relative col-start-1 row-start-1 sm:absolute sm:left-4 sm:top-4',
										)}
									>
										<motion.button
											type='button'
											onClick={() => setShowAiAssist(true)}
											whileHover={BUTTON_HOVER}
											whileTap={BUTTON_TAP}
											className='grid size-11 place-items-center rounded-full bg-white/25 p-0 text-sm font-semibold backdrop-blur-sm transition-colors hover:bg-white/40 focus-visible:ring-2 focus-visible:ring-brand/50 sm:flex shrink-0 whitespace-nowrap sm:h-10 sm:w-auto sm:gap-2 sm:px-4 sm:py-2'
											aria-label={t('aiAssist')}
											title={t('aiAssist')}
										>
											<Sparkles className='size-4 shrink-0' />
											<span className='hidden sm:inline'>{t('aiAssist')}</span>
										</motion.button>
										<ModeIndicatorBadge
											mode={interactionMode}
											className='hidden min-[440px]:flex'
										/>
									</div>

									{/* Header buttons group */}
									<div
										className={cn(
											'z-20 flex items-center gap-1 sm:gap-2',
											isPrepMode
												? 'absolute right-3 top-3 sm:right-4 sm:top-4'
												: 'relative col-start-3 row-start-1 sm:absolute sm:right-4 sm:top-4',
										)}
									>
										{/* Kitchen-Distance Mode Toggle (Wave 2: Kitchen Protocol) */}
										<motion.button
											type='button'
											onClick={() => setKitchenMode(k => !k)}
											whileHover={ICON_BUTTON_HOVER}
											whileTap={ICON_BUTTON_TAP}
											className={cn(
												'grid size-11 place-items-center rounded-full backdrop-blur-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 sm:size-10',
												kitchenMode
													? 'bg-white/40 text-white'
													: 'bg-white/20 text-white/70 hover:bg-white/30',
											)}
											title={
												kitchenMode
													? t('titleKitchenDisplayOn')
													: t('titleKitchenDisplayOff')
											}
											aria-label={
												kitchenMode
													? t('titleKitchenDisplayOn')
													: t('titleKitchenDisplayOff')
											}
										>
											{kitchenMode ? (
												<ZoomOut className='size-5' />
											) : (
												<ZoomIn className='size-5' />
											)}
										</motion.button>

										{/* Adaptive Instructions Toggle (Wave 2: Kitchen Protocol) */}
										{/* Cycles: Detailed → Standard → Condensed based on user skill */}
										<motion.button
											type='button'
											onClick={cycleInstructionDetail}
											whileHover={ICON_BUTTON_HOVER}
											whileTap={ICON_BUTTON_TAP}
											className={cn(
												'grid size-11 place-items-center rounded-full backdrop-blur-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 sm:size-10',
												instructionDetail === 'detailed'
													? 'bg-success/40 text-white'
													: instructionDetail === 'condensed'
														? 'bg-warning/40 text-white'
														: 'bg-white/20 text-white/70 hover:bg-white/30',
											)}
											title={t(`titleViewMode_${instructionDetail}`)}
											aria-label={t(`titleViewMode_${instructionDetail}`)}
										>
											<BookOpen className='size-5' />
										</motion.button>

										{/* Exit Session Button */}
										<motion.button
											type='button'
											onClick={() => setShowAbandonConfirm(true)}
											whileHover={ICON_BUTTON_HOVER}
											whileTap={ICON_BUTTON_TAP}
											className='grid size-11 place-items-center rounded-full bg-error/20 backdrop-blur-sm transition-colors hover:bg-error/40 focus-visible:ring-2 focus-visible:ring-brand/50 sm:size-10'
											title={t('exitAbandonSession')}
											aria-label={t('exitAbandonSession')}
										>
											<LogOut className='size-5' />
										</motion.button>

										{/* Minimize Button */}
										<motion.button
											type='button'
											onClick={closeCookingPanel}
											whileHover={ICON_BUTTON_HOVER}
											whileTap={ICON_BUTTON_TAP}
											className='grid size-11 place-items-center rounded-full bg-white/20 backdrop-blur-sm transition-colors hover:bg-white/30 focus-visible:ring-2 focus-visible:ring-brand/50 sm:size-10'
											title={t('minimizeToMiniBar')}
											aria-label={t('minimizeToMiniBar')}
										>
											<X className='size-5' />
										</motion.button>
									</div>

									{/* XP Badge (hidden in preview — no real XP) */}
									{isPrepMode && !isPreviewMode && (
										<XpPreview
											xp={recipe.xpReward ?? 0}
											className='absolute bottom-4 right-4 hidden md:flex'
										/>
									)}

									{/* Recipe Info */}
									<div
										className={cn(
											'relative z-10 px-2 text-center sm:px-0',
											isPrepMode
												? 'pt-12 sm:pt-8'
												: 'col-span-3 row-start-2 min-w-0 px-3 sm:col-auto sm:row-auto sm:px-0 sm:pt-8',
										)}
									>
										<div className='flex items-center justify-center gap-2'>
											<motion.h2
												initial={{ opacity: 0, y: -10 }}
												animate={{ opacity: 1, y: 0 }}
												className={cn(
													'line-clamp-2 min-w-0 break-words text-sm font-bold leading-tight sm:whitespace-normal sm:text-2xl md:text-3xl',
													isPrepMode && 'text-lg sm:text-2xl',
												)}
											>
												{localizedRecipeTitle(
													recipe.title,
													locale,
													recipe.description,
												)}
											</motion.h2>
											<LocaleSwitcher className='inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-bold text-white hover:bg-white/30 focus-visible:ring-2 focus-visible:ring-white' />
										</div>
										<div className='mt-1 hidden flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs opacity-90 sm:mt-3 sm:flex sm:gap-x-4 sm:gap-y-2 sm:text-sm md:gap-x-6'>
											<span className='hidden items-center gap-1.5 min-[420px]:flex'>
												<User className='size-4' />{' '}
												{recipe.author?.displayName ?? t('authorFallback')}
											</span>
											{getTotalTime(recipe) > 0 && (
												<>
													<span className='flex items-center gap-1.5'>
														<Clock className='size-4' />{' '}
														{getTotalTime(recipe)} {t('unitMin')}
													</span>
												</>
											)}
											<span className='flex items-center gap-1.5'>
												<BarChart2 className='size-4' />{' '}
												{localizedRecipeDifficulty(recipe.difficulty, locale)}
											</span>
										</div>

										{isPrepMode && !isPreviewMode && (
											<XpPreview
												xp={recipe.xpReward ?? 0}
												className='mx-auto mt-3 inline-flex md:hidden'
											/>
										)}
									</div>

									{/* Co-cooking participants remain visible in active phone cooking. */}
									{isInRoom && roomCode && (
										<div
											className={cn(
												'flex flex-col items-center gap-2',
												isPrepMode
													? 'mt-3'
													: 'col-span-3 row-start-4 sm:relative sm:col-span-1 sm:row-start-auto',
											)}
										>
											<RoomParticipantsBar
												participants={participants}
												roomCode={roomCode}
												currentUserId={useAuthStore.getState().user?.userId}
												totalSteps={totalSteps}
											/>
											{participants.length > 1 && (
												<RoomReactionControl
													isConnected={isRoomConnected}
													kitchenMode={kitchenMode}
													onSelect={sendReaction}
												/>
											)}
										</div>
									)}
								</div>

								{/* Progress Section */}
								{interactionMode !== 'PREP' && (
									<div className='border-b border-border-subtle/60 bg-gradient-to-r from-bg-elevated via-bg-card to-bg-elevated px-3 py-2 sm:px-6 sm:py-4'>
										<div className='mb-1 grid min-w-0 grid-cols-[1fr_auto] items-center gap-2 sm:mb-3 sm:flex sm:flex-row sm:justify-between sm:gap-3'>
											<span
												className={cn(
													'shrink-0 whitespace-nowrap font-medium tabular-nums text-xs text-text-secondary sm:text-sm',
													kitchenMode ? 'sm:text-base' : '',
												)}
											>
												{t('stepOf', {
													current: currentStepNumber,
													total: totalSteps,
												})}
											</span>
											<StepDots
												totalSteps={totalSteps}
												currentStep={currentStepNumber}
												completedSteps={completedSteps}
												onStepClick={handleStepClick}
												className='col-span-2 row-start-2 w-full justify-start sm:col-span-1 sm:row-start-auto sm:w-auto sm:justify-end'
											/>
											<div className='flex flex-nowrap items-center gap-1'>
												{hasFullIngredients && (
													<button
														type='button'
														onClick={() => setShowIngredientList(true)}
														aria-label={t('allIngredients')}
														className={cn(
															'inline-flex size-11 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-brand/20 bg-brand/10 px-2 text-xs font-semibold text-brand transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-brand/50 min-[420px]:size-auto min-[420px]:min-h-11 min-[420px]:justify-start sm:gap-2 sm:px-4 sm:text-base',
															kitchenMode ? 'sm:min-h-14' : '',
														)}
													>
														<ListChecks className='size-4' />
														<span className='hidden min-[420px]:inline'>
															{t('allIngredients')}
														</span>
													</button>
												)}
												<Link
													href={PATHS.SCAN}
													className={cn(
														'inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-brand/20 bg-brand/10 font-semibold text-brand transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-brand/50 sm:size-auto sm:min-h-11 sm:gap-2 sm:px-3 sm:text-sm',
														kitchenMode ? 'sm:min-h-14' : '',
													)}
													aria-label={t('scanIngredients')}
												>
													<ScanLine className='size-4' />
													<span className='hidden min-[420px]:inline'>
														{t('scanIngredients')}
													</span>
												</Link>
											</div>
										</div>

										{/* Animated Progress Bar */}
										<div className='h-1.5 w-full overflow-hidden rounded-full bg-border/60 shadow-inner sm:h-2.5'>
											<motion.div
												className='h-full rounded-full bg-gradient-to-r from-brand via-brand/90 to-brand/70 shadow-glow'
												initial={{ scaleX: 0, originX: 0 }}
												animate={{ scaleX: progress / 100 }}
												transition={{
													type: 'spring',
													stiffness: 100,
													damping: 20,
												}}
												style={{ transformOrigin: 'left' }}
											/>
										</div>
									</div>
								)}

								{/* Step Content - Animated */}
								{/* MONITORING mode: dim content to emphasize timer, but keep interactive */}
								<div className='relative flex min-h-0 flex-1 flex-col overflow-hidden'>
									{interactionMode !== 'PREP' &&
										step?.timerSeconds &&
										step.timerSeconds > 0 && (
											<div
												data-testid='active-timer-row'
												className='flex shrink-0 flex-wrap items-center gap-2 border-b border-border-subtle/60 bg-bg-card px-3 py-1.5 sm:px-6 sm:py-2'
											>
												<StepTimer
													seconds={timerRemaining}
													isRunning={timerRunning}
													isPaused={!!activeTimer?.paused && timerRemaining > 0}
													onToggle={handleTimerToggle}
													compact
												/>
												<TimerPauseControls stepNumber={currentStepNumber} />
											</div>
										)}
									{/* PREP mode overlay: show "Ready to cook?" over step 1 */}
									<AnimatePresence>
										{interactionMode === 'PREP' && (
											<motion.div
												initial={{ opacity: 0 }}
												animate={{ opacity: 1 }}
												exit={{ opacity: 0 }}
												transition={{ duration: DURATION_S.smooth }}
												className='absolute inset-0 z-10 flex min-h-0 flex-col items-center gap-2 overflow-y-auto bg-bg-card p-3 sm:gap-6 sm:p-6'
											>
												<span className='shrink-0 text-3xl sm:text-5xl'>
													📋
												</span>
												<div className='shrink-0 text-center'>
													<h3 className='text-lg font-bold text-text-primary sm:text-xl'>
														{t('readyToCook')}
													</h3>
													<p className='mt-1 text-xs text-text-secondary sm:text-sm'>
														{t('reviewIngredients')}
													</p>
												</div>
												{/* Ingredient preview */}
												{recipe.fullIngredientList &&
													recipe.fullIngredientList.length > 0 && (
														<div className='min-h-24 max-h-[40vh] w-full max-w-sm shrink-0 overflow-y-auto rounded-xl border border-border-subtle bg-bg-elevated p-2 sm:rounded-2xl sm:p-4'>
															<p className='mb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted sm:mb-2 sm:text-xs'>
																{t('youllNeed')}
															</p>
															<ul className='space-y-0.5 text-xs sm:space-y-1 sm:text-sm'>
																{recipe.fullIngredientList.map((ing, i) => (
																	<li
																		key={`${ing.name}-${i}`}
																		className='flex items-center gap-2 text-text-primary'
																	>
																		<span className='size-1.5 rounded-full bg-brand flex-shrink-0' />
																		<span>
																			{[ing.quantity, ing.unit, ing.name]
																				.map(value => value?.trim())
																				.filter(Boolean)
																				.join(' ')}
																		</span>
																	</li>
																))}
															</ul>
														</div>
													)}
												<motion.button
													type='button'
													onClick={() => setInteractionMode('ACTIVE')}
													whileHover={BUTTON_HOVER}
													whileTap={BUTTON_TAP}
													className='min-h-11 shrink-0 rounded-full bg-brand px-8 py-2 text-sm font-bold text-white shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow focus-visible:ring-2 focus-visible:ring-brand/50 sm:px-10 sm:py-3 sm:text-base'
												>
													{t('letsCook')}
												</motion.button>
											</motion.div>
										)}
									</AnimatePresence>

									{/* MONITORING mode keeps the timer in normal flow above the step. */}
									<AnimatePresence>
										{((interactionMode === 'MONITORING' && hasRunningTimers) ||
											(!hasRunningTimers && hasFinishedTimers)) && (
											<motion.div
												initial={{ opacity: 0, y: -10 }}
												animate={{ opacity: 1, y: 0 }}
												exit={{ opacity: 0, y: -10 }}
												transition={TRANSITION_SPRING}
												className='relative mx-3 mb-2 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-streak/30 bg-streak/10 px-3 py-2 sm:mx-4 sm:mt-4 sm:px-5 sm:py-3'
												data-testid='timer-monitoring-banner'
											>
												<div className='flex items-center gap-2 text-streak'>
													<Clock className='size-5' />
													<span className='font-semibold'>
														{hasRunningTimers
															? t('monitoringTimer')
															: t('timerComplete')}
													</span>
												</div>
												{hasRunningTimers && (
													<motion.button
														type='button'
														onClick={() => setInteractionMode('ACTIVE')}
														whileHover={BUTTON_SUBTLE_HOVER}
														whileTap={BUTTON_SUBTLE_TAP}
														className='min-h-11 shrink-0 rounded-full bg-streak/20 px-3 py-1 text-sm font-semibold text-streak hover:bg-streak/30 focus-visible:ring-2 focus-visible:ring-brand/50'
													>
														{t('backToSteps')}
													</motion.button>
												)}
											</motion.div>
										)}
									</AnimatePresence>

									<AnimatePresence
										initial={false}
										custom={direction}
										mode='wait'
									>
										{interactionMode !== 'PREP' && step && (
											<motion.div
												key={currentStepNumber}
												custom={direction}
												variants={
													prefersReducedMotion ? undefined : stepVariants
												}
												initial='enter'
												animate='center'
												exit='exit'
												className={cn(
													'relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-6',
													interactionMode === 'MONITORING' && 'sm:opacity-70',
												)}
											>
												{isPreviewMode && recipe && step.variations?.length ? (
													<CreatorPreviewStepVariations
														recipeId={recipe.id}
														stepNumber={currentStepNumber}
														variations={step.variations}
														authorName={
															recipe.author?.displayName || t('previewMode')
														}
													/>
												) : null}
												{applicablePendingCookChoice &&
													pendingCookChoiceSafety && (
														<PendingCookChoicePrompt
															choice={applicablePendingCookChoice}
															stepNumber={pendingCookChoiceTargetStep}
															stepTitle={(() => {
																const title = recipe?.steps?.find(
																	candidate =>
																		candidate.stepNumber ===
																		pendingCookChoiceTargetStep,
																)?.title
																return title
																	? localizedStepText(
																			title,
																			locale,
																			recipe?.title,
																			recipe?.description,
																		)
																	: undefined
															})()}
															currentStepNumber={currentStepNumber}
															onApply={handleApplyPendingCookChoice}
															stepDescription={step.description}
															safety={pendingCookChoiceSafety}
															onCancel={() =>
																clearPendingCookChoice(recipe?.id)
															}
														/>
													)}
												{displayedActiveRecoveryInstruction && (
													<details className='mx-auto mt-3 max-w-2xl text-sm text-text-secondary'>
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
												<StepV2Renderer
													recipeTitle={recipe?.title}
													recipeDescription={recipe?.description}
													step={
														displayedActiveRecoveryInstruction
															? {
																	...step,
																	stepNumber: step.stepNumber,
																	title: t('recoveryAdjustedStep'),
																	// Recovery guidance is the active instruction. Keep the
																	// original recipe details available below, but do not
																	// stack stale goals, tips, or cues above the action.
																	goal: undefined,
																	microSteps: undefined,
																	visualCues: undefined,
																	commonMistake: undefined,
																	chefTip: undefined,
																	tips: undefined,
																	description:
																		displayedActiveRecoveryInstruction,
																}
															: step
													}
													mode={
														displayedActiveRecoveryInstruction
															? 'quick'
															: effectiveRenderMode
													}
													totalSteps={totalSteps}
													cookChoiceActions={activeStepCookChoiceActions}
													swapMeasure={activeSwapMeasure}
													onUndoCookChoice={handleUndoCookChoice}
													timerComponent={undefined}
													ingredientChecklistComponent={
														step.ingredients && step.ingredients.length > 0 ? (
															<div className='mx-auto w-full max-w-md rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-4 shadow-card'>
																<h4 className='mb-3 flex items-center gap-2 font-semibold text-text-primary'>
																	<span className='text-lg'>🧾</span>{' '}
																	{t('ingredientsForStep')}
																</h4>
																<div className='flex flex-col gap-2'>
																	{step.ingredients.map((ing, idx) => {
																		const id = `${currentStepNumber}-${idx}`
																		const matches = fullIngredients.filter(
																			item =>
																				item.name.trim().toLowerCase() ===
																				ing.name.trim().toLowerCase(),
																		)
																		return (
																			<div
																				key={id}
																				className='group flex items-center gap-1'
																			>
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
																				{session?.sessionId &&
																				!isPreviewMode ? (
																					<CookingSubstitutionButton
																						recipeId={recipe.id}
																						ingredientName={ing.name}
																						ingredientIdentity={ing.identity}
																						recipeAmount={(() => {
																							if (matches.length !== 1)
																								return undefined
																							return (
																								[
																									matches[0].quantity,
																									matches[0].unit,
																								]
																									.map(value => value?.trim())
																									.filter(Boolean)
																									.join(' ') || undefined
																							)
																						})()}
																						recipeQuantity={
																							matches.length === 1
																								? matches[0].quantity
																								: undefined
																						}
																						recipeUnit={
																							matches.length === 1
																								? matches[0].unit
																								: undefined
																						}
																						recipeTitle={recipe.title}
																						recipeIngredients={(
																							recipe.fullIngredientList ?? []
																						).map(
																							ingredient => ingredient.name,
																						)}
																						confirmCookInputs
																						stepNumber={currentStepNumber}
																						stepContext={step.description}
																						stepTitle={step.title}
																						stepQuantity={
																							stepIngredientMeasure(
																								ing,
																								recipe.steps ?? [],
																								currentStepNumber,
																							)?.quantity
																						}
																						stepUnit={
																							stepIngredientMeasure(
																								ing,
																								recipe.steps ?? [],
																								currentStepNumber,
																							)?.unit
																						}
																						activeStepNumber={currentStepNumber}
																						activeStepContext={step.description}
																						sessionId={session.sessionId}
																						onChoice={(
																							choice,
																							substituteIngredient,
																							candidateReceipt,
																							suggestionId,
																							modelNote,
																							screenedPantry,
																						) =>
																							handleSubstitutionChoice(
																								{
																									originalIngredient: ing.name,
																									choice,
																									substituteIngredient,
																									candidateReceipt,
																									suggestionId,
																									modelNote,
																								},
																								currentStepNumber,
																								screenedPantry,
																							)
																						}
																						onUserChoice={(
																							substituteIngredient,
																							savedUseContext,
																							verifySelection,
																						) =>
																							handleQueueIngredientDialogChoice(
																								ing.name,
																								substituteIngredient,
																								currentStepNumber,
																								savedUseContext,
																							verifySelection,
																							)
																						}
																					/>
																				) : (
																					<SubstitutionButton
																						ingredientName={ing.name}
																						recipeTitle={recipe.title}
																						recipeIngredients={(
																							recipe.fullIngredientList ?? []
																						).map(
																							ingredient => ingredient.name,
																						)}
																						stepContext={step.description}
																						sessionId={session?.sessionId}
																						className='size-10 flex-shrink-0 opacity-100'
																					/>
																				)}
																			</div>
																		)
																	})}
																</div>
															</div>
														) : undefined
													}
												/>
											</motion.div>
										)}
									</AnimatePresence>
								</div>

								{/* Accessibility: aria-live region for step/timer announcements (Wave 2) */}
								<div
									role='status'
									aria-live='assertive'
									aria-atomic='true'
									className='sr-only'
								>
									{liveAnnouncement}
								</div>

								{/* Step Photo Capture — hidden input + floating prompt (Wave 2: Kitchen Protocol) */}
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
									{showPhotoPrompt &&
										canOfferStepPhotoPrompt(interactionMode) &&
										!showCompletion &&
										stepPhotos.totalCount < stepPhotos.maxPhotos && (
											<motion.button
												type='button'
												initial={{ opacity: 0, y: 20, scale: 0.9 }}
												animate={{ opacity: 1, y: 0, scale: 1 }}
												exit={{ opacity: 0, y: 10, scale: 0.95 }}
												transition={TRANSITION_SPRING}
												onClick={() => {
													stepPhotos.captureForStep(photoStepNumber)
													setShowPhotoPrompt(false)
												}}
												className={cn(
													'mx-auto mb-3 flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-4 py-2 text-brand transition-colors hover:bg-brand/20 focus-visible:ring-2 focus-visible:ring-brand/50',
													kitchenMode ? 'px-6 py-3 text-base' : 'text-sm',
												)}
											>
												<Camera className={kitchenMode ? 'size-5' : 'size-4'} />
												<span>{t('snapProgress')}</span>
												{stepPhotos.totalCount > 0 && (
													<span className='rounded-full bg-brand px-2 py-0.5 text-xs font-bold tabular-nums text-white'>
														{stepPhotos.totalCount}/{stepPhotos.maxPhotos}
													</span>
												)}
											</motion.button>
										)}
								</AnimatePresence>

								{/* Voice Mode Overlays */}
								<VoiceCommandToast event={voice.lastEvent} />
								<VoiceHelpOverlay
									show={voice.showHelp}
									onClose={() => voice.setShowHelp(false)}
								/>
								<KitchenAudioChoiceDialog
									active={
										isOpen &&
										!!session &&
										session.status === 'in_progress' &&
										!isPreviewMode
									}
								/>

								{/* Navigation */}
								{interactionMode !== 'PREP' && (
									<div className='shrink-0 border-t border-border-subtle/60 bg-bg-card'>
										<div className='flex shrink-0 items-center justify-between gap-1 p-2 sm:gap-3 sm:p-4'>
											<motion.button
												type='button'
												onClick={handlePrevStep}
												disabled={currentStepNumber === 1 || isNavigating}
												whileHover={
													currentStepNumber > 1 && !isNavigating
														? BUTTON_HOVER
														: undefined
												}
												whileTap={
													currentStepNumber > 1 && !isNavigating
														? BUTTON_TAP
														: undefined
												}
												className={cn(
													'flex shrink-0 items-center justify-center gap-1 rounded-full font-bold transition-all focus-visible:ring-2 focus-visible:ring-brand/50 sm:gap-2',
													kitchenMode || interactionMode === 'MESSY_HANDS'
														? 'min-h-12 px-2 py-2 text-sm sm:min-h-16 sm:px-8 sm:py-4 sm:text-lg'
														: 'min-h-11 px-2 py-2 text-sm sm:px-6 sm:py-3',
													currentStepNumber === 1 || isNavigating
														? 'cursor-not-allowed bg-border/50 text-text-muted'
														: 'bg-border text-text-primary hover:bg-border-medium',
												)}
												aria-keyshortcuts='ArrowLeft'
												title={t('previousStepShortcut')}
											>
												<ChevronLeft className='size-5' /> {t('back')}
											</motion.button>

											<div className='flex min-w-0 items-center justify-center gap-0.5 sm:gap-2'>
												<VoiceModeButton
													voice={voice}
													className={
														kitchenMode ? 'size-11 sm:size-14' : 'size-11'
													}
												/>
												<KitchenAudioControl
													className={
														kitchenMode ? 'size-11 sm:size-14' : 'size-11'
													}
												/>

												{/* Messy Hands toggle (Kitchen Protocol: Task 8) */}
												<motion.button
													type='button'
													onClick={() =>
														setInteractionMode(
															interactionMode === 'MESSY_HANDS'
																? 'ACTIVE'
																: 'MESSY_HANDS',
														)
													}
													whileHover={ICON_BUTTON_HOVER}
													whileTap={ICON_BUTTON_TAP}
													title={
														interactionMode === 'MESSY_HANDS'
															? t('titleCleanHands')
															: t('titleMessyHands')
													}
													aria-label={
														interactionMode === 'MESSY_HANDS'
															? t('titleCleanHands')
															: t('titleMessyHands')
													}
													className={cn(
														'grid place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
														kitchenMode ? 'size-11 sm:size-14' : 'size-10',
														interactionMode === 'MESSY_HANDS'
															? 'bg-warning/30 text-warning ring-2 ring-warning/50'
															: 'bg-bg-elevated text-text-secondary hover:bg-bg-hover hover:text-text-primary',
													)}
												>
													<Hand className={kitchenMode ? 'size-7' : 'size-5'} />
												</motion.button>
											</div>

											<motion.button
												type='button'
												onClick={handleNextStep}
												disabled={isNavigating}
												whileHover={isNavigating ? undefined : BUTTON_HOVER}
												whileTap={isNavigating ? undefined : BUTTON_TAP}
												className={cn(
													'flex shrink-0 items-center justify-center gap-1 rounded-full bg-brand font-bold text-white shadow-warm transition-opacity focus-visible:ring-2 focus-visible:ring-brand/50 sm:gap-2',
													kitchenMode || interactionMode === 'MESSY_HANDS'
														? 'min-h-12 px-2 py-2 text-sm sm:min-h-16 sm:px-10 sm:py-4 sm:text-lg'
														: 'min-h-11 px-2 py-2 text-sm sm:px-8 sm:py-3',
													isNavigating && 'cursor-wait opacity-80',
												)}
												title={
													currentStepNumber === totalSteps
														? t('titleCompleteRecipe')
														: t('titleNextStep')
												}
											>
												{isNavigating ? (
													<>
														<Loader2 className='size-5 animate-spin' />
														{t('processing')}
													</>
												) : currentStepNumber === totalSteps ? (
													<>
														<Trophy className='size-5' /> {t('complete')}
													</>
												) : (
													<>
														{t('nextStep')}
														<ChevronRight className='size-5' />
													</>
												)}
											</motion.button>
										</div>
										{recovery.rejected &&
											!recovery.pending &&
											!recovery.hasRecovery && (
												<p role='alert' className='px-4 py-2'>
													{t('recoveryRejected')}
												</p>
											)}
										{recovery.request &&
											!recovery.undoPending &&
											session?.status === 'in_progress' &&
											(recovery.canRequest ||
												recovery.hasRecovery ||
												recovery.profileBlocked) && (
												<div className='px-2 pb-3 sm:px-4'>
													<CookStepRecoveryPanel
														key={`${recovery.scope}:${currentStepNumber}`}
														request={recovery.request}
														snapshotRequest={recovery.snapshotRequest}
														protectedIndices={recoveryContext.protectedIndices}
														isCurrent={recovery.isCurrent}
														verifyProfile={recovery.verifyProfile}
														onApply={recovery.onApply}
														onRevert={recovery.onRevert}
														hasRecovery={recovery.hasRecovery}
														canRequest={recovery.canRequest}
														profileBlocked={recovery.profileBlocked}
														locale={locale}
													/>
												</div>
											)}
									</div>
								)}
							</motion.div>
						</div>
					</motion.div>
				)}
			</AnimatePresence>

			{/* Completion Modal - Separate Portal (outside main modal container to be truly full-screen) */}
			<AnimatePresence>
				{showCompletion && (
					<Portal>
						<motion.div
							ref={completionTrapRef}
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
							className='fixed inset-0 z-modal flex items-center justify-center bg-black/80 backdrop-blur-md'
							role='dialog'
							aria-modal='true'
							aria-labelledby='completion-title'
						>
							<motion.div
								variants={CELEBRATION_MODAL}
								initial='hidden'
								animate='visible'
								exit='exit'
								className='mx-4 max-h-[85vh] max-w-lg overflow-y-auto rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/70 p-8 shadow-modal ring-1 ring-white/10'
							>
								<div className='space-y-4'>
									{substitutionFeedbacks.some(
										feedback => !feedback.supersededByCookChoice,
									) && (
										<SubstitutionOutcomeCard
											value={substitutionTasteFeedback}
											onChange={setSubstitutionTasteFeedback}
										/>
									)}
									<SessionRatingForm
										xpEarned={session?.baseXpAwarded ?? recipe.xpReward ?? 0}
										recipeTitle={recipe.title}
										onSubmit={handleComplete}
										onSkip={() => handleComplete()}
										isSubmitting={isCompletingSession}
										canSubmit={
											substitutionFeedbacks.every(
												feedback => feedback.supersededByCookChoice,
											) || !!substitutionTasteFeedback
										}
										submitDisabledMessage={t('substitutionOutcomeRequired')}
										onCaptureFinalStepPhoto={
											completionPhotoCaptureEnabled
												? () => stepPhotos.captureForStep(totalSteps)
												: undefined
										}
										finalStepNumber={totalSteps}
										finalStepPhotoCount={stepPhotos.totalCount}
										maxStepPhotos={stepPhotos.maxPhotos}
									/>
								</div>
							</motion.div>
						</motion.div>
					</Portal>
				)}
			</AnimatePresence>

			{/* AI Assist Panel */}
			<AiAssistPanel
				isOpen={showAiAssist}
				onClose={() => setShowAiAssist(false)}
				recipeTitle={recipe?.title ?? t('recipeFallback')}
				currentStep={step?.description ?? ''}
				stepNumber={currentStepNumber}
			/>
			<FullIngredientListDialog
				key={recipe.id}
				recipeId={recipe.id}
				open={showIngredientList}
				onOpenChange={setShowIngredientList}
				ingredients={fullIngredients}
				recipeTitle={recipe.title}
				recipeDescription={recipe.description}
				sessionId={session?.sessionId}
				stepNumber={currentStepNumber}
				steps={recipe.steps ?? []}
				cookChoiceNotes={currentCookChoiceNotes}
				onSubstitutionChoice={(
					originalIngredient,
					choice,
					substituteIngredient,
					candidateReceipt,
					suggestionId,
					modelNote,
					stepNumber,
					screenedPantry,
				) =>
					handleSubstitutionChoice(
						{
							originalIngredient,
							choice,
							substituteIngredient,
							candidateReceipt,
							suggestionId,
							modelNote,
						},
						stepNumber ?? currentStepNumber,
						screenedPantry,
					)
				}
				onUserChoice={handleQueueIngredientDialogChoice}
			/>

			{/* Abandon Confirmation Modal - Separate Portal (outside main modal container) */}
			<AnimatePresence>
				{showAbandonConfirm && (
					<Portal>
						<motion.div
							ref={abandonTrapRef}
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
							className='fixed inset-0 z-modal flex items-center justify-center bg-black/80 backdrop-blur-md'
							role='alertdialog'
							aria-modal='true'
							aria-labelledby='abandon-title'
							aria-describedby='abandon-description'
						>
							<motion.div
								initial={{ scale: 0.9, opacity: 0 }}
								animate={{ scale: 1, opacity: 1 }}
								exit={{ scale: 0.9, opacity: 0 }}
								className='mx-4 max-w-sm rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/70 p-8 text-center shadow-modal ring-1 ring-white/10'
							>
								<div className='mx-auto mb-4 grid size-16 place-items-center rounded-full bg-error/10 dark:bg-error/20'>
									<LogOut className='size-8 text-error' />
								</div>
								<h3
									id='abandon-title'
									className='mb-2 text-xl font-bold text-text-primary'
								>
									{t('abandonTitle')}
								</h3>
								<p
									id='abandon-description'
									className='mb-6 text-text-secondary'
								>
									{t(isPreviewMode ? 'previewAbandonDesc' : 'abandonDesc')}
								</p>
								<div className='flex gap-3'>
									<motion.button
										type='button'
										whileHover={BUTTON_HOVER}
										whileTap={BUTTON_TAP}
										onClick={() => setShowAbandonConfirm(false)}
										className='flex-1 rounded-full border border-border-subtle bg-bg-elevated px-6 py-3 font-semibold text-text-primary transition-colors hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
									>
										{t('keepCooking')}
									</motion.button>
									<motion.button
										type='button'
										whileHover={BUTTON_HOVER}
										whileTap={BUTTON_TAP}
										onClick={handleAbandon}
										className='flex-1 rounded-full bg-error px-6 py-3 font-semibold text-white transition-colors hover:bg-error/90 focus-visible:ring-2 focus-visible:ring-brand/50'
									>
										{t('abandon')}
									</motion.button>
								</div>
							</motion.div>
						</motion.div>
					</Portal>
				)}
			</AnimatePresence>
		</Portal>
	)
}
