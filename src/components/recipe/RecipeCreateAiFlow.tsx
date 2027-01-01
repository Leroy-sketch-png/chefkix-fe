'use client'

/**
 * RecipeCreateAiFlow — The recipe creation orchestrator.
 *
 * This component manages the multi-step creation flow (input → parsing → preview → xp-preview)
 * and delegates rendering to extracted sub-components. All pure helpers live in recipeCreateUtils.
 *
 * Architecture:
 *   Types         → @/lib/types/recipeCreate
 *   Pure helpers  → @/lib/recipeCreateUtils
 *   Sub-components: MethodCard, PasteArea, RecipeParsingOverlay, IngredientItem, StepItem, XpPreviewModal
 */

import { motion, AnimatePresence, Reorder } from 'framer-motion'
import {
	ArrowLeft,
	AlertTriangle,
	Clock,
	Edit3,
	ImagePlus,
	ListOrdered,
	Loader2,
	Lock,
	Play,
	Plus,
	ShoppingBasket,
	Signal,
	Sparkles,
	Utensils,
	Wand2,
	X,
} from 'lucide-react'
import Image from 'next/image'
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { cn } from '@/lib/utils'
import { diag } from '@/lib/diagnostics'
import {
	TRANSITION_SPRING,
	BUTTON_HOVER,
	BUTTON_TAP,
	BUTTON_SUBTLE_HOVER,
	STEP_VARIANTS,
	STEP_TRANSITION,
	CONTENT_SWITCH_VARIANTS,
	CONTENT_SWITCH_TRANSITION,
	ICON_BUTTON_HOVER,
	ICON_BUTTON_TAP,
} from '@/lib/motion'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { hasConsistentQuality, qualityTierKey } from './QualityBadge'
import { logDevError, logDevWarn } from '@/lib/dev-log'

// ── Hooks ───────────────────────────────────────────────────────────
import { useAutoSave, type SaveStatus } from '@/hooks/useAutoSave'
import { useBeforeUnloadWarning } from '@/hooks/useBeforeUnloadWarning'
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// ── Services & stores ───────────────────────────────────────────────
import { processRecipe, calculateMetas, validateRecipe } from '@/services/ai'
import {
	createDraft,
	saveDraft,
	uploadRecipeImages,
	publishRecipe,
} from '@/services/recipe'
import { guardContent } from '@/services/ml'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'
import { useAuthStore } from '@/store/authStore'
import { parsedRecipeToRecipe } from '@/lib/recipeTransforms'
import { normalizeRecipeStepVariations } from '@/lib/recipeStepVariations'
import { triggerRecipeCompleteConfetti } from '@/lib/confetti'
import { trackEvent } from '@/lib/eventTracker'

// ── Types ───────────────────────────────────────────────────────────
import { Recipe } from '@/lib/types/recipe'
import type { Difficulty } from '@/lib/types/gamification'
import { resolveBadge } from '@/lib/data/badgeRegistry'
import type {
	CreateMethod,
	CreateStep,
	ParsedRecipe,
	XpBreakdown,
	Ingredient,
	RecipeStep,
} from '@/lib/types/recipeCreate'

// ── Extracted utilities ─────────────────────────────────────────────
import {
	RECALCULATION_THRESHOLD,
	validateRecipeForPublish,
	mapBackendErrorToEnglish,
	calculateRecipeChangePercent,
	transformProcessedRecipe,
} from '@/lib/recipeCreateUtils'
import { useModifierSymbol } from '@/hooks/useKeyboardShortcuts'

// ── Extracted sub-components ────────────────────────────────────────
import { RecipeFormDetailed, type RecipeFormData } from './RecipeFormDetailed'
import { recipeDraftRepository } from '@/lib/recipe-draft-repository'
import { MethodCard } from './MethodCard'
import { PasteArea } from './PasteArea'
import { RecipeParsingOverlay } from './RecipeParsingOverlay'
import { IngredientItem } from './IngredientItem'
import { StepItem } from './StepItem'
import { XpPreviewModal } from './XpPreviewModal'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { OverlayLoader } from '@/components/ui/overlay-loader'
import { StepIndicator } from '@/components/ui/step-indicator'

const CUISINE_OPTION_SPECS = [
	{ value: 'Italian', labelKey: 'fsCuisineItalian' },
	{ value: 'Asian', labelKey: 'fsCuisineAsian' },
	{ value: 'Mexican', labelKey: 'fsCuisineMexican' },
	{ value: 'American', labelKey: 'fsCuisineAmerican' },
	{ value: 'French', labelKey: 'fsCuisineFrench' },
	{ value: 'Indian', labelKey: 'fsCuisineIndian' },
	{ value: 'Mediterranean', labelKey: 'fsCuisineMediterranean' },
	{ value: 'Vietnamese', labelKey: 'fsCuisineVietnamese' },
	{ value: 'Thai', labelKey: 'fsCuisineThai' },
	{ value: 'Chinese', labelKey: 'fsCuisineChinese' },
	{ value: 'Japanese', labelKey: 'fsCuisineJapanese' },
	{ value: 'Korean', labelKey: 'fsCuisineKorean' },
	{ value: 'Middle Eastern', labelKey: 'fsCuisineMiddleEastern' },
	{ value: 'African', labelKey: 'fsCuisineAfrican' },
	{ value: 'Caribbean', labelKey: 'fsCuisineCaribbean' },
	{ value: 'Brazilian', labelKey: 'fsCuisineBrazilian' },
	{ value: 'Greek', labelKey: 'fsCuisineGreek' },
	{ value: 'Spanish', labelKey: 'fsCuisineSpanish' },
	{ value: 'Fusion', labelKey: 'fsCuisineFusion' },
	{ value: 'Other', labelKey: 'fsCuisineOther' },
] as const

const isLocalPreviewUrl = (url?: string) =>
	typeof url === 'string' && url.startsWith('blob:')

type ParseFailureKey =
	| 'aiFlowParseNoUsableText'
	| 'aiFlowParseInvalidResponse'
	| 'aiFlowParseIncomplete'
	| 'aiFlowParseRateLimited'
	| 'aiFlowParseTimedOut'
	| 'aiFlowParseUnavailable'
	| 'aiFlowParseRejected'
	| 'aiFlowParseGenericFailure'

const SAFE_PARSE_FAILURE_MESSAGES: Record<string, ParseFailureKey> = {
	'Free parser returned no usable text. Try again or use Manual Entry.':
		'aiFlowParseNoUsableText',
	'Free parser returned invalid recipe text. Edit the input or use Manual Entry.':
		'aiFlowParseInvalidResponse',
	'Free parser returned an incomplete recipe. Edit the input or use Manual Entry.':
		'aiFlowParseIncomplete',
	'Free recipe parsing is rate-limited. Please wait before retrying or use Manual Entry.':
		'aiFlowParseRateLimited',
	'Free recipe parsing timed out. Please try again later or use Manual Entry.':
		'aiFlowParseTimedOut',
	'Free recipe parsing is temporarily unavailable. Use Manual Entry or try later.':
		'aiFlowParseUnavailable',
	'The free parser rejected this request. Edit the text or use Manual Entry.':
		'aiFlowParseRejected',
	'The free parser could not process this request. Edit the text or use Manual Entry.':
		'aiFlowParseRejected',
}

function resolveParseFailureKey(
	statusCode: number,
	message?: string,
): ParseFailureKey {
	if (message && SAFE_PARSE_FAILURE_MESSAGES[message]) {
		return SAFE_PARSE_FAILURE_MESSAGES[message]
	}
	if (statusCode === 429) return 'aiFlowParseRateLimited'
	if (statusCode === 504) return 'aiFlowParseTimedOut'
	if ([401, 403, 404, 502, 503].includes(statusCode)) {
		return 'aiFlowParseUnavailable'
	}
	return 'aiFlowParseGenericFailure'
}

// ============================================
// PROPS
// ============================================

interface RecipeCreateAiFlowProps {
	onBack?: () => void
	onPublishSuccess?: (recipeId: string) => void
	className?: string
	/** Optional initial draft to load (from draft listing) — server-saved AI-parsed draft */
	initialDraft?: Recipe
	/** Optional initial manual draft to load (from localStorage) — manually entered draft */
	initialManualDraft?: RecipeFormData
}

// ============================================
// AUTO-SAVE INDICATOR
// ============================================

