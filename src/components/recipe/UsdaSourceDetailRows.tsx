'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	getUsdaSourceDetail,
	type SourceFoodDetail,
} from '@/lib/usda-source-details'

export function UsdaSourceDetailRows({ fdcId }: { fdcId: number }) {
	const t = useTranslations('usdaFoundation')
	const [open, setOpen] = useState(false)
	const [state, setState] = useState<{
		id: number
		food?: SourceFoodDetail
		error?: boolean
	}>({ id: fdcId })
	useEffect(() => {
		let active = true
		if (!open) return
		void getUsdaSourceDetail(fdcId)
			.then(food => {
				if (active) setState({ id: fdcId, food })
			})
			.catch(() => {
				if (active) setState({ id: fdcId, error: true })
			})
		return () => {
			active = false
		}
	}, [fdcId, open])
	const food = state.id === fdcId ? state.food : undefined
	return (
		<details onToggle={event => setOpen(event.currentTarget.open)}>
			<summary className='cursor-pointer text-brand'>
				{t('allSourceNutrients')} · FDC {fdcId}
			</summary>
			{open && !food && (
				<p>
					{state.id === fdcId && state.error ? t('loadFailed') : t('loading')}
				</p>
			)}
			{food && (
				<div className='space-y-1' data-testid='usda-all-source-nutrients'>
					<p>
						{food.description} · {food.basis}
					</p>
					{food.foodNutrients.map(row => (
						<p key={row.id}>
							{row.nutrient.name} ·{' '}
							{row.amount === null || row.amount === undefined
								? t('states.unknown')
								: row.amount < 0
									? `${row.amount} (${t('states.invalid')})`
									: row.limitOfQuantification &&
										  row.limitOfQuantification > 0 &&
										  row.amount < row.limitOfQuantification
										? `< ${row.limitOfQuantification}`
										: row.amount}{' '}
							{row.nutrient.unitName} · nutrient {row.nutrient.id} · row{' '}
							{row.id}
						</p>
					))}
					{food.foodPortions.map(row => (
						<p key={`portion-${row.id}`}>
							{row.portionDescription ||
								`${row.amount ?? ''} ${row.modifier || row.measureUnit?.name || row.measureUnit?.abbreviation || '—'}`}{' '}
							· {row.gramWeight ?? t('states.unknown')} g · portion {row.id}
						</p>
					))}
				</div>
			)}
		</details>
	)
}
