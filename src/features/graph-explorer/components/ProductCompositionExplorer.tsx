'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowLeft, ArrowRight, Check, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { PATHS } from '@/constants'
import { useAuthStore } from '@/store/authStore'
import { GraphCanvas, type GraphCanvasCopy } from './GraphCanvas'
import { IngredientRelationshipsTab } from './IngredientRelationshipsTab'
import {
	getProductCompoundFoods,
	getProductFoodComposition,
	searchProductFoods,
} from '../services/productGraphService'
import type {
	ProductFoodCandidate,
	ProductFoodCompositionResponse,
	ProductFoodSearchResponse,
	ProductCompoundFoodsResponse,
	ProductGraphProvenance,
} from '../types/productGraph'
import type { GraphData } from '../types'

type RequestFailure = 'unauthenticated' | 'forbidden' | 'unavailable'
type PickerSide = 'first' | 'second'
const MAX_PRESENCE_COMPOUNDS = 40
const COMPARISON_RETURN_KEY = 'chefkix:product-comparison-return:v1'

type ComparisonReturnState = {
	version: 1
	userId: string | null
	firstFoodId: string
	secondFoodId: string
}

function comparisonReturnState(value: unknown, userId: string | null) {
	if (typeof value !== 'object' || value === null || Array.isArray(value))
		return null
	const state = value as Record<string, unknown>
	if (
		state.version !== 1 ||
		state.userId !== userId ||
		typeof state.firstFoodId !== 'string' ||
		typeof state.secondFoodId !== 'string' ||
		!/^[1-9]\d{0,18}$/.test(state.firstFoodId) ||
		!/^[1-9]\d{0,18}$/.test(state.secondFoodId) ||
		state.firstFoodId === state.secondFoodId
	)
		return null
	return state as ComparisonReturnState
}

function classifyRequestFailure(error: unknown): RequestFailure {
	const status =
		typeof error === 'object' && error !== null && 'response' in error
			? (error as { response?: { status?: unknown } }).response?.status
			: undefined
	if (status === 401) return 'unauthenticated'
	if (status === 403) return 'forbidden'
	return 'unavailable'
}

