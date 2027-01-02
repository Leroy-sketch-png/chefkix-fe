'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
	compareResolvedUsdaFoods,
	formatFoundationAmount,
	hasMeasuredRawGarlicContext,
	nutrientDisplayState,
	usdaNutrientDelta,
	usdaMacroRows,
	type UsdaFoundationFood,
	type UsdaFoundationIndex,
	type UsdaFoundationPair,
} from '@/lib/usda-foundation'
import foundationLabels from '@/features/graph-explorer/data/usdaFoundationLabels.json'
import {
	canResolveUsdaReference,
	createUsdaReferenceSelection,
	resolveUsdaReference,
	type UsdaReferenceSelection,
} from '@/lib/usda-reference'
import { FoodbFormEvidence } from './FoodbFormEvidence'
import { IngredientCompletionProfiles } from './IngredientCompletionProfiles'
import { UsdaSourceDetailRows } from './UsdaSourceDetailRows'
import { completionProfilesFor } from '@/lib/ingredient-completion'

type Props = {
	originalIngredient: string
	candidateIngredient: string
	context?: string
	ingredientAmount?: string
	originalCkiId?: string
	candidateCkiId?: string
	showFoodbEvidence?: boolean
	compact?: boolean
}

type AppliedReference = {
	pair: UsdaFoundationPair
	originalReference: string
	candidateReference: string
	originalSelection?: UsdaReferenceSelection
	candidateSelection?: UsdaReferenceSelection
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
			label => label.description.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US') === normalized,
		) || reversibleInversionLabels.has(normalized)
	if (hasDirectLabel || canResolveUsdaReference(value, context)) return true
	return normalized === 'garlic' && hasMeasuredRawGarlicContext(context)
}

