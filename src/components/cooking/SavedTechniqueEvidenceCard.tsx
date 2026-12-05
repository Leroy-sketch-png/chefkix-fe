'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { SubstitutionTechniqueEvidence } from '@/lib/types/search'

export type TechniqueEvidenceJobChoice =
	| 'AROMATICS_BEFORE_TOMATO'
	| 'SAUCE_FINISHING'
	| 'OTHER'

interface SavedTechniqueEvidenceCardProps {
	sourceIngredientName: string
	alternativeName: string
	evidence?: SubstitutionTechniqueEvidence | null
	/** In the player, require an explicit task choice before showing the source. */
	stepScoped?: boolean
	currentStepNumber?: number
	selectedJob?: TechniqueEvidenceJobChoice | ''
	/** Untrusted model hypothesis; shown only as a confirmation prompt, never preselected. */
	suggestedJob?: TechniqueEvidenceJobChoice
	onJobFocus?: () => void
	onJobChange?: (job: TechniqueEvidenceJobChoice | '') => void
	onConfirmSuggestedJob?: (job: TechniqueEvidenceJobChoice) => void
}

function normalizeExactName(value: string) {
	return value.trim().toLowerCase()
}

function safeHttpsUrl(value: string): string | null {
	try {
		const url = new URL(value)
		return url.protocol === 'https:' ? url.toString() : null
	} catch {
		return null
	}
}

/** Shows a cited source example, optionally gated by the cook's explicit step-job choice. */
export function SavedTechniqueEvidenceCard({
	sourceIngredientName,
	alternativeName,
	evidence,
	stepScoped = false,
	currentStepNumber,
	selectedJob = '',
	suggestedJob,
	onJobFocus,
	onJobChange,
	onConfirmSuggestedJob,
}: SavedTechniqueEvidenceCardProps) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	if (
		!evidence ||
		evidence.kind !== 'SOURCE_EXAMPLE' ||
		evidence.job !== 'AROMATICS_BEFORE_TOMATO' ||
		normalizeExactName(evidence.sourceIngredientCanonicalName) !==
			normalizeExactName(sourceIngredientName) ||
		normalizeExactName(evidence.alternativeCanonicalName) !==
			normalizeExactName(alternativeName)
	) {
		return null
	}

	const sourceUrl = safeHttpsUrl(evidence.sourceUrl)
	const sourceExample =
		locale === 'vi' && evidence.sourceExampleVi
			? evidence.sourceExampleVi
			: evidence.sourceExample
	const limitations =
		locale === 'vi' && evidence.limitationsVi
			? evidence.limitationsVi
			: evidence.limitations
	const isSelectedJobMatched = selectedJob === evidence.job
	const isStepScoped = stepScoped
	const showModelSuggestion =
		isStepScoped &&
		currentStepNumber != null &&
		suggestedJob === evidence.job &&
		!selectedJob

	return (
		<section
			aria-label={t(
				isStepScoped
					? 'techniqueEvidenceStepJobSelector'
					: 'techniqueEvidenceSourceExample',
			)}
			className='mt-3 space-y-2 rounded-lg border border-border-subtle bg-bg-card p-3'
		>
			{isStepScoped && (
				<div className='space-y-2'>
					{showModelSuggestion && (
						<div className='rounded-md border border-border-subtle bg-bg p-2'>
							<p className='text-sm text-text-primary' role='status'>
								{t('techniqueEvidenceAiThinksStep', {
									job: t('techniqueEvidenceJobAromaticsBeforeTomato'),
								})}
							</p>
							<p className='mt-1 text-xs text-text-secondary'>
								{t('techniqueEvidenceProvisionalHypothesis')}
							</p>
							<button
								type='button'
								onClick={() => {
									if (suggestedJob) onConfirmSuggestedJob?.(suggestedJob)
								}}
								className='mt-2 min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{t('techniqueEvidenceConfirmAiStepJob')}
							</button>
						</div>
					)}
					<label className='block text-sm font-medium text-text-primary'>
						{currentStepNumber != null
							? t('techniqueEvidenceChooseStepJob', {
									stepNumber: currentStepNumber,
									ingredient: sourceIngredientName,
								})
							: t('techniqueEvidenceNoActiveStep')}
						{currentStepNumber != null && (
							<select
								aria-label={t('techniqueEvidenceChooseStepJob', {
									stepNumber: currentStepNumber,
									ingredient: sourceIngredientName,
								})}
								value={selectedJob}
								onFocus={onJobFocus}
								onChange={event =>
									onJobChange?.(
										event.target.value as TechniqueEvidenceJobChoice | '',
									)
								}
								className='mt-1 min-h-10 w-full rounded-lg border border-border bg-bg px-3 py-2 text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								<option value=''>{t('techniqueEvidenceJobPlaceholder')}</option>
								<option value='AROMATICS_BEFORE_TOMATO'>
									{t('techniqueEvidenceJobAromaticsBeforeTomato')}
								</option>
								<option value='SAUCE_FINISHING'>
									{t('techniqueEvidenceJobSauceFinishing')}
								</option>
								<option value='OTHER'>{t('techniqueEvidenceJobOther')}</option>
							</select>
						)}
					</label>
					{currentStepNumber != null && !isSelectedJobMatched && (
						<p className='text-sm text-text-secondary' role='status'>
							{selectedJob
								? t('techniqueEvidenceNoJobMatch')
								: t('techniqueEvidenceNoJobSelected')}
						</p>
					)}
				</div>
			)}
			{(!isStepScoped ||
				(currentStepNumber != null && isSelectedJobMatched)) && (
				<div className='space-y-2'>
					<p className='text-xs font-semibold text-text-primary'>
						{t('techniqueEvidenceSourceExample')}
					</p>
					<h4 className='text-sm font-semibold text-text-primary'>
						{t('techniqueEvidenceJobAromaticsBeforeTomato')}
					</h4>
					<p className='text-sm text-text-secondary'>
						{isStepScoped && currentStepNumber != null
							? t('techniqueEvidenceScopedLimit', {
									stepNumber: currentStepNumber,
								})
							: t('techniqueEvidenceNotStepMatch')}
					</p>
					<p className='text-sm text-text-primary'>{sourceExample}</p>
					<p className='text-xs text-text-secondary'>{limitations}</p>
					<p className='text-xs text-text-muted'>
						{evidence.sourceTitle} · {evidence.sourceLocation}
					</p>
					{sourceUrl && (
						<a
							href={sourceUrl}
							target='_blank'
							rel='noopener noreferrer'
							className='inline-flex min-h-10 items-center text-sm font-medium text-brand underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{t('techniqueEvidenceOpenSource')}
						</a>
					)}
				</div>
			)}
		</section>
	)
}
