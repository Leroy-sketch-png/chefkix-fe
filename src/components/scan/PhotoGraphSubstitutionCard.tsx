'use client'

import { BackendIngredientPolicy } from '@/components/recipe/BackendIngredientPolicy'

import { useLocale, useTranslations } from 'next-intl'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'
import {
	scanIngredientDisplay,
	scanContextDisplay,
} from '@/lib/scan/ingredient-display'
import { SubstitutionNutrition } from '@/components/recipe/SubstitutionNutrition'
import { PhotoGraphPairEvidence } from './PhotoGraphPairEvidence'
import { PhotoSubstitutionContextSources } from './PhotoSubstitutionContextSources'

export function PhotoGraphSubstitutionCard({
	sourceIngredient,
	candidate,
	recipeStep,
	additionalAllergens,
	dietaryTags,
}: {
	sourceIngredient: string
	candidate: PhotoGraphSubstitution
	recipeStep?: import("./ScanRecipeStep").ScanStepContext
	additionalAllergens?: string[]
	dietaryTags?: string[]
}) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const identity = candidate.productGraphIdentity
	const context =
		candidate.context && scanContextDisplay(locale, candidate.context)
	const endpointLabel = (
		name: string,
		foodName: string | null | undefined,
		foodId: string | null | undefined,
	) =>
		foodId
			? `${scanIngredientDisplay(locale, foodName ?? name)} · foodb:1.0:food-id:${foodId}`
			: `${scanIngredientDisplay(locale, name)} · ${t('scanSubstitutionFooDbUnmapped')}`

	return (
		<li className='rounded-xl border border-border-subtle bg-bg-card p-3'>
			<p className='font-medium text-text-primary'>
				{scanIngredientDisplay(locale, candidate.alternative)}
			</p>
			{!candidate.targetResolved && (
				<p className='mt-1 text-xs text-warning-vivid'>
					{t('scanSubstitutionTargetUnresolved')}
				</p>
			)}
			<BackendIngredientPolicy
				{...recipeStep}
				additionalAllergens={additionalAllergens}
				dietaryTags={dietaryTags}
				original={sourceIngredient}
				candidate={candidate.alternative}
			/>
			<details className='mt-2 rounded-lg border border-border-subtle bg-bg-elevated/50 p-2 text-xs text-text-secondary'>
				<summary className='cursor-pointer font-medium text-text-primary'>
					{t('scanSubstitutionSourceDetails')}
				</summary>
				{context && <p className='mt-1'>{context}</p>}
				{candidate.context && !context && (
					<details>
						<summary>{t('scanOriginalContext')}</summary>
						{candidate.context}
					</details>
				)}
				<PhotoSubstitutionContextSources
					sources={candidate.contextSources ?? []}
				/>
				{candidate.ratio !== null && (
					<p className='mt-1'>
						{t('scanSubstitutionGraphRatio', { ratio: candidate.ratio })}
					</p>
				)}
				{identity && (
					<div data-testid='photo-substitution-foodb-crosswalk'>
						<p className='mt-1 font-medium text-text-primary'>
							{t('scanSubstitutionFooDbMapping')}
						</p>
						<p className='mt-1'>
							{endpointLabel(
								sourceIngredient,
								identity.originalFoodName,
								identity.originalFoodId,
							)}
							{' → '}
							{endpointLabel(
								candidate.alternative,
								identity.candidateFoodName,
								identity.candidateFoodId,
							)}
						</p>
						{identity.sourceRelease && identity.sourceFoodJsonSha256 && (
							<details className='mt-1 break-all text-[10px] text-text-muted'>
								<summary>{t('scanSubstitutionFooDbProvenance')}</summary>
								{identity.sourceRelease} · SHA-256{' '}
								{identity.sourceFoodJsonSha256}
							</details>
						)}
					</div>
				)}
				<PhotoGraphPairEvidence
					originalIngredient={sourceIngredient}
					candidateIngredient={candidate.alternative}
					identity={identity}
				/>

			</details>
				<SubstitutionNutrition
					originalIngredient={sourceIngredient}
					candidateIngredient={candidate.alternative}
					context={candidate.context ?? undefined}
				originalCkiId={identity?.originalChefKixIdentityId ?? undefined}
				candidateCkiId={identity?.candidateChefKixIdentityId ?? undefined}
				/>
		</li>
	)
}
