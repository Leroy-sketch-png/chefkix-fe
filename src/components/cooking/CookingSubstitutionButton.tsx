'use client'

import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Check, Loader2, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { suggestSubstitutions, type Substitution } from '@/services/ai'
import {
	type SubstitutionFeedbackChoice,
	SubstitutionFeedbackRequest,
} from '@/services/cookingSession'
import { cn } from '@/lib/utils'
import {
	CompoundComparison,
	CompoundExplanation,
} from '@/components/recipe/CompoundExplanation'
import { AllergenSafetyIndicator } from '@/components/recipe/AllergenSafetyIndicator'
import { SavedUseSourceText } from './SavedUseSourceText'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { getSubstitutions } from '@/services/search'
import type { IngredientSubstitution } from '@/lib/types/search'
import {
	partitionSavedSubstitutions,
	type CulinaryUse,
} from '@/lib/cooking/saved-substitution-context'

interface CookingSubstitutionButtonProps {
	ingredientName: string
	recipeTitle: string
	stepNumber?: number
	stepContext?: string
	sessionId?: string
	onChoice: (
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		modelNote?: string,
	) => Promise<boolean>
	onUserChoice?: (substituteIngredient: string) => boolean
}

const MAX_SUBSTITUTION_CONTEXT_LENGTH = 500

function confidenceClass(score: number) {
	if (score >= 0.8) return 'bg-success/15 text-success'
	if (score >= 0.5) return 'bg-warning/15 text-warning'
	return 'bg-destructive/15 text-destructive'
}

