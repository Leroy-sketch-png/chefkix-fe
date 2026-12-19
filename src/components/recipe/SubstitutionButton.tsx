'use client'

import { useState, useRef, useLayoutEffect, useCallback, useId } from 'react'
import { useTranslations } from 'next-intl'
import { motion, AnimatePresence } from 'framer-motion'
import { DURATION_S } from '@/lib/motion'
import { ArrowLeftRight, Loader2, X } from 'lucide-react'
import { Portal } from '@/components/ui/portal'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useAuthActionGuard } from '@/hooks/useAuthActionGuard'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'
import { AllergenSafetyIndicator } from './AllergenSafetyIndicator'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { CompoundComparison, CompoundExplanation } from './CompoundExplanation'
import { USDAFoundationInlineDifference } from './USDAFoundationInlineDifference'
import {
	suggestSubstitutions,
	fetchResearchSubstitutionEvidence,
	type Substitution,
	type SubstitutionReason,
	type ResearchSubstitutionResponse,
} from '@/services/ai'
import { submitSubstitutionFeedback } from '@/services/cookingSession'
import { resolveProductGraphPairIdentities } from '@/features/graph-explorer/services/productGraphService'
import { getSubstitutions } from '@/services/search'
import type { IngredientSubstitution } from '@/lib/types/search'
import { SubstitutionEvidencePanel } from './SubstitutionEvidencePanel'
import { parseResearchSubstitutionResponse } from './research-substitution-contract'
import { calculateSubstitutionDialogPosition } from './substitution-dialog-position'
import {
	buildRecipeSubstitutionContext,
	MAX_SUBSTITUTION_CONTEXT_LENGTH,
} from '@/lib/recipe-substitution-context'

interface SubstitutionButtonProps {
	ingredientName: string
	recipeTitle?: string
	recipeIngredients?: string[]
	ingredientAmount?: string
	stepContext?: string
	className?: string
	sessionId?: string
	/**
	 * Explicitly injected, trusted research caller. Omitted by default; it
	 * receives only the source ingredient and must keep credentials server-side.
	 */
	researchMode?: {
		fetcher: (sourceIngredient: string) => Promise<ResearchSubstitutionResponse>
	}
}

interface CachedSuggestionResult {
	key: string
	expiresAt: number
	substitutions: Substitution[]
	disposition: 'abstain' | 'withheld' | null
	reason: SubstitutionReason
}

const createSuggestionCacheKey = (
	ingredientName: string,
	recipeTitle: string | undefined,
	reason: SubstitutionReason,
	userId: string | undefined,
	allergenFlagsKey: string,
) =>
	JSON.stringify([
		ingredientName,
		recipeTitle ?? null,
		reason,
		userId ?? null,
		allergenFlagsKey,
	])

function normalizeEvidencePairName(value: string) {
	return value.trim().toLowerCase()
}

