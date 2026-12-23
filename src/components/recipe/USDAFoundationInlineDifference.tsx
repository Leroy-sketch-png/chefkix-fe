'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	compareExactFoundationFoods,
	formatFoundationAmount,
	formatFoundationDelta,
	hasMeasuredRawGarlicContext,
	nutrientDisplayState,
	normalizeFoundationLabel,
	resolveFoundationFood,
	type UsdaFoundationFood,
	type UsdaFoundationIndex,
	type UsdaFoundationPair,
} from '@/lib/usda-foundation'
import foundationLabels from '@/features/graph-explorer/data/usdaFoundationLabels.json'

type Props = {
	originalIngredient: string
	candidateIngredient: string
	context?: string
	ingredientAmount?: string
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
			label => normalizeFoundationLabel(label.description) === normalized,
		) || reversibleInversionLabels.has(normalized)
	if (hasDirectLabel) return true
	return normalized === 'garlic' && hasMeasuredRawGarlicContext(context)
}

async function loadFoundationIndex(): Promise<UsdaFoundationIndex> {
	const loadedModule = await import(
		'@/features/graph-explorer/data/usdaFoundationIndex.json'
	)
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

function PairRows({
	pair,
	source,
}: {
	pair: UsdaFoundationPair
	source: UsdaFoundationIndex['source']
}) {
	const t = useTranslations('usdaFoundation')
	const headlineNutrients = new Set(['1008', '1003', '1004'])
	const headlineRows = pair.rows.filter(row =>
		headlineNutrients.has(String(row.first.nutrientId)),
	)
	const additionalRows = pair.rows.filter(
		row => !headlineNutrients.has(String(row.first.nutrientId)),
	)
	const renderRow = (row: UsdaFoundationPair['rows'][number]) => (
		<div
			key={row.first.nutrientId}
			className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-2 rounded-lg border border-border-subtle bg-bg-elevated/40 px-2 py-1.5 text-xs text-text-secondary'
		>
			<Amount
				amount={formatFoundationAmount(row.first, t('states.unknown'))}
				stateLabel={t(`states.${nutrientDisplayState(row.first)}`)}
			/>
			<span className='text-center text-2xs text-text-muted'>
				{t(`nutrients.${row.first.nutrientId}`)}
				{formatFoundationDelta(row.first, row.second) !== null && (
					<span className='block'>
						{t('delta', {
							value: formatFoundationDelta(row.first, row.second),
						})}
					</span>
				)}
			</span>
			<Amount
				amount={formatFoundationAmount(row.second, t('states.unknown'))}
				stateLabel={t(`states.${nutrientDisplayState(row.second)}`)}
			/>
		</div>
	)

	return (
		<div
			className='mt-3 space-y-2'
			data-testid='usda-foundation-inline-difference'
		>
			<p className='font-semibold text-text-primary'>{t('basisLabel')}</p>
			<p className='text-2xs text-text-muted'>{t('referenceOnly')}</p>
			{pair.rows.some(row =>
				[row.first, row.second].some(
					value => nutrientDisplayState(value) === 'reportedNegative',
				),
			) && (
				<p className='text-2xs text-text-secondary'>
					{t('negativeSourceValue')}
				</p>
			)}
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
					<p>{source.release}</p>
					<p className='break-all'>
						{t('sourceJsonHash', { hash: source.jsonSha256 })}
					</p>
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

export function USDAFoundationInlineDifference({ ...props }: Props) {
	// Explicit choices belong to one ingredient pair and preparation context.
	// Remounting prevents an old reference from appearing on a newly selected pair.
	return <FoundationReference key={JSON.stringify(props)} {...props} />
}

function FoundationReference({
	originalIngredient,
	candidateIngredient,
	context,
	ingredientAmount,
}: Props) {
	const t = useTranslations('usdaFoundation')
	const [index, setIndex] = useState<UsdaFoundationIndex | null>(null)
	const [open, setOpen] = useState(false)
	const [loading, setLoading] = useState(false)
	const [loadError, setLoadError] = useState(false)
	const loadingRef = useRef(false)
	const [originalReference, setOriginalReference] = useState(originalIngredient)
	const [candidateReference, setCandidateReference] =
		useState(candidateIngredient)
	const referenceListId = useId()

	const sourceContext = [ingredientAmount, originalIngredient, context]
		.filter(Boolean)
		.join(' ')
	const exactPairPossible = useMemo(
		() =>
			hasExactLabel(originalIngredient, sourceContext) &&
			hasExactLabel(candidateIngredient),
		[candidateIngredient, originalIngredient, sourceContext],
	)

	const load = async () => {
		if (index || loadingRef.current) return
		loadingRef.current = true
		setLoading(true)
		setLoadError(false)
		try {
			setIndex(await loadFoundationIndex())
		} catch {
			setLoadError(true)
		} finally {
			loadingRef.current = false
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
				sourceContext,
			)
		: null
	const unavailableMessage = () => {
		if (!index) return 'noComparablePair'
		if (
			[originalReference, candidateReference].some(
				label =>
					index.foods.filter(
						food =>
							normalizeFoundationLabel(food.description) ===
							normalizeFoundationLabel(label),
					).length > 1,
			)
		)
			return 'ambiguousReference'
		const first = resolveFoundationFood(
			index.foods,
			originalReference,
			sourceContext,
		)
		const second = resolveFoundationFood(index.foods, candidateReference)
		if (!first || !second) return 'noComparablePair'
		if (first.fdcId === second.fdcId) return 'sameReference'
		return 'noSharedNutrients'
	}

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
				<PairRows pair={pair} source={index!.source} />
			) : (
				<p className='text-xs text-text-muted'>{t(unavailableMessage())}</p>
			)}
		</div>
	)

	return (
		<div className='mt-2 rounded-lg border border-border-subtle bg-bg-card/50 p-2 text-xs'>
			{exactPairPossible && pair ? (
				<>
					<p className='font-semibold text-text-primary'>{t('inlineTitle')}</p>
					<PairRows pair={pair} source={index!.source} />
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
			{loadError && (
				<div role='alert' className='mt-2 space-y-1 text-text-secondary'>
					<p>{t('loadError')}</p>
					<button
						type='button'
						onClick={() => void load()}
						className='min-h-10 font-semibold text-brand'
					>
						{t('retry')}
					</button>
				</div>
			)}
		</div>
	)
}
