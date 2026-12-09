'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

// Single audited public notice, not a feed. Field pin:
// monolith b4b09e9, notice_fields_sha256 04ccfe70f99a9e480c99bc49e5f4a56628c416d824afcf7d2c04e42ae410937c.
const NOTICE = {
	url: 'https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts/mellace-family-brands-california-inc-issues-allergy-alert-undeclared-milk-allergen-wegmans-semi',
	product: 'Wegmans Semi-Sweet Chocolate Nonpareils (18.5 oz)',
	upc: '077890497876',
	lots: new Set(['55021', '55031', '55491', '55501', '56061', '56071']),
}

export function checkHistoricalPackage(rawUpc: string, rawLot: string) {
	const upc = rawUpc.trim().replace(/[ -]/gu, '')
	const lot = rawLot.trim()
	if (!/^[0-9]{12}$/u.test(upc) || !/^[0-9]{5}$/u.test(lot))
		return 'insufficient'
	return upc === NOTICE.upc && NOTICE.lots.has(lot) ? 'matched' : 'different'
}

export function HistoricalPackageRecallCheck() {
	const t = useTranslations('cooking')
	const [upc, setUpc] = useState('')
	const [lot, setLot] = useState('')
	const [result, setResult] = useState<ReturnType<
		typeof checkHistoricalPackage
	> | null>(null)

	return (
		<details className='mb-4 rounded-lg border border-border-subtle bg-bg-card p-3 text-sm'>
			<summary className='min-h-12 cursor-pointer py-3 font-medium text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'>
				{t('packageRecallTitle')}
			</summary>
			<div className='space-y-3 pb-1'>
				<p className='text-text-secondary'>{t('packageRecallScope')}</p>
				<p className='text-text-secondary'>
					{t('packageRecallNotice', { product: NOTICE.product })}
				</p>
				<label className='block text-text-primary'>
					{t('packageRecallUpc')}
					<input
						value={upc}
						inputMode='numeric'
						maxLength={24}
						autoComplete='off'
						onChange={event => {
							setUpc(event.target.value)
							setResult(null)
						}}
						className='mt-1 min-h-12 w-full rounded-md border border-border bg-bg px-3'
					/>
				</label>
				<label className='block text-text-primary'>
					{t('packageRecallLot')}
					<input
						value={lot}
						inputMode='numeric'
						maxLength={12}
						autoComplete='off'
						onChange={event => {
							setLot(event.target.value)
							setResult(null)
						}}
						className='mt-1 min-h-12 w-full rounded-md border border-border bg-bg px-3'
					/>
				</label>
				<button
					type='button'
					onClick={() => setResult(checkHistoricalPackage(upc, lot))}
					className='min-h-12 w-full rounded-lg border border-brand px-3 font-semibold text-brand focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					{t('packageRecallCheck')}
				</button>
				{result && (
					<p
						role='status'
						className='rounded-md border border-border-subtle bg-bg-elevated p-3 text-text-primary'
					>
						{result === 'matched'
							? t('packageRecallMatched', { lot: lot.trim() })
							: result === 'different'
								? t('packageRecallDifferent')
								: t('packageRecallInsufficient')}
					</p>
				)}
				<a
					href={NOTICE.url}
					target='_blank'
					rel='noopener noreferrer'
					className='inline-flex min-h-12 items-center text-brand underline'
				>
					{t('packageRecallSource')}
				</a>
			</div>
		</details>
	)
}