function useFoodSearch(query: string, authSessionRevision: number) {
	const [search, setSearch] = useState<ProductFoodSearchResponse | null>(null)
	const [error, setError] = useState<RequestFailure | null>(null)
	const [searching, setSearching] = useState(false)

	useEffect(() => {
		const term = query.trim()
		setSearch(null)
		setError(null)
		if (term.length < 2) {
			setSearching(false)
			return
		}
		let active = true
		const timer = window.setTimeout(() => {
			setSearching(true)
			void searchProductFoods(term)
				.then(result => {
					if (active) setSearch(result)
				})
				.catch(failure => {
					if (active) setError(classifyRequestFailure(failure))
				})
				.finally(() => {
					if (active) setSearching(false)
				})
		}, 220)
		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [query, authSessionRevision])

	return { search, error, searching }
}

function AccessMessage({
	failure,
	signInReturnTo,
}: {
	failure: RequestFailure
	signInReturnTo: string
}) {
	const t = useTranslations('graphPresence')
	const signInHref =
		PATHS.AUTH.SIGN_IN + '?returnTo=' + encodeURIComponent(signInReturnTo)
	return (
		<p
			className='mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm text-text-secondary'
			role='alert'
		>
			{failure === 'unauthenticated' ? (
				<>
					{t('access.unauthenticated')}{' '}
					<Link
						href={signInHref}
						className='font-semibold text-primary underline underline-offset-2'
					>
						{t('access.signIn')}
					</Link>
				</>
			) : failure === 'forbidden' ? (
				t('access.forbidden')
			) : (
				t('access.unavailable')
			)}
		</p>
	)
}

function FoodPicker({
	side,
	query,
	authSessionRevision,
	selectedFood,
	otherFood,
	isBusy,
	signInReturnTo,
	onQueryChange,
	onSelect,
}: {
	side: PickerSide
	query: string
	authSessionRevision: number
	selectedFood: ProductFoodCandidate | null
	otherFood: ProductFoodCandidate | null
	isBusy: boolean
	signInReturnTo: string
	onQueryChange: (value: string) => void
	onSelect: (food: ProductFoodCandidate) => void
}) {
	const t = useTranslations('graphPresence')
	const { search, error, searching } = useFoodSearch(query, authSessionRevision)
	const number = side === 'first' ? 'A' : 'B'
	const label =
		side === 'first' ? t('comparison.firstFood') : t('comparison.secondFood')
	const accent = side === 'first' ? 'border-l-primary' : 'border-l-accent-teal'
	const duplicate = (food: ProductFoodCandidate) =>
		food.foodId === otherFood?.foodId

	return (
		<section
			className={`rounded-2xl border border-border-subtle border-l-4 ${accent} bg-bg-card p-4 shadow-card sm:p-5`}
			aria-label={t('comparison.foodPicker', { label })}
		>
			<div className='mb-3 flex items-center gap-3'>
				<span className='grid size-9 place-items-center rounded-full bg-bg-elevated text-xs font-bold tabular-nums text-text-secondary'>
					{number}
				</span>
				<div className='min-w-0 flex-1'>
					<p className='text-xs font-semibold uppercase tracking-[0.14em] text-text-muted'>
						{selectedFood ? t('comparison.selectedFood') : label}
					</p>
					{selectedFood && (
						<p className='truncate text-lg font-bold text-text-primary'>
							{selectedFood.name}
						</p>
					)}
					{selectedFood?.matchedAlias && (
						<p className='text-2xs text-text-muted'>
							{t('comparison.translatedLookup', {
								typed: selectedFood.matchedAlias.typedLabel,
								canonical: selectedFood.matchedAlias.canonicalQuery,
							})}
						</p>
					)}
				</div>
				{selectedFood && (
					<button
						type='button'
						disabled={isBusy}
						onClick={() => onQueryChange('')}
						className='min-h-10 rounded-lg px-3 text-sm font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
					>
						{t('comparison.change')}
					</button>
				)}
			</div>
			{!selectedFood && (
				<>
					<label className='sr-only' htmlFor={`food-search-${side}`}>
						{t('comparison.searchLabel', { label: label.toLocaleLowerCase() })}
					</label>
					<div className='relative'>
						<Search
							aria-hidden='true'
							className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted'
						/>
						<input
							id={`food-search-${side}`}
							value={query}
							onChange={event => onQueryChange(event.target.value)}
							placeholder={
								side === 'first'
									? t('comparison.firstPlaceholder')
									: t('comparison.secondPlaceholder')
							}
							maxLength={120}
							className='min-h-12 w-full rounded-xl border border-border-medium bg-bg-input pl-10 pr-3 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20'
						/>
					</div>
				</>
			)}
			{searching && (
				<p className='mt-3 text-sm text-text-muted' role='status'>
					{t('comparison.searching')}
				</p>
			)}
			{error && (
				<AccessMessage failure={error} signInReturnTo={signInReturnTo} />
			)}
			{search && !selectedFood && (
				<div
					className='mt-3 space-y-2'
					aria-label={t('comparison.searchResults', { label })}
				>
					{search.foods.length ? (
						search.foods.map(food => {
							const isDuplicate = duplicate(food)
							return (
								<button
									key={food.foodId}
									type='button'
									disabled={isDuplicate || isBusy}
									onClick={() => onSelect(food)}
									className='flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg px-3 py-2 text-left transition hover:border-primary/50 hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50'
								>
									<span className='font-semibold text-text-primary'>
										{food.name}
									</span>
									{food.matchedAlias && (
										<span className='text-2xs text-text-muted'>
											{t('comparison.translatedLookup', {
												typed: food.matchedAlias.typedLabel,
												canonical: food.matchedAlias.canonicalQuery,
											})}
										</span>
									)}
									<span className='text-xs text-text-muted'>
										{isDuplicate
											? t('comparison.alreadyChosen')
											: t('comparison.choose')}
									</span>
								</button>
							)
						})
					) : (
						<p className='rounded-xl bg-bg-elevated p-3 text-sm text-text-secondary'>
							{t('comparison.noMatchingRecord')}
						</p>
					)}
				</div>
			)}
			{!query.trim() && !selectedFood && (
				<p className='mt-3 text-sm leading-5 text-text-muted'>
					{t('comparison.searchBySourceName')}
				</p>
			)}
		</section>
	)
}

function relationMessage(
	response: ProductFoodCompositionResponse,
	copy: {
		outOfScope: (food: string) => string
		noEligible: (food: string) => string
	},
) {
	if (response.status === 'UNKNOWN_OR_OUT_OF_SCOPE') {
		return copy.outOfScope(response.food?.name ?? '')
	}
	if (response.status === 'NO_ELIGIBLE_RELATION_UNKNOWN') {
		return copy.noEligible(response.food?.name ?? '')
	}
	return null
}

function ComparisonCount({ label, count }: { label: string; count: number }) {
	return (
		<div className='rounded-xl border border-border-subtle bg-bg-elevated/50 p-3'>
			<p className='text-xs leading-5 text-text-secondary'>{label}</p>
			<p className='mt-1 text-2xl font-bold tabular-nums text-text-primary'>
				{count}
			</p>
		</div>
	)
}

function CompoundListDisclosure({
	summaryLabel,
	compounds,
	total,
	query,
}: {
	summaryLabel: string
	compounds: ProductFoodCompositionResponse['compounds']
	total: number
	query: string
}) {
	const t = useTranslations('graphPresence.comparison')
	return (
		<details className='group rounded-xl border border-border-subtle bg-bg-elevated/40 px-4 py-3'>
			<summary className='flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold text-text-primary marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden'>
				<span>{summaryLabel}</span>
				<span
					aria-hidden='true'
					className='text-primary transition-transform group-open:rotate-90'
				>
					›
				</span>
			</summary>
			<div className='mt-3 border-t border-border-subtle pt-3'>
				{query && (
					<p className='mb-3 text-xs text-text-muted' role='status'>
						{t('filteredNames', {
							shown: compounds.length,
							total,
							query,
						})}
					</p>
				)}
				{compounds.length ? (
					<ul className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
						{compounds.map(compound => (
							<li
								key={compound.id}
								className='flex min-h-14 items-start gap-3 rounded-xl border border-border-subtle bg-bg px-3 py-3'
							>
								<span className='grid size-7 shrink-0 place-items-center rounded-full bg-accent-teal/15 text-accent-teal'>
									<Check aria-hidden='true' className='size-4' />
								</span>
								<span className='min-w-0'>
									<span className='block text-sm font-semibold text-text-primary'>
										{compound.name}
									</span>
									<code className='mt-1 block break-all text-[11px] text-text-muted'>
										{compound.id}
									</code>
								</span>
							</li>
						))}
					</ul>
				) : (
					<p className='rounded-lg bg-bg p-3 text-sm text-text-secondary'>
						{t('noFilteredNameMatch', { query })}
					</p>
				)}
			</div>
		</details>
	)
}

function SingleFoodGraphTab({
	authSessionRevision,
	isAuthenticated,
	signInReturnTo,
	userId,
	onProvenanceChange,
}: {
	authSessionRevision: number
	isAuthenticated: boolean
	signInReturnTo: string
	userId: string | null
	onProvenanceChange: (provenance: ProductGraphProvenance | null) => void
}) {
	const t = useTranslations('graphPresence')
	const [query, setQuery] = useState('')
	const [food, setFood] = useState<ProductFoodCandidate | null>(null)
	const [composition, setComposition] =
		useState<ProductFoodCompositionResponse | null>(null)
	useEffect(() => {
		onProvenanceChange(composition?.provenance ?? null)
	}, [composition, onProvenanceChange])
	const [loadingDetail, setLoadingDetail] = useState(false)
	const [detailFailure, setDetailFailure] = useState<RequestFailure | null>(
		null,
	)
	const [selectedCompoundId, setSelectedCompoundId] = useState<string | null>(
		null,
	)
	const [traversal, setTraversal] =
		useState<ProductCompoundFoodsResponse | null>(null)
	const [loadingTraversal, setLoadingTraversal] = useState(false)
	const [traversalFailure, setTraversalFailure] =
		useState<RequestFailure | null>(null)
	const {
		search,
		error: searchFailure,
		searching,
	} = useFoodSearch(query, authSessionRevision)
	const isAuthenticatedNow = useCallback(() => {
		const current = useAuthStore.getState()
		return current.isAuthenticated && (current.user?.userId ?? null) === userId
	}, [userId])
	useEffect(() => {
		if (!food || !isAuthenticated) {
			setComposition(null)
			setLoadingDetail(false)
			setDetailFailure(null)
			return
		}
		let active = true
		const requestUserId = userId
		setComposition(null)
		setDetailFailure(null)
		setLoadingDetail(true)
		void getProductFoodComposition(food.foodId)
			.then(result => {
				const current = useAuthStore.getState()
				if (
					!active ||
					!current.isAuthenticated ||
					(current.user?.userId ?? null) !== requestUserId
				)
					return
				if (
					(result.food &&
						result.food.id !== `foodb:1.0:food-id:${food.foodId}`) ||
					(result.status === 'AVAILABLE' && !result.food)
				) {
					setDetailFailure('unavailable')
					return
				}
				setComposition(result)
			})
			.catch(error => {
				if (active && isAuthenticatedNow())
					setDetailFailure(classifyRequestFailure(error))
			})
			.finally(() => {
				if (active && isAuthenticatedNow()) setLoadingDetail(false)
			})
		return () => {
			active = false
		}
	}, [food, isAuthenticated, userId, authSessionRevision, isAuthenticatedNow])

	useEffect(() => {
		if (!selectedCompoundId || !food || !isAuthenticated) {
			setTraversal(null)
			setLoadingTraversal(false)
			setTraversalFailure(null)
			return
		}
		let active = true
		const requestUserId = userId
		const requestRevision = authSessionRevision
		setTraversal(null)
		setTraversalFailure(null)
		setLoadingTraversal(true)
		void getProductCompoundFoods(selectedCompoundId, food.foodId)
			.then(result => {
				const current = useAuthStore.getState()
				if (
					!active ||
					requestRevision !== authSessionRevision ||
					!current.isAuthenticated ||
					(current.user?.userId ?? null) !== requestUserId
				)
					return
				if (
					result.status !== 'UNKNOWN_OR_OUT_OF_SCOPE' &&
					result.compoundId !== selectedCompoundId
				) {
					setTraversalFailure('unavailable')
					return
				}
				setTraversal(result)
			})
			.catch(error => {
				if (active && isAuthenticatedNow())
					setTraversalFailure(classifyRequestFailure(error))
			})
			.finally(() => {
				if (active && isAuthenticatedNow()) setLoadingTraversal(false)
			})
		return () => {
			active = false
		}
	}, [
		selectedCompoundId,
		food,
		isAuthenticated,
		userId,
		authSessionRevision,
		isAuthenticatedNow,
	])

	const graphData = useMemo<GraphData | null>(() => {
		if (!composition?.food || composition.status !== 'AVAILABLE') return null
		const compounds = composition.compounds.slice(0, MAX_PRESENCE_COMPOUNDS)
		return {
			nodes: [
				{
					id: composition.food.id,
					name: composition.food.name,
					category: 'food',
					allergenFlags: [],
					detailStatus: 'complete',
				},
				...compounds.map(compound => ({
					id: compound.id,
					name: compound.name,
					category: 'compound',
					allergenFlags: [],
					detailStatus: 'complete' as const,
				})),
			],
			edges: compounds.map(compound => ({
				source: composition.food!.id,
				target: compound.id,
				type: 'compound_presence' as const,
			})),
			source: 'leader-api',
			totalNodeCount: 1 + composition.compounds.length,
			totalEdgeCount: composition.compounds.length,
			hasMore:
				composition.compounds.length > MAX_PRESENCE_COMPOUNDS ||
				composition.filteredKnownRelationCount > 0,
			loadedRootId: composition.food.id,
			manifestSha256: composition.provenance.manifestSha256,
		}
	}, [composition])
	const traversalGraphData = useMemo<GraphData | null>(() => {
		if (
			!traversal ||
			traversal.status !== 'AVAILABLE' ||
			!composition?.food ||
			!selectedCompoundId
		)
			return null
		const compound = composition.compounds.find(
			item => item.id === selectedCompoundId,
		)
		if (!compound) return null
		const rootFood = composition.food
		return {
			nodes: [
				{
					id: compound.id,
					name: compound.name,
					category: 'compound',
					allergenFlags: [],
					detailStatus: 'complete',
				},
				{
					id: rootFood.id,
					name: rootFood.name,
					category: 'food',
					allergenFlags: [],
					detailStatus: 'complete',
				},
				...traversal.foods.map(item => ({
					id: `foodb:1.0:food-id:${item.foodId}`,
					name: item.name,
					category: 'food',
					allergenFlags: [],
					detailStatus: 'complete' as const,
				})),
			],
			edges: [
				{
					source: rootFood.id,
					target: compound.id,
					type: 'compound_presence' as const,
				},
				...traversal.foods.map(item => ({
					source: `foodb:1.0:food-id:${item.foodId}`,
					target: compound.id,
					type: 'compound_presence' as const,
				})),
			],
			source: 'leader-api',
			totalNodeCount: traversal.foods.length + 2,
			totalEdgeCount: traversal.foods.length + 1,
			hasMore: false,
			loadedRootId: rootFood.id,
			manifestSha256: traversal.provenance.manifestSha256,
		}
	}, [composition, selectedCompoundId, traversal])

	const canvasCopy: GraphCanvasCopy = {
		mapLabel: t('canvas.mapLabel'),
		kicker: t('canvas.kicker'),
		title: t('canvas.title'),
		instructions: t('canvas.instructions'),
		visibleLinks: count => t('canvas.visibleLinks', { count }),
		controls: t('canvas.controls'),
		fit: t('canvas.fit'),
		zoomIn: t('canvas.zoomIn'),
		zoomOut: t('canvas.zoomOut'),
		reset: t('canvas.reset'),
		svgLabel: t('canvas.svgLabel'),
		edgeAction: (source, target) => t('canvas.edgeAction', { source, target }),
		nodeAction: name => t('canvas.nodeAction', { name }),
		emptyTitle: t('canvas.emptyTitle'),
		emptyDescription: t('canvas.emptyDescription'),
		lineLegend: t('canvas.lineLegend'),
		presenceLegend: t('canvas.presenceLegend'),
		nodeLegend: t('canvas.nodeLegend'),
		categoryLabel: category =>
			category === 'food' ? t('canvas.foodNode') : t('canvas.compoundNode'),
		detailsLabel: t('canvas.detailsLabel'),
		detailKicker: t('canvas.detailKicker'),
		detailEdgeTitle: t('canvas.detailEdgeTitle'),
		detailNodeTitle: t('canvas.detailNodeTitle'),
		detailEmptyTitle: t('canvas.detailEmptyTitle'),
		detailEmptyText: t('canvas.detailEmptyText'),
		indexKicker: t('canvas.indexKicker'),
		indexTitle: count =>
			selectedCompoundId
				? t('traversal.resultListTitle', { count })
				: t('canvas.indexTitle', { count }),
		indexDescription: selectedCompoundId
			? t('traversal.resultListDescription')
			: t('canvas.indexDescription'),
		indexItemLabel: (name, category, nodeId) => {
			if (selectedCompoundId && category === 'compound')
				return t('traversal.selectCompound', { name })
			if (
				selectedCompoundId &&
				category === 'food' &&
				nodeId === composition?.food?.id
			)
				return t('traversal.backToRootFood', { name })
			if (selectedCompoundId && category === 'food')
				return t('traversal.continueFromFood', { name })
			return t('canvas.indexItemLabel', { name })
		},
		indexLinkCount: count => t('canvas.indexLinkCount', { count }),
		indexNoLink: t('canvas.indexNoLink'),
		indexNoMatches: t('canvas.indexNoMatches'),
		presenceNodeDescription: t('canvas.presenceNodeDescription'),
		presenceEdgeDescription: t('canvas.presenceEdgeDescription'),
		presencePredicateLabel: t('canvas.presencePredicateLabel'),
	}

	return (
		<section className='space-y-5' aria-label={t('graphPanelLabel')}>
			<div className='rounded-2xl border border-border-subtle bg-bg-card p-4 sm:p-5'>
				{food ? (
					<div className='flex flex-wrap items-center justify-between gap-3'>
						<div className='min-w-0'>
							<p className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
								{t('selectedFood')}
							</p>
							<p className='mt-1 break-words text-lg font-bold text-text-primary'>
								{food.name}
							</p>
						</div>
						<button
							type='button'
							onClick={() => {
								setFood(null)
								setQuery('')
								setComposition(null)
								setDetailFailure(null)
								setSelectedCompoundId(null)
								setTraversal(null)
							}}
							className='inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
						>
							{t('changeFood')}
						</button>
					</div>
				) : (
					<>
						<label
							className='mb-2 block text-sm font-semibold text-text-primary'
							htmlFor='presence-food-search'
						>
							{t('searchLabel')}
						</label>
						<div className='relative'>
							<Search
								aria-hidden='true'
								className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted'
							/>
							<input
								id='presence-food-search'
								value={query}
								onChange={event => setQuery(event.target.value)}
								placeholder={t('searchPlaceholder')}
								maxLength={120}
								className='min-h-12 w-full rounded-xl border border-border-medium bg-bg-input pl-10 pr-3 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20'
							/>
						</div>
						{searching && (
							<p className='mt-3 text-sm text-text-muted' role='status'>
								{t('searching')}
							</p>
						)}
						{searchFailure && (
							<p
								className='mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm text-text-secondary'
								role='alert'
							>
								{searchFailure === 'unauthenticated' ? (
									<>
										{t('errors.unauthenticated')}{' '}
										<Link
											className='font-semibold text-primary underline'
											href={
												PATHS.AUTH.SIGN_IN +
												'?returnTo=' +
												encodeURIComponent(signInReturnTo)
											}
										>
											{t('errors.signIn')}
										</Link>
									</>
								) : searchFailure === 'forbidden' ? (
									t('errors.forbidden')
								) : (
									t('errors.unavailable')
								)}
							</p>
						)}
						{search && (
							<div className='mt-3 space-y-2' aria-label={t('searchResults')}>
								{search.foods.length ? (
									search.foods.map(result => (
										<button
											key={result.foodId}
											type='button'
											onClick={() => {
												setFood(result)
												setQuery('')
												setSelectedCompoundId(null)
												setTraversal(null)
											}}
											className='flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg px-3 py-2 text-left transition hover:border-primary/50 hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
										>
											<span className='font-semibold text-text-primary'>
												{result.name}
											</span>
											{result.matchedAlias && (
												<span className='text-2xs text-text-muted'>
													{t('translatedLookup', {
														typed: result.matchedAlias.typedLabel,
														canonical: result.matchedAlias.canonicalQuery,
													})}
												</span>
											)}
											<span className='text-xs text-text-muted'>
												{t('chooseFood')}
											</span>
										</button>
									))
								) : (
									<p className='rounded-xl bg-bg-elevated p-3 text-sm text-text-secondary'>
										{t('noMatchingRecord')}
									</p>
								)}
							</div>
						)}
						<p className='mt-3 text-xs leading-5 text-text-muted'>
							{t('searchScope')}
						</p>
					</>
				)}
			</div>

			{detailFailure && (
				<p
					className='rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm text-text-secondary'
					role='alert'
				>
					{detailFailure === 'unauthenticated' ? (
						<>
							{t('errors.unauthenticated')}{' '}
							<Link
								className='font-semibold text-primary underline'
								href={
									PATHS.AUTH.SIGN_IN +
									'?returnTo=' +
									encodeURIComponent(signInReturnTo)
								}
							>
								{t('errors.signIn')}
							</Link>
						</>
					) : detailFailure === 'forbidden' ? (
						t('errors.forbidden')
					) : (
						t('errors.unavailable')
					)}
				</p>
			)}
			{loadingDetail && (
				<p
					className='rounded-xl bg-bg-card p-4 text-sm text-text-secondary'
					role='status'
				>
					{t('loading')}
				</p>
			)}
			{composition?.status === 'UNKNOWN_OR_OUT_OF_SCOPE' && (
				<p
					className='rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-6 text-text-secondary'
					role='status'
				>
					{t('unknownScope')}
				</p>
			)}
			{composition?.status === 'NO_ELIGIBLE_RELATION_UNKNOWN' && (
				<p
					className='rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-6 text-text-secondary'
					role='status'
				>
					{t('noEligibleRelations')}
				</p>
			)}
			{composition?.status === 'AVAILABLE' && graphData && (
				<>
					{selectedCompoundId && (
						<div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-card px-4 py-3'>
							<p className='text-sm font-semibold text-text-primary'>
								{t('traversal.focusedOn', {
									compound:
										composition.compounds.find(
											item => item.id === selectedCompoundId,
										)?.name ?? '',
								})}
							</p>
							<button
								type='button'
								onClick={() => {
									setSelectedCompoundId(null)
									setTraversal(null)
								}}
								className='min-h-10 rounded-lg px-3 text-sm font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
							>
								{t('traversal.backToFood')}
							</button>
						</div>
					)}
					{loadingTraversal && (
						<p
							className='rounded-xl bg-bg-card p-4 text-sm text-text-secondary'
							role='status'
						>
							{t('traversal.loading')}
						</p>
					)}
					{traversalFailure && (
						<AccessMessage
							failure={traversalFailure}
							signInReturnTo={signInReturnTo}
						/>
					)}
					{traversal?.status === 'NO_ELIGIBLE_RELATION_UNKNOWN' && (
						<p
							className='rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-6 text-text-secondary'
							role='status'
						>
							{t('traversal.noRecordedLinks')}
						</p>
					)}
					{traversal?.status === 'UNKNOWN_OR_OUT_OF_SCOPE' && (
						<p
							className='rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-6 text-text-secondary'
							role='status'
						>
							{t('traversal.unavailable')}
						</p>
					)}
					<div className='rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-xs leading-5 text-text-secondary sm:flex sm:flex-wrap sm:items-center sm:gap-x-2'>
						<span>
							{t('sourceLine', {
								source: composition.provenance.source,
								releaseDate: composition.provenance.releaseDate,
								license: composition.provenance.license,
							})}
						</span>
						<span aria-hidden='true' className='hidden sm:inline'>
							·
						</span>
						<span>
							{t('meaningLine', {
								meaning:
									composition.provenance.interpretation ===
									'Missing relations are unknown; presence is not quantity or substitution evidence.'
										? t('sourceMeaning')
										: composition.provenance.interpretation,
							})}
						</span>
						{composition.compounds.length > MAX_PRESENCE_COMPOUNDS && (
							<p className='mt-1 sm:mt-0' role='status'>
								{t('renderCap', {
									shown: MAX_PRESENCE_COMPOUNDS,
									total: composition.compounds.length,
								})}
							</p>
						)}
						{composition.filteredKnownRelationCount > 0 && (
							<p className='mt-1 sm:mt-0' role='status'>
								{t('withheldLinks', {
									count: composition.filteredKnownRelationCount,
								})}
							</p>
						)}
					</div>
					<GraphCanvas
						data={traversalGraphData ?? graphData}
						query=''
						signals={['compound_presence']}
						focusNodeId={selectedCompoundId ?? undefined}
						searchPosition={0}
						searchMatchCount={0}
						presenceOnly
						onNodeSelect={nodeId => {
							if (composition.compounds.some(item => item.id === nodeId)) {
								setSelectedCompoundId(nodeId)
								setTraversal(null)
								setTraversalFailure(null)
								return
							}
							if (composition.food?.id === nodeId) {
								setSelectedCompoundId(null)
								setTraversal(null)
								setTraversalFailure(null)
								return
							}
							const nextFood = traversal?.foods.find(
								item => `foodb:1.0:food-id:${item.foodId}` === nodeId,
							)
							if (!nextFood) return
							setFood(nextFood)
							setQuery('')
							setSelectedCompoundId(null)
							setTraversal(null)
							setTraversalFailure(null)
						}}
						copy={canvasCopy}
					/>
				</>
			)}
		</section>
	)
}

interface ProductCompositionExplorerProps {
	initialOriginal?: string
	initialCandidate?: string
	signInReturnTo?: string
}

export function ProductCompositionExplorer({
	initialOriginal = '',
	initialCandidate = '',
	signInReturnTo = PATHS.EXPLORE_GRAPH,
}: ProductCompositionExplorerProps) {
	const hasSuggestedPair = Boolean(initialOriginal && initialCandidate)
	const t = useTranslations('graphPresence')
	const isAuthenticated = useAuthStore(state => state.isAuthenticated)
	const isAuthHydrated = useAuthStore(state => state.isHydrated)
	const userId = useAuthStore(state => state.user?.userId ?? null)
	const authSessionRevisionRef = useRef(0)
	const authIdentityRef = useRef<string | null>(null)
	const restoredComparisonRef = useRef(false)
	const [authSessionRevision, setAuthSessionRevision] = useState(0)
	const [graphProvenance, setGraphProvenance] =
		useState<ProductGraphProvenance | null>(null)
	const [activeTab, setActiveTab] = useState<
		'graph' | 'compare' | 'ingredients'
	>(() => (hasSuggestedPair ? 'compare' : 'graph'))
	const graphTabRef = useRef<HTMLButtonElement>(null)
	const compareTabRef = useRef<HTMLButtonElement>(null)
	const ingredientsTabRef = useRef<HTMLButtonElement>(null)
	const [firstQuery, setFirstQuery] = useState(initialOriginal)
	const [secondQuery, setSecondQuery] = useState(initialCandidate)
	const [firstFood, setFirstFood] = useState<ProductFoodCandidate | null>(null)
	const [secondFood, setSecondFood] = useState<ProductFoodCandidate | null>(
		null,
	)
	const [comparison, setComparison] = useState<{
		first: ProductFoodCompositionResponse
		second: ProductFoodCompositionResponse
	} | null>(null)
	const [compoundQuery, setCompoundQuery] = useState('')
	const [loading, setLoading] = useState(false)
	const [failure, setFailure] = useState<RequestFailure | null>(null)
	useEffect(
		() =>
			useAuthStore.subscribe((state, previousState) => {
				if (
					state.isAuthenticated !== previousState.isAuthenticated ||
					state.user?.userId !== previousState.user?.userId
				) {
					authSessionRevisionRef.current += 1
					setAuthSessionRevision(authSessionRevisionRef.current)
				}
			}),
		[],
	)
	useEffect(() => {
		if (!isAuthHydrated) return
		const identity = `${isAuthenticated ? 'authenticated' : 'guest'}:${userId ?? ''}`
		if (authIdentityRef.current === null) {
			authIdentityRef.current = identity
			return
		}
		if (authIdentityRef.current === identity) return
		authIdentityRef.current = identity
		setFirstQuery(initialOriginal)
		setSecondQuery(initialCandidate)
		setFirstFood(null)
		setGraphProvenance(null)
		setSecondFood(null)
		setComparison(null)
		setCompoundQuery('')
		setLoading(false)
		setFailure(null)
		try {
			window.sessionStorage.removeItem(COMPARISON_RETURN_KEY)
		} catch {
			// Storage may be unavailable; account changes still clear in-memory state.
		}
	}, [
		isAuthHydrated,
		isAuthenticated,
		userId,
		initialOriginal,
		initialCandidate,
	])
	useEffect(() => {
		if (hasSuggestedPair) {
			restoredComparisonRef.current = true
			return
		}
		if (!isAuthHydrated || !isAuthenticated || restoredComparisonRef.current)
			return
		restoredComparisonRef.current = true
		let saved: ComparisonReturnState | null = null
		try {
			const raw = window.sessionStorage.getItem(COMPARISON_RETURN_KEY)
			if (!raw) return
			saved = comparisonReturnState(JSON.parse(raw), userId)
			window.sessionStorage.removeItem(COMPARISON_RETURN_KEY)
		} catch {
			try {
				window.sessionStorage.removeItem(COMPARISON_RETURN_KEY)
			} catch {
				// Ignore unavailable storage; the user can choose the foods again.
			}
			return
		}
		if (!saved) return
		setActiveTab('compare')
		const { firstFoodId, secondFoodId } = saved
		const requestSessionRevision = authSessionRevisionRef.current
		const requestUserId = useAuthStore.getState().user?.userId ?? null
		const isCurrentSession = () => {
			const currentAuth = useAuthStore.getState()
			return (
				requestSessionRevision === authSessionRevisionRef.current &&
				currentAuth.isAuthenticated &&
				(currentAuth.user?.userId ?? null) === requestUserId
			)
		}
		setLoading(true)
		setFailure(null)
		void Promise.all([
			getProductFoodComposition(firstFoodId),
			getProductFoodComposition(secondFoodId),
		])
			.then(([first, second]) => {
				if (!isCurrentSession()) return
				if (
					!first.food ||
					!second.food ||
					first.food.id !== `foodb:1.0:food-id:${firstFoodId}` ||
					second.food.id !== `foodb:1.0:food-id:${secondFoodId}`
				) {
					setFailure('unavailable')
					return
				}
				setFirstFood({ foodId: firstFoodId, name: first.food.name })
				setSecondFood({ foodId: secondFoodId, name: second.food.name })
				setComparison({ first, second })
			})
			.catch(() => {
				if (isCurrentSession()) setFailure('unavailable')
			})
			.finally(() => {
				if (isCurrentSession()) setLoading(false)
			})
	}, [isAuthHydrated, isAuthenticated, userId, hasSuggestedPair])
	const preserveComparisonForReturn = () => {
		if (!firstFood || !secondFood) return
		const state: ComparisonReturnState = {
			version: 1,
			userId,
			firstFoodId: firstFood.foodId,
			secondFoodId: secondFood.foodId,
		}
		try {
			window.sessionStorage.setItem(
				COMPARISON_RETURN_KEY,
				JSON.stringify(state),
			)
		} catch {
			// Navigation still works if this browser disables session storage.
		}
	}
	const relationCopy = {
		outOfScope: (food: string) => t('comparison.outOfScope', { food }),
		noEligible: (food: string) => t('comparison.noEligibleLinks', { food }),
	}
	const firstProblem = comparison
		? relationMessage(comparison.first, relationCopy)
		: null
	const secondProblem = comparison
		? relationMessage(comparison.second, relationCopy)
		: null
	const sharedCompounds = useMemo(() => {
		if (!comparison || firstProblem || secondProblem) return []
		const secondIds = new Set(
			comparison.second.compounds.map(compound => compound.id),
		)
		return comparison.first.compounds.filter(compound =>
			secondIds.has(compound.id),
		)
	}, [comparison, firstProblem, secondProblem])
	const oneSidedCompounds = useMemo(() => {
		if (!comparison || firstProblem || secondProblem)
			return { first: [], second: [] }
		const firstIds = new Set(
			comparison.first.compounds.map(compound => compound.id),
		)
		const secondIds = new Set(
			comparison.second.compounds.map(compound => compound.id),
		)
		return {
			first: comparison.first.compounds.filter(
				compound => !secondIds.has(compound.id),
			),
			second: comparison.second.compounds.filter(
				compound => !firstIds.has(compound.id),
			),
		}
	}, [comparison, firstProblem, secondProblem])
	const normalizedCompoundQuery = compoundQuery.trim().toLowerCase()
	const matchingNames = (
		compounds: ProductFoodCompositionResponse['compounds'],
	) =>
		compounds.filter(compound =>
			compound.name.toLowerCase().includes(normalizedCompoundQuery),
		)
	const canCompare = Boolean(
		firstFood && secondFood && firstFood.foodId !== secondFood.foodId,
	)
	const focusTab = (tab: 'graph' | 'compare' | 'ingredients') => {
		setActiveTab(tab)
		const refs = {
			graph: graphTabRef,
			compare: compareTabRef,
			ingredients: ingredientsTabRef,
		}
		refs[tab].current?.focus()
	}
	const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault()
			const tabs = ['graph', 'compare', 'ingredients'] as const
			const offset = event.key === 'ArrowRight' ? 1 : -1
			focusTab(
				tabs[(tabs.indexOf(activeTab) + offset + tabs.length) % tabs.length],
			)
		} else if (event.key === 'Home') {
			event.preventDefault()
			focusTab('graph')
		} else if (event.key === 'End') {
			event.preventDefault()
			focusTab('ingredients')
		}
	}

	const chooseFood = (side: PickerSide, food: ProductFoodCandidate) => {
		if (side === 'first') {
			setFirstFood(food)
			setFirstQuery('')
		} else {
			setSecondFood(food)
			setSecondQuery('')
		}
		setComparison(null)
		setCompoundQuery('')
		setFailure(null)
	}

	const changeQuery = (side: PickerSide, value: string) => {
		if (side === 'first') {
			setFirstQuery(value)
			setFirstFood(null)
		} else {
			setSecondQuery(value)
			setSecondFood(null)
		}
		setComparison(null)
		setCompoundQuery('')
		setFailure(null)
	}

	const compareFoods = async () => {
		if (!firstFood || !secondFood || firstFood.foodId === secondFood.foodId)
			return
		const requestSessionRevision = authSessionRevisionRef.current
		const requestUserId = useAuthStore.getState().user?.userId ?? null
		const isCurrentSession = () => {
			const currentAuth = useAuthStore.getState()
			return (
				requestSessionRevision === authSessionRevisionRef.current &&
				currentAuth.isAuthenticated &&
				(currentAuth.user?.userId ?? null) === requestUserId
			)
		}
		setLoading(true)
		setComparison(null)
		setCompoundQuery('')
		setFailure(null)
		try {
			const [first, second] = await Promise.all([
				getProductFoodComposition(firstFood.foodId),
				getProductFoodComposition(secondFood.foodId),
			])
			if (!isCurrentSession()) return
			setComparison({ first, second })
		} catch (error) {
			if (!isCurrentSession()) return
			setFailure(classifyRequestFailure(error))
		} finally {
			if (isCurrentSession()) setLoading(false)
		}
	}

	const hasUnknownLinks = Boolean(
		comparison &&
			(comparison.first.filteredKnownRelationCount > 0 ||
				comparison.second.filteredKnownRelationCount > 0),
	)
	const visibleProvenance =
		activeTab === 'graph'
			? graphProvenance
			: activeTab === 'compare'
				? comparison?.first.provenance
				: null

	return (
		<section className='space-y-6' aria-label={t('pageLabel')}>
			<header className='relative isolate overflow-hidden rounded-[2rem] border border-border-subtle bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated px-5 py-6 shadow-card sm:px-8 sm:py-8'>
				{activeTab === 'compare' && (
					<svg
						aria-hidden='true'
						viewBox='0 0 240 120'
						className='pointer-events-none absolute right-8 top-1/2 hidden h-32 w-64 -translate-y-1/2 text-text-primary lg:block'
					>
						<defs>
							<clipPath id='food-comparison-left'>
								<circle cx='91' cy='60' r='48' />
							</clipPath>
						</defs>
						<circle
							cx='91'
							cy='60'
							r='48'
							fill='var(--color-brand)'
							fillOpacity='.14'
							stroke='var(--color-brand)'
							strokeOpacity='.55'
							strokeWidth='2'
						/>
						<circle
							cx='149'
							cy='60'
							r='48'
							fill='var(--color-accent-teal)'
							fillOpacity='.16'
							stroke='var(--color-accent-teal)'
							strokeOpacity='.65'
							strokeWidth='2'
						/>
						<circle
							cx='149'
							cy='60'
							r='48'
							fill='var(--color-accent-purple)'
							fillOpacity='.26'
							clipPath='url(#food-comparison-left)'
						/>
						<text
							x='62'
							y='64'
							textAnchor='middle'
							fill='currentColor'
							fontSize='12'
							fontWeight='700'
						>
							A
						</text>
						<text
							x='120'
							y='64'
							textAnchor='middle'
							fill='currentColor'
							fontSize='10'
							fontWeight='700'
						>
							BOTH
						</text>
						<text
							x='178'
							y='64'
							textAnchor='middle'
							fill='currentColor'
							fontSize='12'
							fontWeight='700'
						>
							B
						</text>
					</svg>
				)}
				<div className='relative max-w-2xl'>
					<Link
						href={PATHS.EXPLORE}
						className='mb-5 inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
					>
						<ArrowLeft aria-hidden='true' className='size-4' />{' '}
						{t('backToExplore')}
					</Link>
					<p className='inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-primary'>
						{t('eyebrow')}
					</p>
					<h1 className='mt-2 max-w-xl text-3xl font-bold leading-tight tracking-tight text-text-primary sm:text-4xl'>
						{t('pageTitle')}
					</h1>
					<p className='mt-3 max-w-xl text-sm leading-6 text-text-secondary sm:text-base'>
						{t('pageDescription')}
					</p>
				</div>
			</header>

			{hasSuggestedPair && (
				<p
					className='rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-5 text-text-secondary'
					role='note'
				>
					{t('identitySearchPair', {
						original: initialOriginal,
						candidate: initialCandidate,
					})}
					<br />
					{t('identitySearchNotice')}
				</p>
			)}

			{!isAuthHydrated ? (
				<section
					aria-label={t('checkingAccessLabel')}
					className='rounded-2xl border border-border-subtle bg-bg-card p-5 text-sm text-text-secondary shadow-card'
					role='status'
				>
					{t('checkingAccess')}
				</section>
			) : !isAuthenticated ? (
				<section
					aria-labelledby='food-comparison-sign-in-title'
					className='flex flex-col gap-4 rounded-2xl border border-border-subtle bg-bg-card p-5 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-6'
				>
					<div className='max-w-xl'>
						<h2
							id='food-comparison-sign-in-title'
							className='text-lg font-bold text-text-primary'
						>
							{t('signInTitle')}
						</h2>
						<p className='mt-2 text-sm leading-6 text-text-secondary'>
							{t('signInDescription')}
						</p>
					</div>
					<Link
						href={
							PATHS.AUTH.SIGN_IN +
							'?returnTo=' +
							encodeURIComponent(signInReturnTo)
						}
						className='inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-white shadow-card transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2'
					>
						{t('signInAction')}
					</Link>
				</section>
			) : (
				<>
					<div
						role='tablist'
						aria-label={t('tabsLabel')}
						className='flex gap-2 border-b border-border-subtle'
					>
						<button
							ref={graphTabRef}
							id='food-presence-graph-tab'
							role='tab'
							aria-selected={activeTab === 'graph'}
							aria-controls='food-presence-graph-panel'
							tabIndex={activeTab === 'graph' ? 0 : -1}
							onClick={() => setActiveTab('graph')}
							onKeyDown={handleTabKeyDown}
							className={`min-h-12 border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeTab === 'graph' ? 'border-primary text-text-primary' : 'border-transparent text-text-muted hover:text-text-primary'}`}
						>
							{t('graphTab')}
						</button>
						<button
							ref={compareTabRef}
							id='food-presence-compare-tab'
							role='tab'
							aria-selected={activeTab === 'compare'}
							aria-controls='food-presence-compare-panel'
							tabIndex={activeTab === 'compare' ? 0 : -1}
							onClick={() => setActiveTab('compare')}
							onKeyDown={handleTabKeyDown}
							className={`min-h-12 border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeTab === 'compare' ? 'border-primary text-text-primary' : 'border-transparent text-text-muted hover:text-text-primary'}`}
						>
							{t('compareTab')}
						</button>
						<button
							ref={ingredientsTabRef}
							id='ingredient-relationships-tab'
							role='tab'
							aria-selected={activeTab === 'ingredients'}
							aria-controls='ingredient-relationships-panel'
							tabIndex={activeTab === 'ingredients' ? 0 : -1}
							onClick={() => setActiveTab('ingredients')}
							onKeyDown={handleTabKeyDown}
							className={`min-h-12 border-b-2 px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeTab === 'ingredients' ? 'border-primary text-text-primary' : 'border-transparent text-text-muted hover:text-text-primary'}`}
						>
							{t('ingredientRelationships.tab')}
						</button>
					</div>
					<div
						id='ingredient-relationships-panel'
						role='tabpanel'
						aria-labelledby='ingredient-relationships-tab'
						hidden={activeTab !== 'ingredients'}
						tabIndex={0}
					>
						<IngredientRelationshipsTab
							key={`${authSessionRevision}:${userId ?? ''}`}
							isActive={activeTab === 'ingredients'}
							isAuthenticated={isAuthenticated}
							userId={userId}
							authSessionRevision={authSessionRevision}
						/>
					</div>
					<div
						id='food-presence-graph-panel'
						role='tabpanel'
						aria-labelledby='food-presence-graph-tab'
						hidden={activeTab !== 'graph'}
						tabIndex={0}
					>
						<SingleFoodGraphTab
							key={`${authSessionRevision}:${userId ?? ''}`}
							authSessionRevision={authSessionRevision}
							isAuthenticated={isAuthenticated}
							signInReturnTo={signInReturnTo}
							userId={userId}
							onProvenanceChange={setGraphProvenance}
						/>
					</div>
					<div
						id='food-presence-compare-panel'
						role='tabpanel'
						aria-labelledby='food-presence-compare-tab'
						hidden={activeTab !== 'compare'}
						tabIndex={0}
					>
						<section className='space-y-6' aria-label={t('comparePanelLabel')}>
							<div className='grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center'>
								<FoodPicker
									side='first'
									query={firstQuery}
									authSessionRevision={authSessionRevision}
									signInReturnTo={signInReturnTo}
									selectedFood={firstFood}
									otherFood={secondFood}
									isBusy={loading}
									onQueryChange={value => changeQuery('first', value)}
									onSelect={food => chooseFood('first', food)}
								/>
								<div
									aria-hidden='true'
									className='mx-auto grid size-11 place-items-center rounded-full border border-border-subtle bg-bg-elevated text-text-muted max-md:-my-1'
								>
									<ArrowRight className='hidden size-5 md:block' />
									<ArrowDown className='size-5 md:hidden' />
								</div>
								<FoodPicker
									side='second'
									query={secondQuery}
									authSessionRevision={authSessionRevision}
									signInReturnTo={signInReturnTo}
									selectedFood={secondFood}
									otherFood={firstFood}
									isBusy={loading}
									onQueryChange={value => changeQuery('second', value)}
									onSelect={food => chooseFood('second', food)}
								/>
							</div>

							<div className='flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-border-subtle bg-bg-elevated/60 p-4 sm:flex-row sm:items-center sm:px-5'>
								<p className='text-sm leading-5 text-text-secondary'>
									{t('comparison.matchBySourceId')}
								</p>
								<button
									type='button'
									disabled={!canCompare || loading}
									onClick={compareFoods}
									className='inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white shadow-sm transition hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-text-muted disabled:text-bg'
								>
									{loading
										? t('comparison.comparing')
										: t('comparison.showShared')}
									{!loading && (
										<ArrowRight aria-hidden='true' className='size-4' />
									)}
								</button>
							</div>

							{failure && (
								<AccessMessage
									failure={failure}
									signInReturnTo={signInReturnTo}
								/>
							)}

							{comparison && (
								<section
									className='overflow-hidden rounded-[1.75rem] border border-border-subtle bg-bg-card shadow-card'
									aria-label={t('comparison.resultsLabel')}
								>
									<div className='grid gap-4 bg-bg-elevated/70 p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:px-7 sm:py-6'>
										<div>
											<p className='text-xs font-semibold uppercase tracking-[0.15em] text-text-muted'>
												{t('comparison.firstFood')}
											</p>
											<h2 className='mt-1 text-xl font-bold text-text-primary'>
												{comparison.first.food?.name ?? firstFood?.name}
											</h2>
											<code className='mt-1 block break-all text-xs text-text-muted'>
												{comparison.first.food?.id ??
													`foodb:1.0:food-id:${firstFood?.foodId}`}
											</code>
										</div>
										<div className='mx-auto grid size-12 place-items-center rounded-full bg-bg-card text-primary shadow-sm'>
											<ArrowRight aria-hidden='true' className='size-5' />
										</div>
										<div className='sm:text-right'>
											<p className='text-xs font-semibold uppercase tracking-[0.15em] text-text-muted'>
												{t('comparison.secondFood')}
											</p>
											<h2 className='mt-1 text-xl font-bold text-text-primary'>
												{comparison.second.food?.name ?? secondFood?.name}
											</h2>
											<code className='mt-1 block break-all text-xs text-text-muted'>
												{comparison.second.food?.id ??
													`foodb:1.0:food-id:${secondFood?.foodId}`}
											</code>
										</div>
									</div>
									{firstProblem || secondProblem ? (
										<div className='p-5 sm:p-7' role='status'>
											<p className='font-semibold text-text-primary'>
												{t('comparison.unavailableTitle')}
											</p>
											<p className='mt-2 text-sm leading-6 text-text-secondary'>
												{firstProblem}
												{firstProblem && secondProblem ? ' ' : ''}
												{secondProblem}
											</p>
										</div>
									) : (
										<div className='p-5 sm:p-7'>
											<div className='mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-subtle pb-4'>
												<p className='text-sm font-semibold text-text-primary'>
													{t('comparison.recipeSearchTitle')}
												</p>
												<Link
													href={PATHS.EXPLORE_SEARCH(
														comparison.first.food?.name ??
															firstFood?.name ??
															'',
													)}
													className='inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
													onClick={preserveComparisonForReturn}
												>
													{t('comparison.searchRecipesFor', {
														food:
															comparison.first.food?.name ??
															firstFood?.name ??
															'',
													})}
													<ArrowRight aria-hidden='true' className='size-4' />
												</Link>
												<Link
													href={PATHS.EXPLORE_SEARCH(
														comparison.second.food?.name ??
															secondFood?.name ??
															'',
													)}
													className='inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
													onClick={preserveComparisonForReturn}
												>
													{t('comparison.searchRecipesFor', {
														food:
															comparison.second.food?.name ??
															secondFood?.name ??
															'',
													})}
													<ArrowRight aria-hidden='true' className='size-4' />
												</Link>
											</div>
											<div className='flex flex-wrap items-end justify-between gap-3'>
												<div>
													<p className='text-sm font-semibold text-text-secondary'>
														{t('comparison.listedInBoth')}
													</p>
													<p className='mt-1 text-4xl font-bold tabular-nums tracking-tight text-text-primary'>
														{sharedCompounds.length}
														<span className='ml-2 text-base font-medium tracking-normal text-text-muted'>
															{t('comparison.matchingCompounds', {
																count: sharedCompounds.length,
															})}
														</span>
													</p>
												</div>
												<p className='sr-only' role='status'>
													{t('comparison.sharedStatus', {
														count: sharedCompounds.length,
													})}
												</p>
											</div>
											{hasUnknownLinks && (
												<p className='mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm leading-5 text-text-secondary'>
													{t('comparison.withheldLinks')}
												</p>
											)}
											<div className='mt-5 grid gap-2 sm:grid-cols-2'>
												<ComparisonCount
													label={t('comparison.oneSidedCount', {
														food:
															comparison.first.food?.name ??
															firstFood?.name ??
															'',
														other:
															comparison.second.food?.name ??
															secondFood?.name ??
															'',
													})}
													count={oneSidedCompounds.first.length}
												/>
												<ComparisonCount
													label={t('comparison.oneSidedCount', {
														food:
															comparison.second.food?.name ??
															secondFood?.name ??
															'',
														other:
															comparison.first.food?.name ??
															firstFood?.name ??
															'',
													})}
													count={oneSidedCompounds.second.length}
												/>
											</div>
											{sharedCompounds.length +
												oneSidedCompounds.first.length +
												oneSidedCompounds.second.length >
												0 && (
												<div className='mt-5 space-y-3'>
													<label
														className='block text-sm font-semibold text-text-primary'
														htmlFor='compound-name-filter'
													>
														{t('comparison.findCompound')}
													</label>
													<input
														id='compound-name-filter'
														type='search'
														value={compoundQuery}
														onChange={event =>
															setCompoundQuery(event.target.value)
														}
														placeholder={t('comparison.compoundPlaceholder')}
														className='min-h-11 w-full rounded-xl border border-border-medium bg-bg-input px-3 text-sm text-text-primary outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20'
													/>
													<p className='text-xs leading-5 text-text-muted'>
														{t('comparison.filterNote')}
													</p>
												</div>
											)}
											{sharedCompounds.length ? (
												<CompoundListDisclosure
													summaryLabel={t('comparison.browseShared', {
														count: sharedCompounds.length,
													})}
													compounds={matchingNames(sharedCompounds)}
													total={sharedCompounds.length}
													query={normalizedCompoundQuery}
												/>
											) : (
												<p className='mt-5 rounded-xl border border-border-subtle bg-bg-elevated/70 p-4 text-sm leading-6 text-text-secondary'>
													{t('comparison.noSharedCompounds')}
												</p>
											)}
											{oneSidedCompounds.first.length > 0 && (
												<CompoundListDisclosure
													summaryLabel={t('comparison.browseOneSided', {
														count: oneSidedCompounds.first.length,
														food:
															comparison.first.food?.name ??
															firstFood?.name ??
															'',
														other:
															comparison.second.food?.name ??
															secondFood?.name ??
															'',
													})}
													compounds={matchingNames(oneSidedCompounds.first)}
													total={oneSidedCompounds.first.length}
													query={normalizedCompoundQuery}
												/>
											)}
											{oneSidedCompounds.second.length > 0 && (
												<CompoundListDisclosure
													summaryLabel={t('comparison.browseOneSided', {
														count: oneSidedCompounds.second.length,
														food:
															comparison.second.food?.name ??
															secondFood?.name ??
															'',
														other:
															comparison.first.food?.name ??
															firstFood?.name ??
															'',
													})}
													compounds={matchingNames(oneSidedCompounds.second)}
													total={oneSidedCompounds.second.length}
													query={normalizedCompoundQuery}
												/>
											)}
											<p className='mt-5 border-t border-border-subtle pt-4 text-xs leading-5 text-text-muted'>
												{t('comparison.disclaimer')}
											</p>
										</div>
									)}
								</section>
							)}
						</section>
					</div>
				</>
			)}

			{activeTab !== 'ingredients' && (
				<details className='group rounded-2xl border border-border-subtle bg-bg-card px-4 py-3 text-sm text-text-muted'>
					<summary className='cursor-pointer list-none font-semibold text-text-secondary marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden'>
						<span className='inline-flex items-center gap-2'>
							<span
								aria-hidden='true'
								className='text-primary transition-transform group-open:rotate-90'
							>
								›
							</span>
							{t('sourceDetails.title')}
						</span>
					</summary>
					<div className='mt-3 space-y-2 border-t border-border-subtle pt-3 text-xs leading-5'>
						<p>{t('sourceDetails.attribution')}</p>
						<p>{t('sourceDetails.scope')}</p>
						{visibleProvenance ? (
							<>
								<p>
									{t('sourceDetails.manifest')}{' '}
									<code className='break-all'>
										{visibleProvenance.manifestSha256}
									</code>
								</p>
								<p>
									{t('sourceDetails.nodes')}{' '}
									<code className='break-all'>
										{visibleProvenance.nodesSha256}
									</code>
								</p>
								<p>
									{t('sourceDetails.edges')}{' '}
									<code className='break-all'>
										{visibleProvenance.edgesSha256}
									</code>
								</p>
							</>
						) : (
							<p>{t('sourceDetails.noResponse')}</p>
						)}
					</div>
				</details>
			)}
		</section>
	)
}
