'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	compareExactFoundationFoods,
	findExactFoundationFood,
	formatFoundationAmount,
	nutrientDisplayState,
	type UsdaFoundationFood,
	type UsdaFoundationIndex,
	type UsdaFoundationPair,
} from '@/lib/usda-foundation'
import foundationLabels from '@/features/graph-explorer/data/usdaFoundationLabels.json'

type Props = {
	originalIngredient: string
	candidateIngredient: string
	context?: string
}

type FoundationLabel = { fdcId: number; description: string }

const labels = foundationLabels as FoundationLabel[]
const reversibleInversionLabels = new Set([
	'heavy cream',
	'extra virgin olive oil',
	'coconut oil',
])

function hasExactLabel(value: string, context?: string) {
	const normalized = value.trim().toLocaleLowerCase('en-US')
	const hasDirectLabel =
		labels.some(
			label => label.description.toLocaleLowerCase('en-US') === normalized,
		) || reversibleInversionLabels.has(normalized)
	if (hasDirectLabel) return true
	return (
		normalized === 'garlic' &&
		/\b(?:clove|cloves)\b/i.test(context ?? '') &&
		/\b(?:minc|chop|crush|grate|slice|saute|sauté|cook|add)\w*/i.test(
			context ?? '',
		) &&
		!/\b(?:roast|roasted|preserv|pickl|dried|dry|powder|granulat|jarred)\w*/i.test(
			context ?? '',
		) &&
		!/\b(?:or|either|optional|as needed|to taste)\b/i.test(context ?? '')
	)
}

async function loadFoundationIndex(): Promise<UsdaFoundationIndex> {
	const loadedModule =
		await import('@/features/graph-explorer/data/usdaFoundationIndex.json')
	return loadedModule.default as UsdaFoundationIndex
}

function Amount({
	amount,
	stateLabel,
}: {
	amount: ReturnType<typeof formatFoundationAmount>
	stateLabel: string
}) {
	return (
		<span className='tabular-nums'>
			{amount} <span className='text-2xs text-text-muted'>({stateLabel})</span>
		</span>
	)
}

function PairRows({ pair }: { pair: UsdaFoundationPair }) {
	const t = useTranslations('usdaFoundation')
	const headlineNutrients = new Set(['1008', '1003', '1004'])
	const headlineRows = pair.rows.filter(row =>
		headlineNutrients.has(String(row.first.nutrientId)),
	)
	const additionalRows = pair.rows.filter(
		row => !headlineNutrients.has(String(row.first.nutrientId)),
	)
	const formatDelta = (first: number | null, second: number | null) => {
		if (
			first === null ||
			second === null ||
			Number.isNaN(first) ||
			Number.isNaN(second)
		) {
			return null
		}
		const delta = second - first
		return `${delta > 0 ? '+' : ''}${Number(delta.toFixed(4))}`
	}
	const renderRow = (row: UsdaFoundationPair['rows'][number]) => (
		<div
			key={row.first.nutrientId}
			className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 rounded-lg border border-border-subtle bg-bg-elevated/40 px-2 py-1.5 text-xs text-text-secondary'
		>
			<Amount
				amount={formatFoundationAmount(row.first)}
				stateLabel={t(`states.${nutrientDisplayState(row.first)}`)}
			/>
			<span className='text-center text-2xs text-text-muted'>
				{t(`nutrients.${row.first.nutrientId}`)}
				{formatDelta(row.first.amount, row.second.amount) !== null && (
					<span className='block'>
						{t('delta', {
							value: formatDelta(row.first.amount, row.second.amount),
						})}
					</span>
				)}
			</span>
			<Amount
				amount={formatFoundationAmount(row.second)}
				stateLabel={t(`states.${nutrientDisplayState(row.second)}`)}
			/>
		</div>
	)

	return (
		<div
			className='mt-3 space-y-2'
			data-testid='usda-foundation-inline-difference'
		>
			<div className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 text-xs font-semibold text-text-primary'>
				<span>{pair.first.description}</span>
				<span aria-hidden='true'>↔</span>
				<span>{pair.second.description}</span>
			</div>
			{headlineRows.map(renderRow)}
			{additionalRows.length > 0 && (
				<details className='border-t border-border-subtle pt-2 text-2xs text-text-muted'>
					<summary className='cursor-pointer font-semibold'>
						{t('moreNutrients')}
					</summary>
					<div className='mt-2 space-y-2'>{additionalRows.map(renderRow)}</div>
				</details>
			)}
			<details className='border-t border-border-subtle pt-2 text-2xs text-text-muted'>
				<summary className='cursor-pointer font-semibold'>
					{t('sourceDetails')}
				</summary>
				<div className='mt-2 space-y-1 break-words'>
					<p>
						{t('foodIdPair', {
							first: pair.first.fdcId,
							second: pair.second.fdcId,
						})}
					</p>
					{pair.rows.map(row => (
						<p key={`source-${row.first.nutrientId}`}>
							{t('nutrientDetails', {
								nutrientId: row.first.nutrientId,
								first: row.first.foodNutrientId,
								second: row.second.foodNutrientId,
								unit: row.first.unitName,
							})}
						</p>
					))}
				</div>
			</details>
		</div>
	)
}

