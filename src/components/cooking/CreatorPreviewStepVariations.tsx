'use client'

import { useTranslations } from 'next-intl'
import type { RecipeStepVariation } from '@/lib/types/recipe'
import { useCookingStore } from '@/store/cookingStore'

interface CreatorPreviewStepVariationsProps {
	recipeId: string
	stepNumber: number
	variations: RecipeStepVariation[]
	authorName: string
}

/** Offers creator-authored alternatives only inside the local creator preview. */
export function CreatorPreviewStepVariations({
	recipeId,
	stepNumber,
	variations,
	authorName,
}: CreatorPreviewStepVariationsProps) {
	const t = useTranslations('cooking')
	const selectAuthoredStepVariationForCooking = useCookingStore(
		state => state.selectAuthoredStepVariationForCooking,
	)
	const usableVariations = variations.filter(variation =>
		[
			variation.id,
			variation.originalForm,
			variation.alternativeForm,
			variation.instruction,
			authorName,
		].every(value => typeof value === 'string' && value.trim().length > 0),
	)

	if (usableVariations.length === 0) return null

	return (
		<section
			aria-label={t('previewStepVariationsTitle')}
			className='mx-auto mb-4 w-full max-w-2xl rounded-2xl border border-border-subtle bg-bg-card/70 p-4'
			data-testid='creator-preview-step-variations'
		>
			<h3 className='text-sm font-semibold text-text-primary'>
				{t('previewStepVariationsTitle')}
			</h3>
			<p className='mt-1 text-xs text-text-secondary'>
				{t('authoredVariationSelectionDisclosure')}
			</p>
			<div className='mt-3 flex flex-wrap gap-2'>
				{usableVariations.map(variation => (
					<button
						key={variation.id}
						type='button'
						aria-label={t('previewStepVariationChoice', {
							original: variation.originalForm,
							alternative: variation.alternativeForm,
						})}
						className='min-h-10 rounded-xl border border-border px-3 py-2 text-left text-sm font-medium text-text-primary hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
						onClick={() =>
							selectAuthoredStepVariationForCooking({
								recipeId,
								stepNumber,
								variation: { ...variation, authorName },
							})
						}
					>
						{variation.originalForm} → {variation.alternativeForm}
					</button>
				))}
			</div>
		</section>
	)
}
