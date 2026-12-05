'use client'

import { useTranslations } from 'next-intl'
import type { RecipeStepVariation } from '@/lib/types/recipe'
import { normalizeRecipeStepVariations } from '@/lib/recipeStepVariations'

interface RecipeStepVariationsEditorProps {
	variations?: RecipeStepVariation[] | null
	onChange: (variations: RecipeStepVariation[]) => void
}

export function RecipeStepVariationsEditor({
	variations: inputVariations,
	onChange,
}: RecipeStepVariationsEditorProps) {
	const t = useTranslations('recipe')
	const variations = normalizeRecipeStepVariations(inputVariations)
	const update = (id: string, updates: Partial<RecipeStepVariation>) =>
		onChange(
			variations.map(variation =>
				variation.id === id ? { ...variation, ...updates } : variation,
			),
		)

	return (
		<details className='rounded-xl border border-border-subtle bg-bg-card/60 p-3'>
			<summary className='cursor-pointer text-sm font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'>
				{t('stepVariations')}
			</summary>
			<p className='mt-2 text-xs text-text-secondary'>
				{t('stepVariationsDisclosure')}
			</p>
			<div className='mt-3 space-y-3'>
				{variations.map((variation, index) => (
					<fieldset
						key={variation.id}
						className='space-y-2 rounded-lg border border-border-subtle p-3'
					>
						<legend className='px-1 text-xs font-semibold text-text-secondary'>
							{t('stepVariationNumber', { number: index + 1 })}
						</legend>
						<label className='grid gap-1 text-xs font-medium text-text-secondary'>
							{t('variationOriginalForm')}
							<input
								value={variation.originalForm}
								maxLength={160}
								onChange={event =>
									update(variation.id, { originalForm: event.target.value })
								}
								className='min-h-10 rounded-lg border border-border bg-bg px-3 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
							/>
						</label>
						<label className='grid gap-1 text-xs font-medium text-text-secondary'>
							{t('variationAlternativeForm')}
							<input
								value={variation.alternativeForm}
								maxLength={160}
								onChange={event =>
									update(variation.id, {
										alternativeForm: event.target.value,
									})
								}
								className='min-h-10 rounded-lg border border-border bg-bg px-3 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
							/>
						</label>
						<label className='grid gap-1 text-xs font-medium text-text-secondary'>
							{t('variationInstruction')}
							<textarea
								value={variation.instruction}
								maxLength={3000}
								onChange={event =>
									update(variation.id, { instruction: event.target.value })
								}
								className='min-h-20 rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
							/>
						</label>
						<button
							type='button'
							onClick={() =>
								onChange(variations.filter(item => item.id !== variation.id))
							}
							className='min-h-9 text-sm font-medium text-error focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{t('removeStepVariation')}
						</button>
					</fieldset>
				))}
				{variations.length < 5 && (
					<button
						type='button'
						onClick={() =>
							onChange([
								...variations,
								{
									id: `variation-${crypto.randomUUID()}`,
									originalForm: '',
									alternativeForm: '',
									instruction: '',
								},
							])
						}
						className='min-h-10 rounded-lg border border-border px-3 text-sm font-medium text-text-primary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('addStepVariation')}
					</button>
				)}
			</div>
		</details>
	)
}
