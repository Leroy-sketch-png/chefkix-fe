'use client'

import { BackendIngredientPolicy } from '@/components/recipe/BackendIngredientPolicy'

import { useTranslations } from 'next-intl'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'
import { PhotoGraphPairEvidence } from './PhotoGraphPairEvidence'
import { PhotoSubstitutionContextSources } from './PhotoSubstitutionContextSources'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'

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
	const identity = candidate.productGraphIdentity
	const endpointLabel = (
		name: string,
		foodName: string | null | undefined,
		foodId: string | null | undefined,
	) =>
		foodId
			? `${foodName ?? name} · foodb:1.0:food-id:${foodId}`
			: `${name} · ${t('scanSubstitutionFooDbUnmapped')}`

	return (
		<li className='rounded-xl border border-border-subtle bg-bg-card p-3'>
			<p className='font-medium text-text-primary'>{candidate.alternative}</p>
			{candidate.context && (
				<p className='mt-1 text-sm text-text-secondary'>{candidate.context}</p>
			)}
			{candidate.ratio !== null && (
				<p className='mt-1 text-xs text-text-muted'>
					{t('scanSubstitutionGraphRatio', { ratio: candidate.ratio })}
				</p>
			)}
			{!candidate.targetResolved && (
				<p className='mt-1 text-xs text-warning-vivid'>
					{t('scanSubstitutionTargetUnresolved')}
				</p>
			)}
			{candidate.contextSources && candidate.contextSources.length > 0 && (
				<PhotoSubstitutionContextSources sources={candidate.contextSources} />
			)}
			<BackendIngredientPolicy
				{...recipeStep}
				additionalAllergens={additionalAllergens}
				dietaryTags={dietaryTags}
				original={sourceIngredient}
				candidate={candidate.alternative}
			/>
			{identity && (
				<div
					className='mt-2 rounded-lg border border-border-subtle bg-bg-elevated/50 p-2 text-xs text-text-secondary'
					data-testid='photo-substitution-foodb-crosswalk'
				>
					<p className='font-medium text-text-primary'>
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
							{identity.sourceRelease} · SHA-256 {identity.sourceFoodJsonSha256}
						</details>
					)}
				</div>
			)}
			<PhotoGraphPairEvidence
				originalIngredient={sourceIngredient}
				candidateIngredient={candidate.alternative}
				identity={identity}
			/>
			<USDAFoundationInlineDifference
				originalIngredient={sourceIngredient}
				candidateIngredient={candidate.alternative}
				context={candidate.context ?? undefined}
			/>
		</li>
	)
}
