'use client'

import { useLocale, useTranslations } from 'next-intl'
import { localizePolicyMethod } from '@/lib/cooking/ingredient-display'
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
	const vi = useLocale().startsWith('vi')
	const ownPolicy = useIngredientPolicy(policyState ? undefined : policyInput)
	const backendPolicy = policyState ?? ownPolicy
	const backendGuidance = backendPolicy.result?.guidance
	const method = vi && backendGuidance?.method && backendPolicy.result
		? localizePolicyMethod(backendGuidance.method, [backendPolicy.result.original, backendPolicy.result.candidate])
		: backendGuidance?.method
	const backendRequired = Boolean(policyState || policyInput)
	const reviewedFallback = backendPolicy.result?.allergenAssessment.decision === 'allow_bounded' &&
		!backendPolicy.loading && !backendPolicy.unavailable && !backendGuidance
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
						{t('cookSwapAmount')}{' '}
						{backendGuidance?.amountStatus === 'calculated_estimate'
							? vi
								? ' · Ước tính'
								: ' · Estimate'
							: backendGuidance?.amountStatus ===
								  'calculated_from_verified_reference'
								? vi
									? ' · Theo nguồn'
									: ' · Sourced'
								: null}
					</dt>
					<dd
						className='mt-1 text-base leading-relaxed text-text-primary'
						data-testid='cook-result-amount'
					>
						{backendRequired && !reviewedFallback
							? backendGuidance?.amount ||
								backendGuidance?.evidenceGaps?.[0] ||
								t('cookResultAmountUnknown')
							: amount?.trim() || t('cookResultAmountUnknown')}
					</dd>
				</div>
				<div className='rounded-lg border border-border-subtle bg-bg-card p-3'>
					<dt className='text-xs font-semibold text-text-secondary'>
						{t('cookResultMethodLabel')}{' '}
						{backendGuidance?.methodStatus === 'system_procedure'
							? vi
								? ' · Hệ thống đề xuất'
								: ' · System suggestion'
							: backendGuidance?.methodStatus === 'verified_reference'
								? vi
									? ' · Theo nguồn'
									: ' · Sourced'
								: null}
					</dt>
					<dd
						className='mt-1 text-base leading-relaxed text-text-primary'
						data-testid='cook-result-method'
					>
						{backendRequired && !reviewedFallback
							? method || t('cookResultMethodUnknown')
							: action?.trim() || t('cookResultMethodUnknown')}
					</dd>
				</div>
			</dl>
			<IngredientQuestions
				key={backendPolicy.answerScope + replacement}
				state={backendPolicy}
			/>
			{backendPolicy.result?.allergenAssessment.decision ===
				'allow_bounded' && (
				<p className='text-xs leading-5 text-text-secondary'>
					{vi
						? 'Chưa thấy trùng hồ sơ trong dữ liệu đã rà. Vẫn cần kiểm tra nhãn.'
						: 'No profile match in reviewed data. Check the label.'}
				</p>
			)}
			<details className='rounded-xl bg-bg-elevated px-4 py-3 text-sm leading-6'>
				<summary className='cursor-pointer font-medium'>
					{vi ? 'Dị ứng và nguồn đối chiếu' : 'Allergen details and references'}
				</summary>
				<PolicyAttribution
					result={backendPolicy.result}
					loading={backendPolicy.loading}
					unavailable={backendPolicy.unavailable}
				/>
			</details>
			{change?.trim() && (
				<p className='text-sm leading-relaxed text-text-secondary'>{change}</p>
			)}
		</div>
	)
}