/** Fetches real substitution suggestions and records the cook's explicit choice. */
export function CookingSubstitutionButton({
	ingredientName,
	recipeTitle,
	stepNumber,
	stepContext,
	sessionId,
	onChoice,
	onUserChoice,
}: CookingSubstitutionButtonProps) {
	const t = useTranslations('cooking')
	const { user } = useAuth()
	const allergenFlagsKey = (user?.allergenFlags ?? []).join('\u0000')
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [substitutions, setSubstitutions] = useState<Substitution[]>([])
	const [suggestionDisposition, setSuggestionDisposition] = useState<
		'abstain' | 'withheld' | null
	>(null)
	const [error, setError] = useState<string | null>(null)
	const [mode, setMode] = useState<'ai' | 'saved'>('ai')
	const [savedLoading, setSavedLoading] = useState(false)
	const [savedError, setSavedError] = useState<string | null>(null)
	const [savedSubstitutions, setSavedSubstitutions] = useState<
		IngredientSubstitution[]
	>([])
	const [selectedUse, setSelectedUse] = useState<CulinaryUse | 'OTHER' | ''>('')
	const [customSubstitute, setCustomSubstitute] = useState('')
	const [submitting, setSubmitting] = useState(false)
	const [contextDraft, setContextDraft] = useState<string | null>(null)
	const requestGenerationRef = useRef(0)
	const savedTriggerRef = useRef<HTMLButtonElement>(null)
	const contextEditorId = useId()
	const requestContextRef = useRef({
		ingredientName,
		recipeTitle,
		stepNumber,
		stepContext,
		sessionId,
		userId: user?.userId,
		allergenFlagsKey,
	})

	const closeDialog = useCallback(() => {
		requestGenerationRef.current += 1
		setLoading(false)
		setOpen(false)
		setContextDraft(null)
	}, [])

	useLayoutEffect(() => {
		const previous = requestContextRef.current
		const next = {
			ingredientName,
			recipeTitle,
			stepNumber,
			stepContext,
			sessionId,
			userId: user?.userId,
			allergenFlagsKey,
		}
		const changed =
			previous.ingredientName !== next.ingredientName ||
			previous.recipeTitle !== next.recipeTitle ||
			previous.stepNumber !== next.stepNumber ||
			previous.stepContext !== next.stepContext ||
			previous.sessionId !== next.sessionId ||
			previous.userId !== next.userId ||
			previous.allergenFlagsKey !== next.allergenFlagsKey

		if (!changed) return

		requestContextRef.current = next
		requestGenerationRef.current += 1
		setOpen(false)
		setLoading(false)
		setSubmitting(false)
		setSubstitutions([])
		setSuggestionDisposition(null)
		setError(null)
		setContextDraft(null)
		setSavedSubstitutions([])
		setSavedError(null)
		setSavedLoading(false)
		setCustomSubstitute('')
	}, [
		allergenFlagsKey,
		ingredientName,
		recipeTitle,
		stepNumber,
		sessionId,
		stepContext,
		user?.userId,
	])

	useLayoutEffect(
		() => () => {
			requestGenerationRef.current += 1
		},
		[],
	)

	const fetchSuggestions = async (contextOverride?: string | null) => {
		const context =
			contextOverride === undefined
				? [
						`Recipe: ${recipeTitle}`,
						stepContext ? `Current step: ${stepContext}` : '',
					]
						.filter(Boolean)
						.join('\n')
				: (contextOverride ?? '')
		const requestGeneration = ++requestGenerationRef.current
		setLoading(false)
		setError(null)
		setSubstitutions([])
		setSuggestionDisposition(null)
		setContextDraft(null)
		if (context.length > MAX_SUBSTITUTION_CONTEXT_LENGTH) {
			setContextDraft(context)
			setError(t('substitutionContextTooLong'))
			return
		}
		setLoading(true)
		try {
			const response = await suggestSubstitutions(
				ingredientName,
				'unavailable',
				context || undefined,
				undefined,
				user?.allergenFlags,
				sessionId,
			)
			if (requestGeneration !== requestGenerationRef.current) return
			if (response.success && response.data) {
				const disposition = response.data.suggestionDisposition
				if (disposition === 'abstain' || disposition === 'withheld') {
					setSuggestionDisposition(disposition)
					setSubstitutions([])
				} else {
					setSuggestionDisposition(null)
					setSubstitutions(response.data.substitutions)
				}
			} else {
				setError(response.message || t('substitutionSuggestionsUnavailable'))
			}
		} catch {
			if (requestGeneration !== requestGenerationRef.current) return
			setError(t('substitutionSuggestionsUnavailable'))
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setLoading(false)
			}
		}
	}

	const openSuggestions = () => {
		setMode('ai')
		setOpen(true)
		setCustomSubstitute('')
		setSubstitutions([])
		setSuggestionDisposition(null)
		setError(null)
		setContextDraft(null)
		void fetchSuggestions()
	}

	const openSavedContext = async () => {
		const requestGeneration = ++requestGenerationRef.current
		setMode('saved')
		setOpen(true)
		setCustomSubstitute('')
		setSubstitutions([])
		setSuggestionDisposition(null)
		setError(null)
		setSavedSubstitutions([])
		setSavedError(null)
		setSelectedUse('')
		setSavedLoading(true)
		try {
			const response = await getSubstitutions(ingredientName)
			if (requestGeneration !== requestGenerationRef.current) return
			if (response.success && response.data) {
				setSavedSubstitutions(response.data)
			} else {
				setSavedError(response.message || t('savedUsesUnavailable'))
			}
		} catch {
			if (requestGeneration !== requestGenerationRef.current) return
			setSavedError(t('savedUsesUnavailable'))
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setSavedLoading(false)
			}
		}
	}

	const recordChoice = async (
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		modelNote?: string,
	) => {
		const requestGeneration = requestGenerationRef.current
		setSubmitting(true)
		try {
			const recorded = await onChoice(
				choice,
				substituteIngredient,
				candidateReceipt,
				suggestionId,
				modelNote,
			)
			if (requestGeneration !== requestGenerationRef.current) return
			if (recorded) setOpen(false)
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setSubmitting(false)
			}
		}
	}

	const recordCookChoice = (choice = customSubstitute) => {
		const substitute = choice.trim()
		if (!substitute || !onUserChoice) return
		setSubmitting(true)
		const recorded = onUserChoice(substitute)
		setSubmitting(false)
		if (recorded) setOpen(false)
	}
	const canRecordOwnChoice =
		!loading &&
		mode === 'ai' &&
		!!onUserChoice &&
		(!!error || substitutions.length === 0)
	const savedPartition = partitionSavedSubstitutions(
		savedSubstitutions,
		selectedUse || 'OTHER',
	)
	const savedSourceNotes = [
		...savedPartition.unclassified,
		...savedPartition.taggedForOtherUses,
	]

	return (
		<Dialog
			open={open}
			onOpenChange={nextOpen => {
				if (nextOpen) setOpen(true)
				else if (!submitting) closeDialog()
			}}
		>
			<>
				<DialogTrigger asChild>
					<button
						type='button'
						onClick={openSuggestions}
						className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-brand transition-colors hover:bg-brand/10 focus-visible:ring-2 focus-visible:ring-brand/50'
						aria-label={t('findSubstituteForIngredient', {
							ingredient: ingredientName,
						})}
					>
						<ArrowLeftRight className='size-3.5' aria-hidden='true' />
						{t('findSubstitute')}
					</button>
				</DialogTrigger>
				<button
					ref={savedTriggerRef}
					type='button'
					onClick={() => void openSavedContext()}
					className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
					aria-label={t('browseSavedUsesForIngredient', {
						ingredient: ingredientName,
					})}
				>
					{t('savedUses')}
				</button>
			</>
			<DialogContent
				showClose={false}
				onCloseAutoFocus={event => {
					if (mode === 'saved') {
						event.preventDefault()
						savedTriggerRef.current?.focus()
					}
				}}
				onEscapeKeyDown={event => {
					if (submitting) event.preventDefault()
				}}
				overlayClassName='bg-black/60'
				className='max-h-[min(90dvh,48rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-border-subtle bg-bg-card p-5 shadow-modal'
			>
				<header className='mb-4 flex items-start justify-between gap-4'>
					<div>
						<p className='text-xs font-semibold uppercase tracking-wide text-brand'>
							{mode === 'saved' ? t('savedUses') : t('substitutionSuggestions')}
						</p>
						<DialogTitle className='mt-1 text-lg font-bold text-text-primary'>
							{mode === 'saved'
								? t('savedUseTitle', { ingredient: ingredientName })
								: t('substitutionChoiceTitle', {
										ingredient: ingredientName,
									})}
						</DialogTitle>
						<DialogDescription className='mt-1 text-xs text-text-secondary'>
							{mode === 'saved'
								? t('savedUseDialogDescription')
								: stepNumber != null
									? t('substitutionChoiceAppliesToStep', { stepNumber })
									: t('substitutionChoiceGeneral')}
						</DialogDescription>
					</div>
					<button
						type='button'
						onClick={closeDialog}
						disabled={submitting}
						className='rounded-full p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
						aria-label={t('closeSubstitution')}
					>
						<X className='size-5' />
					</button>
				</header>

				{mode === 'saved' ? (
					savedLoading ? (
						<div className='flex flex-col items-center gap-3 py-12 text-sm text-text-muted'>
							<Loader2 className='size-7 animate-spin text-brand' />
							{t('savedUsesLoading')}
						</div>
					) : savedError ? (
						<p className='rounded-xl bg-warning/10 p-4 text-sm text-warning'>
							{savedError}
						</p>
					) : (
						<div className='space-y-4'>
							<label className='block text-sm font-medium text-text-primary'>
								{t('chooseCulinaryUse')}
								<select
									value={selectedUse}
									onChange={event =>
										setSelectedUse(
											event.target.value as CulinaryUse | 'OTHER' | '',
										)
									}
									className='mt-1.5 min-h-10 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
								>
									<option value='' disabled>
										{t('chooseCulinaryUseOption')}
									</option>
									<option value='BAKING'>{t('culinaryUseBaking')}</option>
									<option value='SAUTEING'>{t('culinaryUseSauteing')}</option>
									<option value='ROASTING'>{t('culinaryUseRoasting')}</option>
									<option value='OTHER'>{t('culinaryUseOther')}</option>
								</select>
							</label>
							<p className='rounded-xl bg-bg-elevated p-3 text-xs text-text-secondary'>
								{t('savedUsesDisclosure')}
							</p>
							{!selectedUse ? (
								<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
									{t('chooseCulinaryUsePrompt')}
								</p>
							) : savedPartition.matching.length > 0 ? (
								<ul className='space-y-3'>
									{savedPartition.matching.map(entry => {
										const safety = resolveAllergenSafety(
											{
												name: entry.alternative,
												ratio: null,
												notes: '',
												confidenceScore: null,
											},
											user?.allergenFlags,
										)
										return (
											<li
												key={`${entry.alternative}-${entry.context}`}
												className='rounded-xl border border-border-subtle bg-bg-elevated p-3'
											>
												<SavedUseSourceText
													value={entry.alternative}
													field='alternative'
													className='font-semibold text-text-primary'
												/>
												<p className='mt-1 text-xs text-text-secondary'>
													{t('savedUseTaggedFor', {
														use: t(
															`culinaryUse${selectedUse === 'OTHER' ? 'Other' : selectedUse[0] + selectedUse.slice(1).toLowerCase()}`,
														),
													})}
												</p>
												{entry.context?.trim() && (
													<SavedUseSourceText
														value={entry.context}
														field='context'
														className='mt-2 text-sm text-text-secondary'
													/>
												)}
												<AllergenSafetyIndicator safety={safety} />
												<button
													type='button'
													disabled={
														safety.status === 'blocked' ||
														submitting ||
														!onUserChoice
													}
													onClick={() => recordCookChoice(entry.alternative)}
													className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
												>
													<Check className='size-4' aria-hidden='true' />
													{t('recordAsMyChoice')}
												</button>
											</li>
										)
									})}
								</ul>
							) : savedSubstitutions.length === 0 ? (
								<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
									{t('noSavedSubstitutionNotes')}
								</p>
							) : (
								<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
									{t('noSavedUseMatch')}
								</p>
							)}
							{selectedUse && savedSourceNotes.length > 0 && (
								<section
									aria-label={t('savedUseSourceNotes')}
									className='space-y-3 border-t border-border-subtle pt-4'
								>
									<div>
										<h3 className='text-sm font-semibold text-text-primary'>
											{t('savedUseSourceNotes')}
										</h3>
										<p className='mt-1 text-xs text-text-secondary'>
											{t('savedUseSourceNotesDisclosure')}
										</p>
									</div>
									<ul className='space-y-3'>
										{savedSourceNotes.map(entry => {
											const safety = resolveAllergenSafety(
												{
													name: entry.alternative,
													ratio: null,
													notes: '',
													confidenceScore: null,
												},
												user?.allergenFlags,
											)
											return (
												<li
													key={`${entry.alternative}-${entry.context}`}
													className='rounded-xl border border-border-subtle bg-bg-elevated p-3'
												>
													<SavedUseSourceText
														value={entry.alternative}
														field='alternative'
														className='font-semibold text-text-primary'
													/>
													{entry.culinaryUses?.length ? (
														<div className='mt-1 space-y-1 text-xs text-text-secondary'>
															{entry.culinaryUses.map(use => (
																<p key={use}>
																	{t('savedUseTaggedFor', {
																		use: t(
																			`culinaryUse${use[0]}${use.slice(1).toLowerCase()}`,
																		),
																	})}
																</p>
															))}
															{savedPartition.taggedForOtherUses.includes(
																entry,
															) && (
																<p>
																	{t('savedUseNotClassifiedForSelectedUse')}
																</p>
															)}
														</div>
													) : (
														<p className='mt-1 text-xs text-text-secondary'>
															{t('savedUseUnclassifiedForSelectedUse')}
														</p>
													)}
													{entry.context?.trim() && (
														<SavedUseSourceText
															value={entry.context}
															field='context'
															className='mt-2 text-sm text-text-secondary'
														/>
													)}
													<AllergenSafetyIndicator safety={safety} />
													<button
														type='button'
														disabled={
															safety.status === 'blocked' ||
															submitting ||
															!onUserChoice
														}
														onClick={() => recordCookChoice(entry.alternative)}
														className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
													>
														<Check className='size-4' aria-hidden='true' />
														{t('recordAsMyChoice')}
													</button>
												</li>
											)
										})}
									</ul>
								</section>
							)}
						</div>
					)
				) : loading ? (
					<div className='flex flex-col items-center gap-3 py-12 text-sm text-text-muted'>
						<Loader2 className='size-7 animate-spin text-brand' />
						{t('substitutionLoading')}
					</div>
				) : error ? (
					<div className='space-y-3'>
						<p
							role='alert'
							className='rounded-xl bg-warning/10 p-4 text-sm text-warning'
						>
							{error}
						</p>
						{contextDraft !== null && (
							<div className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated p-3'>
								<label
									htmlFor={contextEditorId}
									className='block text-sm font-medium text-text-primary'
								>
									{t('substitutionContextEditorLabel')}
								</label>
								<textarea
									id={contextEditorId}
									maxLength={MAX_SUBSTITUTION_CONTEXT_LENGTH}
									rows={5}
									value={contextDraft}
									onChange={event => setContextDraft(event.target.value)}
									className='w-full resize-y rounded-lg border border-border bg-bg-card p-3 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
								/>
								<p className='text-xs text-text-muted' aria-live='polite'>
									{t('substitutionContextCharacterCount', {
										count: contextDraft.length,
										max: MAX_SUBSTITUTION_CONTEXT_LENGTH,
									})}
								</p>
								<div className='flex flex-col gap-2 sm:flex-row'>
									<button
										type='button'
										disabled={
											contextDraft.trim().length === 0 ||
											contextDraft.length > MAX_SUBSTITUTION_CONTEXT_LENGTH
										}
										onClick={() => void fetchSuggestions(contextDraft)}
										className='min-h-10 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
									>
										{t('retryWithEditedContext')}
									</button>
									<button
										type='button'
										onClick={() => void fetchSuggestions(null)}
										className='min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-secondary'
									>
										{t('retryWithoutContext')}
									</button>
								</div>
							</div>
						)}
					</div>
				) : substitutions.length > 0 ? (
					<div className='space-y-4'>
						<p className='rounded-xl bg-warning/10 p-3 text-xs text-warning'>
							{t('substitutionMethodFitUnverifiedInStep')}
						</p>
						<CompoundComparison
							originalIngredient={ingredientName}
							substitutions={substitutions}
							allergenFlags={user?.allergenFlags}
						/>
						<ul className='space-y-3'>
							{substitutions.map(substitution => {
								const safety = resolveAllergenSafety(
									substitution,
									user?.allergenFlags,
								)
								const blocked = safety.status === 'blocked'
								return (
									<li
										key={substitution.name}
										className='rounded-xl border border-border-subtle bg-bg-elevated p-3'
									>
										<div className='flex items-center justify-between gap-3'>
											<div>
												<p className='font-semibold text-text-primary'>
													{substitution.name}
												</p>
												{substitution.ratio && (
													<p className='text-xs text-text-muted'>
														{substitution.ratio}
													</p>
												)}
											</div>
											{substitution.confidenceScore != null && (
												<span
													className={cn(
														'rounded-full px-2 py-1 text-xs font-semibold',
														confidenceClass(substitution.confidenceScore),
													)}
												>
													{t('substitutionConfidence')}{' '}
													{Math.round(substitution.confidenceScore * 100)}%
												</span>
											)}
										</div>
										<AllergenSafetyIndicator safety={safety} />
										{substitution.notes && (
											<p className='mt-2 text-xs text-text-secondary'>
												{substitution.notes}
											</p>
										)}
										<CompoundExplanation
											originalIngredient={ingredientName}
											substitution={substitution}
										/>
										<button
											type='button'
											disabled={blocked || submitting}
											onClick={() =>
												void recordChoice(
													'accept',
													substitution.name,
													substitution.candidateReceipt,
													substitution.suggestionId,
													substitution.notes || undefined,
												)
											}
											className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											<Check className='size-4' aria-hidden='true' />
											{t('useSubstitute')}
										</button>
									</li>
								)
							})}
						</ul>
					</div>
				) : suggestionDisposition ? (
					<p
						role='status'
						className='rounded-xl bg-bg-elevated p-4 text-sm text-text-secondary'
					>
						{suggestionDisposition === 'withheld'
							? t('substitutionWithheld')
							: t('substitutionContextUnsupported')}
					</p>
				) : (
					<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
						{t('substitutionEmptyResponse')}
					</p>
				)}

				{canRecordOwnChoice && (
					<div className='mt-5 space-y-3 border-t border-border-subtle pt-4'>
						<p className='text-sm font-medium text-text-primary'>
							{t('yourOwnChoiceTitle')}
						</p>
						<label className='block text-sm text-text-secondary'>
							{t('usedSomethingElse')}
							<input
								type='text'
								maxLength={120}
								value={customSubstitute}
								onChange={event => setCustomSubstitute(event.target.value)}
								placeholder={t('customSubstitutePlaceholder')}
								className='mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-primary outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/20'
							/>
						</label>
						<p className='text-xs text-text-muted'>
							{t('yourChoiceNotRecommendation')}
						</p>
						<button
							type='button'
							disabled={!customSubstitute.trim() || submitting}
							onClick={() => recordCookChoice()}
							className='min-h-10 w-full rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{t('saveMyStepChoice')}
						</button>
					</div>
				)}
				{mode === 'ai' && (
					<div className='mt-5 space-y-3 border-t border-border-subtle pt-4'>
						<button
							type='button'
							disabled={submitting}
							onClick={() => void recordChoice('skip')}
							className='min-h-10 w-full rounded-xl px-4 py-2 text-sm font-medium text-text-muted transition-colors hover:bg-bg-elevated hover:text-text-primary disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{t('cookedWithoutSubstitute')}
						</button>
					</div>
				)}
			</DialogContent>
		</Dialog>
	)
}
