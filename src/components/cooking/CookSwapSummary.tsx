'use client'

import { useTranslations } from 'next-intl'

interface CookSwapSummaryProps {
	original: string
	replacement: string
	amount?: string | null
	action?: string | null
	change?: string | null
}

/** Display only the amount and method supplied by the reviewed guidance path. */
export function CookSwapSummary({
	original,
	replacement,
	amount,
	action,
	change,
}: CookSwapSummaryProps) {
	const t = useTranslations('cooking')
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
						{amount?.trim() || t('cookResultAmountUnknown')}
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
						{action?.trim() || t('cookResultMethodUnknown')}
					</dd>
				</div>
			</dl>
			{change?.trim() && (
				<p className='text-sm leading-relaxed text-text-secondary'>{change}</p>
			)}
		</div>
	)
}
