'use client'

import { useTranslations } from 'next-intl'
import type { CookChoiceAdjustment } from '@/store/cookingStore'

export function CookChoiceAdjustmentSummary({
	adjustment,
	showTimerDisclosure = false,
}: {
	adjustment: CookChoiceAdjustment
	showTimerDisclosure?: boolean
}) {
	const t = useTranslations('cooking')
	return (
		<div className='space-y-1' data-testid='cook-choice-adjustment-summary'>
			{(['amount', 'method', 'timing'] as const).map(field => {
				const detail = adjustment[field]
				const capitalized = `${field[0].toUpperCase()}${field.slice(1)}`
				const valueKey =
					detail.status === 'adjusted'
						? 'cookChoiceDetailAdjustedValue'
						: detail.status === 'unchanged'
							? 'cookChoiceDetailUnchangedValue'
							: 'cookChoiceDetailUnspecifiedValue'
				return (
					<p
						key={field}
						className='text-sm text-text-secondary'
						data-testid={`cook-choice-${field}`}
					>
						{t(`cookChoice${capitalized}Label`)}:{' '}
						{t(valueKey, { value: detail.value ?? '' })}
					</p>
				)
			})}
			{showTimerDisclosure && (
				<p
					className='text-xs text-text-muted'
					data-testid='cook-choice-timer-disclosure'
				>
					{t('cookChoiceAppliedTimerDisclosure')}
				</p>
			)}
		</div>
	)
}