function AutoSaveIndicator({
	status,
	lastSavedAt,
}: {
	status: SaveStatus
	lastSavedAt: string | null
}) {
	const t = useTranslations('recipe')
	if (status === 'idle' && !lastSavedAt) return null

	const formatTime = (iso: string) => {
		try {
			return new Date(iso).toLocaleTimeString([], {
				hour: '2-digit',
				minute: '2-digit',
			})
		} catch {
			return ''
		}
	}

	return (
		<AnimatePresence mode='wait'>
			{status === 'saving' && (
				<motion.span
					key='saving'
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					className='flex items-center gap-1.5 text-xs text-text-secondary'
				>
					<Loader2 className='size-3 animate-spin' />
					{t('aiFlowSaving')}
				</motion.span>
			)}
			{status === 'saved' && lastSavedAt && (
				<motion.span
					key='saved'
					initial={{ opacity: 0, y: -4 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0 }}
					className='flex items-center gap-1.5 text-xs text-success'
				>
					<span className='size-1.5 rounded-full bg-success' />
					{t('aiFlowSavedAt', { time: formatTime(lastSavedAt) })}
				</motion.span>
			)}
			{status === 'error' && (
				<motion.span
					key='error'
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					className='flex items-center gap-1.5 text-xs text-destructive'
				>
					<AlertTriangle className='size-3' />
					{t('aiFlowSaveFailed')}
				</motion.span>
			)}
			{status === 'idle' && lastSavedAt && (
				<motion.span
					key='idle-saved'
					initial={{ opacity: 0 }}
					animate={{ opacity: 0.6 }}
					exit={{ opacity: 0 }}
					className='text-xs text-text-secondary'
				>
					{t('aiFlowSavedAt', { time: formatTime(lastSavedAt) })}
				</motion.span>
			)}
		</AnimatePresence>
	)
}

// ============================================
// MAIN COMPONENT
// ============================================

