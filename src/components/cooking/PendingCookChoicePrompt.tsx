'use client'

import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type {
	CookChoiceAdjustment,
	CookChoiceDetail,
	PendingCookChoice,
} from '@/store/cookingStore'
import type { AllergenSafetyResult } from '@/lib/allergen-safety'
import { getSavedUseIngredientDisplay } from '@/lib/saved-use-source-translation'
import { AllergenSafetyIndicator } from '@/components/recipe/AllergenSafetyIndicator'
import { SavedUseSourceText } from './SavedUseSourceText'
import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'

interface PendingCookChoicePromptProps {
	choice: PendingCookChoice
	stepNumber: number | null
	stepTitle?: string
	stepDescription?: string
	currentStepNumber: number
	onApply: (adjustment: CookChoiceAdjustment) => void
	onCancel: () => void
	safety: AllergenSafetyResult
}

export function PendingCookChoicePrompt({
	choice,
	stepNumber,
	stepTitle,
	stepDescription,
	currentStepNumber,
	onApply,
	onCancel,
	safety,
}: PendingCookChoicePromptProps) {
	const locale = useLocale()
	const t = useTranslations('cooking')
	const [amount, setAmount] = useState<CookChoiceDetail>({
		status: 'unspecified',
	})
	const [method, setMethod] = useState<CookChoiceDetail>({
		status: 'unspecified',
	})
	const [timing, setTiming] = useState<CookChoiceDetail>({
		status: 'unspecified',
	})
	const isAtTargetStep = stepNumber != null && currentStepNumber === stepNumber
	const stepConflict =
		isAtTargetStep &&
		hasBatterLiquidConflict(
			choice.originalIngredient,
			choice.substituteIngredient,
			stepDescription,
		)
	const adjustment: CookChoiceAdjustment = { amount, method, timing }
	const hasIncompleteAdjustment = [amount, method, timing].some(
		field => field.status === 'adjusted' && !field.value?.trim(),
	)
	const renderDetailEditor = (
		field: 'amount' | 'method' | 'timing',
		value: CookChoiceDetail,
		setValue: (next: CookChoiceDetail) => void,
	) => {
		const capitalizedField = `${field[0].toUpperCase()}${field.slice(1)}`
		const label = t(`cookChoice${capitalizedField}Label`)
		return (
			<div className='grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center'>
				<label
					className='text-sm font-medium text-text-primary'
					htmlFor={`cook-choice-${field}`}
				>
					{label}
				</label>
				<div className='grid gap-2'>
					<select
						id={`cook-choice-${field}`}
						value={value.status}
						className='min-h-10 rounded-lg border border-border bg-bg-card px-3 text-sm text-text-primary'
						onChange={event =>
							setValue({
								status: event.target.value as CookChoiceDetail['status'],
								value:
									event.target.value === 'adjusted' ? value.value : undefined,
							})
						}
					>
						<option value='unspecified'>
							{t('cookChoiceDetailUnspecified')}
						</option>
						<option value='unchanged'>{t('cookChoiceDetailUnchanged')}</option>
						<option value='adjusted'>{t('cookChoiceDetailAdjusted')}</option>
					</select>
					{value.status === 'adjusted' && (
						<input
							aria-label={label}
							className='min-h-10 rounded-lg border border-border bg-bg-card px-3 text-sm text-text-primary'
							maxLength={field === 'amount' ? 80 : 160}
							placeholder={t(`cookChoice${capitalizedField}Placeholder`)}
							value={value.value ?? ''}
							onChange={event =>
								setValue({ ...value, value: event.target.value })
							}
						/>
					)}
				</div>
			</div>
		)
	}

	return (
		<section
			aria-labelledby='pending-cook-choice-title'
			className='mx-auto mb-4 w-full max-w-2xl rounded-2xl border border-brand/30 bg-brand/5 p-4'
			data-testid='pending-cook-choice-prompt'
		>
			<h3
				id='pending-cook-choice-title'
				className='font-semibold text-text-primary'
			>
				{t(
					stepConflict ? 'recordedBatterChoiceTitle' : 'pendingCookChoiceTitle',
					{
						substitute: getSavedUseIngredientDisplay(
							locale,
							choice.substituteIngredient,
							key => t(key),
						),
						original: getSavedUseIngredientDisplay(
							locale,
							choice.originalIngredient,
							key => t(key),
						),
					},
				)}
			</h3>
			{!stepConflict && choice.context && (
				<div className='mt-2 rounded-lg border border-border-subtle bg-bg-card px-3 py-2'>
					<p className='text-xs font-semibold text-text-secondary'>
						{t('savedUseContextLabel')}
					</p>
					<SavedUseSourceText
						value={choice.context}
						field='context'
						className='mt-1 text-sm text-text-secondary'
					/>
					<p className='mt-1 text-xs text-text-muted'>
						{t('savedUseContextDisclosure')}
					</p>
				</div>
			)}
			{!stepConflict && choice.authoredVariation && (
				<div className='mt-3 rounded-xl border border-border-subtle bg-bg-card p-3'>
					<p className='text-xs font-semibold uppercase tracking-wide text-text-secondary'>
						{t('authoredVariationLabel')}
					</p>
					<p className='mt-1 text-xs text-text-muted'>
						{t('authoredVariationBy', {
							author: choice.authoredVariation.authorName,
						})}
					</p>
					<p className='mt-2 text-sm font-medium text-text-primary'>
						{choice.authoredVariation.originalForm} →{' '}
						{choice.authoredVariation.alternativeForm}
					</p>
					<p className='mt-1 whitespace-pre-line text-sm text-text-secondary'>
						{choice.authoredVariation.instruction}
					</p>
					<p className='mt-2 text-xs text-text-muted'>
						{t('authoredVariationSelectionDisclosure')}
					</p>
				</div>
			)}
			<p className='mt-2 text-sm text-text-secondary'>
				{t('pendingCookChoiceDisclosure')}
			</p>
			{stepNumber == null && (
				<p
					className='mt-2 rounded-lg border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-secondary'
					role='status'
				>
					{t('pendingCookChoiceTargetUnavailable')}
				</p>
			)}
			{stepNumber != null && !isAtTargetStep && (
				<p
					className='mt-2 rounded-lg border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-secondary'
					role='status'
				>
					{t('pendingCookChoiceReturnToTarget', { stepNumber })}
				</p>
			)}
			{stepConflict && (
				<p className='mt-2 text-sm text-text-secondary' role='status'>
					{t('batterChoiceConflict')}
				</p>
			)}
			{isAtTargetStep && !stepConflict && (
				<fieldset className='mt-3 space-y-3 rounded-xl border border-border-subtle bg-bg-card/70 p-3'>
					<legend className='px-1 text-sm font-semibold text-text-primary'>
						{t('cookChoiceAdjustmentTitle')}
					</legend>
					{stepTitle && (
						<p className='text-sm text-text-secondary'>{stepTitle}</p>
					)}
					{renderDetailEditor('amount', amount, setAmount)}
					{renderDetailEditor('method', method, setMethod)}
					{renderDetailEditor('timing', timing, setTiming)}
					{hasIncompleteAdjustment && (
						<p className='text-sm text-error' role='status'>
							{t('cookChoiceAdjustmentRequired')}
						</p>
					)}
					<p className='text-xs text-text-muted'>
						{t('cookChoiceTimerDisclosure')}
					</p>
				</fieldset>
			)}
			<p className='mt-1 text-xs text-text-muted'>
				{t('yourChoiceNotRecommendation')}
			</p>
			<div className='mt-3'>
				<AllergenSafetyIndicator safety={safety} compact />
			</div>
			<div className='mt-3 flex flex-wrap gap-2'>
				<button
					type='button'
					disabled={
						stepConflict ||
						safety.status === 'blocked' ||
						!isAtTargetStep ||
						hasIncompleteAdjustment
					}
					onClick={() => onApply(adjustment)}
					className='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<Check className='size-4' aria-hidden='true' />
					{stepNumber == null
						? t('pendingCookChoiceTargetUnavailable')
						: t('addChoiceToTargetStep', { stepNumber })}
				</button>
				<button
					type='button'
					onClick={onCancel}
					className='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-medium text-text-secondary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<X className='size-4' aria-hidden='true' />
					{t('cancelPendingCookChoice')}
				</button>
			</div>
		</section>
	)
}
