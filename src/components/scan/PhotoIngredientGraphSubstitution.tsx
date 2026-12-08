'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'
import { findIngredientGraphSubstitutions } from '@/services/photo-substitution'
import { PhotoGraphSubstitutionCard } from './PhotoGraphSubstitutionCard'

export function PhotoIngredientGraphSubstitution({
	ingredientName,
	ingredients,
	allergenConstraints = [],
}: {
	ingredientName: string
	ingredients: string[]
	allergenConstraints?: string[]
}) {
	const t = useTranslations('cooking')
	const controllerRef = useRef<AbortController | null>(null)
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [result, setResult] = useState<PhotoSubstitutionResult | null>(null)

	useEffect(
		() => () => controllerRef.current?.abort(),
		[],
	)

	const statusMessage = (response: PhotoSubstitutionResult) => {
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
			case 'no_candidates_after_filter':
				return t('scanSubstitutionNoCandidatesAfterFilter')
			case 'recommendations':
				return null
		}
	}

	const toggleAndSearch = async () => {
		if (open) {
			controllerRef.current?.abort()
			controllerRef.current = null
			setOpen(false)
			setLoading(false)
			return
		}
		setOpen(true)
		setLoading(true)
		setError(null)
		setResult(null)
		controllerRef.current?.abort()
		const controller = new AbortController()
		controllerRef.current = controller
		try {
			const response = await findIngredientGraphSubstitutions(
				ingredientName,
				ingredients,
				{ allergenConstraints },
				controller.signal,
			)
			if (!controller.signal.aborted) setResult(response)
		} catch (requestError) {
			if (!controller.signal.aborted) {
				setError(
					requestError instanceof Error
						? requestError.message
						: t('scanSubstitutionUnavailable'),
				)
			}
		} finally {
			if (controllerRef.current === controller) {
				controllerRef.current = null
				if (!controller.signal.aborted) setLoading(false)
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
									{statusMessage(result)}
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
