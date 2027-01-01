'use client'

import { AlertTriangle, Ban, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { allergenLabel } from '@/lib/allergen-profile'
import { type AllergenSafetyResult } from '@/lib/allergen-safety'
import { useTranslations } from 'next-intl'

interface AllergenSafetyIndicatorProps {
	safety: AllergenSafetyResult
	compact?: boolean
	labelPrefix?: string
}

const STATUS_STYLES = {
	safe: {
		icon: ShieldCheck,
		container: 'border-success/20 bg-success/5 text-success',
	},
	check: {
		icon: AlertTriangle,
		container: 'border-warning/25 bg-warning/5 text-warning',
	},
	blocked: {
		icon: Ban,
		container: 'border-destructive/25 bg-destructive/5 text-destructive',
	},
} as const

export function AllergenSafetyIndicator({
	safety,
	compact = false,
	labelPrefix,
}: AllergenSafetyIndicatorProps) {
	const t = useTranslations('cooking')
	const style = STATUS_STYLES[safety.status]
	const Icon = style.icon
	const localizedReason = safety.reasonCode
		? t(
				`allergenReason${safety.reasonCode[0].toUpperCase()}${safety.reasonCode.slice(1)}`,
			)
		: safety.reason
	const label = t(
		`allergenStatus${safety.status[0].toUpperCase()}${safety.status.slice(1)}`,
	)

	return (
		<div
			className={cn(
				'rounded-lg border',
				style.container,
				compact ? 'px-2 py-1.5' : 'px-3 py-2.5',
			)}
			data-testid={`allergen-safety-${safety.status}`}
			role='status'
		>
			<div className='flex items-start gap-2'>
				<Icon
					className={cn('mt-0.5 shrink-0', compact ? 'size-3.5' : 'size-4')}
				/>
				<div className='min-w-0'>
					<p className={cn('font-semibold', compact ? 'text-2xs' : 'text-xs')}>
						{labelPrefix ? `${labelPrefix}: ${label}` : label}
					</p>
					{!compact && (
						<p className='mt-0.5 text-2xs leading-relaxed opacity-85'>
							{localizedReason}
						</p>
					)}
					{!compact && safety.flaggedAllergens.length > 0 && (
						<p className='mt-1 text-2xs font-medium'>
							Flagged: {safety.flaggedAllergens.map(allergenLabel).join(', ')}
						</p>
					)}
				</div>
			</div>
		</div>
	)
}
