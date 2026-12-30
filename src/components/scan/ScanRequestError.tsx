'use client'

import Link from 'next/link'
import { RotateCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { PATHS } from '@/constants/paths'
import type { ApiError } from '@/lib/error-utils'
import { scanRequestFailureKind } from '@/lib/scan/request-error'

export function ScanRequestError({
	error,
	onRetry,
}: {
	error: ApiError
	onRetry?: () => void
}) {
	const t = useTranslations('cooking')
	const kind = scanRequestFailureKind(error)
	const retryable =
		kind === 'network' ||
		kind === 'timeout' ||
		kind === 'rateLimited' ||
		kind === 'unavailable'
	return (
		<div
			role='alert'
			className='flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-elevated p-3 text-sm text-text-secondary'
		>
			<p className='min-w-0'>{t(`scanRequestError_${kind}`)}</p>
			{kind === 'signIn' && (
				<Link
					href={`${PATHS.AUTH.SIGN_IN}?returnTo=${encodeURIComponent(PATHS.SCAN)}`}
					className='inline-flex min-h-10 items-center rounded-lg border border-border px-3 font-medium text-text-primary'
				>
					{t('scanRequestSignIn')}
				</Link>
			)}
			{retryable && onRetry && (
				<button
					type='button'
					onClick={onRetry}
					className='inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 font-medium text-text-primary hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand'
				>
					<RotateCw className='size-4' aria-hidden='true' />
					{t('scanRequestRetry')}
				</button>
			)}
		</div>
	)
}