export const RecipeCreateAiFlow = ({
	onBack,
	onPublishSuccess,
	className,
	initialDraft,
	initialManualDraft,
}: RecipeCreateAiFlowProps) => {
	const t = useTranslations('recipe')
	const modKey = useModifierSymbol()
	const tShared = useTranslations('shared')
	const [parserEditorDefaults, setParserEditorDefaults] = useState<string[]>([])
	const parserDefaultLabels = parserEditorDefaults.map(field => {
		const labels: Record<string, string> = {
			title: t('aiFlowRecipeTitle'),
			description: t('formDescription'),
			difficulty: t('formDifficulty'),
			cuisineType: t('aiFlowCuisine'),
			dietaryTags: t('aiFlowDietaryTags'),
			prepTimeMinutes: t('formPrepTime'),
			cookTimeMinutes: t('formCookTime'),
			totalTimeMinutes: t('formTotalTime'),
			servings: t('formServings'),
			stepIngredients: t('aiFlowStepIngredients'),
			ingredientAmounts: t('aiFlowIngredientAmounts'),
			stepTimers: t('aiFlowStepTimers'),
		}
		return labels[field] ?? field
	})
	const ownerId = useAuthStore(state => state.user?.userId)
	const cuisineOptions: ComboboxOption[] = CUISINE_OPTION_SPECS.map(option => ({
		value: option.value,
		label: tShared(option.labelKey),
	}))
	// If resuming a manual draft from localStorage, start in manual mode
	const [method, setMethod] = useState<CreateMethod>(
		initialManualDraft ? 'manual' : 'ai',
	)
	// CRITICAL: Initialize step based on whether we have a draft to prevent flicker.
	// Without this, component mounts with 'input', then useEffect sets 'preview' = visible flicker.
	const [step, setStep] = useState<CreateStep>(
		initialDraft ? 'preview' : 'input',
	)
	const [rawText, setRawText] = useState('')
	const [parseErrorKey, setParseErrorKey] = useState<ParseFailureKey | null>(
		null,
	)
	const [recipe, setRecipe] = useState<ParsedRecipe | null>(null)
	const [xpBreakdown, setXpBreakdown] = useState<XpBreakdown | null>(null)
	// Draft management state
	const [draftId, setDraftId] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)
	const [isPublishing, setIsPublishing] = useState(false)
	const [isPreparingManualReview, setIsPreparingManualReview] = useState(false)
	const [isCalculatingXp, setIsCalculatingXp] = useState(false)
	const [showUnsavedDraftExit, setShowUnsavedDraftExit] = useState(false)
	const manualDraftSaveFailedRef = useRef(false)
	// Original recipe state for smart recalculation detection (30% threshold)
	const [originalRecipe, setOriginalRecipe] = useState<ParsedRecipe | null>(
		null,
	)
	// Track if user manually triggered need for recalculation (for manual entry mode)
	const [forceRecalculate, setForceRecalculate] = useState(false)
	// Track previous step order to detect no-op reorders
	const [prevStepIds, setPrevStepIds] = useState<string[]>([])
	// Cover image upload
	const coverImageRef = React.useRef<HTMLInputElement>(null)
	const [isUploadingCover, setIsUploadingCover] = useState(false)
	const parseInFlightRef = useRef(false)
	const parseAbortControllerRef = useRef<AbortController | null>(null)
	const publishInFlightRef = useRef(false)

	const releasePublishLock = useCallback(() => {
		publishInFlightRef.current = false
		setIsPublishing(false)
	}, [])

	useEffect(() => {
		return () => {
			parseAbortControllerRef.current?.abort()
			parseAbortControllerRef.current = null
			parseInFlightRef.current = false
		}
	}, [])

	// ── Auto-save ────────────────────────────────────────────────────
	const autoSavePayload = useMemo(() => {
		if (!recipe) return null
		return {
			title: recipe.title,
			description: recipe.description,
			coverImageUrl: recipe.coverImageUrl ? [recipe.coverImageUrl] : undefined,
			difficulty: recipe.difficulty,
			cookTimeMinutes: parseInt(recipe.cookTime) || 30,
			servings: recipe.servings,
			cuisineType: recipe.cuisine,
			fullIngredientList: (recipe.ingredients || []).map(i => {
				const parts = i.quantity.trim().split(' ')
				return {
					name: i.name,
					quantity: parts[0] || '',
					unit: parts.slice(1).join(' ') || '',
				}
			}),
			steps: (recipe.steps || []).map((s, i) => ({
				stepNumber: i + 1,
				description: s.instruction,
				action: s.technique,
				timerSeconds: s.timerSeconds || undefined,
				imageUrl: s.imageUrl,
				videoUrl: s.videoUrl,
				videoThumbnailUrl: s.videoThumbnailUrl,
				videoDurationSec: s.videoDurationSec,
				variations: s.variations,
			})),
			rewardBadges: (recipe.detectedBadges || []).map(b => b.name),
			skillTags: recipe.skillTags || [],
		}
	}, [recipe])

	const isAutoSaveEnabled = step === 'preview' && !isPublishing && !isSaving
	const { saveStatus, lastSavedAt, saveNow } = useAutoSave(
		draftId,
		autoSavePayload,
		isAutoSaveEnabled,
	)
	useEffect(() => {
		if (method === 'manual' && step === 'preview' && saveStatus === 'saved') {
			manualDraftSaveFailedRef.current = false
		}
	}, [method, saveStatus, step])
	const handleManualDraftSaveErrorChange = useCallback((failed: boolean) => {
		manualDraftSaveFailedRef.current = failed
	}, [])

	// ── Derived state ───────────────────────────────────────────────
	const changePercent = calculateRecipeChangePercent(originalRecipe, recipe)
	const needsRecalculation =
		forceRecalculate || changePercent >= RECALCULATION_THRESHOLD
	const hasEdited = needsRecalculation
	const hasUnpersistedMedia = useMemo(() => {
		if (!recipe) return false
		if (isLocalPreviewUrl(recipe.coverImageUrl)) return true
		return (recipe.steps || []).some(step => isLocalPreviewUrl(step.imageUrl))
	}, [recipe])

	// ── Warn before unload if recipe creation is in progress ────────
	const hasUnsavedWork =
		(rawText.trim().length > 0 || recipe !== null) && !isPublishing
	useBeforeUnloadWarning(hasUnsavedWork, t('unfinishedRecipeWarning'))

	const handleBack = () => {
		if (method === 'manual' && manualDraftSaveFailedRef.current) {
			setShowUnsavedDraftExit(true)
			return
		}
		onBack?.()
	}

	// ── Load initial draft ──────────────────────────────────────────
	useEffect(() => {
		if (initialDraft) {
			const parsedRecipe: ParsedRecipe = {
				title: initialDraft.title,
				description: initialDraft.description || '',
				coverImageUrl: initialDraft.coverImageUrl?.[0] || undefined,
				cookTime: `${initialDraft.cookTimeMinutes || initialDraft.totalTimeMinutes || 0} min`,
				servings: initialDraft.servings,
				cuisine: initialDraft.cuisineType || '',
				difficulty: initialDraft.difficulty,
				ingredients: (initialDraft.fullIngredientList || []).map(
					(ing, idx) => ({
						id: `ing-${idx}`,
						name: ing.name,
						quantity: `${ing.quantity || ''} ${ing.unit || ''}`.trim(),
					}),
				),
				steps: (initialDraft.steps || []).map((s, idx) => ({
					id: `step-${idx}`,
					instruction: s.description,
					timerSeconds: s.timerSeconds || undefined,
					technique: s.action,
					imageUrl: s.imageUrl,
					variations: normalizeRecipeStepVariations(s.variations),
				})),
				skillTags: initialDraft.skillTags || [],
				detectedBadges: (initialDraft.rewardBadges || []).map(b => {
					const resolved = resolveBadge(b)
					return {
						emoji: resolved?.icon || '🏆',
						name: b,
					}
				}),
				xpReward: initialDraft.xpReward,
				difficultyMultiplier: initialDraft.difficultyMultiplier,
			}

			setRecipe(parsedRecipe)
			setOriginalRecipe(structuredClone(parsedRecipe))
			setDraftId(initialDraft.id)
			setStep('preview')

			if (initialDraft.xpBreakdown) {
				const breakdown = initialDraft.xpBreakdown
				setXpBreakdown({
					base: breakdown.base,
					steps: breakdown.steps,
					time: breakdown.time,
					techniques: breakdown.techniques
						? [{ name: 'Techniques', xp: breakdown.techniques }]
						: [],
					total: breakdown.total,
					isValidated: false,
				})
			}
		}
	}, [initialDraft])

	// ── Clipboard paste ─────────────────────────────────────────────
	const handlePaste = useCallback(async () => {
		try {
			const text = await navigator.clipboard.readText()
			setRawText(text)
		} catch (err) {
			logDevError('Failed to read clipboard:', err)
		}
	}, [])

	// ── Cover image upload ──────────────────────────────────────────
	const handleCoverImageUpload = useCallback(
		async (e: React.ChangeEvent<HTMLInputElement>) => {
			const file = e.target.files?.[0]
			if (!file || !recipe) return

			// Validate file size (max 10MB)
			if (file.size > 10 * 1024 * 1024) {
				toast.error(t('aiFlowImageUploadFailed'), {
					description: 'File size exceeds 10MB limit',
				})
				return
			}

			diag.image('recipe', 'select', {
				type: 'cover',
				fileName: file.name,
				size: file.size,
			})
			setIsUploadingCover(true)

			const localPreviewUrl = URL.createObjectURL(file)
			diag.image('recipe', 'upload-start', { type: 'cover', localPreviewUrl })
			setRecipe(prev =>
				prev ? { ...prev, coverImageUrl: localPreviewUrl } : prev,
			)

			try {
				const response = await uploadRecipeImages([file])
				if (response.success && response.data?.[0]) {
					diag.image('recipe', 'upload-success', {
						type: 'cover',
						serverUrl: response.data[0],
					})
					setRecipe(prev =>
						prev ? { ...prev, coverImageUrl: response.data[0] } : prev,
					)
					URL.revokeObjectURL(localPreviewUrl)
					toast.success(t('aiFlowCoverUploaded'))
				} else {
					diag.image('recipe', 'upload-fail', { type: 'cover', response })
					toast.error(t('aiFlowImageUploadFailed'), {
						description: t('aiFlowImageUploadFailedDesc'),
					})
				}
			} catch (error) {
				diag.image('recipe', 'upload-fail', { type: 'cover', error })
				toast.error(t('aiFlowImageUploadFailed'), {
					description: t('aiFlowImageUploadFailedDesc'),
				})
			} finally {
				setIsUploadingCover(false)
				if (coverImageRef.current) {
					coverImageRef.current.value = ''
				}
			}
		},
		[recipe, t],
	)

	// ── Build save payload (shared between save-draft and publish) ──
	const buildSavePayload = useCallback(
		(targetRecipe: ParsedRecipe) => ({
			title: targetRecipe.title,
			description: targetRecipe.description,
			coverImageUrl: targetRecipe.coverImageUrl
				? isLocalPreviewUrl(targetRecipe.coverImageUrl)
					? undefined
					: [targetRecipe.coverImageUrl]
				: undefined,
			difficulty: targetRecipe.difficulty,
			cookTimeMinutes: parseInt(targetRecipe.cookTime) || 30,
			servings: targetRecipe.servings,
			cuisineType: targetRecipe.cuisine,
			fullIngredientList: (targetRecipe.ingredients || []).map(i => {
				const parts = i.quantity.trim().split(' ')
				const quantity = parts[0] || ''
				const unit = parts.slice(1).join(' ') || ''
				return { name: i.name, quantity, unit }
			}),
			steps: (targetRecipe.steps || []).map((s, i) => ({
				stepNumber: i + 1,
				description: s.instruction,
				action: s.technique,
				timerSeconds: s.timerSeconds || undefined,
				imageUrl: isLocalPreviewUrl(s.imageUrl) ? undefined : s.imageUrl,
				videoUrl: s.videoUrl,
				videoThumbnailUrl: s.videoThumbnailUrl,
				videoDurationSec: s.videoDurationSec,
				variations: s.variations,
			})),
			rewardBadges: (targetRecipe.detectedBadges || []).map(b => b.name),
			skillTags: targetRecipe.skillTags || [],
			xpReward: xpBreakdown?.total || targetRecipe.xpReward,
			xpBreakdown: xpBreakdown
				? {
						base: xpBreakdown.base,
						steps: xpBreakdown.steps,
						time: xpBreakdown.time,
						techniques:
							xpBreakdown.techniques?.reduce((sum, tech) => sum + tech.xp, 0) ||
							0,
						total: xpBreakdown.total,
					}
				: targetRecipe.xpBreakdown,
			difficultyMultiplier: targetRecipe.difficultyMultiplier,
		}),
		[xpBreakdown],
	)

	const prepareManualRecipe = useCallback(
		async (data: RecipeFormData): Promise<ParsedRecipe | null> => {
			const stepFiles = data.steps.flatMap(step =>
				step.imageFile ? [{ stepId: step.id, file: step.imageFile }] : [],
			)
			const files = [
				...(data.coverImageFile ? [data.coverImageFile] : []),
				...stepFiles.map(item => item.file),
			]
			let urls: string[] = []
			if (files.length) {
				const response = await uploadRecipeImages(files)
				if (
					!response.success ||
					!response.data ||
					response.data.length !== files.length
				) {
					toast.error(t('draftReviewImagesFailed'))
					return null
				}
				urls = response.data
			}

			let imageIndex = data.coverImageFile ? 1 : 0
			const stepImageUrls = new Map<string, string>()
			stepFiles.forEach(({ stepId }) => {
				stepImageUrls.set(stepId, urls[imageIndex])
				imageIndex += 1
			})
			return {
				title: data.title,
				description: data.description,
				coverImageUrl: data.coverImageFile ? urls[0] : data.coverImageUrl,
				cookTime: `${data.cookTimeMinutes} min`,
				difficulty: data.difficulty,
				servings: data.servings,
				cuisine: data.category || 'General',
				ingredients: data.ingredients.map(ingredient => ({
					id: ingredient.id,
					quantity: `${ingredient.amount} ${ingredient.unit}`,
					name: ingredient.name,
				})),
				steps: data.steps.map(step => ({
					id: step.id,
					instruction: step.instruction,
					timerSeconds: step.timerSeconds,
					imageUrl: stepImageUrls.get(step.id) || step.imageUrl,
					variations: step.variations,
				})),
				detectedBadges: [],
			}
		},
		[t],
	)

	// ── Save draft ──────────────────────────────────────────────────
	const handleSaveDraft = useCallback(
		async (targetRecipe?: ParsedRecipe) => {
			const recipeToSave = targetRecipe || recipe
			diag.action('recipe', 'SAVE_DRAFT clicked', {
				hasDraftId: !!draftId,
				draftId,
				hasRecipeToSave: !!recipeToSave,
			})

			if (!recipeToSave) {
				diag.warn('recipe', 'SAVE_DRAFT aborted - no recipe data')
				return
			}

			diag.snapshot('recipe', 'Recipe data being saved', {
				title: recipeToSave.title,
				ingredientsCount: recipeToSave.ingredients?.length ?? 0,
				stepsCount: recipeToSave.steps?.length ?? 0,
				hasCoverImage: !!recipeToSave.coverImageUrl,
				coverImageUrl: recipeToSave.coverImageUrl,
				ingredients: recipeToSave.ingredients,
				steps: recipeToSave.steps,
			})

			setIsSaving(true)
			try {
				if (hasUnpersistedMedia) {
					toast.warning(t('aiFlowLocalImagesWarning'), {
						description: t('aiFlowLocalImagesWarningDesc'),
					})
				}

				let currentDraftId = draftId

				if (!currentDraftId?.trim()) {
					diag.request('recipe', 'POST /drafts', { action: 'create new draft' })
					const createResponse = await createDraft()
					diag.response(
						'recipe',
						'POST /drafts',
						createResponse,
						createResponse.success,
					)

					if (
						!createResponse.success ||
						typeof createResponse.data?.id !== 'string' ||
						!createResponse.data.id.trim()
					) {
						toast.error(t('aiFlowDraftCreateFailed'))
						setIsSaving(false)
						return
					}
					currentDraftId = createResponse.data.id
					setDraftId(currentDraftId)
					diag.action('recipe', 'Draft created', { draftId: currentDraftId })
				}

				const savePayload = buildSavePayload(recipeToSave)

				diag.request('recipe', `PATCH /drafts/${currentDraftId}`, savePayload)
				const saveResponse = await saveDraft(currentDraftId, savePayload)
				diag.response(
					'recipe',
					`PATCH /drafts/${currentDraftId}`,
					saveResponse,
					saveResponse.success,
				)

				if (saveResponse.success) {
					diag.action('recipe', 'SAVE_DRAFT success', {
						draftId: currentDraftId,
					})
					toast.success(t('aiFlowDraftSaved'), {
						description: t('aiFlowDraftSavedDesc'),
					})
				} else {
					diag.error('recipe', 'SAVE_DRAFT failed', saveResponse)
					toast.error(t('aiFlowDraftSaveFailed'), {
						description:
							saveResponse.message ||
							t('errorCodeRetry', {
								code: saveResponse.statusCode || 'unknown',
							}),
					})
				}
			} catch (err) {
				diag.error('recipe', 'SAVE_DRAFT exception', err)
				const axiosError = err as {
					response?: { status?: number; data?: { message?: string } }
				}
				const message =
					axiosError.response?.data?.message ||
					(err instanceof Error ? err.message : 'Unknown error')
				const status = axiosError.response?.status
				toast.error(t('aiFlowDraftSaveFailed'), {
					description:
						status === 401
							? t('aiFlowSessionExpired')
							: status === 403
								? t('aiFlowNoPermission')
								: status === 400
									? t('aiFlowInvalidData', { message })
									: t('aiFlowNetworkError'),
				})
			} finally {
				setIsSaving(false)
			}
		},
		[recipe, draftId, buildSavePayload, hasUnpersistedMedia, t],
	)

	// ── AI parse ────────────────────────────────────────────────────
	const cancelRecipeParse = useCallback(() => {
		const controller = parseAbortControllerRef.current
		if (!controller) return

		controller.abort()
		parseAbortControllerRef.current = null
		parseInFlightRef.current = false
		setStep('input')
	}, [])

	const handleParse = useCallback(async () => {
		diag.action('recipe', 'AI_PARSE clicked', { textLength: rawText.length })

		if (!rawText.trim()) {
			diag.warn('recipe', 'AI_PARSE aborted - no text')
			toast.error(t('aiFlowPasteFirst'))
			return
		}

		if (parseInFlightRef.current) {
			diag.warn('recipe', 'AI_PARSE aborted - parse already in flight')
			return
		}

		parseInFlightRef.current = true
		setParseErrorKey(null)
		setParserEditorDefaults([])
		const controller = new AbortController()
		parseAbortControllerRef.current = controller

		setStep('parsing')

		try {
			diag.request('recipe', 'POST /process_recipe', {
				textPreview: rawText.slice(0, 200) + '...',
			})
			const response = await processRecipe(rawText, controller.signal)
			if (controller.signal.aborted) return
			diag.response(
				'recipe',
				'POST /process_recipe',
				response,
				response.success,
			)

			if (response.success && response.data) {
				setParserEditorDefaults(response.data.editorDefaultFields ?? [])
				const parsed = transformProcessedRecipe(response.data)
				if (parsed) {
					diag.action('recipe', 'AI_PARSE success', {
						title: parsed.title,
						ingredientsCount: parsed.ingredients.length,
						stepsCount: parsed.steps.length,
						hasXpBreakdown: !!parsed.xpBreakdown,
					})
					diag.snapshot('recipe', 'Parsed recipe from AI', parsed)

					setRecipe(parsed)
					setOriginalRecipe(structuredClone(parsed))
					setPrevStepIds(parsed.steps.map(s => s.id))
					setParseErrorKey(null)
					setStep('preview')
					diag.nav('recipe', 'input', 'preview', 'AI parse complete')
					toast.success(t('aiFlowParsedSuccess'), {
						description: t('aiFlowParsedDesc', {
							steps: parsed.steps.length,
							ingredients: parsed.ingredients.length,
						}),
					})
				} else {
					diag.error(
						'recipe',
						'AI_PARSE transform returned null',
						response.data,
					)
					setParseErrorKey('aiFlowParseGenericFailure')
					setStep('input')
				}
			} else {
				diag.error('recipe', 'AI_PARSE failed', response)
				setParseErrorKey(
					resolveParseFailureKey(response.statusCode, response.message),
				)
				setStep('input')
			}
		} catch (err) {
			if (controller.signal.aborted) return
			diag.error('recipe', 'AI_PARSE exception', err)
			setParseErrorKey('aiFlowParseGenericFailure')
			setStep('input')
		} finally {
			if (parseAbortControllerRef.current === controller) {
				parseAbortControllerRef.current = null
				parseInFlightRef.current = false
			}
		}
	}, [rawText, t])

	// ── XP preview ──────────────────────────────────────────────────
	const handlePreviewXp = useCallback(async () => {
		diag.action('recipe', 'PREVIEW_XP clicked', {
			hasRecipe: !!recipe,
			method,
			hasEdited,
		})

		if (!recipe || isCalculatingXp) return

		// If AI already calculated XP with breakdown and user hasn't edited, use it directly
		if (!hasEdited && recipe.xpBreakdown && method === 'ai') {
			diag.action('recipe', 'Using cached XP from AI parse', recipe.xpBreakdown)
			const aiBreakdown = recipe.xpBreakdown
			setXpBreakdown({
				base: aiBreakdown.base,
				steps: aiBreakdown.steps,
				time: aiBreakdown.time,
				techniques: aiBreakdown.techniques
					? [
							{
								name: aiBreakdown.techniquesReason || 'Techniques',
								xp: aiBreakdown.techniques,
							},
						]
					: [],
				total: aiBreakdown.total,
				isValidated: false,
			})
			setStep('xp-preview')
			return
		}

		// User edited or manual entry — recalculate via AI
		setIsCalculatingXp(true)

		const metasRequest = {
			title: recipe.title,
			description: recipe.description,
			difficulty: recipe.difficulty,
			prep_time_minutes: 10,
			cook_time_minutes: parseInt(recipe.cookTime) || 30,
			servings: recipe.servings,
			cuisine_type: recipe.cuisine,
			dietary_tags: [],
			full_ingredient_list: (recipe.ingredients || []).map(i => {
				const parts = i.quantity.trim().split(' ')
				return {
					name: i.name,
					quantity: parts[0] || '',
					unit: parts.slice(1).join(' ') || '',
				}
			}),
			steps: (recipe.steps || []).map((s, i) => ({
				step_number: i + 1,
				description: s.instruction,
				action: s.technique,
				timer_seconds: s.timerSeconds || undefined,
			})),
			include_enrichment: true,
		}

		try {
			const response = await calculateMetas(metasRequest)

			if (response.success && response.data) {
				const data = response.data

				if (data.badges && data.badges.length > 0) {
					setRecipe(currentRecipe => {
						if (!currentRecipe || !currentRecipe.title) {
							logDevError(
								'[handlePreviewXp] Cannot update empty recipe with badges',
							)
							return currentRecipe
						}
						return {
							...currentRecipe,
							detectedBadges: data.badges.map(badge => ({
								emoji: '🏆',
								name: badge,
							})),
							xpReward: data.xpReward,
							skillTags: data.skillTags,
						}
					})
				}

				setXpBreakdown({
					base: data.xpBreakdown.base,
					steps: data.xpBreakdown.steps,
					time: data.xpBreakdown.time,
					techniques:
						data.skillTags?.map(tag => ({
							name: tag,
							xp: data.xpBreakdown.techniques || 0,
						})) || [],
					total: data.xpBreakdown.total,
					isValidated: data.xpValidated,
					confidence: Number.isFinite(data.validationConfidence)
						? Math.round(
								Math.max(0, Math.min(1, data.validationConfidence)) * 100,
							)
						: undefined,
				})
				setStep('xp-preview')
			} else {
				logDevWarn('[handlePreviewXp] calculateMetas failed:', response)
				toast.error(t('aiFlowXpCalcFailed'), {
					description: response.message || t('aiFlowTryAgain'),
				})
			}
		} catch (err) {
			logDevError('[handlePreviewXp] XP calculation error:', err)
			toast.error(t('aiFlowXpCalcFailedDesc'), {
				description: t('aiFlowTryAgain'),
			})
		} finally {
			setIsCalculatingXp(false)
		}
	}, [recipe, hasEdited, method, isCalculatingXp, t])

	// ── Publish flow: Save Draft → Validate → Publish ───────────────
	const handlePublish = useCallback(
		async (recipeToPublish?: ParsedRecipe) => {
			const targetRecipe = recipeToPublish || recipe
			diag.action('recipe', 'PUBLISH clicked', {
				hasDraftId: !!draftId,
				draftId,
				hasRecipe: !!targetRecipe,
				hasRecipeFromParam: !!recipeToPublish,
				hasRecipeFromState: !!recipe,
				isPublishing,
				publishLocked: publishInFlightRef.current,
			})

			// Detect stale closure issue
			if (recipeToPublish && recipe) {
				const passedHasData =
					(recipeToPublish.ingredients?.length ?? 0) > 0 ||
					(recipeToPublish.steps?.length ?? 0) > 0
				const stateHasData =
					(recipe.ingredients?.length ?? 0) > 0 ||
					(recipe.steps?.length ?? 0) > 0
				if (!passedHasData && stateHasData) {
					diag.warn(
						'recipe',
						'PUBLISH detected stale recipe param, using state instead',
						{
							paramIngredients: recipeToPublish.ingredients?.length ?? 0,
							stateIngredients: recipe.ingredients?.length ?? 0,
						},
					)
				}
			}

			const finalRecipe =
				recipeToPublish && (recipeToPublish.ingredients?.length ?? 0) > 0
					? recipeToPublish
					: recipe

			if (!finalRecipe || publishInFlightRef.current) {
				diag.warn('recipe', 'PUBLISH aborted', {
					hasRecipe: !!finalRecipe,
					isPublishing,
					publishLocked: publishInFlightRef.current,
				})
				return
			}

			if (hasUnpersistedMedia) {
				toast.error(t('aiFlowReuploadImages'), {
					description: t('aiFlowReuploadImagesDesc'),
				})
				return
			}

			diag.snapshot('recipe', 'Recipe data for publish', {
				title: finalRecipe.title,
				description: finalRecipe.description?.slice(0, 100),
				ingredientsCount: finalRecipe.ingredients?.length ?? 0,
				stepsCount: finalRecipe.steps?.length ?? 0,
				hasCoverImage: !!finalRecipe.coverImageUrl,
				coverImageUrl: finalRecipe.coverImageUrl,
			})

			diag.validateData(
				'recipe',
				'finalRecipe before publish',
				{ ...finalRecipe },
				['title', 'description', 'ingredients', 'steps', 'difficulty'],
			)
			diag.inspectLocalStorage('recipe', 'recipe-draft')

			// ── STEP 0: Pre-publish FE validation ───────────────────
			const validationErrors = validateRecipeForPublish(finalRecipe)
			if (validationErrors.length > 0) {
				diag.warn('recipe', 'PUBLISH validation failed', validationErrors)
				const primaryError = validationErrors[0]
				const allHints = validationErrors
					.map(e => `• ${t(e.hintKey)}`)
					.join('\n')

				toast.error(t(primaryError.messageKey), {
					description:
						validationErrors.length === 1
							? t(primaryError.hintKey)
							: `${t('validationFixFollowing')}\n${allHints}`,
					duration: 6000,
				})
				return
			}

			publishInFlightRef.current = true
			setIsPublishing(true)
			diag.action('recipe', 'PUBLISH starting multi-step flow', { step: 1 })

			try {
				// Step 1: Ensure draft exists
				let currentDraftId = draftId
				if (!currentDraftId?.trim()) {
					diag.request('recipe', 'POST /drafts (for publish)', {})
					const createResponse = await createDraft()
					diag.response(
						'recipe',
						'POST /drafts',
						createResponse,
						createResponse.success,
					)

					if (
						!createResponse.success ||
						typeof createResponse.data?.id !== 'string' ||
						!createResponse.data.id.trim()
					) {
						toast.error(t('aiFlowSaveRecipeFailed'), {
							description: t('aiFlowCouldNotCreateDraft'),
						})
						releasePublishLock()
						return
					}
					currentDraftId = createResponse.data.id
					setDraftId(currentDraftId)
					diag.action('recipe', 'PUBLISH step 1: draft created', {
						draftId: currentDraftId,
					})
				}

				// Step 2: Save all recipe data to draft
				diag.action('recipe', 'PUBLISH step 2: saving draft', {
					draftId: currentDraftId,
				})
				const publishSavePayload = buildSavePayload(finalRecipe)

				diag.request(
					'recipe',
					`PATCH /drafts/${currentDraftId} (publish save)`,
					publishSavePayload,
				)
				const saveResponse = await saveDraft(currentDraftId, publishSavePayload)
				diag.response(
					'recipe',
					`PATCH /drafts/${currentDraftId}`,
					saveResponse,
					saveResponse.success,
				)

				if (!saveResponse.success) {
					diag.error(
						'recipe',
						'PUBLISH step 2 failed: save draft',
						saveResponse,
					)
					const errorMessage = mapBackendErrorToEnglish(
						saveResponse.message || 'Unknown error',
					)
					toast.error(t('aiFlowSaveRecipeFailed'), {
						description: errorMessage,
					})
					releasePublishLock()
					return
				}

				// Step 3a: Fast content guard (rule-based, fail-open)
				const recipeText = [
					finalRecipe.title,
					finalRecipe.description,
					...(finalRecipe.steps || []).map(s => s.instruction),
				]
					.filter(Boolean)
					.join(' ')
				const guardResult = await guardContent(recipeText, 'recipe').catch(
					() => null,
				)
				if (!guardResult?.success || guardResult.data?.action !== 'approve') {
					diag.warn('recipe', 'PUBLISH did not receive content approval', {
						action: guardResult?.data?.action,
					})
					toast.error(t('aiFlowCannotPublish'), {
						description:
							guardResult?.data?.reasons?.[0] ||
							'Unable to verify content. Please try again.',
					})
					releasePublishLock()
					return
				}

				// Step 3b: Validate recipe for safety (AI-powered)
				diag.action('recipe', 'PUBLISH step 3: validating content', {})
				diag.request('recipe', 'POST /validate_recipe', {
					title: finalRecipe.title,
				})
				const validationResponse = await validateRecipe({
					title: finalRecipe.title,
					description: finalRecipe.description,
					ingredients: (finalRecipe.ingredients || []).map(i => i.name),
					steps: (finalRecipe.steps || []).map(s => s.instruction),
					check_safety: true,
				})
				diag.response(
					'recipe',
					'POST /validate_recipe',
					validationResponse,
					validationResponse.success && validationResponse.data?.contentSafe,
				)

				if (
					!validationResponse.success ||
					!validationResponse.data?.contentSafe
				) {
					diag.warn(
						'recipe',
						'PUBLISH step 3 failed: validation',
						validationResponse,
					)
					const issues = validationResponse.data?.issues || [
						t('aiFlowContentValidationFailed'),
					]
					toast.error(t('aiFlowCannotPublish'), {
						description: issues.join(', '),
					})
					releasePublishLock()
					return
				}

				// Step 4: Publish the draft
				diag.action('recipe', 'PUBLISH step 4: publishing', {
					draftId: currentDraftId,
				})
				diag.request('recipe', `POST /publish/${currentDraftId}`, {})
				const publishResponse = await publishRecipe(currentDraftId)
				diag.response(
					'recipe',
					`POST /publish/${currentDraftId}`,
					publishResponse,
					publishResponse.success,
				)

				if (
					publishResponse.success === true &&
					publishResponse.data?.isPublished === true &&
					publishResponse.data.moderationStatus === 'PUBLISHED'
				) {
					const publishData = publishResponse.data
					diag.action('recipe', 'PUBLISH SUCCESS! 🎉', {
						recipeId: currentDraftId,
						title: finalRecipe.title,
						xpReward: finalRecipe.xpReward,
						qualityScore: publishData?.qualityScore,
						qualityTier: publishData?.qualityTier,
					})

					triggerRecipeCompleteConfetti()

					const qualityMsg =
						publishData?.qualityTier &&
						hasConsistentQuality(
							publishData.qualityTier,
							publishData.qualityScore,
						)
							? t('aiFlowQuality', {
									tier: t(qualityTierKey(publishData.qualityTier)),
									score:
										publishData.qualityScore != null
											? ` (${publishData.qualityScore}/100)`
											: '',
								})
							: ''
					toast.success(t('aiFlowRecipePublished'), {
						description: t('aiFlowPublishedDesc', {
							title: finalRecipe.title,
							xp: finalRecipe.xpReward || 0,
							quality: qualityMsg,
						}),
					})

					trackEvent('RECIPE_CREATED', currentDraftId, 'recipe', {
						title: finalRecipe.title,
						difficulty: finalRecipe.difficulty,
						cuisine: finalRecipe.cuisine,
						xpReward: finalRecipe.xpReward ?? 0,
						qualityScore: publishData?.qualityScore ?? null,
						qualityTier: publishData?.qualityTier ?? null,
						ingredientsCount: finalRecipe.ingredients?.length ?? 0,
						stepsCount: finalRecipe.steps?.length ?? 0,
					})

					// NOTE: Do NOT setIsPublishing(false) — leave button disabled until navigation
					diag.action('recipe', 'Calling onPublishSuccess callback', {
						recipeId: currentDraftId,
					})
					onPublishSuccess?.(currentDraftId)
				} else {
					diag.error('recipe', 'PUBLISH step 4 failed', publishResponse)
					const errorMessage = mapBackendErrorToEnglish(
						publishResponse.message || 'Unknown error',
					)
					toast.error(t('aiFlowCannotPublishRecipe'), {
						description: errorMessage,
						duration: 5000,
					})
					releasePublishLock()
					diag.action('recipe', 'PUBLISH flow ended (API failure)', {
						isPublishing: false,
					})
				}
			} catch (error) {
				diag.error('recipe', 'PUBLISH exception', error)
				toast.error(t('aiFlowPublishFailed'), {
					description: t('aiFlowCheckConnection'),
				})
				releasePublishLock()
				diag.action('recipe', 'PUBLISH flow ended (error)', {
					isPublishing: false,
				})
			}
		},
		[
			recipe,
			draftId,
			isPublishing,
			hasUnpersistedMedia,
			onPublishSuccess,
			buildSavePayload,
			releasePublishLock,
			t,
		],
	)

	// ── Keyboard shortcuts ──────────────────────────────────────────
	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && e.key === 's') {
				e.preventDefault()
				if (recipe && (step === 'preview' || step === 'xp-preview')) {
					diag.action('recipe', 'Keyboard shortcut: Ctrl+S (Save Draft)', {})
					// Use auto-save's immediate save if draft already exists, else manual flow
					if (draftId) {
						saveNow()
					} else {
						handleSaveDraft()
					}
				}
			}
			if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
				e.preventDefault()
				diag.action(
					'recipe',
					`Keyboard shortcut: Ctrl+Enter (step: ${step})`,
					{},
				)
				if (step === 'input' && rawText.trim()) {
					handleParse()
				} else if (step === 'preview' && recipe) {
					handlePreviewXp()
				} else if (step === 'xp-preview' && recipe && xpBreakdown) {
					handlePublish()
				}
			}
		}

		window.addEventListener('keydown', handleKeyDown)
		return () => window.removeEventListener('keydown', handleKeyDown)
	}, [
		step,
		recipe,
		rawText,
		xpBreakdown,
		handleParse,
		handlePreviewXp,
		handlePublish,
		handleSaveDraft,
		saveNow,
		draftId,
	])

	// ── Ingredient CRUD ─────────────────────────────────────────────
	const removeIngredient = (id: string) => {
		if (!recipe) return
		setRecipe({
			...recipe,
			ingredients: (recipe.ingredients || []).filter(i => i.id !== id),
		})
	}

	const addIngredient = () => {
		if (!recipe) return
		const newId = `ing-${Date.now()}`
		setRecipe({
			...recipe,
			ingredients: [
				...(recipe.ingredients || []),
				{ id: newId, quantity: '', name: '' },
			],
		})
	}

	const updateIngredient = (id: string, updates: Partial<Ingredient>) => {
		if (!recipe) return
		setRecipe({
			...recipe,
			ingredients: (recipe.ingredients || []).map(i =>
				i.id === id ? { ...i, ...updates } : i,
			),
		})
	}

	// ── Step CRUD ───────────────────────────────────────────────────
	const removeStep = (id: string) => {
		if (!recipe) return
		setRecipe({
			...recipe,
			steps: (recipe.steps || []).filter(s => s.id !== id),
		})
	}

	const addStep = () => {
		if (!recipe) return
		const newId = `step-${Date.now()}`
		setRecipe({
			...recipe,
			steps: [...(recipe.steps || []), { id: newId, instruction: '' }],
		})
	}

	const updateStep = (id: string, updates: Partial<RecipeStep>) => {
		if (!recipe) return
		setRecipe({
			...recipe,
			steps: (recipe.steps || []).map(s =>
				s.id === id ? { ...s, ...updates } : s,
			),
		})
	}

	// ── JSX ─────────────────────────────────────────────────────────
	return (
		<div className={cn('mx-auto max-w-3xl space-y-5 p-5', className)}>
			{/* Header */}
			<div className='flex items-center gap-4'>
				{onBack && (
					<motion.button
						type='button'
						onClick={handleBack}
						aria-label={t('aiFlowBackToDrafts')}
						whileHover={ICON_BUTTON_HOVER}
						whileTap={ICON_BUTTON_TAP}
						transition={TRANSITION_SPRING}
						className='flex size-10 items-center justify-center rounded-xl border border-border-subtle/80 bg-gradient-to-br from-bg-card to-bg-elevated/60 text-text-primary shadow-card focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						<ArrowLeft className='size-5' />
					</motion.button>
				)}
				<h1 className='flex-1 text-2xl font-bold tracking-tight text-text-primary'>
					{step === 'preview'
						? t('aiFlowReviewRecipe')
						: t('aiFlowCreateRecipe')}
				</h1>
				{step === 'preview' && (
					<div className='flex items-center gap-3'>
						{/* Auto-save status indicator */}
						<AutoSaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
						<motion.button
							type='button'
							onClick={() => handleSaveDraft()}
							disabled={isSaving || saveStatus === 'saving'}
							whileHover={isSaving ? undefined : BUTTON_HOVER}
							whileTap={isSaving ? undefined : BUTTON_TAP}
							className='flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-text-secondary transition-colors hover:border-brand hover:text-brand disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{isSaving || saveStatus === 'saving'
								? t('aiFlowSaving')
								: t('aiFlowSaveDraft')}
							{!isSaving && saveStatus !== 'saving' && (
								<kbd className='hidden rounded bg-bg-elevated px-1.5 py-0.5 text-2xs font-normal md:inline-block'>
									{modKey}+S
								</kbd>
							)}
						</motion.button>
					</div>
				)}
			</div>

			{/* Step progress */}
			<StepIndicator
				steps={[
					{ label: t('aiFlowInput') },
					{ label: t('aiFlowProcessing') },
					{ label: t('aiFlowPreview') },
					{ label: t('aiFlowXpPreview') },
				]}
				currentStep={['input', 'parsing', 'preview', 'xp-preview'].indexOf(
					step,
				)}
			/>

			{/* Step Content - Animated transitions */}
			<AnimatePresence mode='wait'>
				{/* Input Step */}
				{step === 'input' && (
					<motion.div
						key='input-step'
						variants={STEP_VARIANTS}
						initial='initial'
						animate='animate'
						exit='exit'
						transition={STEP_TRANSITION}
						className='space-y-5'
					>
						{/* Method Selection */}
						<div className='grid gap-4 md:grid-cols-2'>
							<MethodCard
								method='ai'
								icon={<Wand2 className='size-6' />}
								title={t('aiFlowPasteAndParse')}
								description={t('aiFlowAiExtractsRecipe')}
								isActive={method === 'ai'}
								badge={t('aiFlowRecommended')}
								onClick={() => {
									manualDraftSaveFailedRef.current = false
									setMethod('ai')
								}}
							/>
							<MethodCard
								method='manual'
								icon={<Edit3 className='size-6' />}
								title={t('aiFlowManualEntry')}
								description={t('aiFlowFillInFields')}
								isActive={method === 'manual'}
								onClick={() => {
									manualDraftSaveFailedRef.current = false
									setMethod('manual')
								}}
							/>
						</div>

						{/* Method Content */}
						<AnimatePresence mode='wait'>
							{/* AI Paste */}
							{method === 'ai' && (
								<motion.div
									key='ai-method'
									variants={CONTENT_SWITCH_VARIANTS}
									initial='initial'
									animate='animate'
									exit='exit'
									transition={CONTENT_SWITCH_TRANSITION}
									className='rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-6 shadow-card'
								>
									<div className='mb-4'>
										<h3 className='text-lg font-bold text-text-primary'>
											{t('aiFlowPasteYourRecipe')}
										</h3>
										<p className='text-sm text-text-secondary'>
											{t('aiFlowFromWebsite')}
										</p>
									</div>

									<div className='mb-5'>
										<PasteArea
											value={rawText}
											onChange={value => {
												setRawText(value)
												setParseErrorKey(null)
											}}
											onPaste={handlePaste}
											charCount={rawText.length}
										/>
									</div>
									{parseErrorKey && (
										<div
											role='alert'
											data-testid='recipe-ai-parse-error'
											className='mb-4 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-text-primary'
										>
											<p className='font-semibold'>
												{t('aiFlowParsingFailed')}
											</p>
											<p className='mt-1'>{t(parseErrorKey)}</p>
											<p className='mt-1 text-text-secondary'>
												{t('aiFlowParseErrorGuidance')}
											</p>
										</div>
									)}

									<motion.button
										type='button'
										data-testid='recipe-ai-parse'
										onClick={handleParse}
										disabled={!rawText.trim()}
										whileHover={rawText.trim() ? BUTTON_HOVER : undefined}
										whileTap={rawText.trim() ? BUTTON_TAP : undefined}
										className={cn(
											'flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-base font-bold transition-all focus-visible:ring-2 focus-visible:ring-brand/50',
											rawText.trim()
												? 'bg-brand text-white shadow-warm hover:bg-brand/90 hover:shadow-glow'
												: 'cursor-not-allowed bg-bg-elevated/50 text-text-muted',
										)}
									>
										<Sparkles className='size-5' />
										{t('aiFlowParseRecipe')}
										{rawText.trim() && (
											<kbd className='ml-2 hidden rounded bg-white/20 px-1.5 py-0.5 text-xs font-normal md:inline-block'>
												{modKey}+↵
											</kbd>
										)}
									</motion.button>
								</motion.div>
							)}

							{/* Manual Entry */}
							{method === 'manual' && (
								<motion.div
									key='manual-method'
									variants={CONTENT_SWITCH_VARIANTS}
									initial='initial'
									animate='animate'
									exit='exit'
									transition={CONTENT_SWITCH_TRANSITION}
								>
									<RecipeFormDetailed
										initialData={initialManualDraft}
										ownerId={!initialDraft ? ownerId : undefined}
										onLocalDraftSaveErrorChange={
											handleManualDraftSaveErrorChange
										}
										onSubmit={async data => {
											setIsPreparingManualReview(true)
											try {
												const parsed = await prepareManualRecipe(data)
												if (!parsed) return
												setRecipe(parsed)
												setPrevStepIds((parsed.steps || []).map(s => s.id))
												setForceRecalculate(true)
												setStep('preview')
												toast.success(t('aiFlowReadyForReview'), {
													description: t('aiFlowPreviewXpDesc'),
												})
											} catch (error) {
												logDevError(
													'Failed to prepare manual recipe images:',
													error,
												)
												toast.error(t('draftReviewImagesFailed'))
											} finally {
												setIsPreparingManualReview(false)
											}
										}}
										onSaveDraft={async data => {
											setIsPreparingManualReview(true)
											try {
												const parsed = await prepareManualRecipe(data)
												if (parsed) await handleSaveDraft(parsed)
											} catch (error) {
												logDevError(
													'Failed to prepare manual recipe images:',
													error,
												)
												toast.error(t('draftReviewImagesFailed'))
											} finally {
												setIsPreparingManualReview(false)
											}
										}}
										isSaving={isSaving}
										isSubmitting={isPublishing || isPreparingManualReview}
										submittingLabel={t('draftReviewImagesUploading')}
										className='-mx-5 -mb-5'
									/>
								</motion.div>
							)}
						</AnimatePresence>
					</motion.div>
				)}

				{/* ── Preview Step ────────────────────────────────── */}
				{step === 'preview' && recipe && (
					<motion.div
						key='preview-step'
						variants={STEP_VARIANTS}
						initial='initial'
						animate='animate'
						exit='exit'
						transition={STEP_TRANSITION}
						className='space-y-5'
					>
						{parserEditorDefaults.length > 0 && (
							<div
								role='status'
								className='rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary'
							>
								{t('aiFlowEditorDefaultNotice', {
									fields: parserDefaultLabels.join(', '),
								})}
							</div>
						)}

						{/* Success Banner */}
						<div className='flex items-center justify-between gap-3.5 rounded-2xl border border-success/20 bg-gradient-to-r from-success/10 to-success/5 px-5 py-4'>
							<div className='flex items-center gap-3.5'>
								<span className='text-3xl'>✨</span>
								<div>
									<strong className='text-sm text-success'>
										{method === 'ai'
											? t('aiFlowParsedSuccess')
											: t('aiFlowReadyForReview')}
									</strong>
									<span className='block text-xs text-text-secondary'>
										{needsRecalculation
											? t('aiFlowSignificantChanges', { pct: changePercent })
											: changePercent > 0
												? t('aiFlowMinorEdits', { pct: changePercent })
												: t('aiFlowReviewAndPublish')}
									</span>
								</div>
							</div>
							{recipe.xpReward && !needsRecalculation && (
								<motion.div
									initial={{ opacity: 0, scale: 0.8 }}
									animate={{ opacity: 1, scale: 1 }}
									transition={TRANSITION_SPRING}
									className='flex items-center gap-2 rounded-xl bg-xp/10 px-4 py-2'
								>
									<span className='text-lg'>⭐</span>
									<div className='text-right'>
										<div className='text-lg font-bold text-xp'>
											+{recipe.xpReward} XP
										</div>
										<div className='text-xs text-text-secondary'>
											{t('aiFlowBadgeCount', {
												count: recipe.detectedBadges.length,
											})}
										</div>
									</div>
								</motion.div>
							)}
							{hasEdited && (
								<div className='flex items-center gap-2 rounded-xl bg-warning/10 px-3 py-2 flex-shrink-0'>
									<AlertTriangle className='size-4 text-warning flex-shrink-0' />
									<span className='text-xs font-medium text-warning whitespace-nowrap'>
										{t('aiFlowRecalculateXp')}
									</span>
								</div>
							)}
						</div>

						{/* Recipe Card */}
						<div className='rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-6 shadow-card'>
							{/* Cover Image */}
							<div className='mb-5'>
								{recipe.coverImageUrl ? (
									<div className='relative'>
										<Image
											src={recipe.coverImageUrl}
											alt={recipe.title}
											width={600}
											height={176}
											className={cn(
												'h-44 w-full rounded-2xl object-cover',
												isUploadingCover && 'opacity-60',
											)}
										/>
										{isUploadingCover && (
											<div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
												<Loader2 className='size-8 animate-spin text-white' />
											</div>
										)}
										<button
											type='button'
											onClick={() =>
												setRecipe({ ...recipe, coverImageUrl: undefined })
											}
											disabled={isUploadingCover}
											aria-label='Remove cover image'
											className='absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-error disabled:opacity-50'
										>
											<X className='size-4' />
										</button>
										<button
											type='button'
											onClick={() => coverImageRef.current?.click()}
											disabled={isUploadingCover}
											className='absolute bottom-3 right-3 flex items-center gap-1.5 rounded-xl bg-black/60 px-3 py-1.5 text-xs font-semibold text-white hover:bg-black/80 disabled:opacity-50'
										>
											<ImagePlus className='size-3.5' />
											{t('aiFlowChange')}
										</button>
									</div>
								) : (
									<button
										type='button'
										onClick={() => coverImageRef.current?.click()}
										disabled={isUploadingCover}
										className='flex h-44 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-bg text-text-secondary transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
									>
										{isUploadingCover ? (
											<>
												<Loader2 className='size-8 animate-spin' />
												<span className='text-sm'>{t('aiFlowUploading')}</span>
											</>
										) : (
											<>
												<ImagePlus className='size-8' />
												<span className='text-sm'>
													{t('aiFlowAddCoverPhoto')}
												</span>
											</>
										)}
									</button>
								)}
								<input
									ref={coverImageRef}
									type='file'
									accept='image/*'
									onChange={handleCoverImageUpload}
									className='hidden'
								/>
							</div>

							{/* Title */}
							<div className='mb-4'>
								<label
									htmlFor='ai-recipe-title'
									className='mb-2 block text-xs font-semibold uppercase tracking-wide text-text-secondary'
								>
									{t('aiFlowRecipeTitle')}
								</label>
								<input
									id='ai-recipe-title'
									type='text'
									value={recipe.title}
									onChange={e =>
										setRecipe({ ...recipe, title: e.target.value })
									}
									className='w-full rounded-xl border-2 border-transparent bg-bg px-4 py-3 text-xl font-bold text-text-primary focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
								/>
							</div>

							{/* Description */}
							<div className='mb-4'>
								<label
									htmlFor='ai-recipe-description'
									className='mb-2 block text-xs font-semibold uppercase tracking-wide text-text-secondary'
								>
									{t('aiFlowDescription')}
								</label>
								<textarea
									id='ai-recipe-description'
									value={recipe.description}
									onChange={e =>
										setRecipe({ ...recipe, description: e.target.value })
									}
									className='min-h-20 w-full resize-y rounded-xl border-2 border-transparent bg-bg px-4 py-3 text-sm text-text-primary focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
								/>
							</div>

							{/* Meta Row */}
							<div className='mb-4 flex flex-wrap gap-2.5'>
								<div className='flex items-center gap-1.5 rounded-xl bg-bg px-2 py-1'>
									<Clock className='size-4 text-text-secondary' />
									<input
										type='text'
										value={recipe.cookTime}
										onChange={e =>
											setRecipe({ ...recipe, cookTime: e.target.value })
										}
										className='w-20 border-none bg-transparent text-xs font-semibold text-text-primary focus:outline-none focus-visible:ring-1 focus-visible:ring-brand/50 rounded'
										placeholder='30 min'
									/>
								</div>
								<div
									className='group relative flex items-center gap-1.5 rounded-xl bg-bg px-3.5 py-2 cursor-help'
									title={t('aiFlowDifficultyTitle')}
								>
									<Signal className='size-4 text-text-secondary' />
									<span className='text-xs font-semibold text-text-primary'>
										{recipe.difficulty}
									</span>
									<Lock className='size-3 text-text-secondary/50' />
								</div>
								<div className='flex items-center gap-1.5 rounded-xl bg-bg px-2 py-1'>
									<Utensils className='size-4 text-text-secondary' />
									<input
										type='number'
										min={1}
										max={50}
										value={recipe.servings}
										onChange={e =>
											setRecipe({
												...recipe,
												servings: parseInt(e.target.value) || 1,
											})
										}
										className='w-12 border-none bg-transparent text-xs font-semibold text-text-primary focus:outline-none focus-visible:ring-1 focus-visible:ring-brand/50 rounded [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
									/>
									<span className='text-xs text-text-secondary'>
										{t('aiFlowServings')}
									</span>
								</div>
								<div className='flex items-center gap-1.5 rounded-xl bg-bg px-2 py-1'>
									<span>🌍</span>
									<Combobox
										value={recipe.cuisine}
										onChange={val => setRecipe({ ...recipe, cuisine: val })}
										onSelect={opt =>
											setRecipe({ ...recipe, cuisine: opt.value })
										}
										options={cuisineOptions}
										placeholder={t('aiFlowCuisine')}
										className='w-24 border-none bg-transparent text-xs font-semibold text-text-primary focus:outline-none focus-visible:ring-1 focus-visible:ring-brand/50 rounded'
									/>
								</div>
							</div>

							{/* Detected Badges */}
							<div className='flex flex-wrap items-center gap-3'>
								<span className='text-xs text-text-secondary'>
									{t('aiFlowPotentialBadges')}
								</span>
								{(recipe.detectedBadges || []).map((badge, i) => (
									<motion.span
										key={i}
										initial={{ opacity: 0, scale: 0.8 }}
										animate={{ opacity: 1, scale: 1 }}
										transition={{ delay: i * 0.1, ...TRANSITION_SPRING }}
										whileHover={BUTTON_SUBTLE_HOVER}
										className='rounded-xl border border-brand/20 bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand cursor-default'
									>
										{badge.emoji} {badge.name}
									</motion.span>
								))}
							</div>
						</div>

						{/* Ingredients Section */}
						<div className='rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-6 shadow-card'>
							<div className='mb-4 flex items-center justify-between'>
								<h3 className='flex items-center gap-2.5 text-lg font-bold text-text-primary'>
									<ShoppingBasket className='size-5 text-brand' />
									{t('aiFlowIngredients')}
								</h3>
								<motion.button
									type='button'
									onClick={addIngredient}
									whileHover={BUTTON_HOVER}
									whileTap={BUTTON_TAP}
									className='flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-brand hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/50'
								>
									<Plus className='size-4' />
									{t('aiFlowAdd')}
								</motion.button>
							</div>
							<div className='space-y-2'>
								<AnimatePresence initial={false}>
									{(recipe.ingredients || []).map(ing => (
										<motion.div
											key={ing.id}
											initial={{ opacity: 0, height: 0, y: -10 }}
											animate={{ opacity: 1, height: 'auto', y: 0 }}
											exit={{ opacity: 0, height: 0, y: -10 }}
											transition={TRANSITION_SPRING}
										>
											<IngredientItem
												ingredient={ing}
												onRemove={() => removeIngredient(ing.id)}
												onUpdate={updates => updateIngredient(ing.id, updates)}
											/>
										</motion.div>
									))}
								</AnimatePresence>
							</div>
						</div>

						{/* Steps Section */}
						<div className='rounded-2xl border border-border-subtle/80 bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-6 shadow-card'>
							<div className='mb-4 flex items-center justify-between'>
								<div className='flex items-center gap-4'>
									<h3 className='flex items-center gap-2.5 text-lg font-bold text-text-primary'>
										<ListOrdered className='size-5 text-brand' />
										{t('aiFlowInstructions')}
									</h3>
									{recipe && recipe.steps.length > 0 && (
										<button
											type='button'
											onClick={() => {
												const previewRecipe = parsedRecipeToRecipe(recipe)
												useCookingStore
													.getState()
													.startPreviewCooking(previewRecipe)
												useUiStore.getState().expandCookingPanel()
											}}
											className='flex items-center gap-1.5 rounded-md text-sm font-medium text-brand/70 transition-colors hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											<Play className='size-3.5' />
											{t('previewCooking')}
										</button>
									)}
								</div>
								<motion.button
									type='button'
									onClick={addStep}
									whileHover={BUTTON_HOVER}
									whileTap={BUTTON_TAP}
									className='flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-brand hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/50'
								>
									<Plus className='size-4' />
									{t('aiFlowAddStep')}
								</motion.button>
							</div>
							<Reorder.Group
								axis='y'
								values={recipe.steps || []}
								onReorder={newSteps => {
									setRecipe({
										...recipe,
										steps: newSteps,
									})
								}}
								className='space-y-3'
							>
								{(recipe.steps || []).map((s, i) => (
									<Reorder.Item
										key={s.id}
										value={s}
										className='cursor-grab active:cursor-grabbing'
									>
										<StepItem
											step={s}
											index={i}
											onRemove={() => removeStep(s.id)}
											onUpdate={updates => updateStep(s.id, updates)}
										/>
									</Reorder.Item>
								))}
							</Reorder.Group>
						</div>

						{/* Publish Action */}
						<div className='sticky bottom-5 pt-4'>
							<motion.button
								type='button'
								data-testid='recipe-ai-preview-xp'
								onClick={handlePreviewXp}
								disabled={isCalculatingXp}
								whileHover={isCalculatingXp ? {} : BUTTON_HOVER}
								whileTap={isCalculatingXp ? {} : BUTTON_TAP}
								className='flex w-full items-center justify-center gap-3 rounded-2xl bg-brand py-4.5 shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-70 focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{isCalculatingXp ? (
									<>
										<Loader2 className='size-5 text-white animate-spin' />
										<span className='text-base font-bold text-white'>
											{t('aiFlowCalculatingXp')}
										</span>
									</>
								) : (
									<>
										<span className='text-base font-bold text-white'>
											{hasEdited
												? t('aiFlowRecalculatePublish')
												: t('aiFlowPreviewPublish')}
										</span>
										{recipe.xpReward && !hasEdited ? (
											<span className='rounded-xl bg-white/20 px-3 py-1 text-sm font-bold tracking-tight text-white'>
												{recipe.xpReward} XP
											</span>
										) : (
											<Sparkles className='size-5 text-white' />
										)}
										<kbd className='hidden rounded bg-white/20 px-1.5 py-0.5 text-xs font-normal text-white/80 md:inline-block'>
											{modKey}+↵
										</kbd>
									</>
								)}
							</motion.button>
						</div>
					</motion.div>
				)}
			</AnimatePresence>

			{/* Parsing Overlay */}
			<AnimatePresence>
				{step === 'parsing' && (
					<RecipeParsingOverlay onCancel={cancelRecipeParse} />
				)}
			</AnimatePresence>

			{/* XP Preview Modal */}
			<AnimatePresence>
				{step === 'xp-preview' && recipe && xpBreakdown && (
					<XpPreviewModal
						recipe={recipe}
						xpBreakdown={xpBreakdown}
						onBack={() => setStep('preview')}
						onPublish={handlePublish}
						isPublishing={isPublishing}
					/>
				)}
			</AnimatePresence>
			<OverlayLoader isOpen={isPublishing} message={t('aiFlowPublishing')} />
			<AlertDialog
				open={showUnsavedDraftExit}
				onOpenChange={setShowUnsavedDraftExit}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t('manualDraftExitTitle')}</AlertDialogTitle>
						<AlertDialogDescription>
							{t('manualDraftExitDescription')}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t('manualDraftStay')}</AlertDialogCancel>
						<AlertDialogAction
							className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
							onClick={event => {
								event.preventDefault()
								setShowUnsavedDraftExit(false)
								onBack?.()
							}}
						>
							{t('manualDraftLeave')}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	)
}

// ============================================
// RE-EXPORTS (barrel compatibility)
// ============================================

export type {
	ParsedRecipe,
	XpBreakdown,
	Ingredient,
	RecipeStep,
} from '@/lib/types/recipeCreate'
export type { RecipeCreateAiFlowProps }
