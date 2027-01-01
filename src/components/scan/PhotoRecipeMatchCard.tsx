'use client'

import Link from 'next/link'
import { ArrowRight, Clock3, Sparkles } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { SubstitutionButton } from '@/components/recipe/SubstitutionButton'
import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import { localizedRecipeDifficulty } from '@/lib/recipe-localization'
import { safeRecipeImageSrc } from '@/lib/imageSafety'
import type { PhotoRecipeMatch } from '@/lib/types/photo-intelligence'

interface PhotoRecipeMatchCardProps {
	match: PhotoRecipeMatch
}

/** Displays one graph/retrieval match and keeps substitution actions local to the card. */
export function PhotoRecipeMatchCard({ match }: PhotoRecipeMatchCardProps) {
	const t = useTranslations('cooking')
	const measurements = useTranslations('measurements')
	const locale = useLocale()
	const imageUrl = safeRecipeImageSrc(match.coverImageUrl ?? undefined)
	const isStoredOverlap = match.matchMethod === 'exact-ingredient-overlap'
	const recipeIngredients =
		match.matchedIngredients !== null && match.missingIngredients !== null
			? [...new Set([...match.matchedIngredients, ...match.missingIngredients])]
			: undefined

	return (
		<article className='overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-sm'>
			<div className='flex gap-4 p-4'>
				{imageUrl ? (
					<img
						src={imageUrl}
						alt=''
						className='size-20 shrink-0 rounded-xl object-cover'
						loading='lazy'
					/>
				) : (
					<div
						className='size-20 shrink-0 rounded-xl bg-brand/10'
						aria-hidden='true'
					/>
				)}
				<div className='min-w-0 flex-1'>
					<div className='flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:justify-between sm:gap-3'>
						<h3 className='min-w-0 break-words font-semibold text-text-primary'>
							{match.recipeTitle}
						</h3>
						{match.matchMethod === 'exact-ingredient-overlap' ? (
							<span className='max-w-full shrink-0 whitespace-normal break-words rounded-full bg-bg-elevated px-2 py-1 text-xs font-semibold text-text-secondary'>
								{match.matchedIngredients === null
									? t('scanStoredOverlapCountUnavailable')
									: t('scanStoredOverlapCount', {
											matched: match.matchedIngredients.length,
											provided: match.inputIngredientCount ?? 0,
										})}
							</span>
						) : (
							match.matchScore !== undefined && (
								<span className='max-w-full shrink-0 whitespace-normal break-words rounded-full bg-success/12 px-2 py-1 text-xs font-bold text-success'>
									{Math.round(match.matchScore * 100)}%
								</span>
							)
						)}
					</div>
					<div className='mt-2 flex flex-wrap gap-3 text-xs text-text-muted'>
						{match.totalTimeMinutes !== undefined && (
							<span className='inline-flex items-center gap-1'>
								<Clock3 className='size-3.5' />{' '}
								{measurements('minutes', { count: match.totalTimeMinutes })}
							</span>
						)}
						{match.difficulty && (
							<span>{localizedRecipeDifficulty(match.difficulty, locale)}</span>
						)}
					</div>
				</div>
			</div>

			<div className='space-y-4 border-t border-border-subtle px-4 py-3'>
				<div className='grid gap-3 sm:grid-cols-2'>
					<div>
						<p className='mb-1 text-xs font-semibold uppercase tracking-wide text-success'>
							{t(
								isStoredOverlap
									? 'scanStoredOverlapMatchedIngredients'
									: 'scanMatchedIngredients',
							)}
						</p>
						<p className='text-sm text-text-secondary'>
							{match.matchedIngredients === null
								? t('scanMatchedIngredientsUnavailable')
								: match.matchedIngredients.length > 0
									? match.matchedIngredients
											.map(name => scanIngredientDisplay(locale, name))
											.join(', ')
									: t('scanNoMatchedIngredients')}
						</p>
					</div>
					<div>
						<p className='mb-1 text-xs font-semibold uppercase tracking-wide text-warning-vivid'>
							{t(
								isStoredOverlap
									? 'scanStoredOverlapMissingIngredients'
									: 'scanMissingIngredients',
							)}
						</p>
						{match.missingIngredients === null ? (
							<p className='text-sm text-text-secondary'>
								{t('scanMissingIngredientsUnavailable')}
							</p>
						) : match.missingIngredients.length > 0 ? (
							<ul className='space-y-1 text-sm text-text-secondary'>
								{match.missingIngredients.map(ingredient => (
									<li
										key={ingredientIdentityKey(ingredient)}
										className='group flex items-center justify-between gap-2'
									>
										<span>{scanIngredientDisplay(locale, ingredient)}</span>
										<SubstitutionButton
											ingredientName={ingredient}
											recipeTitle={match.recipeTitle}
											recipeIngredients={recipeIngredients}
										/>
									</li>
								))}
							</ul>
						) : (
							<p className='text-sm text-text-secondary'>
								{t(
									isStoredOverlap
										? 'scanStoredOverlapNoMissingIngredients'
										: 'scanNoMissingIngredients',
								)}
							</p>
						)}
					</div>
				</div>

				<div className='flex flex-wrap items-center justify-between gap-3'>
					<p className='inline-flex items-center gap-1.5 text-xs text-text-muted'>
						<Sparkles className='size-3.5 text-brand' />{' '}
						{t('scanSubstitutionSafetyHint')}
					</p>
					<Link
						href={`/recipes/${match.recipeId}?from=scan`}
						className='inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand/80'
					>
						{t('scanViewRecipe')} <ArrowRight className='size-4' />
					</Link>
				</div>
			</div>
		</article>
	)
}
