'use client'

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type PointerEvent as ReactPointerEvent,
} from 'react'
import { LocateFixed, RotateCcw, Scan, ZoomIn, ZoomOut } from 'lucide-react'
import { useForceLayout, type ForcePosition } from '../hooks/useForceLayout'
import { graphEdgeKey } from '../services/graphExplorerService'
import type {
	GraphData,
	GraphEdge,
	GraphEvidenceLoadState,
	GraphSignal,
} from '../types'
import {
	GraphEdgeDetailPanel,
	GraphEvidencePanel,
	GraphNodeDetailPanel,
} from './GraphDetailPanel'

const width = 760
const height = 600
const categoryColors: Record<string, string> = {
	food: '#60a5fa',
	compound: '#c084fc',
	baking: '#fbbf24',
	condiment: '#f97316',
	grain: '#a78bfa',
	oil: '#38bdf8',
	produce: '#4ade80',
	spice: '#fb7185',
	fat: '#f59e0b',
	dairy: '#60a5fa',
	protein: '#f87171',
	fruit: '#fb7185',
	vegetable: '#4ade80',
	flour: '#d6b27c',
	seasoning: '#c084fc',
	herb: '#84cc16',
	'plant-milk': '#22d3ee',
	'nut-butter': '#a78bfa',
	'seed-butter': '#818cf8',
}
const signalColors: Record<GraphSignal, string> = {
	substitution: '#38bdf8',
	chemical_similarity: '#c084fc',
	co_occurrence: '#f59e0b',
	compound_presence: '#34d399',
}
const signalLabels: Record<GraphSignal, string> = {
	substitution: 'Substitution',
	chemical_similarity: 'Chemical similarity',
	co_occurrence: 'Co-occurrence',
	compound_presence: 'Recorded compound presence',
}
const initialView = { x: 0, y: 0, scale: 1 }

export type GraphCanvasCopy = {
	mapLabel: string
	kicker: string
	title: string
	instructions: string
	visibleLinks: (count: number) => string
	controls: string
	fit: string
	zoomIn: string
	zoomOut: string
	reset: string
	svgLabel: string
	edgeAction: (source: string, target: string) => string
	nodeAction: (name: string) => string
	emptyTitle: string
	emptyDescription: string
	lineLegend: string
	presenceLegend: string
	nodeLegend: string
	categoryLabel: (category: string) => string
	detailsLabel: string
	detailKicker: string
	detailEdgeTitle: string
	detailNodeTitle: string
	detailEmptyTitle: string
	detailEmptyText: string
	indexKicker: string
	indexTitle: (count: number) => string
	indexDescription: string
	indexItemLabel: (name: string, category: string, nodeId: string) => string
	indexLinkCount: (count: number) => string
	indexNoLink: string
	indexNoMatches: string
	presenceNodeDescription: string
	presenceEdgeDescription: string
	presencePredicateLabel: string
	sourceNodeDescription?: string
	sourceEdgeDescription?: string
	sourceContextLabel?: string
	signalLabel?: (signal: GraphSignal) => string
}