export function SubstitutionButton({
	ingredientName,
	recipeTitle,
	recipeIngredients = [],
	ingredientAmount,
	stepContext,
	className,
	sessionId,
	researchMode,
}: SubstitutionButtonProps) {
	const activeResearchMode =
		researchMode ??
		(process.env.NEXT_PUBLIC_GRAPH_RESEARCH_ENABLED === 'true'
			? { fetcher: fetchResearchSubstitutionEvidence }
			: undefined)
	const { user } = useAuth()
	const t = useTranslations('recipe')
	const { requireAuth } = useAuthActionGuard()
	const allergenFlagsKey = (user?.allergenFlags ?? []).join('\u0000')
	const recipeIngredientsKey = JSON.stringify(recipeIngredients)
	const contextEditorId = useId()
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [substitutions, setSubstitutions] = useState<Substitution[] | null>(
		null,
	)
	const [suggestionDisposition, setSuggestionDisposition] = useState<
		'abstain' | 'withheld' | null
	>(null)
	const [researchEvidence, setResearchEvidence] =
		useState<ResearchSubstitutionResponse | null>(null)
	const [withheldSavedEvidence, setWithheldSavedEvidence] = useState<
		Substitution[]
	>([])
	const [reason, setReason] = useState<SubstitutionReason>('unavailable')
	const [error, setError] = useState<string | null>(null)
	const [cachedResultVisible, setCachedResultVisible] = useState(false)
	const [contextTooLong, setContextTooLong] = useState(false)
	const [contextDraft, setContextDraft] = useState<string | null>(null)
	const [feedbackState, setFeedbackState] = useState<
		Record<string, 'submitting' | 'accepted' | 'rejected' | 'error'>
	>({})
	const buttonRef = useRef<HTMLButtonElement>(null)
	const dialogRef = useRef<HTMLDivElement>(null)
	const closeButtonRef = useRef<HTMLButtonElement>(null)
	const requestGenerationRef = useRef(0)
	const completedResultRef = useRef<CachedSuggestionResult | null>(null)
	const requestContextRef = useRef({
		ingredientName,
		recipeTitle,
		recipeIngredientsKey,
		stepContext,
		sessionId,
		userId: user?.userId,
		allergenFlagsKey,
		researchFetcher: activeResearchMode?.fetcher,
	})
	const wasOpenRef = useRef(false)
	const [dialogMounted, setDialogMounted] = useState(false)
	const [pos, setPos] = useState({ top: 0, left: 0 })
	const attachDialog = useCallback((node: HTMLDivElement | null) => {
		dialogRef.current = node
		setDialogMounted(Boolean(node))
	}, [])
	const attachCloseButton = useCallback(
		(node: HTMLButtonElement | null) => {
			closeButtonRef.current = node
			if (node && open) node.focus()
		},
		[open],
	)

	const REASON_LABEL_KEYS: Record<SubstitutionReason, string> = {
		unavailable: 'reasonUnavailable',
		allergy: 'reasonAllergy',
		dietary: 'reasonDietary',
		preference: 'reasonPreference',
	}

	const closeDialog = useCallback(() => {
		requestGenerationRef.current += 1
		setLoading(false)
		setOpen(false)
	}, [])

	useEscapeKey(open, closeDialog)

	useLayoutEffect(() => {
		const previous = requestContextRef.current
		const next = {
			ingredientName,
			recipeTitle,
			recipeIngredientsKey,
			stepContext,
			sessionId,
			userId: user?.userId,
			allergenFlagsKey,
			researchFetcher: activeResearchMode?.fetcher,
		}
		const changed =
			previous.ingredientName !== next.ingredientName ||
			previous.recipeTitle !== next.recipeTitle ||
			previous.recipeIngredientsKey !== next.recipeIngredientsKey ||
			previous.stepContext !== next.stepContext ||
			previous.sessionId !== next.sessionId ||
			previous.userId !== next.userId ||
			previous.allergenFlagsKey !== next.allergenFlagsKey ||
			previous.researchFetcher !== next.researchFetcher

		if (!changed) return

		requestContextRef.current = next
		requestGenerationRef.current += 1
		setLoading(false)
		setSubstitutions(null)
		setSuggestionDisposition(null)
		setResearchEvidence(null)
		setWithheldSavedEvidence([])
		setError(null)
		setContextTooLong(false)
		setContextDraft(null)
		setReason('unavailable')
		setFeedbackState({})
		completedResultRef.current = null
		setCachedResultVisible(false)
	}, [
		activeResearchMode?.fetcher,
		allergenFlagsKey,
		ingredientName,
		recipeTitle,
		recipeIngredientsKey,
		stepContext,
		sessionId,
		user?.userId,
	])

	useLayoutEffect(
		() => () => {
			requestGenerationRef.current += 1
		},
		[],
	)

	useLayoutEffect(() => {
		if (open) {
			wasOpenRef.current = true
			return
		}
		if (wasOpenRef.current) {
			buttonRef.current?.focus()
			wasOpenRef.current = false
		}
	}, [open])

	useLayoutEffect(() => {
		if (!open || !dialogMounted) return

		const placeDialog = () => {
			const trigger = buttonRef.current?.getBoundingClientRect()
			const panel = dialogRef.current?.getBoundingClientRect()
			if (!trigger || !panel) return

			// The sticky header and persistent cooking/navigation bars cover the
			// viewport edges. Keep the panel inside their visible safe area.
			const topInset = 80
			const bottomInset = window.innerWidth < 768 ? 128 : 80
			const position = calculateSubstitutionDialogPosition(trigger, panel, {
				width: window.innerWidth,
				height: window.innerHeight,
				topInset,
				bottomInset,
			})
			setPos(current =>
				current.top === position.top && current.left === position.left
					? current
					: position,
			)
		}

		placeDialog()
		window.addEventListener('resize', placeDialog)
		window.addEventListener('scroll', placeDialog, true)
		return () => {
			window.removeEventListener('resize', placeDialog)
			window.removeEventListener('scroll', placeDialog, true)
		}
	}, [
		open,
		dialogMounted,
		loading,
		researchEvidence,
		substitutions,
		error,
		feedbackState,
	])

	useLayoutEffect(() => {
		if (!open) return

		const focusableSelector =
			'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
		const getFocusable = () => {
			const dialog = dialogRef.current
			return Array.from(
				dialog?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
			).filter(element => element.getAttribute('aria-hidden') !== 'true')
		}

		const containFocus = (event: KeyboardEvent) => {
			const dialog = dialogRef.current
			if (event.key !== 'Tab' || !dialog) return
			const focusable = getFocusable()
			if (focusable.length === 0) {
				event.preventDefault()
				dialog.focus()
				return
			}

			const first = focusable[0]
			const last = focusable[focusable.length - 1]
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault()
				last.focus()
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault()
				first.focus()
			} else if (!dialog.contains(document.activeElement)) {
				event.preventDefault()
				;(event.shiftKey ? last : first).focus()
			}
		}

		document.addEventListener('keydown', containFocus)
		return () => {
			document.removeEventListener('keydown', containFocus)
		}
	}, [open])

	const handleFetch = async (
		r: SubstitutionReason,
		contextOverride?: string | null,
	) => {
		const requestGeneration = ++requestGenerationRef.current
		if (
			activeResearchMode ||
			sessionId ||
			allergenFlagsKey.length > 0 ||
			r !== 'unavailable'
		) {
			completedResultRef.current = null
		}
		setReason(r)
		setLoading(true)
		setCachedResultVisible(false)
		setError(null)
		setSuggestionDisposition(null)
		setResearchEvidence(null)
		setWithheldSavedEvidence([])
		try {
			if (activeResearchMode) {
				// Never send profile, allergy, dietary, recipe-context, or session
				// fields through this research-only caller. Abstention is terminal;
				// this branch must not fall through to the legacy Gemini request.
				const response = await activeResearchMode.fetcher(ingredientName)
				if (requestGeneration !== requestGenerationRef.current) return
				const evidence = parseResearchSubstitutionResponse(response)
				if (!evidence) {
					setError(t('researchGenericAbstention'))
					return
				}
				setResearchEvidence(evidence)
				return
			}
			const context =
				contextOverride === undefined
					? buildRecipeSubstitutionContext({
							recipeTitle,
							recipeIngredients,
							stepContext,
						})
					: contextOverride?.trim() || undefined
			if (context && context.length > MAX_SUBSTITUTION_CONTEXT_LENGTH) {
				setContextTooLong(true)
				setContextDraft(context)
				setError(t('substitutionContextTooLong'))
				return
			}
			setContextTooLong(false)
			setContextDraft(null)
			const res = user?.allergenFlags?.length
				? await suggestSubstitutions(
						ingredientName,
						r,
						context,
						undefined,
						user.allergenFlags,
						sessionId,
					)
				: await suggestSubstitutions(
						ingredientName,
						r,
						context,
						undefined,
						undefined,
						sessionId,
					)
			if (requestGeneration !== requestGenerationRef.current) return
			if (res.success && res.data) {
				const disposition = res.data.suggestionDisposition
				let nextSubstitutions =
					disposition === 'abstain' || disposition === 'withheld'
						? []
						: res.data.substitutions
				if (disposition === 'abstain' || disposition === 'withheld') {
					setSuggestionDisposition(disposition)
					setSubstitutions(nextSubstitutions)
					if (disposition === 'withheld') {
						try {
							const saved = await getSubstitutions(ingredientName)
							if (requestGeneration !== requestGenerationRef.current) return
							if (!saved.success || !Array.isArray(saved.data)) {
								setWithheldSavedEvidence([])
							} else {
								const seen = new Set<string>()
								const entries = (saved.data as IngredientSubstitution[]).filter(
									entry => {
										const name = entry.alternative.trim()
										const key = normalizeEvidencePairName(name)
										if (!key || seen.has(key)) return false
										seen.add(key)
										return true
									},
								)
								if (!entries.length) {
									setWithheldSavedEvidence([])
								} else {
									let identities
									try {
										identities = await resolveProductGraphPairIdentities(
											ingredientName,
											entries.map(entry => entry.alternative),
										)
									} catch {
										identities = entries.map(() => ({
											status: 'unavailable' as const,
											originalFoodId: null,
											candidateFoodId: null,
										}))
									}
									if (requestGeneration !== requestGenerationRef.current) return
									setWithheldSavedEvidence(
										entries.map((entry, index) => ({
											name: entry.alternative,
											ratio: Number.isFinite(entry.ratio)
												? String(entry.ratio)
												: null,
											notes: entry.context,
											confidenceScore: null,
											source: 'knowledge_graph' as const,
											productGraphIdentity: identities[index] ?? {
												status: 'unavailable' as const,
												originalFoodId: null,
												candidateFoodId: null,
											},
										})),
									)
								}
							}
						} catch {
							if (requestGeneration === requestGenerationRef.current) {
								setWithheldSavedEvidence([])
							}
						}
					}
				} else {
					setSuggestionDisposition(null)
					if (nextSubstitutions.length > 0) {
						try {
							const identities = await resolveProductGraphPairIdentities(
								ingredientName,
								nextSubstitutions.map(candidate => candidate.name),
							)
							if (requestGeneration !== requestGenerationRef.current) return
							nextSubstitutions = nextSubstitutions.map((candidate, index) => ({
								...candidate,
								// Only the authenticated exact crosswalk may attach FooDB IDs.
								productGraphIdentity: identities[index] ?? {
									status: 'unavailable',
									originalFoodId: null,
									candidateFoodId: null,
								},
							}))
						} catch {
							if (requestGeneration !== requestGenerationRef.current) return
							nextSubstitutions = nextSubstitutions.map(candidate => ({
								...candidate,
								productGraphIdentity: {
									status: 'unavailable',
									originalFoodId: null,
									candidateFoodId: null,
								},
							}))
						}
					}
					setSubstitutions(nextSubstitutions)
				}
				const containsSessionReceipt = nextSubstitutions.some(
					candidate => candidate.suggestionId || candidate.candidateReceipt,
				)
				const mayRetainResult =
					!activeResearchMode &&
					!sessionId &&
					r === 'unavailable' &&
					allergenFlagsKey.length === 0 &&
					!containsSessionReceipt &&
					nextSubstitutions.every(
						candidate =>
							candidate.productGraphIdentity?.status !== 'unavailable',
					) &&
					(nextSubstitutions.length > 0 ||
						disposition === 'abstain' ||
						disposition === 'withheld')
				if (mayRetainResult) {
					completedResultRef.current = {
						key: createSuggestionCacheKey(
							ingredientName,
							recipeTitle,
							r,
							user?.userId,
							allergenFlagsKey,
						),
						expiresAt: Date.now() + 2 * 60 * 1000,
						substitutions: nextSubstitutions,
						disposition: disposition ?? null,
						reason: r,
					}
				}
			} else {
				setError(res.message || t('failedToGetSuggestions'))
			}
		} catch {
			if (requestGeneration !== requestGenerationRef.current) return
			setError(
				t(
					activeResearchMode
						? 'researchRequestFailed'
						: 'failedToGetSuggestions',
				),
			)
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setLoading(false)
			}
		}
	}

	const handleOpen = () => {
		if (!requireAuth(t('findSubstituteFor', { ingredient: ingredientName }))) {
			return
		}
		setOpen(true)
		const cacheKey = createSuggestionCacheKey(
			ingredientName,
			recipeTitle,
			'unavailable',
			user?.userId,
			allergenFlagsKey,
		)
		const cached = completedResultRef.current
		if (
			!activeResearchMode &&
			!sessionId &&
			allergenFlagsKey.length === 0 &&
			cached?.key === cacheKey &&
			cached.expiresAt > Date.now()
		) {
			setReason(cached.reason)
			setSubstitutions(cached.substitutions)
			setSuggestionDisposition(cached.disposition)
			setResearchEvidence(null)
			setError(null)
			setLoading(false)
			setFeedbackState({})
			setCachedResultVisible(true)
			return
		}
		if (cached && cached.expiresAt <= Date.now())
			completedResultRef.current = null
		setSubstitutions(null)
		setSuggestionDisposition(null)
		setResearchEvidence(null)
		setError(null)
		setContextTooLong(false)
		setContextDraft(null)
		setFeedbackState({})
		setReason('unavailable')
		setCachedResultVisible(false)
		void handleFetch('unavailable')
	}

	const handleRefresh = () => {
		completedResultRef.current = null
		void handleFetch(reason)
	}

	const handleFeedback = async (sub: Substitution, accepted: boolean) => {
		if (!sessionId || !sub.suggestionId || !sub.candidateReceipt) return
		if (
			accepted &&
			resolveAllergenSafety(sub, user?.allergenFlags).status === 'blocked'
		)
			return
		const actionKey = `${sub.suggestionId}:${accepted ? 'accepted' : 'rejected'}`
		setFeedbackState(current => ({
			...current,
			[sub.suggestionId!]: 'submitting',
		}))
		const result = await submitSubstitutionFeedback(sessionId, {
			clientFeedbackId: `sub:${actionKey}`,
			originalIngredient: ingredientName,
			substituteIngredient: sub.name,
			candidateReceipt: sub.candidateReceipt,
			accepted,
		})
		setFeedbackState(current => ({
			...current,
			[sub.suggestionId!]: result.success
				? accepted
					? 'accepted'
					: 'rejected'
				: 'error',
		}))
	}

	return (
		<>
			<button
				type='button'
				ref={buttonRef}
				onClick={handleOpen}
				className={cn(
					'rounded-md p-1 text-text-muted opacity-70 transition-all hover:bg-brand/10 hover:text-brand md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100',
					className,
				)}
				title={t('findSubstituteFor', { ingredient: ingredientName })}
				aria-label={t('findSubstituteFor', { ingredient: ingredientName })}
				aria-haspopup='dialog'
				aria-expanded={open}
			>
				<ArrowLeftRight className='size-3.5' />
			</button>

			<AnimatePresence>
				{open && (
					<Portal>
						<div className='fixed inset-0 z-dropdown' onMouseDown={closeDialog}>
							<motion.div
								ref={attachDialog}
								initial={{ opacity: 0, y: -4, scale: 0.96 }}
								animate={{ opacity: 1, y: 0, scale: 1 }}
								exit={{ opacity: 0, y: -4, scale: 0.96 }}
								transition={{ duration: DURATION_S.fast }}
								className='fixed max-h-[min(42rem,calc(100dvh-14rem))] w-[min(32rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-border-subtle bg-bg-card p-4 shadow-warm md:max-h-[min(42rem,calc(100dvh-11rem))]'
								style={{ top: pos.top, left: pos.left }}
								role='dialog'
								aria-modal='true'
								tabIndex={-1}
								aria-label={t('findSubstituteFor', {
									ingredient: ingredientName,
								})}
								onMouseDown={e => e.stopPropagation()}
							>
								{/* Header */}
								<div className='mb-3 flex items-center justify-between gap-2'>
									<h4 className='text-sm font-semibold text-text-primary'>
										{t('swapIngredient', { ingredient: ingredientName })}
									</h4>
									{cachedResultVisible && (
										<button
											type='button'
											disabled={loading}
											onClick={handleRefresh}
											className='min-h-8 rounded-md border border-border px-2 py-1 text-xs font-medium text-text-secondary hover:bg-bg-elevated disabled:opacity-50'
										>
											{t('substitutionRefresh')}
										</button>
									)}
									<button
										ref={attachCloseButton}
										type='button'
										onClick={closeDialog}
										aria-label={t('subClose')}
										className='rounded-md p-1 text-text-muted hover:bg-bg-elevated'
									>
										<X className='size-3.5' />
									</button>
								</div>

								{/* The v1 research caller has no frozen reason-specific method. */}
								{!activeResearchMode && (
									<div className='mb-3 flex gap-1'>
										{(['unavailable', 'allergy', 'preference'] as const).map(
											r => (
												<button
													type='button'
													key={r}
													onClick={() => handleFetch(r)}
													disabled={loading}
													className={`rounded-md px-2 py-1 text-xs font-medium capitalize transition-colors disabled:opacity-50 ${
														reason === r
															? 'bg-brand/15 text-brand'
															: 'bg-bg-elevated text-text-muted hover:text-text-secondary'
													}`}
												>
													{t(REASON_LABEL_KEYS[r])}
												</button>
											),
										)}
									</div>
								)}

								{/* Content */}
								{loading ? (
									<div className='flex items-center justify-center py-6'>
										<Loader2 className='size-5 animate-spin text-brand' />
									</div>
								) : error ? (
									<div role='alert' className='space-y-3 py-4 text-center'>
										<p className='text-xs text-text-muted'>{error}</p>
										{contextTooLong && contextDraft !== null && (
											<div className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated p-3 text-left'>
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
													onChange={event =>
														setContextDraft(event.target.value)
													}
													className='w-full resize-y rounded-lg border border-border bg-bg-card p-3 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
												/>
												<p
													className='text-xs text-text-muted'
													aria-live='polite'
												>
													{t('substitutionContextCharacterCount', {
														count: contextDraft.length,
														max: MAX_SUBSTITUTION_CONTEXT_LENGTH,
													})}
												</p>
												<div className='flex flex-col gap-2 sm:flex-row sm:justify-center'>
													<button
														type='button'
														disabled={
															contextDraft.trim().length === 0 ||
															contextDraft.length >
																MAX_SUBSTITUTION_CONTEXT_LENGTH
														}
														onClick={() => handleFetch(reason, contextDraft)}
														className='min-h-10 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
													>
														{t('retryWithEditedContext')}
													</button>
													<button
														type='button'
														onClick={() => handleFetch(reason, null)}
														className='min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
													>
														{t('retryWithoutRecipeContext')}
													</button>
												</div>
											</div>
										)}
									</div>
								) : activeResearchMode ? (
									researchEvidence ? (
										<SubstitutionEvidencePanel evidence={researchEvidence} />
									) : (
										<p className='py-4 text-center text-xs text-text-muted'>
											{t('researchNoEvidenceYet')}
										</p>
									)
								) : suggestionDisposition ? (
									<div className='space-y-3'>
										<p
											role='status'
											className='py-4 text-center text-xs text-text-secondary'
										>
											{suggestionDisposition === 'withheld'
												? t('substitutionWithheld')
												: t('substitutionContextUnsupported')}
										</p>
										{suggestionDisposition === 'withheld' &&
											withheldSavedEvidence.length > 0 && (
												<div
													className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated/35 p-3'
													aria-label={t('withheldSavedEvidenceTitle')}
												>
													<div>
														<p className='text-xs font-semibold text-text-primary'>
															{t('withheldSavedEvidenceTitle')}
														</p>
														<p className='mt-1 text-2xs text-text-muted'>
															{t('withheldSavedEvidenceDisclosure')}
														</p>
													</div>
													{withheldSavedEvidence.map(sub => (
														<div
															key={sub.name}
															className='rounded-xl bg-bg-elevated p-2.5'
														>
															<p className='text-sm font-medium text-text-primary'>
																{sub.name}
															</p>
															{sub.notes && (
																<p className='mt-0.5 text-xs text-text-muted'>
																	{sub.notes}
																</p>
															)}
															<details className='mt-2 rounded-lg border border-border-subtle px-2 py-1'>
																<summary className='cursor-pointer text-xs font-semibold text-text-secondary'>
																	{t('compoundComparisonTitle')}
																</summary>
																<CompoundExplanation
																	originalIngredient={ingredientName}
																	substitution={sub}
																/>
															</details>
															<USDAFoundationInlineDifference
																originalIngredient={ingredientName}
																candidateIngredient={sub.name}
																context={stepContext}
																ingredientAmount={ingredientAmount}
															/>
														</div>
													))}
												</div>
											)}
									</div>
								) : substitutions && substitutions.length > 0 ? (
									<div className='space-y-3'>
										<p className='rounded-lg bg-warning/10 p-3 text-xs text-warning'>
											{t('substitutionMethodFitUnverifiedInRecipe')}
										</p>
										<CompoundComparison
											originalIngredient={ingredientName}
											substitutions={substitutions}
											allergenFlags={user?.allergenFlags}
										/>
										<ul className='max-h-64 space-y-2 overflow-y-auto'>
											{substitutions.map(sub => (
												<li
													key={sub.suggestionId ?? sub.name}
													className={cn(
														'rounded-xl bg-bg-elevated p-2.5',
														resolveAllergenSafety(sub, user?.allergenFlags)
															.status === 'blocked' && 'opacity-75',
													)}
												>
													<div className='flex items-center justify-between'>
														<span className='text-sm font-medium text-text-primary'>
															{sub.name}
														</span>
														{sub.confidenceScore != null && (
															<span
																className={`rounded-full px-1.5 py-0.5 text-2xs font-semibold ${
																	sub.confidenceScore >= 0.8
																		? 'bg-success/15 text-success'
																		: sub.confidenceScore >= 0.5
																			? 'bg-warning/15 text-warning'
																			: 'bg-destructive/15 text-destructive'
																}`}
															>
																{Math.round(sub.confidenceScore * 100)}%
															</span>
														)}
													</div>
													{sub.ratio && (
														<p className='mt-0.5 text-xs text-brand/80'>
															{sub.ratio}
														</p>
													)}
													{sub.notes && (
														<p className='mt-0.5 text-xs text-text-muted'>
															{sub.notes}
														</p>
													)}
													<AllergenSafetyIndicator
														safety={resolveAllergenSafety(
															sub,
															user?.allergenFlags,
														)}
													/>
													<details className='mt-2 rounded-lg border border-border-subtle px-2 py-1'>
														<summary className='cursor-pointer text-xs font-semibold text-text-secondary'>
															{t('compoundComparisonTitle')}
														</summary>
														<CompoundExplanation
															originalIngredient={ingredientName}
															substitution={sub}
														/>
													</details>
													<USDAFoundationInlineDifference
														originalIngredient={ingredientName}
														candidateIngredient={sub.name}
														context={stepContext}
														ingredientAmount={ingredientAmount}
													/>
													{sessionId &&
														sub.candidateReceipt &&
														sub.suggestionId && (
															<div className='mt-2 flex items-center gap-2'>
																<button
																	type='button'
																	disabled={
																		resolveAllergenSafety(
																			sub,
																			user?.allergenFlags,
																		).status === 'blocked' ||
																		[
																			'submitting',
																			'accepted',
																			'rejected',
																		].includes(
																			feedbackState[sub.suggestionId] ?? '',
																		)
																	}
																	onClick={() => handleFeedback(sub, true)}
																	className='rounded-md bg-success/15 px-2 py-1 text-xs font-semibold text-success transition-colors hover:bg-success/25 disabled:opacity-60'
																>
																	{feedbackState[sub.suggestionId] ===
																	'accepted'
																		? t('feedbackRecorded')
																		: t('substitutionWorks')}
																</button>
																<button
																	type='button'
																	disabled={[
																		'submitting',
																		'accepted',
																		'rejected',
																	].includes(
																		feedbackState[sub.suggestionId] ?? '',
																	)}
																	onClick={() => handleFeedback(sub, false)}
																	className='rounded-md bg-bg-hover px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary disabled:opacity-60'
																>
																	{feedbackState[sub.suggestionId] ===
																	'rejected'
																		? t('feedbackRecorded')
																		: t('substitutionDoesNotWork')}
																</button>
															</div>
														)}
													{feedbackState[sub.suggestionId ?? ''] ===
														'error' && (
														<p
															role='status'
															className='mt-1 text-xs text-error'
														>
															{t('feedbackFailed')}
														</p>
													)}
												</li>
											))}
										</ul>
									</div>
								) : (
									<p className='py-4 text-center text-xs text-text-muted'>
										{t('substitutionEmptyResponse')}
									</p>
								)}
							</motion.div>
						</div>
					</Portal>
				)}
			</AnimatePresence>
		</>
	)
}
