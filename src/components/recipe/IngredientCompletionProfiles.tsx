'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	completionProfilesFor,
	resolveCompletionSelection,
	selectCompletionProfile,
	type CompletionSelection,
} from '@/lib/ingredient-completion'
import { UsdaSourceDetailRows } from './UsdaSourceDetailRows'

function ProfileSide({
	ingredient,
	context,
}: {
	ingredient: string
	context?: string
}) {
	const t = useTranslations('usdaFoundation')
	const [selection, setSelection] = useState<CompletionSelection>()
	const choices = completionProfilesFor(ingredient)
	const selected = resolveCompletionSelection(ingredient, context, selection)
	if (!choices.length) return null
	return (
		<div className='space-y-2'>
			<p className='font-semibold'>{ingredient}</p>
			{choices.map(profile => (
				<button
					key={profile.id}
					data-completion-profile-id={profile.id}
					type='button'
					aria-pressed={selected?.id === profile.id}
					onClick={() =>
						setSelection(
							selectCompletionProfile(profile.id, ingredient, context),
						)
					}
					className='block min-h-10 w-full rounded border border-border-subtle px-2 py-1 text-left text-brand hover:underline'
				>
					{profile.title}
				</button>
			))}
			{selected && (
				<div
					className='space-y-2 rounded border border-border-subtle bg-bg-elevated/40 p-2'
					data-testid='ingredient-completion-selected'
					data-completion-profile-id={selected.id}
					data-completion-stage={selected.stage}
				>
					<p>{selected.note}</p>
					<p className='font-semibold'>
						{t(`completionStages.${selected.stage}`)}
					</p>
					<p>{selected.basis}</p>
					{selected.inputMassGrams !== undefined && (
						<p>
							{t('completionInputMass', { grams: selected.inputMassGrams })}
						</p>
					)}
					{selected.components?.map(component => (
						<div key={`${component.fdcId}-${component.name}`}>
							<p>
								{component.name} · {component.grams} g
							</p>
							<a
								className='text-brand underline'
								href={component.source.url}
								target='_blank'
								rel='noreferrer'
							>
								{component.sourceDescription} · FDC {component.fdcId}
								{component.massEvidence.portionId
									? ` · portion ${component.massEvidence.portionId}`
									: ''}
							</a>
							<UsdaSourceDetailRows fdcId={component.fdcId} />
						</div>
					))}
					{selected.stage === 'process_reference' && (
						<p className='font-semibold'>{t('completionYieldPending')}</p>
					)}
					{selected.nutrients.map(nutrient => (
						<div
							key={nutrient.key}
							className='flex flex-wrap justify-between gap-2 border-t border-border-subtle py-1'
						>
							<span>{nutrient.label}</span>
							<span>
								{nutrient.amount === null
									? t('states.unknown')
									: `${Number(nutrient.amount.toFixed(4))} ${nutrient.unit}`}
							</span>
						</div>
					))}
					{selected.sourceNutrients && (
						<details>
							<summary>{t('allSourceNutrients')}</summary>
							{selected.sourceNutrients.map((row, index) => (
								<p key={index}>
									{row.label} · {row.value} {row.unit}
								</p>
							))}
						</details>
					)}
					<a
						className='block text-brand underline'
						href={selected.source.url}
						target='_blank'
						rel='noreferrer'
					>
						{t('completionPrimarySource')}
					</a>
					{selected.attribution && (
						<p className='text-2xs text-text-muted'>{selected.attribution}</p>
					)}
					<details className='text-2xs text-text-muted'>
						<summary>{t('sourceDetails')}</summary>
						<p className='break-all'>
							{selected.id} · SHA-256 {selected.source.sha256}
						</p>
					</details>
				</div>
			)}
		</div>
	)
}

export function IngredientCompletionProfiles({
	originalIngredient,
	candidateIngredient,
	context,
}: {
	originalIngredient: string
	candidateIngredient: string
	context?: string
}) {
	const t = useTranslations('usdaFoundation')
	if (
		!completionProfilesFor(originalIngredient).length &&
		!completionProfilesFor(candidateIngredient).length
	)
		return null
	return (
		<details className='mt-2 border-t border-border-subtle pt-2 text-xs text-text-secondary'>
			<summary className='cursor-pointer font-semibold'>
				{t('completionTitle')}
			</summary>
			<p className='my-2'>{t('completionChooseWarning')}</p>
			<div className='grid gap-3 sm:grid-cols-2'>
				<ProfileSide ingredient={originalIngredient} context={context} />
				<ProfileSide ingredient={candidateIngredient} />
			</div>
		</details>
	)
}