export function GraphCanvas({
	data,
	query,
	signals,
	focusNodeId,
	searchTargetId,
	searchPosition,
	searchMatchCount,
	graphEvidence,
	onNodeSelect,
	onEdgeSelect,
	presenceOnly = false,
	sourceOnly = false,
	copy,
}: {
	data: GraphData
	query: string
	signals: GraphSignal[]
	focusNodeId?: string
	searchTargetId?: string
	searchPosition: number
	searchMatchCount: number
	graphEvidence?: GraphEvidenceLoadState
	onNodeSelect?: (nodeId: string) => void
	onEdgeSelect?: (edge: GraphEdge) => void
	presenceOnly?: boolean
	sourceOnly?: boolean
	copy?: GraphCanvasCopy
}) {
	const [selected, setSelected] = useState<string | null>(null)
	const [selectedEdgeKey, setSelectedEdgeKey] = useState<string | null>(null)
	const selectedEdge = data.edges.find(
		edge => graphEdgeKey(edge) === selectedEdgeKey,
	)
	const selectedEdgeEvidence =
		selectedEdgeKey && graphEvidence?.edgeKey === selectedEdgeKey
			? graphEvidence
			: undefined
	const [view, setView] = useState(initialView)
	const [canvasWidth, setCanvasWidth] = useState(width)
	const canvasRef = useRef<HTMLDivElement>(null)
	const dragRef = useRef<string | null>(null)
	const panRef = useRef<{
		startX: number
		startY: number
		view: typeof initialView
	} | null>(null)
	const focusedSearchRef = useRef<string | null>(null)
	const centeredSelectionRef = useRef<string | null>(null)
	const userMovedViewRef = useRef(false)
	const canvasHeight = Math.max(
		480,
		Math.min(height, Math.round((canvasWidth * height) / width)),
	)
	const defaultText: GraphCanvasCopy = {
		mapLabel: 'Relationship map',
		kicker: '01 / Discover connections',
		title: 'Relationship map',
		instructions:
			'Click a node to focus its direct links; click again to clear. Drag nodes to spread them out; drag empty space to pan and scroll to zoom.',
		visibleLinks: count => `${count} visible ${count === 1 ? 'link' : 'links'}`,
		controls: 'Relationship map controls',
		fit: 'Fit graph to view',
		zoomIn: 'Zoom in',
		zoomOut: 'Zoom out',
		reset: 'Reset graph view',
		svgLabel: 'Ingredient force-directed knowledge graph',
		edgeAction: (source, target) => `View ${source} to ${target} relationship`,
		nodeAction: name => `Explore ${name}`,
		emptyTitle: 'No links in this view',
		emptyDescription:
			'Try another relationship filter, or browse ingredients in the index.',
		lineLegend: 'Line colors',
		presenceLegend: 'Recorded presence',
		nodeLegend: 'Ingredient colors',
		categoryLabel: category => category.replace('-', ' '),
		detailsLabel: 'Ingredient explorer',
		detailKicker: '02 / Inspect the details',
		detailEdgeTitle: 'Relationship details',
		detailNodeTitle: 'Ingredient details',
		detailEmptyTitle: 'Choose a starting point',
		detailEmptyText:
			'Select a node or line on the map, or choose an ingredient from the index below. The recorded context will appear here.',
		indexKicker: '03 / Browse the index',
		indexTitle: count => `All ingredients (${count})`,
		indexDescription:
			'Ingredients without a documented link stay available here.',
		indexItemLabel: name => `Explore ${name}`,
		indexLinkCount: count => `${count} ${count === 1 ? 'link' : 'links'}`,
		indexNoLink: 'No link yet',
		indexNoMatches: 'No ingredients match this search.',
		presenceNodeDescription: 'This node is included in the source-record view.',
		presenceEdgeDescription:
			'The source records a compound-presence relation only; this does not indicate quantity, strength, similarity, safety, or substitution suitability.',
		presencePredicateLabel: 'Recorded source predicate:',
		sourceNodeDescription:
			'This is a legacy source ingredient record; no chemical-equivalence or safety claim is made.',
		sourceEdgeDescription:
			'This directed relation is recorded by the source only; it is not a recommendation, validation, or instruction to substitute.',
		sourceContextLabel: 'Recorded context:',
	}
	const text: GraphCanvasCopy = { ...defaultText, ...copy }

	useEffect(() => {
		if (focusNodeId && data.nodes.some(node => node.id === focusNodeId)) {
			setSelected(focusNodeId)
			setSelectedEdgeKey(null)
		}
	}, [data.nodes, focusNodeId])

	useEffect(() => {
		if (selected && !data.nodes.some(node => node.id === selected))
			setSelected(null)
		if (
			selectedEdgeKey &&
			!data.edges.some(edge => graphEdgeKey(edge) === selectedEdgeKey)
		)
			setSelectedEdgeKey(null)
	}, [data.edges, data.nodes, selected, selectedEdgeKey])

	useEffect(() => {
		const canvas = canvasRef.current
		if (!canvas) return

		const measure = () => {
			const nextWidth = Math.round(canvas.getBoundingClientRect().width)
			if (nextWidth > 0) setCanvasWidth(nextWidth)
		}
		measure()
		if (typeof ResizeObserver === 'undefined') return

		const observer = new ResizeObserver(measure)
		observer.observe(canvas)
		return () => observer.disconnect()
	}, [])

	const selectedSearchId = query.trim() ? selected : undefined
	const layoutData = useMemo(() => {
		const edges = data.edges.filter(
			edge =>
				signals.includes(edge.type) &&
				(!query.trim() ||
					edge.source === searchTargetId ||
					edge.target === searchTargetId ||
					edge.source === selectedSearchId ||
					edge.target === selectedSearchId),
		)
		const connected = new Set(edges.flatMap(edge => [edge.source, edge.target]))
		if (searchTargetId) connected.add(searchTargetId)
		if (selectedSearchId) connected.add(selectedSearchId)
		return { nodes: data.nodes.filter(node => connected.has(node.id)), edges }
	}, [data.edges, data.nodes, query, searchTargetId, selectedSearchId, signals])
	const { positions, dragNode, pinNode } = useForceLayout(
		layoutData,
		canvasWidth,
		canvasHeight,
	)
	const highlightedId = searchTargetId
	const focusedNodeId = selected ?? highlightedId
	const focusedNodeIds = useMemo(() => {
		if (!focusedNodeId) return null
		const related = new Set([focusedNodeId])
		for (const edge of layoutData.edges) {
			if (edge.source === focusedNodeId) related.add(edge.target)
			if (edge.target === focusedNodeId) related.add(edge.source)
		}
		return related
	}, [focusedNodeId, layoutData.edges])
	const degree = useMemo(
		() =>
			data.edges.reduce(
				(counts, edge) =>
					counts
						.set(edge.source, (counts.get(edge.source) ?? 0) + 1)
						.set(edge.target, (counts.get(edge.target) ?? 0) + 1),
				new Map<string, number>(),
			),
		[data.edges],
	)
	const nodeNames = useMemo(
		() => new Map(data.nodes.map(node => [node.id, node.name])),
		[data.nodes],
	)
	const indexedNodes = useMemo(
		() =>
			[...data.nodes]
				.filter(
					node =>
						!query ||
						node.name.toLowerCase().includes(query.toLowerCase()) ||
						node.id === searchTargetId,
				)
				.sort(
					(a, b) =>
						(degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
						a.name.localeCompare(b.name),
				),
		[data.nodes, degree, query, searchTargetId],
	)

	useEffect(() => {
		if (!query.trim() || !highlightedId) {
			focusedSearchRef.current = null
			userMovedViewRef.current = false
			if (!selected) setView(initialView)
		}
	}, [highlightedId, query, selected])

	useEffect(() => {
		if (!query.trim() || !highlightedId) return
		if (focusedSearchRef.current !== highlightedId) {
			focusedSearchRef.current = highlightedId
			userMovedViewRef.current = false
			setSelected(highlightedId)
		}
		if (userMovedViewRef.current) return
		const node = positions.get(highlightedId)
		if (!node) return
		const scale = 1.45
		const x = node.x - canvasWidth / scale / 2
		const y = node.y - canvasHeight / scale / 2
		setView(previous =>
			previous.x === x && previous.y === y && previous.scale === scale
				? previous
				: { x, y, scale },
		)
	}, [canvasHeight, canvasWidth, highlightedId, positions, query])
	useEffect(() => {
		if (!selected) {
			centeredSelectionRef.current = null
			return
		}
		const selectionKey = `${selected}:${layoutData.nodes.map(node => node.id).join('|')}`
		if (centeredSelectionRef.current === selectionKey) return
		const node = positions.get(selected)
		if (!node) return

		centeredSelectionRef.current = selectionKey
		userMovedViewRef.current = true
		const scale = 1.35
		setView({
			x: node.x - canvasWidth / scale / 2,
			y: node.y - canvasHeight / scale / 2,
			scale,
		})
	}, [canvasHeight, canvasWidth, layoutData.nodes, positions, selected])

	function getGraphPosition(
		event: ReactPointerEvent<SVGSVGElement>,
	): ForcePosition {
		const rect = event.currentTarget.getBoundingClientRect()
		return {
			x:
				view.x +
				((event.clientX - rect.left) / rect.width) * (canvasWidth / view.scale),
			y:
				view.y +
				((event.clientY - rect.top) / rect.height) *
					(canvasHeight / view.scale),
		}
	}

	function startPan(event: ReactPointerEvent<SVGRectElement>) {
		userMovedViewRef.current = true
		panRef.current = { startX: event.clientX, startY: event.clientY, view }
		event.currentTarget.setPointerCapture(event.pointerId)
	}

	function resetView() {
		userMovedViewRef.current = true
		setView(initialView)
		setSelected(null)
		setSelectedEdgeKey(null)
	}

	function fitGraph() {
		let minX = Infinity
		let minY = Infinity
		let maxX = -Infinity
		let maxY = -Infinity
		for (const node of layoutData.nodes) {
			const point = positions.get(node.id)
			if (!point) continue
			const labelHalfWidth = node.name.length * 3.5 + 12
			minX = Math.min(minX, point.x - labelHalfWidth)
			maxX = Math.max(maxX, point.x + labelHalfWidth)
			minY = Math.min(minY, point.y - 32)
			maxY = Math.max(maxY, point.y + 52)
		}
		if (!Number.isFinite(minX)) return

		const padding = 40
		const scale = Math.max(
			0.15,
			Math.min(
				2.2,
				canvasWidth / (maxX - minX + padding * 2),
				canvasHeight / (maxY - minY + padding * 2),
			),
		)
		userMovedViewRef.current = true
		setView({
			x: (minX + maxX) / 2 - canvasWidth / scale / 2,
			y: (minY + maxY) / 2 - canvasHeight / scale / 2,
			scale,
		})
	}

	function selectNode(nodeId: string) {
		setSelectedEdgeKey(null)
		setSelected(current => (current === nodeId ? null : nodeId))
		onNodeSelect?.(nodeId)
	}

	function selectEdge(edge: GraphEdge) {
		setSelected(null)
		setSelectedEdgeKey(graphEdgeKey(edge))
		onEdgeSelect?.(edge)
	}

	function changeZoom(delta: number) {
		userMovedViewRef.current = true
		setView(previous => {
			const scale = Math.max(0.15, Math.min(2.2, previous.scale + delta))
			const centerX = previous.x + canvasWidth / previous.scale / 2
			const centerY = previous.y + canvasHeight / previous.scale / 2
			return {
				x: centerX - canvasWidth / scale / 2,
				y: centerY - canvasHeight / scale / 2,
				scale,
			}
		})
	}

	return (
		<div className='grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]'>
			<section
				className='overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-sm'
				aria-label={text.mapLabel}
			>
				<div className='flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle px-5 py-4'>
					<div>
						<p className='text-[11px] font-bold uppercase tracking-[0.18em] text-primary'>
							{text.kicker}
						</p>
						<h2 className='mt-1 text-lg font-bold text-text-primary'>
							{text.title}
						</h2>
						<p className='mt-1 text-xs text-text-muted'>{text.instructions}</p>
					</div>
					<div className='flex flex-wrap items-center gap-2 self-start'>
						<span className='rounded-full border border-border-medium bg-bg-elevated px-3 py-1 text-xs font-medium text-text-muted'>
							{text.visibleLinks(layoutData.edges.length)}
						</span>
						<div
							role='group'
							aria-label={text.controls}
							className='flex shrink-0 gap-1 rounded-xl border border-border-subtle bg-bg-card/90 p-1 shadow-sm'
						>
							<button
								type='button'
								aria-label={text.fit}
								title={text.fit}
								onClick={fitGraph}
								className='rounded-lg p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary'
							>
								<Scan className='size-4' />
							</button>
							<button
								type='button'
								aria-label={text.zoomIn}
								onClick={() => changeZoom(0.15)}
								className='rounded-lg p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary'
							>
								<ZoomIn className='size-4' />
							</button>
							<button
								type='button'
								aria-label={text.zoomOut}
								onClick={() => changeZoom(-0.15)}
								className='rounded-lg p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary'
							>
								<ZoomOut className='size-4' />
							</button>
							<button
								type='button'
								aria-label={text.reset}
								onClick={resetView}
								className='rounded-lg p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary'
							>
								<RotateCcw className='size-4' />
							</button>
						</div>
					</div>
				</div>
				<div
					ref={canvasRef}
					className='relative overflow-hidden bg-bg-elevated/30'
					style={{
						backgroundImage:
							'radial-gradient(var(--border-medium) 0.8px, transparent 0.8px)',
						backgroundSize: '24px 24px',
					}}
				>
					<svg
						viewBox={`${view.x} ${view.y} ${canvasWidth / view.scale} ${canvasHeight / view.scale}`}
						className='block w-full touch-none cursor-grab'
						role='img'
						aria-label={text.svgLabel}
						onPointerMove={event => {
							if (dragRef.current)
								dragNode(dragRef.current, getGraphPosition(event))
							const pan = panRef.current
							if (pan) {
								const rect = event.currentTarget.getBoundingClientRect()
								const dx =
									((event.clientX - pan.startX) / rect.width) *
									(canvasWidth / pan.view.scale)
								const dy =
									((event.clientY - pan.startY) / rect.height) *
									(canvasHeight / pan.view.scale)
								setView({ ...pan.view, x: pan.view.x - dx, y: pan.view.y - dy })
							}
						}}
						onWheel={event => {
							event.preventDefault()
							userMovedViewRef.current = true
							const rect = event.currentTarget.getBoundingClientRect()
							const pointerX =
								((event.clientX - rect.left) / rect.width) * canvasWidth
							const pointerY =
								((event.clientY - rect.top) / rect.height) * canvasHeight
							const nextScale = Math.max(
								0.15,
								Math.min(2.2, view.scale * Math.exp(-event.deltaY * 0.0012)),
							)
							setView(previous => {
								const graphX = previous.x + pointerX / previous.scale
								const graphY = previous.y + pointerY / previous.scale
								return {
									x: graphX - pointerX / nextScale,
									y: graphY - pointerY / nextScale,
									scale: nextScale,
								}
							})
						}}
						onPointerUp={() => {
							if (dragRef.current) pinNode(dragRef.current)
							dragRef.current = null
							panRef.current = null
						}}
						onPointerCancel={() => {
							dragRef.current = null
							panRef.current = null
						}}
					>
						{sourceOnly && (
							<defs>
								<marker
									id='ingredient-edge-arrow'
									viewBox='0 0 10 10'
									refX='8'
									refY='5'
									markerWidth='5'
									markerHeight='5'
									orient='auto-start-reverse'
								>
									<path d='M 0 0 L 10 5 L 0 10 z' fill='#38bdf8' />
								</marker>
							</defs>
						)}
						<rect
							x='-10000'
							y='-10000'
							width='20000'
							height='20000'
							fill='transparent'
							onPointerDown={startPan}
						/>
						{layoutData.edges.map(edge => {
							const source = positions.get(edge.source)
							const target = positions.get(edge.target)
							if (!source || !target) return null
							const edgeKey = graphEdgeKey(edge)
							const isSelectedEdge = selectedEdgeKey === edgeKey
							const isRelatedToFocus =
								!focusedNodeId ||
								edge.source === focusedNodeId ||
								edge.target === focusedNodeId
							return (
								<g
									key={edgeKey}
									role='button'
									tabIndex={0}
									aria-label={text.edgeAction(
										nodeNames.get(edge.source) ?? edge.source,
										nodeNames.get(edge.target) ?? edge.target,
									)}
									onClick={() => selectEdge(edge)}
									onKeyDown={event => {
										if (event.key === 'Enter' || event.key === ' ') {
											event.preventDefault()
											selectEdge(edge)
										}
									}}
									className='cursor-pointer'
								>
									<line
										x1={source.x}
										y1={source.y}
										x2={target.x}
										y2={target.y}
										stroke='transparent'
										strokeWidth='16'
									/>
									<line
										x1={source.x}
										y1={source.y}
										x2={target.x}
										y2={target.y}
										stroke={
											isSelectedEdge
												? presenceOnly
													? 'var(--color-primary)'
													: '#fff'
												: signalColors[edge.type]
										}
										strokeOpacity={
											isSelectedEdge
												? 1
												: focusedNodeId
													? isRelatedToFocus
														? 0.95
														: 0.035
													: edge.type === 'compound_presence'
														? 0.78
														: edge.confidence === undefined
															? 0.22
															: 0.14 + edge.confidence * 0.34
										}
										strokeWidth={
											isSelectedEdge
												? presenceOnly
													? 4
													: 2.8
												: focusedNodeId
													? isRelatedToFocus
														? 2.2
														: 0.8
													: edge.type === 'compound_presence'
														? 1.7
														: edge.confidence === undefined
															? 1.2
															: 0.8 + edge.confidence * 1.4
										}
										markerEnd={
											sourceOnly ? 'url(#ingredient-edge-arrow)' : undefined
										}
									/>
								</g>
							)
						})}
						{layoutData.nodes.map(node => {
							const point = positions.get(node.id)
							if (!point) return null
							const radius = presenceOnly
								? 13
								: 11 + Math.min((degree.get(node.id) ?? 0) * 2, 6)
							const isFocusNode = node.id === focusedNodeId
							const focusOpacity =
								!focusedNodeIds || isFocusNode
									? 'opacity-100'
									: focusedNodeIds.has(node.id)
										? 'opacity-75'
										: 'opacity-20'
							return (
								<g
									key={node.id}
									role='button'
									tabIndex={0}
									aria-label={text.nodeAction(node.name)}
									aria-pressed={isFocusNode}
									onPointerDown={event => {
										userMovedViewRef.current = true
										dragRef.current = node.id
										event.currentTarget.setPointerCapture(event.pointerId)
										setSelectedEdgeKey(null)
									}}
									onClick={() => selectNode(node.id)}
									onKeyDown={event => {
										if (event.key === 'Enter' || event.key === ' ') {
											event.preventDefault()
											selectNode(node.id)
										}
									}}
									className={`${focusOpacity} cursor-grab active:cursor-grabbing transition-opacity duration-150`}
								>
									{isFocusNode && (
										<circle
											cx={point.x}
											cy={point.y}
											r={radius + 8}
											fill='none'
											stroke='#fff'
											strokeDasharray='3 3'
											strokeOpacity='0.8'
										/>
									)}
									<circle
										cx={point.x}
										cy={point.y}
										r={radius + 8}
										fill={categoryColors[node.category] ?? '#94a3b8'}
										fillOpacity='0.12'
									/>
									<circle
										cx={point.x}
										cy={point.y}
										r={selected === node.id ? radius + 4 : radius}
										fill={categoryColors[node.category] ?? '#94a3b8'}
										stroke={selected === node.id ? '#fff' : 'transparent'}
										strokeWidth='3'
									/>
									<rect
										x={point.x - node.name.length * 3.5 - 12}
										y={point.y + radius + 5}
										width={node.name.length * 7 + 24}
										height='24'
										rx='12'
										className='fill-bg-card stroke-border-medium'
									/>
									<text
										x={point.x}
										y={point.y + radius + 21}
										textAnchor='middle'
										className='fill-text-primary text-[11px] font-semibold'
									>
										{node.name}
									</text>
								</g>
							)
						})}
					</svg>
					{!layoutData.nodes.length && (
						<div className='pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center'>
							<div className='max-w-xs rounded-2xl border border-border-medium bg-bg-card/95 p-5 shadow-sm'>
								<div className='text-base font-semibold text-text-primary'>
									{text.emptyTitle}
								</div>
								<p className='mt-2 text-sm text-text-muted'>
									{text.emptyDescription}
								</p>
							</div>
						</div>
					)}
					{query && (
						<div className='absolute bottom-3 left-3 flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-card/90 px-3 py-2 text-xs text-text-muted'>
							<LocateFixed className='size-3.5' />
							{searchMatchCount
								? `${searchPosition}/${searchMatchCount} matching ingredient${searchMatchCount === 1 ? '' : 's'}`
								: 'No matching ingredient'}
						</div>
					)}
				</div>
				<div className='flex flex-wrap gap-x-5 gap-y-2 border-t border-border-subtle px-5 py-3 text-xs text-text-muted'>
					<span className='font-semibold text-text-primary'>
						{text.lineLegend}
					</span>
					{Object.entries(signalColors)
						.filter(([key]) => signals.includes(key as GraphSignal))
						.map(([key, color]) => (
							<span key={key} className='inline-flex items-center gap-1.5'>
								<i
									className='h-2.5 w-2.5 rounded-full'
									style={{ backgroundColor: color }}
								/>
								{key === 'compound_presence'
									? text.presenceLegend
									: (text.signalLabel?.(key as GraphSignal) ??
										signalLabels[key as GraphSignal])}
							</span>
						))}
				</div>
				<div className='flex flex-wrap gap-x-4 gap-y-2 border-t border-border-subtle px-5 py-3 text-xs text-text-muted'>
					<span className='font-semibold text-text-primary'>
						{text.nodeLegend}
					</span>
					{[...new Set(data.nodes.map(node => node.category))]
						.sort()
						.map(key => (
							<span key={key} className='inline-flex items-center gap-1.5'>
								<i
									className='h-2.5 w-2.5 rounded-full'
									style={{ backgroundColor: categoryColors[key] ?? '#94a3b8' }}
								/>
								{text.categoryLabel(key)}
							</span>
						))}
				</div>
			</section>
			<aside className='space-y-4' aria-label={text.detailsLabel}>
				<div className='rounded-2xl border border-border-subtle bg-bg-card shadow-sm'>
					<div className='border-b border-border-subtle px-5 py-4'>
						<p className='text-[11px] font-bold uppercase tracking-[0.18em] text-primary'>
							{text.detailKicker}
						</p>
						<h2 className='mt-1 text-lg font-bold text-text-primary'>
							{selectedEdge
								? text.detailEdgeTitle
								: selected
									? text.detailNodeTitle
									: text.detailEmptyTitle}
						</h2>
					</div>
					{!selected && !selectedEdge && (
						<div className='p-5 text-sm leading-6 text-text-muted'>
							{text.detailEmptyText}
						</div>
					)}
					{selected &&
						(() => {
							const node = data.nodes.find(item => item.id === selected)
							return node ? (
								presenceOnly || sourceOnly ? (
									<section
										className='border-t border-border-subtle p-4 text-sm'
										aria-label={text.detailNodeTitle}
									>
										<p className='font-semibold text-text-primary'>
											{node.name}
										</p>
										<p className='mt-2 text-text-secondary'>
											{sourceOnly
												? text.sourceNodeDescription
												: text.presenceNodeDescription}
										</p>
										<code className='mt-2 block break-all text-xs text-text-muted'>
											{node.id}
										</code>
									</section>
								) : (
									<GraphNodeDetailPanel
										node={node}
										connectionCount={degree.get(node.id) ?? 0}
									/>
								)
							) : null
						})()}
					{selectedEdge && (
						<>
							{presenceOnly || sourceOnly ? (
								<section className='border-t border-border-subtle p-4 text-sm'>
									<p className='font-semibold text-text-primary'>
										{nodeNames.get(selectedEdge.source)} →{' '}
										{nodeNames.get(selectedEdge.target)}
									</p>
									<p className='mt-2 text-text-secondary'>
										{sourceOnly
											? text.sourceEdgeDescription
											: text.presenceEdgeDescription}
									</p>
									{sourceOnly && selectedEdge.context && (
										<p className='mt-2 text-text-secondary'>
											{text.sourceContextLabel} {selectedEdge.context}
										</p>
									)}
									{presenceOnly && (
										<code className='mt-2 block text-xs text-text-muted'>
											{text.presencePredicateLabel} has_compound · PRESENT
										</code>
									)}
								</section>
							) : (
								<GraphEdgeDetailPanel
									edge={selectedEdge}
									sourceName={nodeNames.get(selectedEdge.source)}
									targetName={nodeNames.get(selectedEdge.target)}
								/>
							)}
							{selectedEdgeEvidence && (
								<GraphEvidencePanel state={selectedEdgeEvidence} />
							)}
						</>
					)}
				</div>
				<div className='overflow-hidden rounded-2xl border border-border-subtle bg-bg-card shadow-sm'>
					<div className='border-b border-border-subtle px-5 py-4'>
						<p className='text-[11px] font-bold uppercase tracking-[0.18em] text-primary'>
							{text.indexKicker}
						</p>
						<h2 className='mt-1 text-base font-bold text-text-primary'>
							{text.indexTitle(indexedNodes.length)}
						</h2>
						<p className='mt-1 text-xs text-text-muted'>
							{text.indexDescription}
						</p>
					</div>
					<div className='max-h-[370px] space-y-1 overflow-y-auto p-2'>
						{indexedNodes.map(node => (
							<button
								key={node.id}
								type='button'
								onClick={() => selectNode(node.id)}
								aria-label={text.indexItemLabel(
									node.name,
									node.category,
									node.id,
								)}
								aria-pressed={selected === node.id}
								className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${selected === node.id ? 'bg-primary/10 text-text-primary' : 'text-text-primary hover:bg-bg-elevated'}`}
							>
								<span
									className='size-2.5 shrink-0 rounded-full'
									style={{
										backgroundColor: categoryColors[node.category] ?? '#94a3b8',
									}}
								/>
								<span className='min-w-0 flex-1 truncate text-sm font-medium'>
									{node.name}
								</span>
								<span className='text-[11px] text-text-muted'>
									{degree.get(node.id)
										? text.indexLinkCount(degree.get(node.id) ?? 0)
										: text.indexNoLink}
								</span>
							</button>
						))}
						{!indexedNodes.length && (
							<p className='p-3 text-sm text-text-muted'>
								{text.indexNoMatches}
							</p>
						)}
					</div>
				</div>
			</aside>
		</div>
	)
}
