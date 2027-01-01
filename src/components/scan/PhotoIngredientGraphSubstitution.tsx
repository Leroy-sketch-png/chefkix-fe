'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { ScanExcludedOptions } from './ScanExcludedOptions'
import { ScanRecipeStep, type ScanRecipeChoice } from './ScanRecipeStep'
import { PhotoGraphSubstitutionCard } from './PhotoGraphSubstitutionCard'
import type { CulinaryUse } from '@/lib/cooking/saved-substitution-context'
import { m02Timing, observeM02Suggestion } from '@/lib/scan/m02-timing'
import { hasPhotoSubstitutionEvidence } from '@/lib/scan/photo-substitution-sources'
import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import type { ApiError } from '@/lib/error-utils'
import { scanRequestError } from '@/lib/scan/request-error'
import { ScanRequestError } from './ScanRequestError'

type NonRecommendationResult = Omit<PhotoSubstitutionResult, 'status'> & {
	status: Exclude<PhotoSubstitutionResult['status'], 'recommendations'>
}

export function PhotoIngredientGraphSubstitution({
	consumeRequest,
	onRequestSettled,
	recipeMatches,
	ingredientName,
	ingredients,
	allergenConstraints = [],
	profileRevision = 0,
	profileContext = '',
	fromPhoto = false,
}: {
	consumeRequest?: (requestKey: string) => void
	onRequestSettled?: (requestKey: string) => void
	recipeMatches?: ScanRecipeChoice[]
	ingredientName: string
	ingredients: string[]
	allergenConstraints?: string[]
	profileRevision?: number
	profileContext?: string
	fromPhoto?: boolean
}) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const resultsRef = useRef<HTMLDivElement>(null)
	const reveal = useRef<string | null>(null)
	const consumedRequestRef = useRef<string | null>(null)
	const consumeRequestRef = useRef(consumeRequest)
	const controllerRef = useRef<{
		controller: AbortController
		contextKey: string
	} | null>(null)
	const onRequestSettledRef = useRef(onRequestSettled)
	onRequestSettledRef.current = onRequestSettled
	const contextKey = JSON.stringify([
		ingredientName,
		ingredients,
		allergenConstraints,
		profileRevision,
		profileContext,
	])
	const [queryState, setQueryState] = useState<{
		contextKey: string
		open: boolean
		loading: boolean
		error: ApiError | null
		result: PhotoSubstitutionResult | null
	}>({ contextKey, open: false, loading: false, error: null, result: null })
	const [useSelection, setUseSelection] = useState<{
		contextKey: string
		use: CulinaryUse | ''
	}>({ contextKey, use: '' })
	const selectedUse =
		useSelection.contextKey === contextKey ? useSelection.use : ''
	const currentQueryState =
		queryState.contextKey === contextKey
			? queryState
			: { contextKey, open: false, loading: false, error: null, result: null }
	const { open, loading, error, result } = currentQueryState

	useEffect(
		() => () => {
			const activeRequest = controllerRef.current
			activeRequest?.controller.abort()
			if (activeRequest) onRequestSettledRef.current?.(activeRequest.contextKey)
		},
		[],
	)

	useEffect(() => {
		const activeRequest = controllerRef.current
		if (activeRequest && activeRequest.contextKey !== contextKey) {
			activeRequest.controller.abort()
			onRequestSettledRef.current?.(activeRequest.contextKey)
			controllerRef.current = null
		}
		setQueryState(current =>
			current.contextKey === contextKey
				? current
				: {
						contextKey,
						open: false,
						loading: false,
						error: null,
						result: null,
					},
		)
		setUseSelection(current =>
			current.contextKey === contextKey ? current : { contextKey, use: '' },
		)
	}, [contextKey])

	const statusMessage = (response: NonRecommendationResult) => {
		switch (response.status) {
			case 'ingredient_not_in_dish':
				return t('scanSubstitutionIngredientNotInDish', {
					ingredient: response.sourceIngredient,
					dish: response.dishName || t('scanSubstitutionThisDish'),
				})
			case 'ambiguous_source':
				return t('scanSubstitutionAmbiguous')
			case 'source_not_in_graph':
				return t('scanSubstitutionSourceMissing')
			case 'no_graph_edges':
				return t('scanSubstitutionNoEdges')
			case 'constraint_evidence_incomplete':
				return t('scanSubstitutionAllergenEvidenceMissing', {
					count: response.withheldCount,
				})
			case 'allergen_profile_unavailable':
				return t('scanSubstitutionAllergenProfileUnavailable')
			case 'no_candidates_after_filter':
				return response.blockedCount > 0
					? t('scanSubstitutionConflictBlocked', {
							count: response.blockedCount,
						})
					: t('scanSubstitutionNoCandidatesAfterFilter')
		}
	}

	const runSearch = async () => {
		if (controllerRef.current) return
		if (fromPhoto) m02Timing.request(ingredientName)
		setQueryState({
			contextKey,
			open: true,
			loading: true,
			error: null,
			result: null,
		})
		const controller = new AbortController()
		controllerRef.current = { controller, contextKey }
		try {
			const response = await findIngredientGraphSubstitutions(
				ingredientName,
				ingredients,
				{ allergenConstraints },
				controller.signal,
			)
			if (
				!controller.signal.aborted &&
				controllerRef.current?.controller === controller
			) {
				setQueryState({
					contextKey,
					open: true,
					loading: false,
					error: null,
					result: response,
				})
			}
		} catch (requestError) {
			if (
				!controller.signal.aborted &&
				controllerRef.current?.controller === controller
			) {
				setQueryState({
					contextKey,
					open: true,
					loading: false,
					error: scanRequestError(requestError),
					result: null,
				})
			}
		} finally {
			if (controllerRef.current?.controller === controller) {
				controllerRef.current = null
				onRequestSettled?.(contextKey)
			}
		}
	}
	const toggleAndSearch = async () => {
		if (!open) {
			await runSearch()
			return
		}
		setUseSelection({ contextKey, use: '' })
		controllerRef.current?.controller.abort()
		onRequestSettled?.(contextKey)
		controllerRef.current = null
		setQueryState({
			contextKey,
			open: false,
			loading: false,
			error: null,
			result: null,
		})
	}
	consumeRequestRef.current = consumeRequest
	const openRef = useRef(open)
	openRef.current = open
	const toggleAndSearchRef = useRef(toggleAndSearch)
	toggleAndSearchRef.current = toggleAndSearch
	const hasConsumeRequest = Boolean(consumeRequest)

	// Use the ordinary guarded lookup once, after the confirmed list commits.
	// Defer past StrictMode's provisional mount so it cannot double-send.
	useEffect(() => {
		const currentConsumeRequest = consumeRequestRef.current
		if (!currentConsumeRequest) {
			consumedRequestRef.current = null
			return
		}
		if (consumedRequestRef.current === contextKey) return
		// Mark synchronously so renders before the microtask cannot enqueue
		// duplicate requests for the same confirmed context.
		consumedRequestRef.current = contextKey
		let cancelled = false
		let dispatched = false
		queueMicrotask(() => {
			if (cancelled) return
			dispatched = true
			currentConsumeRequest(contextKey)
			if (!openRef.current) {
				reveal.current = contextKey
				void toggleAndSearchRef.current()
			}
		})
		return () => {
			cancelled = true
			if (!dispatched && consumedRequestRef.current === contextKey) {
				consumedRequestRef.current = null
			}
		}
	}, [contextKey, hasConsumeRequest])

	useEffect(() => {
		if (!open || reveal.current !== contextKey) {
			reveal.current = null
			return
		}
		if (loading) return
		reveal.current = null
		const target =
			resultsRef.current?.querySelector('ul > li > p:first-child') ??
			resultsRef.current
		target?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
	}, [open, loading, contextKey])

	useEffect(() => {
		if (
			!fromPhoto ||
			!open ||
			loading ||
			result?.status !== 'recommendations' ||
			!resultsRef.current
		)
			return
		return observeM02Suggestion(ingredientName, resultsRef.current)
	}, [fromPhoto, open, loading, result, ingredientName, selectedUse])

	// The photo flow must not present an unsupported graph link as a suggestion.
	const eligibleCandidates =
		result?.status === 'recommendations'
			? result.candidates.filter(
					candidate => !fromPhoto || hasPhotoSubstitutionEvidence(candidate),
				)
			: []
	const matchingCandidates =
		result?.status === 'recommendations' && selectedUse
			? eligibleCandidates.filter(candidate =>
					candidate.culinaryUses?.includes(selectedUse),
				)
			: eligibleCandidates
	const unclassifiedCount =
		result?.status === 'recommendations'
			? eligibleCandidates.filter(candidate => !candidate.culinaryUses?.length)
					.length
			: 0

	return (
		<div className={open ? 'w-full min-w-0' : 'min-w-0 max-w-full'}>
			<button
				type='button'
				aria-label={t('scanFindGraphSubstitutionsForIngredient', {
					ingredient: scanIngredientDisplay(locale, ingredientName),
				})}
				aria-expanded={open}
				onClick={() => void toggleAndSearch()}
				className='inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
			>
				{loading ? (
					<Loader2 className='size-3.5 animate-spin' />
				) : (
					<Search className='size-3.5' />
				)}
				{open
					? t('scanHideGraphSubstitutions')
					: t('scanFindGraphSubstitutions')}
			</button>
			{open && (
				<div
					ref={resultsRef}
					data-testid='scan-graph-results'
					className='mt-2 w-full min-w-0 rounded-lg border border-border-subtle bg-bg-elevated p-3 [overflow-wrap:anywhere]'
				>
					{loading && (
						<p className='text-xs text-text-secondary' role='status'>
							{t('scanSubstitutionWorking')}
						</p>
					)}
					{error && (
						<ScanRequestError error={error} onRetry={() => void runSearch()} />
					)}
					{result && (
						<div className='space-y-2'>
							{result.status === 'recommendations' && (
								<p className='text-xs font-semibold text-text-primary'>
									{scanIngredientDisplay(locale, ingredientName)} ·{' '}
									{t('scanSubstitutionVisibleCount', {
										count: matchingCandidates.length,
									})}
								</p>
							)}
							{result.status === 'recommendations' &&
								result.withheldCount > 0 && (
									<p className='text-xs text-text-secondary' role='status'>
										{t('scanSubstitutionAllergenEvidenceMissing', {
											count: result.withheldCount,
										})}
									</p>
								)}
							{result.blockedCount > 0 &&
								result.status !== 'no_candidates_after_filter' && (
									<p className='text-xs text-warning-vivid' role='status'>
										{t('scanSubstitutionConflictBlocked', {
											count: result.blockedCount,
										})}
									</p>
								)}
							<ScanRecipeStep key={ingredientName + profileRevision} original={result.sourceIngredient} matches={recipeMatches}>{recipeStep => (<>
							<ScanExcludedOptions result={result} recipeStep={recipeStep} additionalAllergens={allergenConstraints} />
							{result.status !== 'recommendations' ? (
								<p className='text-xs text-text-secondary' role='status'>
									{result.status === 'constraint_evidence_incomplete'
										? `${scanIngredientDisplay(locale, ingredientName)} · ${statusMessage(result as NonRecommendationResult)}`
										: statusMessage(result as NonRecommendationResult)}
								</p>
							) : fromPhoto && eligibleCandidates.length === 0 ? (
								<p className='text-xs text-text-secondary' role='status'>
									{t('scanSubstitutionSourceUnavailable')}
								</p>
							) : (
								<>
									{matchingCandidates.length > 0 && (
										<p className='text-[11px] leading-5 text-text-secondary'>
											{t('scanSubstitutionGraphCaveat')}
										</p>
									)}
									<label className='block text-xs font-medium text-text-primary'>
										{t('scanSubstitutionUseLabel')}
										<select
											value={selectedUse}
											onChange={event => {
												const value = event.target.value
												if (
													value === '' ||
													value === 'BAKING' ||
													value === 'SAUTEING' ||
													value === 'ROASTING'
												)
													setUseSelection({ contextKey, use: value })
											}}
											className='mt-1 min-h-10 w-full rounded-lg border border-border-subtle bg-bg-card px-2 text-sm'
										>
											<option value=''>{t('scanSubstitutionUseAll')}</option>
											<option value='BAKING'>{t('culinaryUseBaking')}</option>
											<option value='SAUTEING'>
												{t('culinaryUseSauteing')}
											</option>
											<option value='ROASTING'>
												{t('culinaryUseRoasting')}
											</option>
										</select>
									</label>
									<p className='text-xs text-text-secondary'>
										{t('scanSubstitutionUseDisclosure')}
									</p>
									{fromPhoto &&
										eligibleCandidates.length < result.candidates.length && (
											<p role='status' className='text-xs text-text-secondary'>
												{t('scanSubstitutionSourceUnavailable')}
											</p>
										)}
									{selectedUse && (
										<p role='status' className='text-xs text-text-secondary'>
											{t('scanSubstitutionUseCounts', {
												matching: matchingCandidates.length,
												unclassified: unclassifiedCount,
												other:
													eligibleCandidates.length -
													matchingCandidates.length -
													unclassifiedCount,
											})}
										</p>
									)}
									{matchingCandidates.length === 0 && (
										<p role='status' className='text-xs text-text-secondary'>
											{t('scanSubstitutionUseNoMatch')}
										</p>
									)}
									<ul className='space-y-2'>
										{matchingCandidates.map((candidate, index) => (
											<PhotoGraphSubstitutionCard
												key={`${candidate.alternative}-${index}`}
												sourceIngredient={result.sourceIngredient}
												candidate={candidate}
												recipeStep={recipeStep}
												additionalAllergens={allergenConstraints}
											/>
										))}
									</ul>

								</>
							)}
							</>)}</ScanRecipeStep>
						</div>
					)}
				</div>
			)}
		</div>
	)
}
