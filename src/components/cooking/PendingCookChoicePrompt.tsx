'use client'

import { Check, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import type { PendingCookChoice } from '@/store/cookingStore'
import type { AllergenSafetyResult } from '@/lib/allergen-safety'
import { getSavedUseIngredientDisplay } from '@/lib/saved-use-source-translation'
import { AllergenSafetyIndicator } from '@/components/recipe/AllergenSafetyIndicator'
import { SavedUseSourceText } from './SavedUseSourceText'

interface PendingCookChoicePromptProps {
	choice: PendingCookChoice
	stepNumber: number
	currentStepNumber: number
	onApply: () => void
	onCancel: () => void
	safety: AllergenSafetyResult
}

export function PendingCookChoicePrompt({
	choice,
	stepNumber,
	currentStepNumber,
	onApply,
	onCancel,
	safety,
}: PendingCookChoicePromptProps) {
	const locale = useLocale()
	const t = useTranslations('cooking')
	const isAtTargetStep = currentStepNumber === stepNumber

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
				{t('pendingCookChoiceTitle', {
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
				})}
			</h3>
			{choice.context && (
				<SavedUseSourceText
					value={choice.context}
					field='context'
					className='mt-1 text-sm text-text-secondary'
				/>
			)}
			<p className='mt-2 text-sm text-text-secondary'>
				{t('pendingCookChoiceDisclosure')}
			</p>
			{!isAtTargetStep && (
				<p
					className='mt-2 rounded-lg border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-secondary'
					role='status'
				>
					{t('pendingCookChoiceReturnToTarget', { stepNumber })}
				</p>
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
					disabled={safety.status === 'blocked' || !isAtTargetStep}
					onClick={onApply}
					className='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<Check className='size-4' aria-hidden='true' />
					{t('addChoiceToTargetStep', { stepNumber })}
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
