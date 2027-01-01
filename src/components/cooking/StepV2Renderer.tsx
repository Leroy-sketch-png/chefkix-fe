'use client'

import { createContext, memo, useContext, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { motion, AnimatePresence } from 'framer-motion'
import {
	Lightbulb,
	AlertTriangle,
	Target,
	ListChecks,
	ChefHat,
	Timer,
	Eye,
	ChevronDown,
	ChevronUp,
	Wrench,
} from 'lucide-react'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'
import { reviewedCurrentCitrusInstruction } from '@/lib/cooking/applied-remaining-instructions'
import { localizedStepText } from '@/lib/cooking/localized-step'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { TRANSITION_SMOOTH } from '@/lib/motion'
import type { Step, Ingredient } from '@/lib/types/recipe'
import { useRuntimePreferences } from '@/components/providers/RuntimePreferencesProvider'
import { getSavedUseIngredientDisplay } from '@/lib/saved-use-source-translation'
import type { CookChoiceAdjustment } from '@/store/cookingStore'
import { CookChoiceAdjustmentSummary } from './CookChoiceAdjustmentSummary'
import { SavedUseSourceText } from './SavedUseSourceText'

/**
 * StepV2Renderer — Goal-oriented step display with 3 rendering modes
 *
 * Modes:
 * - "full" (default): All V2 fields visible with collapsible sections
 * - "quick": Action line + timer only, single-line per step
 * - "kitchen": Action in 28px+ text, timer in 48px+ text (arm's length readable)
 *
 * V2 fields rendered (when available):
 * - goal: What this step achieves (shown prominently)
 * - microSteps: Atomic action breakdown
 * - visualCues: What it should look like when done
 * - commonMistake: Warning about what to avoid
 * - chefTip: Pro tip from the chef
 * - techniqueExplanation: Deep dive into the technique
 * - equipmentNeeded: Tools required for this step
 * - estimatedHandsOnTime: How long this actually takes
 *
 * Backwards compatible: Gracefully falls back to V1 rendering when V2 fields missing
 */

export type StepRenderMode = 'full' | 'quick' | 'kitchen'

interface StepV2RendererProps {
	step: Step
	recipeTitle?: string
	recipeDescription?: string
	swapMeasure?: { quantity: number | string; unit: string } | null
	mode: StepRenderMode
	totalSteps: number
	cookChoiceActions?: Array<{
		originalIngredient: string
		substituteIngredient: string
		inlineAction?: {
			screenedSource?: boolean
			amount: string | null
			change?: string
			action: string
			continuation?: boolean
			verifiedFilling?: boolean
		}
		modelNote?: string
		adaptedFromStepNumber?: number
		adjustment?: CookChoiceAdjustment
		savedUseContext?: string
		cookOwned?: boolean
		authoredVariation?: {
			id: string
			originalForm: string
			alternativeForm: string
			instruction: string
			authorName: string
		}
	}>
	onUndoCookChoice?: (originalIngredient: string) => void
	timerComponent?: React.ReactNode // External timer component to render
	ingredientChecklistComponent?: React.ReactNode // External ingredient checklist
	className?: string
}

const RecipeTextContext = createContext<{
	swapMeasure?: StepV2RendererProps['swapMeasure']
	title?: string
	description?: string
}>({})
function useRecipeStepText() {
	const { title, description } = useContext(RecipeTextContext)
	return (text: string, locale: string) =>
		localizedStepText(text, locale, title, description)
}

// Only replace the visible recipe heading when we can render the complete,
// reviewed instruction. The original remains available in the disclosure.
function useReviewedCurrentInstruction(
	step: Step,
	choices: StepV2RendererProps['cookChoiceActions'],
) {
	const locale = useLocale()
	const localize = useRecipeStepText()
	const { title, swapMeasure } = useContext(RecipeTextContext)
	const choice = choices?.length === 1 ? choices[0] : null
	if (
		!choice ||
		hasBatterLiquidConflict(
			choice.originalIngredient,
			choice.substituteIngredient,
			step.description,
		)
	)
		return null
	const normalizeIngredient = (value: string) =>
		value
			.normalize('NFC')
			.trim()
			.replace(/^fresh\s+/iu, '')
			.toLowerCase()
	const ingredient = swapMeasure !== undefined ? swapMeasure : step.ingredients?.find(
		item =>
			normalizeIngredient(item.name) ===
			normalizeIngredient(choice.originalIngredient),
	)
	const reviewed = reviewedCurrentCitrusInstruction(
		localize(step.description, locale),
		locale,
		choice.originalIngredient,
		choice.substituteIngredient,
		{
			recipeTitle: title ?? '',
			step: step.description,
			amount: String(ingredient?.quantity ?? ''),
			unit: ingredient?.unit ?? '',
		},
	)
	// Restored choices can have measured guidance even when the prose omits the ingredient.
	if (reviewed) return reviewed
	const action = choice.inlineAction
	return choice.cookOwned && !choice.adjustment && !action?.continuation &&
		action?.screenedSource && action.amount && action.change && !action.verifiedFilling
		? action.action
		: null
}

const StepInstruction = ({
	step,
	cookChoiceActions = [],
	onUndoCookChoice,
	className,
}: {
	step: Step
	cookChoiceActions?: StepV2RendererProps['cookChoiceActions']
	onUndoCookChoice?: StepV2RendererProps['onUndoCookChoice']
	className: string
}) => {
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const t = useTranslations('cooking')
	const reviewedInstruction = useReviewedCurrentInstruction(
		step,
		cookChoiceActions,
	)
	const continuation =
		cookChoiceActions.length === 1 ? cookChoiceActions[0] : null
	if (reviewedInstruction && continuation) {
		return (
			<div className='space-y-2' data-testid='cook-choice-step-instruction'>
				<p className={className} data-testid='accepted-swap-action-text'>
					{reviewedInstruction}
				</p>
				{continuation.inlineAction?.amount && (
					<p
						className='text-sm font-semibold text-text-primary'
						data-testid='accepted-swap-amount'
					>
						{continuation.inlineAction.amount}
					</p>
				)}
				{continuation.inlineAction?.change && (
					<p
						className='text-sm text-text-primary'
						data-testid='accepted-swap-change'
					>
						{continuation.inlineAction.change}
					</p>
				)}
				{continuation.adjustment && !continuation.inlineAction && (
					<CookChoiceAdjustmentSummary
						adjustment={continuation.adjustment}
						showTimerDisclosure={continuation.cookOwned}
					/>
				)}
				{continuation.inlineAction?.action &&
					continuation.inlineAction.action !== reviewedInstruction && (
						<p
							className='text-sm text-text-secondary'
							data-testid='accepted-swap-action-detail'
						>
							{continuation.inlineAction.action}
						</p>
					)}
				{continuation.cookOwned && onUndoCookChoice && (
					<button
						type='button'
						className='min-h-9 text-sm font-medium text-brand underline underline-offset-2'
						onClick={() => onUndoCookChoice(continuation.originalIngredient)}
					>
						{t('undoCookChoice')}
					</button>
				)}
				<details className='text-sm text-text-secondary'>
					<summary className='min-h-11 cursor-pointer py-2 font-medium text-brand'>
						{t('originalRecipeInstruction')}
					</summary>
					<p data-testid='step-renderer-instruction'>
						{localizedStepText(step.description, locale)}
					</p>
				</details>
			</div>
		)
	}
	if (continuation?.inlineAction?.continuation) {
		return (
			<div className='space-y-2'>
				<p className={className} data-testid='accepted-swap-action-text'>
					{continuation.inlineAction.action}
				</p>
				{continuation.cookOwned && onUndoCookChoice && (
					<button
						type='button'
						className='min-h-9 text-sm font-medium text-brand underline underline-offset-2'
						onClick={() => onUndoCookChoice(continuation.originalIngredient)}
					>
						{t('undoCookChoice')}
					</button>
				)}
			</div>
		)
	}
	if (cookChoiceActions.length === 0) {
		return (
			<p className={className} data-testid='step-renderer-instruction'>
				{localizedStepText(step.description, locale)}
			</p>
		)
	}

	const adapted =
		continuation?.inlineAction &&
		(continuation.inlineAction.verifiedFilling ||
			(continuation.cookOwned && continuation.adjustment)) &&
		!hasBatterLiquidConflict(
			continuation.originalIngredient,
			continuation.substituteIngredient,
			step.description,
		)
			? adaptedDisplayInstruction(
					step.description,
					locale,
					continuation.originalIngredient,
					continuation.substituteIngredient,
				)
			: null
	return (
		<div
			className='mx-auto max-w-2xl space-y-2'
			data-testid='cook-choice-step-instruction'
		>
			{cookChoiceActions.map(choice =>
				hasBatterLiquidConflict(
					choice.originalIngredient,
					choice.substituteIngredient,
					step.description,
				) ? (
					<div
						key={`${choice.originalIngredient}:${choice.substituteIngredient}`}
						className='space-y-1 text-sm text-text-secondary'
					>
						<p>
							{t('recordedBatterChoiceTitle', {
								original: getSavedUseIngredientDisplay(
									locale,
									choice.originalIngredient,
									key => t(key),
								),
								substitute: getSavedUseIngredientDisplay(
									locale,
									choice.substituteIngredient,
									key => t(key),
								),
							})}
						</p>
						<p>{t('batterChoiceConflict')}</p>
						{choice.cookOwned && onUndoCookChoice && (
							<button
								type='button'
								className='min-h-9 text-sm font-medium text-brand underline underline-offset-2'
								onClick={() => onUndoCookChoice(choice.originalIngredient)}
							>
								{t('undoCookChoice')}
							</button>
						)}
					</div>
				) : (
					<div
						key={`${choice.originalIngredient}:${choice.substituteIngredient}`}
						className='space-y-1'
					>
						{choice.cookOwned && (
							<p className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
								{t('cookChoiceByCookLabel')}
							</p>
						)}
						{choice.adaptedFromStepNumber != null && (
							<p className='text-xs font-semibold uppercase tracking-wide text-brand'>
								{t('cookChoiceAdaptedFromStep', {
									step: choice.adaptedFromStepNumber,
								})}
							</p>
						)}
						{choice.authoredVariation && (
							<div className='rounded-lg border border-border-subtle bg-bg-card/60 p-3 text-left'>
								<p className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
									{t('authoredVariationLabel')} ·{' '}
									{t('authoredVariationBy', {
										author: choice.authoredVariation.authorName,
									})}
								</p>
								<p className='mt-1 text-sm font-medium text-text-primary'>
									{choice.authoredVariation.originalForm} →{' '}
									{choice.authoredVariation.alternativeForm}
								</p>
								<p className='mt-1 whitespace-pre-line text-sm text-text-secondary'>
									{localizedStepText(
										choice.authoredVariation.instruction,
										locale,
									)}
								</p>
							</div>
						)}
						<p className={cn(className, 'font-semibold')}>
							{adapted ?? (choice.inlineAction
								? reviewedCurrentCitrusInstruction(
									localizedStepText(step.description, locale), locale,
									choice.originalIngredient, choice.substituteIngredient,
								)
								: null) ??
								t(
									choice.inlineAction
										? 'cookChoiceGuidedInstruction'
										: choice.cookOwned
											? 'cookChoiceActionInstruction'
											: 'cookChoiceSelectedAlternativeInstruction',
									{
										substitute: getSavedUseIngredientDisplay(
											locale,
											choice.substituteIngredient,
											key => t(key),
										),
										original: getSavedUseIngredientDisplay(
											locale,
											choice.originalIngredient,
											key => t(key),
										),
									},
								)}
						</p>
						{choice.inlineAction && (
							<div
								className='space-y-1 rounded-lg border border-brand/20 bg-brand/5 p-3 text-left'
								data-testid='accepted-swap-action'
							>
								{choice.inlineAction.amount && (
									<p
										className='text-sm font-semibold text-text-primary'
										data-testid='accepted-swap-amount'
									>
										{choice.inlineAction.amount}
									</p>
								)}
								{choice.inlineAction.change && (
									<p className='text-sm text-text-primary'>
										{choice.inlineAction.change}
									</p>
								)}
								<p
									className='text-sm text-text-secondary'
									data-testid='accepted-swap-action-text'
								>
									{reviewedCurrentCitrusInstruction(
										localizedStepText(step.description, locale), locale,
										choice.originalIngredient, choice.substituteIngredient,
									) ?? choice.inlineAction.action}
								</p>
							</div>
						)}
						{choice.modelNote &&
							!(choice.cookOwned && (choice.adjustment || choice.inlineAction)) && (
							<div className='rounded-lg border border-border-subtle bg-bg-elevated/60 p-3 text-left'>
								<p className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
									{t('cookChoiceModelNoteUnverifiedLabel')}
								</p>
								<p className='mt-1 whitespace-pre-line text-sm text-text-secondary'>
									{choice.modelNote}
								</p>
							</div>
						)}
						{choice.savedUseContext && (
							<div className='rounded-lg border border-border-subtle bg-bg-card/60 p-3'>
								<p className='text-xs font-semibold text-text-secondary'>
									{t('savedUseContextLabel')}
								</p>
								<SavedUseSourceText
									value={choice.savedUseContext}
									field='context'
									className='mt-1 text-sm text-text-secondary'
								/>
								<p className='mt-1 text-xs text-text-muted'>
									{t('savedUseContextDisclosure')}
								</p>
							</div>
						)}
						{choice.adjustment && (
							<CookChoiceAdjustmentSummary
								adjustment={choice.adjustment}
								showTimerDisclosure={choice.cookOwned}
							/>
						)}
						{choice.cookOwned && onUndoCookChoice && (
							<button
								type='button'
								className='min-h-9 text-sm font-medium text-brand underline underline-offset-2'
								onClick={() => onUndoCookChoice(choice.originalIngredient)}
							>
								{t('undoCookChoice')}
							</button>
						)}
					</div>
				),
			)}
			{adapted ? (
				<details className='text-sm text-text-secondary'>
					<summary className='min-h-11 cursor-pointer py-2 font-medium text-brand'>
						{t('originalRecipeInstruction')}
					</summary>
					<p data-testid='step-renderer-instruction'>
						{localizedStepText(step.description, locale)}
					</p>
				</details>
			) : (
				<p
					className={cn(className, 'font-normal opacity-80')}
					data-testid='step-renderer-instruction'
				>
					<span className='font-semibold'>
						{t('originalRecipeInstruction')}:{' '}
					</span>
					{localizedStepText(step.description, locale)}
				</p>
			)}
		</div>
	)
}

const StepMedia = ({
	step,
	autoPlay = false,
	controls = false,
	className,
}: {
	step: Step
	autoPlay?: boolean
	controls?: boolean
	className?: string
}) => {
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const [videoFailed, setVideoFailed] = useState(false)
	const [imageFailed, setImageFailed] = useState(false)
	const showVideo = Boolean(step.videoUrl && !videoFailed)
	const showImage = Boolean(!showVideo && step.imageUrl && !imageFailed)

	if (!showVideo && !showImage) return null

	return (
		<div
			data-testid='step-media-frame'
			className={cn(
				'relative mx-auto aspect-video max-h-[min(24dvh,12rem)] w-full max-w-2xl overflow-hidden rounded-2xl shadow-warm',
				className,
			)}
		>
			{showVideo ? (
				<video
					src={step.videoUrl}
					poster={step.videoThumbnailUrl || undefined}
					controls={controls}
					autoPlay={autoPlay}
					loop
					muted
					playsInline
					className='h-full w-full object-cover'
					onError={() => setVideoFailed(true)}
				/>
			) : (
				<Image
					src={step.imageUrl!}
					alt={localizedStepText(step.title || step.description, locale)}
					fill
					sizes='(max-width: 768px) 100vw, 672px'
					className='object-cover'
					onError={() => setImageFailed(true)}
				/>
			)}
		</div>
	)
}

// Collapsible section wrapper
const CollapsibleSection = ({
	title,
	icon: Icon,
	children,
	defaultOpen = false,
	variant = 'default',
}: {
	title: string
	icon: typeof Lightbulb
	children: React.ReactNode
	defaultOpen?: boolean
	variant?: 'default' | 'warning' | 'tip'
}) => {
	const [isOpen, setIsOpen] = useState(defaultOpen)

	const variantStyles = {
		default: 'border-border-subtle bg-bg-card',
		warning: 'border-warning/30 bg-warning/10',
		tip: 'border-success/30 bg-success/5',
	}

	const iconColors = {
		default: 'text-text-muted',
		warning: 'text-warning',
		tip: 'text-success',
	}

	return (
		<div
			className={cn(
				'overflow-hidden rounded-xl border transition-all',
				variantStyles[variant],
			)}
		>
			<button
				type='button'
				onClick={() => setIsOpen(!isOpen)}
				aria-expanded={isOpen}
				className='flex w-full items-center justify-between p-3 text-left'
			>
				<div className='flex items-center gap-2'>
					<Icon className={cn('size-4', iconColors[variant])} />
					<span className='text-sm font-medium text-text-primary'>{title}</span>
				</div>
				{isOpen ? (
					<ChevronUp className='size-4 text-text-muted' />
				) : (
					<ChevronDown className='size-4 text-text-muted' />
				)}
			</button>
			<AnimatePresence>
				{isOpen && (
					<motion.div
						initial={{ height: 0, opacity: 0 }}
						animate={{ height: 'auto', opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={TRANSITION_SMOOTH}
						className='overflow-hidden'
					>
						<div className='border-t border-border-subtle p-3'>{children}</div>
					</motion.div>
				)}
			</AnimatePresence>
		</div>
	)
}

// Check if step has V2 enriched fields
function hasV2Fields(step: Step): boolean {
	return !!(
		step.goal ||
		step.microSteps?.length ||
		step.visualCues ||
		step.commonMistake ||
		step.chefTip ||
		step.techniqueExplanation ||
		step.equipmentNeeded?.length ||
		step.estimatedHandsOnTime
	)
}

// Full mode renderer - all fields with collapsible sections
const FullModeRenderer = ({
	step,
	cookChoiceActions,
	onUndoCookChoice,
	timerComponent,
	ingredientChecklistComponent,
}: {
	step: Step
	cookChoiceActions?: StepV2RendererProps['cookChoiceActions']
	onUndoCookChoice?: StepV2RendererProps['onUndoCookChoice']
	timerComponent?: React.ReactNode
	ingredientChecklistComponent?: React.ReactNode
}) => {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const hasEnrichments = hasV2Fields(step)
	const reviewedInstruction = useReviewedCurrentInstruction(step, cookChoiceActions)

	return (
		<div className='space-y-4'>
			{/* Step Title */}
			<h3 className='break-words text-xl font-bold leading-snug text-text-primary md:text-2xl'>
				{t('step', { stepNum: step.stepNumber })}
				{!reviewedInstruction && step.title && step.title !== step.description && (
					<>: {localizedStepText(step.title, locale)}</>
				)}
			</h3>

			{/* Goal (V2) - prominent display */}
			{!reviewedInstruction && step.goal && (
				<div className='flex items-start gap-3 rounded-xl border border-brand/20 bg-brand/5 p-3'>
					<Target className='mt-0.5 size-5 shrink-0 text-brand' />
					<div>
						<p className='text-xs font-semibold uppercase tracking-wide text-brand'>
							{t('stepGoalLabel')}
						</p>
						<p className='break-words leading-relaxed text-text-primary'>
							{localizedStepText(step.goal, locale)}
						</p>
					</div>
				</div>
			)}

			{/* Main Description */}
			<StepInstruction
				step={step}
				cookChoiceActions={cookChoiceActions}
				onUndoCookChoice={onUndoCookChoice}
				className='max-w-[72ch] break-words text-lg font-medium leading-relaxed text-text-primary md:text-xl'
			/>
			<StepMedia
				key={`${step.videoUrl ?? ''}:${step.imageUrl ?? ''}`}
				step={step}
				controls
			/>

			{/* Micro-Steps (V2) */}
			{!reviewedInstruction && step.microSteps && step.microSteps.length > 0 && (
					<div className='rounded-xl border border-border-subtle bg-bg-card p-3'>
						<div className='mb-3 flex items-center gap-2'>
							<ListChecks className='size-4 text-text-muted' />
							<span className='text-sm font-semibold text-text-primary'>
								{t('stepByStepLabel')}
							</span>
						</div>
						<ol className='space-y-2'>
							{step.microSteps.map((microStep, idx) => (
								<li
									key={idx}
									className='flex items-start gap-3 text-sm text-text-secondary'
								>
									<span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand'>
										{idx + 1}
									</span>
									<span className='break-words leading-relaxed'>
										{localizedStepText(microStep, locale)}
									</span>
								</li>
							))}
						</ol>
					</div>
				)}

			{/* Keep timing and doneness cues together, wrapping in narrow panels. */}
			{(timerComponent ||
				step.visualCues ||
				step.commonMistake ||
				step.chefTip ||
				step.tips) && (
				<div className='flex flex-wrap items-start gap-3'>
					{timerComponent && (
						<div className='min-w-0 flex-1 basis-64'>{timerComponent}</div>
					)}

					{/* Visual Cues (V2) */}
					{step.visualCues && (
						<div className='flex min-w-0 flex-1 basis-64 items-start gap-3 rounded-xl border border-success/30 bg-success/5 p-3'>
							<Eye className='mt-0.5 size-5 shrink-0 text-success' />
							<div>
								<p className='text-xs font-semibold uppercase tracking-wide text-success'>
									{t('lookForLabel')}
								</p>
								<p className='break-words leading-relaxed text-success'>
									{localizedStepText(step.visualCues, locale)}
								</p>
							</div>
						</div>
					)}

					{/* Common Mistake (V2) */}
					{step.commonMistake && (
						<div className='flex min-w-0 flex-1 basis-64 items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3'>
							<AlertTriangle className='mt-0.5 size-5 shrink-0 text-warning' />
							<div>
								<p className='text-xs font-semibold uppercase tracking-wide text-warning-vivid'>
									{t('avoidMistakeLabel')}
								</p>
								<p className='break-words leading-relaxed text-warning-vivid'>
									{localizedStepText(step.commonMistake, locale)}
								</p>
							</div>
						</div>
					)}

					{/* Chef Tip / Tips */}
					{(step.chefTip || step.tips) && (
						<div className='flex min-w-0 flex-1 basis-64 items-start gap-3 rounded-xl bg-bonus/10 p-3'>
							<Lightbulb className='mt-0.5 size-5 shrink-0 text-bonus' />
							<p className='break-words leading-relaxed text-bonus'>
								{localizedStepText(step.chefTip || step.tips || '', locale)}
							</p>
						</div>
					)}
				</div>
			)}

			{/* Collapsible enrichments */}
			{hasEnrichments && (
				<div className='space-y-2'>
					{/* Technique Explanation */}
					{step.techniqueExplanation && (
						<CollapsibleSection
							title={t('techniqueDeepDive')}
							icon={ChefHat}
							variant='tip'
						>
							<p className='text-sm text-success'>
								{localizedStepText(step.techniqueExplanation, locale)}
							</p>
						</CollapsibleSection>
					)}

					{/* Equipment Needed */}
					{step.equipmentNeeded && step.equipmentNeeded.length > 0 && (
						<CollapsibleSection title={t('equipmentNeeded')} icon={Wrench}>
							<div className='flex flex-wrap gap-2'>
								{step.equipmentNeeded.map((item, idx) => (
									<span
										key={idx}
										className='rounded-full bg-bg-elevated px-3 py-1 text-xs text-text-secondary'
									>
										{localizedStepText(item, locale)}
									</span>
								))}
							</div>
						</CollapsibleSection>
					)}

					{/* Estimated Time */}
					{step.estimatedHandsOnTime && (
						<div className='flex items-center justify-center gap-2 text-sm text-text-muted'>
							<Timer className='size-4' />
							<span>
								~{Math.ceil(step.estimatedHandsOnTime / 60)} {t('minHandsOn')}
							</span>
						</div>
					)}
				</div>
			)}

			{/* Ingredients Checklist */}
			{ingredientChecklistComponent}
		</div>
	)
}

// Quick mode renderer - minimal, single-line focus
const QuickModeRenderer = ({
	step,
	cookChoiceActions,
	onUndoCookChoice,
	timerComponent,
}: {
	step: Step
	cookChoiceActions?: StepV2RendererProps['cookChoiceActions']
	onUndoCookChoice?: StepV2RendererProps['onUndoCookChoice']
	timerComponent?: React.ReactNode
}) => {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const reviewedInstruction = useReviewedCurrentInstruction(step, cookChoiceActions)
	return (
		<div className='space-y-4'>
			{/* Compact header */}
			<div className='text-center'>
				<span className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
					{t('step', { stepNum: step.stepNumber })}
				</span>
				{!reviewedInstruction && <h3 className='text-lg font-bold text-text-primary'>
						{localizedStepText(step.title || step.description, locale)}
				</h3>}
			</div>

			{/* Action line only */}
			<StepInstruction
				step={step}
				cookChoiceActions={cookChoiceActions}
				onUndoCookChoice={onUndoCookChoice}
				className='text-center text-base leading-relaxed text-text-secondary'
			/>

			{/* Timer (compact) */}
			{timerComponent}

			{/* Quick tip if available */}
			{(step.chefTip || step.tips) && (
				<p className='mx-auto max-w-md text-center text-sm text-bonus'>
					💡 {localizedStepText(step.chefTip || step.tips || '', locale)}
				</p>
			)}
		</div>
	)
}

// Kitchen distance mode - large text, arm's length readable
const KitchenModeRenderer = ({
	step,
	cookChoiceActions,
	onUndoCookChoice,
	totalSteps,
	timerComponent,
}: {
	step: Step
	cookChoiceActions?: StepV2RendererProps['cookChoiceActions']
	onUndoCookChoice?: StepV2RendererProps['onUndoCookChoice']
	totalSteps: number
	timerComponent?: React.ReactNode
}) => {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const reviewedInstruction = useReviewedCurrentInstruction(step, cookChoiceActions)
	const { preferences, isReady: preferencesReady } = useRuntimePreferences()
	return (
		<div className='space-y-3 sm:space-y-6'>
			{/* Keep progress and the cooking action as separate, readable values. */}
			<div className='text-center'>
				<p className='text-sm font-semibold text-text-muted sm:text-base'>
					{t('cpStep', { current: step.stepNumber, total: totalSteps })}
				</p>
				{!reviewedInstruction && <h2 className='mt-1 font-display text-2xl font-bold text-brand sm:text-3xl md:text-4xl'>
						{localizedStepText(step.title || step.description, locale)}
				</h2>}
			</div>

			{/* Goal if available - very prominent */}
			{!reviewedInstruction && step.goal && (
				<div className='rounded-2xl bg-brand/10 p-6 text-center'>
					<p className='text-2xl font-semibold text-brand md:text-3xl'>
						{localizedStepText(step.goal, locale)}
					</p>
				</div>
			)}

			{/* Main instruction - LARGE */}
			<StepInstruction
				step={step}
				cookChoiceActions={cookChoiceActions}
				onUndoCookChoice={onUndoCookChoice}
				className='text-center text-xl font-medium leading-snug text-text-primary sm:text-2xl sm:leading-relaxed md:text-3xl'
			/>
			<StepMedia
				key={`${step.videoUrl ?? ''}:${step.imageUrl ?? ''}`}
				step={step}
				autoPlay={preferencesReady && preferences.autoPlayVideos}
			/>

			{/* Timer - extra large */}
			{timerComponent}

			{/* Visual cue - important at distance */}
			{step.visualCues && (
				<div className='rounded-2xl border-2 border-success/40 bg-success/5 p-6 text-center'>
					<Eye className='mx-auto mb-2 size-8 text-success' />
					<p className='text-xl text-success md:text-2xl'>
						{localizedStepText(step.visualCues, locale)}
					</p>
				</div>
			)}

			{/* Warning - important at distance */}
			{step.commonMistake && (
				<div className='rounded-2xl border-2 border-warning/40 bg-warning/10 p-6 text-center'>
					<AlertTriangle className='mx-auto mb-2 size-8 text-warning' />
					<p className='text-xl text-warning-vivid md:text-2xl'>
						{localizedStepText(step.commonMistake, locale)}
					</p>
				</div>
			)}
		</div>
	)
}

// Display-only adaptation; recipe data and choice identities stay untouched.
export function adaptedDisplayInstruction(
	description: string,
	locale: string,
	original: string,
	substitute: string,
): string | null {
	// Insert tofu preparation at the reviewed filling's explicit mix
	// sentence, after any preceding cabbage preparation. Never rewrite a
	// separate, conditional, negated, or multiply-mentioned ingredient.
	const tofuCandidate = !(
		original.trim().toLowerCase() !== 'ground pork' ||
		!['tofu', 'firm tofu', 'extra firm tofu', 'extra-firm tofu'].includes(
			substitute.trim().toLowerCase(),
		) ||
		!['cabbage', 'garlic', 'ginger'].every(word =>
			new RegExp(`\\b${word}\\b`, 'iu').test(description),
		) ||
		/\b(?:no|not|never|if|unless|or|optional|instead|without|skip|omit|cannot|separate|separately|reserve|later|before|after)\b|\b\w+n['’]t\b/iu.test(
			description,
		)
	)
	if (!tofuCandidate) {
		// Continue below with the general single-ingredient adaptation.
	} else {
	const mix =
		/(^|[.!?]\s+)(Mix\s+(?:with\s+)?)(ground pork|pork mince|minced pork|pork)\b/giu
	const matches = [...description.matchAll(mix)]
	if (
		matches.length !== 1 ||
		(description.match(/\bpork\b/giu)?.length ?? 0) !== 1
	)
		return null
	const localized = localizedStepText(description, locale)
	const generic = substitute.trim().toLowerCase() === 'tofu'
	const extraFirm = substitute.trim().toLowerCase().startsWith('extra')
	if (locale.split('-')[0] === 'vi' && localized !== description) {
		const viMix =
			/(^|[.!?]\s+)(Trộn\s+(?:với\s+)?)(thịt heo xay|thịt heo|thịt lợn xay|thịt lợn)(?=\s|,|\.)/u
		if (!viMix.test(localized)) return null
		const identity = generic
			? 'đậu phụ'
			: extraFirm
				? 'đậu phụ rất cứng'
				: 'đậu phụ cứng'
		const preparation = generic ? 'Chỉ dùng nếu đậu phụ chắc. ' : ''
		return localized.replace(
			viMix,
			`$1${preparation}Để ráo, bóp vụn ${identity}. $2${identity}`,
		)
	}
	const identity = generic
		? 'tofu'
		: extraFirm
			? 'extra-firm tofu'
			: 'firm tofu'
	const preparation = generic ? 'Use only if the tofu is firm. ' : ''
	const tofuInstruction = description.replace(
		mix,
		`$1${preparation}Drain and crumble the ${identity}. $2${identity}`,
	)
	if (tofuInstruction !== description) return tofuInstruction
	}

	// General single-ingredient adaptation: only rewrite a single, positive
	// mention in the active step. Conditional, negated, sequencing, and
	// multi-mention instructions remain unchanged and keep the original visible.
	const escapedOriginal = original.trim().replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	const mention = new RegExp(`\\b${escapedOriginal}\\b`, 'giu')
	const mentions = description.match(mention)
	if (
		!escapedOriginal ||
		!mentions ||
		mentions.length !== 1 ||
		/\b(?:no|not|never|if|unless|or|optional|instead|without|skip|omit|cannot|separate|separately|reserve|later|before|after)\b|\b\w+n['’]t\b/iu.test(description)
	)
		return null
	const displaySubstitute = substitute.trim()
	const displayOriginal = original.trim()
	if (!displaySubstitute || !displayOriginal) return null
	const genericInstruction =
		locale.split('-')[0] === 'vi'
			? `Ở bước này, dùng ${displaySubstitute} thay cho ${displayOriginal}.`
			: `For this step, use ${displaySubstitute} in place of ${displayOriginal}.`
	return genericInstruction
}

const CompactModeRenderer = ({
	step,
	cookChoiceActions = [],
	onUndoCookChoice,
	timerComponent,
	ingredientChecklistComponent,
}: Omit<StepV2RendererProps, 'mode' | 'totalSteps' | 'className'>) => {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const localizedStepText = useRecipeStepText()
	const reviewedInstruction = useReviewedCurrentInstruction(step, cookChoiceActions)
	const choice = cookChoiceActions.length === 1 ? cookChoiceActions[0] : null
	const guided =
		choice?.inlineAction &&
		!hasBatterLiquidConflict(
			choice.originalIngredient,
			choice.substituteIngredient,
			step.description,
		)
			? choice
			: null
	const displayIngredient = (name: string) =>
		getSavedUseIngredientDisplay(locale, name, key => t(key))
	const original = localizedStepText(step.description, locale)
	const adapted = guided
		? adaptedDisplayInstruction(
				step.description,
				locale,
				guided.originalIngredient,
				guided.substituteIngredient,
			)
		: null
	const title = step.title ? localizedStepText(step.title, locale) : ''
	const titleMentionsOriginal =
		guided &&
		[
			guided.originalIngredient,
			displayIngredient(guided.originalIngredient),
			...(guided.originalIngredient.toLowerCase() === 'ground pork'
				? ['pork', 'thịt heo']
				: []),
		].some(name => title.toLocaleLowerCase().includes(name.toLocaleLowerCase()))

	return (
		<div className='space-y-3 text-left' data-testid='compact-cooking-step'>
			{timerComponent}
			{title && !reviewedInstruction && !titleMentionsOriginal && title !== original && (
					<h2 className='text-lg font-bold leading-snug text-text-primary'>
						{title}
					</h2>
				)}
			{guided?.inlineAction ? (
				<div className='space-y-2' data-testid='cook-choice-step-instruction'>
					<p
						className='text-lg font-semibold leading-snug text-text-primary'
						data-testid='accepted-swap-action-text'
					>
						{reviewedInstruction ?? adapted ?? guided.inlineAction.action}
					</p>
					{guided.inlineAction.amount && (
						<p
							className='font-semibold text-text-primary'
							data-testid='accepted-swap-amount'
						>
							{guided.inlineAction.amount}
						</p>
					)}
					{guided.inlineAction.change && (
						<p
							className='text-sm text-text-secondary'
							data-testid='accepted-swap-change'
						>
							{guided.inlineAction.change}
						</p>
					)}
					{guided.cookOwned && onUndoCookChoice && (
						<button
							type='button'
							className='min-h-11 text-sm font-medium text-brand underline underline-offset-2'
							onClick={() => onUndoCookChoice(guided.originalIngredient)}
						>
							{t('undoCookChoice')}
						</button>
					)}
					<details className='text-sm text-text-secondary'>
						<summary className='min-h-11 cursor-pointer py-2 font-medium text-brand'>
							{t('originalRecipeInstruction')}
						</summary>
						<p data-testid='step-renderer-instruction'>{original}</p>
					</details>
				</div>
			) : (
				<StepInstruction
					step={step}
					cookChoiceActions={cookChoiceActions}
					onUndoCookChoice={onUndoCookChoice}
					className='text-lg font-medium leading-snug text-text-primary'
				/>
			)}
			{step.microSteps?.length ? (
				<ol className='list-decimal space-y-1 pl-5 text-base text-text-primary'>
					{step.microSteps.map((text, index) => (
						<li key={index}>{localizedStepText(text, locale)}</li>
					))}
				</ol>
			) : null}
			{step.commonMistake && (
				<p className='text-sm text-warning-vivid'>
					{localizedStepText(step.commonMistake, locale)}
				</p>
			)}
			{((step.goal && !guided) ||
				step.visualCues ||
				step.chefTip ||
				step.tips ||
				step.techniqueExplanation ||
				step.equipmentNeeded?.length ||
				step.imageUrl ||
				step.videoUrl ||
				ingredientChecklistComponent ||
				guided?.modelNote ||
				guided?.savedUseContext ||
				guided?.adjustment ||
				guided?.authoredVariation) && (
				<details className='space-y-2 text-sm text-text-secondary'>
					<summary className='min-h-11 cursor-pointer py-2 font-medium text-brand'>
						{t('techniqueDeepDive')}
					</summary>
					{!guided && step.goal && (
						<p>{localizedStepText(step.goal, locale)}</p>
					)}
					{step.visualCues && (
						<p>{localizedStepText(step.visualCues, locale)}</p>
					)}
					{(step.chefTip || step.tips) && (
						<p>{localizedStepText(step.chefTip || step.tips || '', locale)}</p>
					)}
					{step.techniqueExplanation && (
						<p>{localizedStepText(step.techniqueExplanation, locale)}</p>
					)}
					{step.equipmentNeeded?.map((item, index) => (
						<p key={index}>{localizedStepText(item, locale)}</p>
					))}
					<StepMedia step={step} controls />
					{ingredientChecklistComponent}
					{guided?.modelNote && <p>{guided.modelNote}</p>}
					{guided?.authoredVariation && (
						<p>
							{localizedStepText(guided.authoredVariation.instruction, locale)}
						</p>
					)}
					{guided?.savedUseContext && (
						<SavedUseSourceText
							value={guided.savedUseContext}
							field='context'
						/>
					)}
					{guided?.adjustment && (
						<CookChoiceAdjustmentSummary
							adjustment={guided.adjustment}
							showTimerDisclosure={guided.cookOwned}
						/>
					)}
				</details>
			)}
		</div>
	)
}

const StepV2RendererComponent = ({
	step,
	mode,
	totalSteps,
	cookChoiceActions,
	onUndoCookChoice,
	timerComponent,
	ingredientChecklistComponent,
	className,
}: StepV2RendererProps) => {
	const compact = useMediaQuery('(max-width: 639px)')
	if (compact) {
		return (
			<div className={cn('w-full', className)}>
				<CompactModeRenderer
					step={step}
					cookChoiceActions={cookChoiceActions}
					onUndoCookChoice={onUndoCookChoice}
					timerComponent={timerComponent}
					ingredientChecklistComponent={ingredientChecklistComponent}
				/>
			</div>
		)
	}
	return (
		<div className={cn('w-full', className)}>
			{mode === 'full' && (
				<FullModeRenderer
					step={step}
					cookChoiceActions={cookChoiceActions}
					onUndoCookChoice={onUndoCookChoice}
					timerComponent={timerComponent}
					ingredientChecklistComponent={ingredientChecklistComponent}
				/>
			)}
			{mode === 'quick' && (
				<QuickModeRenderer
					step={step}
					cookChoiceActions={cookChoiceActions}
					onUndoCookChoice={onUndoCookChoice}
					timerComponent={timerComponent}
				/>
			)}
			{mode === 'kitchen' && (
				<KitchenModeRenderer
					step={step}
					cookChoiceActions={cookChoiceActions}
					onUndoCookChoice={onUndoCookChoice}
					totalSteps={totalSteps}
					timerComponent={timerComponent}
				/>
			)}
		</div>
	)
}

export const StepV2Renderer = memo(function StepV2Renderer(
	props: StepV2RendererProps,
) {
	return (
		<RecipeTextContext.Provider
			value={{ title: props.recipeTitle, description: props.recipeDescription, swapMeasure: props.swapMeasure }}
		>
			<StepV2RendererComponent {...props} />
		</RecipeTextContext.Provider>
	)
})

// Utility to check if V2 rendering is beneficial
export function shouldUseV2Renderer(step: Step): boolean {
	return hasV2Fields(step)
}
