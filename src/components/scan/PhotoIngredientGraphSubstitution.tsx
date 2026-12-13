'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { PhotoGraphSubstitutionCard } from './PhotoGraphSubstitutionCard'

type NonRecommendationResult = Omit<PhotoSubstitutionResult, 'status'> & {
	status: Exclude<PhotoSubstitutionResult['status'], 'recommendations'>
}

export function PhotoIngredientGraphSubstitution({
	ingredientName,
	ingredients,
	allergenConstraints = [],
	profileRevision = 0,
}: {
	ingredientName: string
	ingredients: string[]
	allergenConstraints?: string[]
	profileRevision?: number
}) {
	const t = useTranslations('cooking')
	const controllerRef = useRef<{
		controller: AbortController
		contextKey: string
	} | null>(null)
	const contextKey = JSON.stringify([
		ingredientName,
		ingredients,
		allergenConstraints,
		profileRevision,
	])
	const [queryState, setQueryState] = useState<{
		contextKey: string
		open: boolean
		loading: boolean
		error: string | null
		result: PhotoSubstitutionResult | null
	}>({ contextKey, open: false, loading: false, error: null, result: null })
	const currentQueryState =
		queryState.contextKey === contextKey
			? queryState
			: { contextKey, open: false, loading: false, error: null, result: null }
	const { open, loading, error, result } = currentQueryState

	useEffect(() => () => controllerRef.current?.controller.abort(), [])

	useEffect(() => {
		const activeRequest = controllerRef.current
		if (activeRequest && activeRequest.contextKey !== contextKey) {
			activeRequest.controller.abort()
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
				return t('scanSubstitutionNoCandidatesAfterFilter')
		}
	}

	const toggleAndSearch = async () => {
		if (open) {
			controllerRef.current?.controller.abort()
			controllerRef.current = null
			setQueryState({
				contextKey,
				open: false,
				loading: false,
				error: null,
				result: null,
			})
			return
		}
		setQueryState({
			contextKey,
			open: true,
			loading: true,
			error: null,
			result: null,
		})
		controllerRef.current?.controller.abort()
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
					error:
						requestError instanceof Error
							? requestError.message
							: t('scanSubstitutionUnavailable'),
					result: null,
				})
			}
		} finally {
			if (controllerRef.current?.controller === controller) {
				controllerRef.current = null
			}
		}
	}

	return (
		<div className='shrink-0'>
			<button
				type='button'
				aria-label={t('scanFindGraphSubstitutionsForIngredient', {
					ingredient: ingredientName,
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
				<div className='mt-2 w-full min-w-[min(24rem,80vw)] rounded-lg border border-border-subtle bg-bg-elevated p-3 sm:min-w-80'>
					{loading && (
						<p className='text-xs text-text-secondary' role='status'>
							{t('scanSubstitutionWorking')}
						</p>
					)}
					{error && (
						<p className='text-xs text-warning-vivid' role='alert'>
							{error}
						</p>
					)}
					{result && (
						<div className='space-y-2'>
							{result.status !== 'recommendations' ? (
								<p className='text-xs text-text-secondary' role='status'>
									{statusMessage(result as NonRecommendationResult)}
								</p>
							) : (
								<>
									<p className='text-xs font-semibold text-text-primary'>
										{t('scanSubstitutionGraphMatches', {
											ingredient: result.sourceIngredient,
										})}
									</p>
									<ul className='space-y-2'>
										{result.candidates.map((candidate, index) => (
											<PhotoGraphSubstitutionCard
												key={`${candidate.alternative}-${index}`}
												sourceIngredient={result.sourceIngredient}
												candidate={candidate}
											/>
										))}
									</ul>
								</>
							)}
							<p className='text-[11px] leading-5 text-text-muted'>
								{t('scanSubstitutionGraphCaveat')}
							</p>
						</div>
					)}
				</div>
			)}
		</div>
	)
}