export function USDAFoundationInlineDifference({
	originalIngredient,
	candidateIngredient,
	context,
}: Props) {
	const t = useTranslations('usdaFoundation')
	const [index, setIndex] = useState<UsdaFoundationIndex | null>(null)
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [originalReference, setOriginalReference] = useState(originalIngredient)
	const [candidateReference, setCandidateReference] =
		useState(candidateIngredient)
	const referenceListId = useId()

	const exactPairPossible = useMemo(
		() =>
			hasExactLabel(originalIngredient, context) &&
			hasExactLabel(candidateIngredient, context),
		[context, originalIngredient, candidateIngredient],
	)

	const load = async () => {
		if (index || loading) return
		setLoading(true)
		try {
			setIndex(await loadFoundationIndex())
		} finally {
			setLoading(false)
		}
	}

	useEffect(() => {
		if (!exactPairPossible) return
		void load()
		// Exact labels are the only automatic path; generic or translated labels stay explicit.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [exactPairPossible])

	useEffect(() => {
		setOriginalReference(originalIngredient)
		setCandidateReference(candidateIngredient)
	}, [originalIngredient, candidateIngredient])

	const pair = index
		? compareExactFoundationFoods(
				index.foods,
				originalReference,
				candidateReference,
				context,
			)
		: null

	const filteredFoods = (query: string) => {
		const normalized = query.trim().toLocaleLowerCase('en-US')
		return (index?.foods ?? []).filter(
			food =>
				!normalized ||
				food.description.toLocaleLowerCase('en-US').includes(normalized),
		)
	}

	const renderReferencePicker = () => (
		<div className='mt-3 space-y-3 rounded-lg border border-border-subtle bg-bg-elevated/40 p-3'>
			<p className='text-xs text-text-secondary'>{t('referenceWarning')}</p>
			<div className='grid gap-3 sm:grid-cols-2'>
				<label className='grid gap-1 text-xs font-semibold text-text-primary'>
					{t('sourceReferenceLabel')}
					<input
						list={referenceListId}
						value={originalReference}
						onChange={event => setOriginalReference(event.target.value)}
						placeholder={t('referencePlaceholder')}
						className='min-h-10 rounded-lg border border-border bg-bg-card px-2 text-xs font-normal text-text-primary'
					/>
				</label>
				<label className='grid gap-1 text-xs font-semibold text-text-primary'>
					{t('candidateReferenceLabel')}
					<input
						list={referenceListId}
						value={candidateReference}
						onChange={event => setCandidateReference(event.target.value)}
						placeholder={t('referencePlaceholder')}
						className='min-h-10 rounded-lg border border-border bg-bg-card px-2 text-xs font-normal text-text-primary'
					/>
				</label>
			</div>
			<datalist id={referenceListId}>
				{filteredFoods('').map(food => (
					<option key={food.fdcId} value={food.description} />
				))}
			</datalist>
			{pair ? (
				<PairRows pair={pair} />
			) : (
				<p className='text-xs text-text-muted'>{t('noComparablePair')}</p>
			)}
		</div>
	)

	return (
		<div className='mt-2 rounded-lg border border-border-subtle bg-bg-card/50 p-2 text-xs'>
			{exactPairPossible && pair ? (
				<>
					<p className='font-semibold text-text-primary'>{t('inlineTitle')}</p>
					<PairRows pair={pair} />
				</>
			) : (
				<details
					open={open}
					onToggle={event => {
						const next = event.currentTarget.open
						setOpen(next)
						if (next) void load()
					}}
				>
					<summary className='cursor-pointer font-semibold text-text-secondary'>
						{t('chooseReferenceForms')}
					</summary>
					{loading && <p className='mt-2 text-text-muted'>{t('loading')}</p>}
					{index && renderReferencePicker()}
				</details>
			)}
		</div>
	)
}
