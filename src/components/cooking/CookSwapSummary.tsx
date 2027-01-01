'use client'

import { useTranslations } from 'next-intl'
import { IngredientQuestions } from '@/components/recipe/IngredientQuestions'
import {
	useIngredientPolicy,
	PolicyAttribution,
	type IngredientPolicyInput,
} from '@/components/recipe/BackendIngredientPolicy'

import type { IngredientPolicyState } from '@/components/recipe/BackendIngredientPolicy'

interface CookSwapSummaryProps {
	policyState?: IngredientPolicyState
	policyInput?: IngredientPolicyInput
	original: string
	replacement: string
	amount?: string | null
	action?: string | null
	change?: string | null
}

/** Display only the amount and method supplied by the reviewed guidance path. */
export function CookSwapSummary({
	policyState,
	policyInput,
	original,
	replacement,
	amount,
	action,
	change,
}: CookSwapSummaryProps) {
	const t = useTranslations('cooking')
	const ownPolicy = useIngredientPolicy(policyState ? undefined : policyInput)
	const backendPolicy = policyState ?? ownPolicy
	const backendGuidance = backendPolicy.result?.guidance
	const backendRequired = Boolean(policyState || policyInput)
	return (
		<div className='space-y-3' data-testid='cook-result-summary'>
			<div>
				<p className='text-sm text-text-secondary'>
					{t('cookResultReplacing', { ingredient: original })}
				</p>
				<h3 className='mt-1 break-words text-xl font-bold text-text-primary'>
					{replacement}
				</h3>
			</div>
			<dl className='grid gap-3 sm:grid-cols-2'>
				<div className='rounded-lg border border-border-subtle bg-bg-card p-3'>
					<dt className='text-xs font-semibold text-text-secondary'>
						{t('cookSwapAmount')}
					</dt>
					<dd
						className='mt-1 text-base leading-relaxed text-text-primary'
						data-testid='cook-result-amount'
					>
						{backendRequired
							? backendGuidance?.amount || backendGuidance?.evidenceGaps?.[0] || t('cookResultAmountUnknown')
							: amount?.trim() || t('cookResultAmountUnknown')}
					</dd>
				</div>
				<div className='rounded-lg border border-border-subtle bg-bg-card p-3'>
					<dt className='text-xs font-semibold text-text-secondary'>
						{t('cookResultMethodLabel')}
					</dt>
					<dd
						className='mt-1 text-base leading-relaxed text-text-primary'
						data-testid='cook-result-method'
					>
						{backendRequired
							? backendGuidance?.method || t('cookResultMethodUnknown')
							: action?.trim() || t('cookResultMethodUnknown')}
					</dd>
				</div>
			</dl>
			<IngredientQuestions key={backendPolicy.answerScope + replacement} state={backendPolicy} />
			<PolicyAttribution
				result={backendPolicy.result}
				loading={backendPolicy.loading}
				unavailable={backendPolicy.unavailable}
			/>
			{change?.trim() && (
				<p className='text-sm leading-relaxed text-text-secondary'>{change}</p>
			)}
		</div>
	)
}
