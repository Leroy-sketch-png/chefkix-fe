'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { PATHS } from '@/constants'
import { GraphCanvas, type GraphCanvasCopy } from './GraphCanvas'
import { getLegacyIngredientGraphData } from '../services/graphExplorerService'
import type { GraphData, GraphNode, GraphSignal } from '../types'
import { useAuthStore } from '@/store/authStore'

type RequestFailure = 'unauthenticated' | 'forbidden' | 'unavailable'

function classifyFailure(error: unknown): RequestFailure {
	const status =
		typeof error === 'object' && error !== null && 'response' in error
			? (error as { response?: { status?: unknown } }).response?.status
			: undefined
	if (status === 401) return 'unauthenticated'
	if (status === 403) return 'forbidden'
	return 'unavailable'
}

export function IngredientRelationshipsTab({
	isActive,
	isAuthenticated,
	userId,
	authSessionRevision,
}: {
	isActive: boolean
	isAuthenticated: boolean
	userId: string | null
	authSessionRevision: number
}) {
	const t = useTranslations('graphPresence.ingredientRelationships')
	const [query, setQuery] = useState('')
	const [submittedQuery, setSubmittedQuery] = useState('')
	const [searchRevision, setSearchRevision] = useState(0)
	const [selectedRootId, setSelectedRootId] = useState<string | undefined>()
	const [lookupMatches, setLookupMatches] = useState<GraphNode[] | null>(null)
	const [data, setData] = useState<GraphData | null>(null)
	const [focusedNodeId, setFocusedNodeId] = useState<string | undefined>()
	const [loading, setLoading] = useState(false)
	const [failure, setFailure] = useState<RequestFailure | null>(null)

	useEffect(() => {
		if (!isActive || !isAuthenticated) return
		let current = true
		const authMatches = () => {
			const auth = useAuthStore.getState()
			return auth.isAuthenticated && (auth.user?.userId ?? null) === userId
		}
		setLoading(true)
		setFailure(null)
		setData(null)
		setFocusedNodeId(undefined)
		setLookupMatches(null)
		const canCommit = () => current && authMatches()
		const loadRoot = async (rootId: string) => {
			const result = await getLegacyIngredientGraphData({
				rootId,
				depth: 1,
				limit: 80,
			})
			if (canCommit()) {
				setData(result)
				setFocusedNodeId(rootId)
			}
		}
		void (async () => {
			try {
				if (selectedRootId) {
					await loadRoot(selectedRootId)
					return
				}
				if (!submittedQuery) {
					const overview = await getLegacyIngredientGraphData({
						depth: 1,
						limit: 80,
					})
					if (canCommit()) setData(overview)
					return
				}

				const lookup = await getLegacyIngredientGraphData({
					query: submittedQuery,
					depth: 1,
					limit: 80,
				})
				if (!canCommit()) return

				const matches = Array.from(
					new Map(lookup.nodes.map(node => [node.id, node])).values(),
				)
				setLookupMatches(matches)
				const normalize = (value: string) =>
					value.normalize('NFC').trim().toLowerCase()
				const exactMatches = matches.filter(
					node =>
						normalize(node.id) === normalize(submittedQuery) ||
						normalize(node.name) === normalize(submittedQuery),
				)
				if (exactMatches.length === 1 && !lookup.hasMore) {
					await loadRoot(exactMatches[0].id)
				}
			} catch (error) {
				if (canCommit()) setFailure(classifyFailure(error))
			} finally {
				if (current) setLoading(false)
			}
		})()
		return () => {
			current = false
		}
	}, [
		authSessionRevision,
		isActive,
		isAuthenticated,
		selectedRootId,
		searchRevision,
		submittedQuery,
		userId,
	])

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
		presenceLegend: t('canvas.edgeLabel'),
		nodeLegend: t('canvas.nodeLegend'),
		categoryLabel: () => t('canvas.nodeLabel'),
		detailsLabel: t('canvas.detailsLabel'),
		detailKicker: t('canvas.detailKicker'),
		detailEdgeTitle: t('canvas.detailEdgeTitle'),
		detailNodeTitle: t('canvas.detailNodeTitle'),
		detailEmptyTitle: t('canvas.detailEmptyTitle'),
		detailEmptyText: t('canvas.detailEmptyText'),
		indexKicker: t('canvas.indexKicker'),
		indexTitle: count => t('canvas.indexTitle', { count }),
		indexDescription: t('canvas.indexDescription'),
		indexItemLabel: name => t('canvas.indexItemLabel', { name }),
		indexLinkCount: count => t('canvas.indexLinkCount', { count }),
		indexNoLink: t('canvas.indexNoLink'),
		indexNoMatches: t('canvas.indexNoMatches'),
		presenceNodeDescription: '',
		presenceEdgeDescription: '',
		presencePredicateLabel: '',
		sourceNodeDescription: t('canvas.nodeDescription'),
		sourceEdgeDescription: t('canvas.edgeDescription'),
		sourceContextLabel: t('canvas.contextLabel'),
		signalLabel: (signal: GraphSignal) =>
			signal === 'substitution' ? t('canvas.edgeLabel') : signal,
	}
	const hasSubstitutionLinks = Boolean(data?.edges.length)

	return (
		<section className='space-y-4' aria-label={t('panelLabel')}>
			<div className='rounded-xl border border-border-subtle bg-bg-card p-4 sm:p-5'>
				<h2 className='text-lg font-bold text-text-primary'>{t('title')}</h2>
				<p className='mt-2 text-sm leading-6 text-text-secondary'>
					{t('description')}
				</p>
				<form
					className='mt-4 flex flex-col gap-2 sm:flex-row'
					onSubmit={event => {
						event.preventDefault()
						setSubmittedQuery(query.trim().slice(0, 120))
						setSelectedRootId(undefined)
						setSearchRevision(value => value + 1)
					}}
				>
					<label className='sr-only' htmlFor='ingredient-relationship-search'>
						{t('searchLabel')}
					</label>
					<input
						id='ingredient-relationship-search'
						value={query}
						onChange={event => setQuery(event.target.value)}
						maxLength={120}
						placeholder={t('searchPlaceholder')}
						className='min-h-11 min-w-0 flex-1 rounded-lg border border-border-medium bg-bg-input px-3 text-sm text-text-primary outline-none focus:border-primary focus:ring-2 focus:ring-primary/20'
					/>
					<button
						type='submit'
						disabled={loading}
						className='min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-60'
					>
						{t('searchAction')}
					</button>
				</form>
				<p className='mt-3 break-words text-xs text-text-muted'>
					{t('sourceLimit')}
				</p>
				{loading && (
					<p role='status' className='mt-3 text-sm text-text-secondary'>
						{t('loading')}
					</p>
				)}
				{failure && (
					<p role='alert' className='mt-3 text-sm text-text-secondary'>
						{failure === 'unauthenticated' ? (
							<>
								{t('unauthenticated')}{' '}
								<Link
									href={
										PATHS.AUTH.SIGN_IN +
										'?returnTo=' +
										encodeURIComponent(PATHS.EXPLORE_GRAPH)
									}
									className='font-semibold text-primary underline underline-offset-2'
								>
									{t('signInAction')}
								</Link>
							</>
						) : failure === 'forbidden' ? (
							t('forbidden')
						) : (
							t('unavailable')
						)}
					</p>
				)}
				{lookupMatches !== null && !loading && !failure && !data && (
					<div
						className='mt-3 space-y-2'
						role='group'
						aria-label={t('lookupResults')}
						aria-live='polite'
					>
						{lookupMatches.length === 0 ? (
							<p role='status' className='text-sm text-text-secondary'>
								{t('lookupNoMatches')}
							</p>
						) : (
							<>
								<p className='text-sm text-text-secondary'>
									{t('chooseMatch')}
								</p>
								<ul className='flex flex-wrap gap-2'>
									{lookupMatches.map(node => (
										<li key={node.id}>
											<button
												type='button'
												className='min-h-10 rounded-lg border border-border-subtle px-3 py-2 text-sm text-text-primary hover:bg-bg-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary'
												aria-label={t('lookupCandidate', { name: node.name })}
												onClick={() => setSelectedRootId(node.id)}
											>
												{node.name}
											</button>
										</li>
									))}
								</ul>
							</>
						)}
					</div>
				)}
				{data && !loading && !failure && !hasSubstitutionLinks && (
					<p role='status' className='mt-3 text-sm text-text-secondary'>
						{data.nodes.length ? t('noRecordedLinks') : t('unknownOrEmpty')}
					</p>
				)}
				{data?.hasMore && (
					<p role='status' className='mt-3 text-xs text-text-muted'>
						{t('boundedResults', { limit: 80 })}
					</p>
				)}
			</div>
			{data && hasSubstitutionLinks && (
				<GraphCanvas
					data={data}
					query=''
					signals={['substitution']}
					focusNodeId={focusedNodeId}
					searchPosition={0}
					searchMatchCount={data.nodes.length}
					sourceOnly
					copy={canvasCopy}
					onNodeSelect={setFocusedNodeId}
				/>
			)}
		</section>
	)
}