async function loadFoundationIndex(): Promise<UsdaFoundationIndex> {
	const [foundation, legacy, reviewed] = await Promise.all([
		import('@/features/graph-explorer/data/usdaFoundationIndex.json'),
		import('@/features/graph-explorer/data/usdaSrLegacySeedIndex.json'),
		import('@/features/graph-explorer/data/usdaReviewedReferenceIndex.json'),
	])
	const index = foundation.default as UsdaFoundationIndex
	return {
		...index,
		foods: [
			...index.foods,
			...(legacy.default.foods as UsdaFoundationFood[]),
			...(reviewed.default.foods as UsdaFoundationFood[]),
		],
	}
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

function referencePair(first: UsdaFoundationFood, second: UsdaFoundationFood): UsdaFoundationPair | null {
	if (first.fdcId === second.fdcId || first.basis === 'unknown' || first.basis !== second.basis) return null
	return compareResolvedUsdaFoods(first, second) || { first, second, rows: [] }
}

function PairRows({ pair, compact }: { pair: UsdaFoundationPair; compact: boolean }) {
	const t = useTranslations('usdaFoundation')
	const headlineNutrients = new Set(['1008', '2047', '2048', '1003', '1004', '1005'])
	const macroRows = usdaMacroRows(pair.first, pair.second)
	const additionalRows = pair.rows.filter(
		row => !headlineNutrients.has(String(row.first.nutrientId)),
	)
	const compactAmount = (value: UsdaFoundationPair['rows'][number]['first'] | undefined) =>
		value ? formatFoundationAmount(value, t('missingValue')).replace(/\b(G|MG|KCAL)\b/gu, unit => unit.toLowerCase()) : t('missingValue')
	const formatDelta = (row: UsdaFoundationPair['rows'][number]) => {
		const delta = usdaNutrientDelta(row.first, row.second)
		if (delta === null) return null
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
				{formatDelta(row) !== null && (
					<span className='block'>
						{t('delta', {
							value: formatDelta(row),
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
	const renderMacroValue = (value: typeof macroRows[number]['first'], energy: boolean) => (
		<div>
			{value ? <Amount amount={compactAmount(value)} stateLabel={t(`states.${nutrientDisplayState(value)}`)} /> :
				<span className='text-text-muted'>{t('missingValue')}</span>}
			{energy && value && <span className='mt-1 block text-2xs text-text-muted'>{t(`nutrients.${value.nutrientId}`)}</span>}
		</div>
	)
	const renderMacroRow = (row: typeof macroRows[number]) => {
		const delta = row.first && row.second ? usdaNutrientDelta(row.first, row.second) : null
		const differentMethods = row.key === 'calories' && row.first && row.second && row.first.nutrientId !== row.second.nutrientId
		return (
			<div key={row.key} className='grid grid-cols-[minmax(0,1fr)_minmax(5rem,auto)_minmax(0,1fr)] items-baseline gap-2 rounded-lg border border-border-subtle bg-bg-elevated/40 px-2 py-2 text-xs text-text-secondary'>
				{renderMacroValue(row.first, row.key === 'calories')}
				<span className='text-center font-medium'>
					{t(`macroLabels.${row.key}`)}
					{delta !== null && <span className='block text-2xs font-normal text-text-muted'>{t('delta', { value: `${delta > 0 ? '+' : ''}${Number(delta.toFixed(4))}` })}</span>}
					{differentMethods && <span className='block text-2xs font-normal text-text-muted'>{t('differentEnergyMethods')}</span>}
				</span>
				{renderMacroValue(row.second, row.key === 'calories')}
			</div>
		)
	}

	return (
		<div
			className='mt-3 space-y-2'
			data-testid='usda-foundation-inline-difference'
		>
			{compact && <>
			<p className='font-medium text-text-secondary'>
				{t('compactBasis', { basis: pair.first.basis })}
			</p>
				<div className='space-y-1' data-testid='usda-compact-summary'>
					{macroRows.map(row => (
						<div key={row.key} className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
							<span className='text-text-secondary'>{t(`macroLabels.${row.key}`)}</span>
							<span className='font-semibold tabular-nums text-text-primary'>
								{compactAmount(row.first)} → {compactAmount(row.second)}
							</span>
							{row.key === 'calories' && row.first && row.second && row.first.nutrientId !== row.second.nutrientId &&
								<span className='w-full text-2xs text-text-muted'>{t('differentEnergyMethods')}</span>}
						</div>
					))}
				</div>
			</>}
			<p className='text-xs text-text-muted'>
				{pair.first.basis === '100 g'
					? t('basisLabel')
					: t('referenceBasis', { basis: pair.first.basis })}
			</p>
			<p className='text-xs text-text-muted'>{t('referenceOnly')}</p>
			{pair.rows.some(row =>
				[row.first, row.second].some(
					value => nutrientDisplayState(value) === 'reportedNegative',
				),
			) && <p>{t('negativeSourceValue')}</p>}
			<p className='sr-only'>{pair.first.basis}</p>
			<details open={!compact || undefined} className='mt-2'>
				<summary>{t('compactDetails')}</summary>
			<div className='grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 text-xs font-semibold text-text-primary'>
				<span>{pair.first.description}</span>
				<span aria-hidden='true'>↔</span>
				<span>{pair.second.description}</span>
			</div>
			{macroRows.map(renderMacroRow)}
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
					{Array.from(
						new Set([pair.first.source?.release, pair.second.source?.release]),
					).map(release => release && <p key={release}>{release}</p>)}
					{[pair.first, pair.second].map(
						food =>
							food.source && (
								<div key={food.fdcId}>
									<a href={food.source.url} target='_blank' rel='noreferrer'>
										{food.description} · FDC {food.fdcId}
									</a>
									<UsdaSourceDetailRows fdcId={food.fdcId} />
								</div>
							),
					)}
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
			</details>
		</div>
	)
}

export function USDAFoundationInlineDifference(props: Props) {
	return <FoundationReference key={JSON.stringify(props)} {...props} />
}

function FoundationReference({
	originalIngredient,
	candidateIngredient,
	context,
	ingredientAmount,
	originalCkiId,
	candidateCkiId,
	showFoodbEvidence = true,
	compact = false,
}: Props) {
	const t = useTranslations('usdaFoundation')
	const [index, setIndex] = useState<UsdaFoundationIndex | null>(null)
	const [open, setOpen] = useState(false)
	const [editingReference, setEditingReference] = useState(true)
	const [appliedReference, setAppliedReference] = useState<AppliedReference | null>(null)
	const [loading, setLoading] = useState(false)
	const [loadError, setLoadError] = useState(false)
	const [originalReference, setOriginalReference] = useState(originalIngredient)
	const [candidateReference, setCandidateReference] =
		useState(candidateIngredient)
	const [originalSelection, setOriginalSelection] =
		useState<UsdaReferenceSelection>()
	const [candidateSelection, setCandidateSelection] =
		useState<UsdaReferenceSelection>()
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
		if (index || loading) return
		setLoading(true)
		setLoadError(false)
		try {
			setIndex(await loadFoundationIndex())
		} catch {
			setLoadError(true)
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
		setEditingReference(true)
		setAppliedReference(null)
		setOpen(false)
		setOriginalReference(originalIngredient)
		setCandidateReference(candidateIngredient)
		setOriginalSelection(undefined)
		setCandidateSelection(undefined)
	}, [originalIngredient, candidateIngredient, sourceContext, originalCkiId, candidateCkiId])

	const originalResolution = index
		? resolveUsdaReference(
				index.foods,
				originalReference,
				sourceContext,
				originalSelection,
				originalReference === originalIngredient ? originalCkiId : undefined,
			)
		: null
	const candidateResolution = index
		? resolveUsdaReference(
				index.foods,
				candidateReference,
				undefined,
				candidateSelection,
				candidateReference === candidateIngredient ? candidateCkiId : undefined,
			)
		: null
	const pair =
		index && originalResolution?.food && candidateResolution?.food
			? referencePair(
					originalResolution.food,
					candidateResolution.food,
				)
			: null

	const automaticPair = useMemo(() => {
		if (!index || !exactPairPossible) return null
		const first = resolveUsdaReference(index.foods, originalIngredient, sourceContext, undefined, originalCkiId).food
		const second = resolveUsdaReference(index.foods, candidateIngredient, undefined, undefined, candidateCkiId).food
		return first && second ? referencePair(first, second) : null
	}, [index, exactPairPossible, originalIngredient, candidateIngredient, sourceContext, originalCkiId, candidateCkiId])

	const filteredFoods = (query: string) => {
		const normalized = query.trim().toLocaleLowerCase('en-US')
		return (index?.foods ?? []).filter(
			food =>
				!normalized ||
				food.description.toLocaleLowerCase('en-US').includes(normalized),
		)
	}

	const renderReferenceControls = () => (
		<div className='mt-3 space-y-3 rounded-lg border border-border-subtle bg-bg-elevated/40 p-3'>
			<p className='text-xs text-text-secondary'>{t('referenceWarning')}</p>
			<div className='grid gap-3 sm:grid-cols-2'>
				<label className='grid gap-1 text-xs font-semibold text-text-primary'>
					{t('sourceReferenceLabel')}
					<input
						list={referenceListId}
						value={originalReference}
						onChange={event => {
							setOriginalReference(event.target.value)
							setOriginalSelection(undefined)
						}}
						placeholder={t('referencePlaceholder')}
						className='min-h-10 rounded-lg border border-border bg-bg-card px-2 text-xs font-normal text-text-primary'
					/>
				</label>
				<label className='grid gap-1 text-xs font-semibold text-text-primary'>
					{t('candidateReferenceLabel')}
					<input
						list={referenceListId}
						value={candidateReference}
						onChange={event => {
							setCandidateReference(event.target.value)
							setCandidateSelection(undefined)
						}}
						placeholder={t('referencePlaceholder')}
						className='min-h-10 rounded-lg border border-border bg-bg-card px-2 text-xs font-normal text-text-primary'
					/>
				</label>
			</div>
			{(
				[
					[
						originalResolution,
						setOriginalSelection,
						originalReference,
						sourceContext,
						t('sourceReferenceLabel'),
					],
					[
						candidateResolution,
						setCandidateSelection,
						candidateReference,
						undefined,
						t('candidateReferenceLabel'),
					],
				] as const
			).map(([resolution, select, input, inputContext, label]) => (
				<div
					key={label}
					className='space-y-1'
					data-testid='usda-reference-resolution'
					data-reference-input={input}
					data-reference-status={resolution?.status ?? 'loading'}
					data-reference-fdc-id={resolution?.food?.fdcId ?? ''}
				>
					{resolution?.identityConflict ? (
						<p role='status'>{t('identityConflict')}</p>
					) : resolution?.status === 'mixture' ? (
						<p>
							{completionProfilesFor(input).length
								? t('completionAvailable')
								: t('mixtureReference', {
										components: resolution.components.join(' + '),
									})}
						</p>
					) : resolution?.status === 'related_only' ||
					  resolution?.status === 'requires_yield' ? (
						<p>
							{completionProfilesFor(input).length
								? t('completionAvailable')
								: t(
										resolution.status === 'related_only'
											? 'relatedOnly'
											: 'requiresYield',
									)}
						</p>
					) : resolution &&
					  resolution.candidates.length > 0 &&
					  (!resolution.food ||
							resolution.matchKind === 'confirmed_reference') ? (
						<>
							<p className='font-medium'>
								{t('matchingReferences', { ingredient: label })}
							</p>
							{resolution.status === 'needs_product' && (
								<p>{t('productConfirmation')}</p>
							)}
							{resolution.candidates.map(food => (
								<button
									key={food.fdcId}
									data-fdc-id={food.fdcId}
									type='button'
									aria-pressed={resolution.food?.fdcId === food.fdcId}
									aria-label={
										food.product
											? `${food.description} ${food.product.brandName ?? food.product.brandOwner ?? ''} FDC ${food.fdcId}`
											: food.description
									}
									onClick={() =>
										select(
											createUsdaReferenceSelection(food, input, inputContext),
										)
									}
									className='block min-h-9 text-left text-brand hover:underline'
								>
									{food.description}
									{food.product && (
										<span className='block text-text-muted'>
											{food.product.brandName ?? food.product.brandOwner} · GTIN{' '}
											{food.product.gtinUpc}{' '}
											{food.product.gtinValidation?.valid === false &&
												`(${t('unverifiedGtin')})`}{' '}
											· FDC {food.fdcId} · {food.basis}
										</span>
									)}
									{food.product?.ingredients && (
										<span className='block text-text-muted'>
											{food.product.ingredients}
										</span>
									)}
								</button>
							))}
						</>
					) : null}
					{resolution?.recipe && !completionProfilesFor(input).length && (
						<div className='space-y-1 text-text-muted'>
							<p>{t('recipeMassRequired')}</p>
							{resolution.recipe.components.map(component => (
								<div key={component.name}>
									<p>
										{component.name}
										{component.quantity
											? ` · ${component.quantity.amount} ${component.quantity.unit}`
											: ''}
									</p>
									{component.candidates.map(food => (
										<a
											key={food.fdcId}
											className='block text-brand'
											href={food.source?.url}
											target='_blank'
											rel='noreferrer'
										>
											{food.description} · FDC {food.fdcId}
										</a>
									))}
								</div>
							))}
						</div>
					)}
					{!pair && resolution?.food && (
						<details className='text-text-muted'>
							<summary>
								{resolution.food.description} · {resolution.food.basis} · FDC{' '}
								{resolution.food.fdcId}
							</summary>
							{Object.values(resolution.food.nutrients).map(value => (
								<p key={value.nutrientId}>
									{t(`nutrients.${value.nutrientId}`)} ·{' '}
									{formatFoundationAmount(value)} (
									{t(`states.${nutrientDisplayState(value)}`)})
								</p>
							))}
							<UsdaSourceDetailRows fdcId={resolution.food.fdcId} />
						</details>
					)}
				</div>
			))}
			<datalist id={referenceListId}>
				{filteredFoods('')
					.filter(food => !food.product)
					.map(food => (
						<option key={food.fdcId} value={food.description} />
					))}
			</datalist>
		</div>
	)

	const applyReference = () => {
		if (!pair) return
		setAppliedReference({
			pair, originalReference, candidateReference, originalSelection, candidateSelection,
		})
		setEditingReference(false)
	}

	const cancelReference = () => {
		setOriginalReference(appliedReference?.originalReference ?? originalIngredient)
		setCandidateReference(appliedReference?.candidateReference ?? candidateIngredient)
		setOriginalSelection(appliedReference?.originalSelection)
		setCandidateSelection(appliedReference?.candidateSelection)
		setEditingReference(!appliedReference)
		if (!appliedReference) setOpen(false)
	}

	const renderReferencePicker = () => !compact ? (
		<>
			{renderReferenceControls()}
			{pair ? <PairRows compact={false} pair={pair} /> : <p>{t(originalResolution?.food?.basis === '100 g' && candidateResolution?.food?.basis === '100 g' && originalResolution.food.fdcId !== candidateResolution.food.fdcId ? 'noSharedNutrients' : 'noComparablePair')}</p>}
		</>
	) : (
		<>
			{appliedReference && <PairRows compact={compact} pair={appliedReference.pair} />}
			{editingReference ? (
				<div>
					{renderReferenceControls()}
					<div className='mt-3 flex flex-wrap gap-2'>
						<button type='button' disabled={!pair} onClick={applyReference}
							className='min-h-10 rounded-lg bg-brand px-3 font-semibold text-white disabled:opacity-50'>
							{t('applyReference')}
						</button>
						<button type='button' onClick={cancelReference}
							className='min-h-10 rounded-lg border border-border px-3 font-medium'>
							{t('cancelReference')}
						</button>
					</div>
					{!pair && <p className='mt-2 text-xs text-text-muted'>{t('noComparablePair')}</p>}
				</div>
			) : (
				<button type='button' onClick={() => setEditingReference(true)}
					className='mt-2 min-h-10 rounded-lg border border-border px-3 font-medium text-text-secondary'>
					{t('compactChangeForm')}
				</button>
			)}
		</>
	)

	return (
		<div className='mt-2 rounded-lg border border-border-subtle bg-bg-card/50 p-2 text-xs'>
			{automaticPair ? (
				<>
					<p className='font-semibold text-text-primary'>{t('inlineTitle')}</p>
					<PairRows compact={compact} pair={automaticPair} />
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
					{loadError && (
						<p className='mt-2 text-text-muted'>{t('loadFailed')}</p>
					)}
					{index && renderReferencePicker()}
				</details>
			)}
			{loadError && (
				<div role='alert'>
					<p>{t('loadError')}</p>
					<button
						className='min-h-10 text-brand'
						type='button'
						onClick={() => void load()}
					>
						{t('retry')}
					</button>
				</div>
			)}
			{showFoodbEvidence && (
				<FoodbFormEvidence
					originalIngredient={originalIngredient}
					candidateIngredient={candidateIngredient}
				/>
			)}
			<IngredientCompletionProfiles
				originalIngredient={originalReference}
				candidateIngredient={candidateReference}
				context={sourceContext}
			/>
		</div>
	)
}
