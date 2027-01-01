'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	foodbFormChoices,
	sharedFoodbFormCompounds,
	type FoodbFormEvidence as Evidence,
} from '@/lib/foodb-form-reference'
import { getFoodbFormEvidence } from '@/features/graph-explorer/services/foodbFormService'

export function FoodbFormEvidence({
	originalIngredient,
	candidateIngredient,
}: {
	originalIngredient: string
	candidateIngredient: string
}) {
	const t = useTranslations('usdaFoundation')
	const firstChoices = useMemo(
		() => foodbFormChoices(originalIngredient),
		[originalIngredient],
	)
	const secondChoices = useMemo(
		() => foodbFormChoices(candidateIngredient),
		[candidateIngredient],
	)
	const [firstId, setFirstId] = useState('')
	const [secondId, setSecondId] = useState('')
	const [evidence, setEvidence] = useState<Array<Evidence | null>>([null, null])
	const [error, setError] = useState(false)
	useEffect(() => {
		setFirstId('')
		setSecondId('')
		setEvidence([null, null])
		setError(false)
	}, [originalIngredient, candidateIngredient])
	useEffect(() => {
		let current = true
		setEvidence([null, null])
		setError(false)
		const selected = [
			firstChoices.find(row => row.formId === firstId),
			secondChoices.find(row => row.formId === secondId),
		]
		if (!selected.some(Boolean)) return
		void Promise.all(
			selected.map(row =>
				row?.status === 'available'
					? getFoodbFormEvidence(row.formId)
					: Promise.resolve(null),
			),
		)
			.then(result => {
				if (current) setEvidence(result)
			})
			.catch(() => {
				if (current) setError(true)
			})
		return () => {
			current = false
		}
	}, [firstId, secondId, firstChoices, secondChoices])
	if (!firstChoices.length && !secondChoices.length) return null
	const shared =
		evidence[0] && evidence[1]
			? sharedFoodbFormCompounds(evidence[0], evidence[1])
			: null
	return (
		<details className='mt-2 border-t border-border-subtle pt-2 text-xs text-text-secondary'>
			<summary className='cursor-pointer font-semibold'>
				{t('foodbFormsTitle')}
			</summary>
			<p className='mt-2'>{t('foodbFormsNote')}</p>
			<div className='mt-2 grid gap-3 sm:grid-cols-2'>
				{(
					[
						[
							originalIngredient,
							firstChoices,
							firstId,
							setFirstId,
							evidence[0],
						],
						[
							candidateIngredient,
							secondChoices,
							secondId,
							setSecondId,
							evidence[1],
						],
					] as const
				).map(([label, choices, id, select, data], side) => {
					const form = choices.find(row => row.formId === id)
					return (
						<div key={side} className='space-y-1'>
							<label className='grid gap-1'>
								{t('chooseFoodbForm')}: {label}
								<select
									aria-label={`${t('foodbFormsTitle')} ${label}`}
									value={id}
									onChange={event => select(event.target.value)}
									className='min-h-10 max-w-full rounded border border-border bg-bg-card px-2'
								>
									<option value=''>{t('chooseFoodbForm')}</option>
									{choices.map(row => (
										<option key={row.formId} value={row.formId}>
											{row.originalName} · {row.parentFoodName} ·{' '}
											{row.part ?? '—'} · {row.preparation ?? '—'}
										</option>
									))}
								</select>
							</label>
							{choices.some(row => row.parentFoodId === '53') && (
								<p>{t('foodbLimeCondition')}</p>
							)}
							{!choices.length && <p>{t('foodbNoForm')}</p>}
							{form && (
								<>
									<p>{t(`foodbStates.${form.status}`)}</p>
									<p>
										{t('foodbQuality', {
											zero: form.quality.zeroAmountRows ?? 0,
											missing:
												(form.quality.missingAmountRows ?? 0) +
												(form.quality.censoredRows ?? 0),
											dangling: form.quality.unknownCompoundIdRows ?? 0,
										})}
									</p>
								</>
							)}
							{data && (
								<details>
									<summary>
										{t('foodbCompoundCount', { count: data.compounds.length })}
									</summary>
									<p>{data.compounds.map(row => row.name).join(', ')}</p>
									<p>
										{data.formId} · Food {data.parentFoodId} · FooDB 2020-04-07
									</p>
								</details>
							)}
						</div>
					)
				})}
			</div>
			{shared && (
				<p className='mt-2'>
					{t('foodbSharedCount', { count: shared.length })}
				</p>
			)}
			{error && <p>{t('loadFailed')}</p>}
		</details>
	)
}
