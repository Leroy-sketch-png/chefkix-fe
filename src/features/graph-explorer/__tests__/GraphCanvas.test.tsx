import { fireEvent, render, screen } from '@testing-library/react'
import { GraphCanvas } from '../components/GraphCanvas'
import type { GraphCanvasCopy } from '../components/GraphCanvas'
import type { GraphData } from '../types'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('../hooks/useForceLayout', () => ({
	useForceLayout: () => ({
		positions: new Map([
			['butter', { x: 100, y: 100 }],
			['coconut oil', { x: 200, y: 200 }],
			['ginger', { x: 300, y: 300 }],
			['a:b', { x: 400, y: 400 }],
			['c', { x: 500, y: 500 }],
			['a', { x: 600, y: 600 }],
			['b:c', { x: 700, y: 700 }],
		]),
		dragNode: jest.fn(),
		pinNode: jest.fn(),
	}),
}))

it('opens graph nodes and edges from the keyboard', () => {
	const data: GraphData = {
		nodes: [
			{
				id: 'butter',
				name: 'Butter',
				category: 'fat',
				allergenFlags: ['milk'],
			},
			{
				id: 'coconut oil',
				name: 'Coconut Oil',
				category: 'fat',
				allergenFlags: [],
			},
			{
				id: 'ginger',
				name: 'Ginger',
				category: 'produce',
				allergenFlags: [],
			},
		],
		edges: [
			{
				source: 'butter',
				target: 'coconut oil',
				type: 'substitution',
				substitutionRatio: 0.75,
			},
		],
	}
	const onNodeSelect = jest.fn()
	const onEdgeSelect = jest.fn()
	render(
		<GraphCanvas
			data={data}
			query=''
			signals={['substitution']}
			searchPosition={0}
			searchMatchCount={0}
			onNodeSelect={onNodeSelect}
			onEdgeSelect={onEdgeSelect}
		/>,
	)

	fireEvent.keyDown(
		screen.getAllByRole('button', { name: 'Explore Butter' })[0],
		{ key: 'Enter' },
	)
	expect(onNodeSelect).toHaveBeenCalledWith('butter')
	expect(screen.getByLabelText('Ingredient details')).toBeTruthy()
	const accessibleGinger = screen.getAllByRole('button', {
		name: 'Explore Ginger',
	})
	expect(accessibleGinger).toHaveLength(1)
	expect(accessibleGinger[0].tagName).toBe('BUTTON')

	fireEvent.keyDown(
		screen.getByRole('button', {
			name: 'View Butter to Coconut Oil relationship',
		}),
		{ key: ' ' },
	)
	expect(
		screen
			.getByRole('button', { name: 'View Butter to Coconut Oil relationship' })
			.querySelectorAll('line')[1],
	).toHaveAttribute('stroke', '#fff')
	expect(onEdgeSelect).toHaveBeenCalledWith(data.edges[0])
	expect(screen.getByLabelText('Relationship details')).toBeTruthy()
})

it('re-centers on an accessible node-list selection and reports it to the parent', () => {
	const data: GraphData = {
		nodes: [
			{ id: 'rice', name: 'Rice', category: 'food', allergenFlags: [] },
			{
				id: 'amylose',
				name: 'Amylose',
				category: 'compound',
				allergenFlags: [],
			},
			{ id: 'a', name: 'Apple', category: 'food', allergenFlags: [] },
		],
		edges: [
			{ source: 'rice', target: 'amylose', type: 'compound_presence' },
			{ source: 'a', target: 'amylose', type: 'compound_presence' },
		],
	}
	const onNodeSelect = jest.fn()
	render(
		<GraphCanvas
			data={data}
			query=''
			signals={['compound_presence']}
			searchPosition={0}
			searchMatchCount={0}
			onNodeSelect={onNodeSelect}
		/>,
	)
	const graph = screen.getByRole('img', {
		name: 'Ingredient force-directed knowledge graph',
	})
	const initialView = graph.getAttribute('viewBox')
	fireEvent.click(screen.getAllByRole('button', { name: 'Explore Apple' })[1])
	expect(onNodeSelect).toHaveBeenCalledWith('a')
	expect(graph.getAttribute('viewBox')).not.toBe(initialView)
})

it('keeps a selected source-presence edge visible against the light canvas', () => {
	const data: GraphData = {
		nodes: [
			{ id: 'butter', name: 'Rice', category: 'food', allergenFlags: [] },
			{
				id: 'coconut oil',
				name: 'Amylose',
				category: 'compound',
				allergenFlags: [],
			},
		],
		edges: [
			{
				source: 'butter',
				target: 'coconut oil',
				type: 'compound_presence',
			},
		],
	}
	const { container } = render(
		<GraphCanvas
			data={data}
			query=''
			signals={['compound_presence']}
			searchPosition={0}
			searchMatchCount={0}
			presenceOnly
		/>,
	)
	const edge = screen.getByRole('button', {
		name: 'View Rice to Amylose relationship',
	})
	const visibleStroke = edge.querySelectorAll('line')[1]
	expect(visibleStroke).toHaveAttribute('stroke', '#34d399')
	expect(visibleStroke).toHaveAttribute('stroke-width', '1.7')

	fireEvent.click(edge)
	expect(visibleStroke).toHaveAttribute('stroke', 'var(--color-primary)')
	expect(visibleStroke).toHaveAttribute('stroke-width', '4')
	expect(
		container.querySelector('[aria-label="Relationship details"]'),
	).toBeNull()
})

it('renders legacy substitutions as directed source records without chemistry details', () => {
	const data: GraphData = {
			nodes: [
				{ id: 'butter', name: 'Onion', category: 'ingredient', allergenFlags: [] },
			{
					id: 'ginger',
				name: 'Shallot',
				category: 'ingredient',
				allergenFlags: [],
			},
		],
		edges: [
			{
				source: 'butter',
				target: 'ginger',
				type: 'substitution',
				context: 'in cooked dishes',
			},
		],
	}
	const copy = {
		sourceNodeDescription: 'Legacy ingredient record.',
		sourceEdgeDescription: 'Recorded only; not a recommendation.',
		sourceContextLabel: 'Source context:',
	} as GraphCanvasCopy
	const { container } = render(
		<GraphCanvas
			data={data}
			query=''
			signals={['substitution']}
			searchPosition={0}
			searchMatchCount={0}
			sourceOnly
			copy={copy}
		/>,
	)
	const edge = screen.getByRole('button', {
		name: 'View Onion to Shallot relationship',
	})
	expect(edge.querySelectorAll('line')[1]).toHaveAttribute(
		'marker-end',
		'url(#ingredient-edge-arrow)',
	)
	fireEvent.click(edge)
	expect(screen.getByText('Onion → Shallot')).toBeInTheDocument()
	expect(
		screen.getByText('Recorded only; not a recommendation.'),
	).toBeInTheDocument()
	expect(
		screen.getByText('Source context: in cooked dishes'),
	).toBeInTheDocument()
	expect(container.textContent).not.toContain('compound overlap')
})

it('keeps selected edge details distinct when ingredient IDs contain colons', () => {
	const data: GraphData = {
		nodes: [
			{ id: 'a:b', name: 'A:B', category: 'ingredient', allergenFlags: [] },
			{ id: 'c', name: 'C', category: 'ingredient', allergenFlags: [] },
			{ id: 'a', name: 'A', category: 'ingredient', allergenFlags: [] },
			{ id: 'b:c', name: 'B:C', category: 'ingredient', allergenFlags: [] },
		],
		edges: [
			{ source: 'a:b', target: 'c', type: 'substitution' },
			{ source: 'a', target: 'b:c', type: 'substitution' },
		],
	}
	render(
		<GraphCanvas
			data={data}
			query=''
			signals={['substitution']}
			searchPosition={0}
			searchMatchCount={0}
		/>,
	)

	fireEvent.click(
		screen.getByRole('button', { name: 'View A to B:C relationship' }),
	)
	expect(screen.getByLabelText('Relationship details')).toHaveTextContent(
		'A → B:C',
	)
})

it('centers a searched ingredient even when it has no documented link', () => {
	const data: GraphData = {
		nodes: [
			{ id: 'ginger', name: 'Ginger', category: 'produce', allergenFlags: [] },
			{ id: 'butter', name: 'Butter', category: 'dairy', allergenFlags: [] },
			{
				id: 'coconut oil',
				name: 'Coconut Oil',
				category: 'oil',
				allergenFlags: [],
			},
		],
		edges: [{ source: 'butter', target: 'coconut oil', type: 'substitution' }],
	}
	render(
		<GraphCanvas
			data={data}
			query='ginger'
			signals={['substitution']}
			searchTargetId='ginger'
			searchPosition={1}
			searchMatchCount={1}
		/>,
	)
	expect(
		screen.getAllByRole('button', { name: 'Explore Ginger' }),
	).toHaveLength(2)
	expect(screen.queryByRole('button', { name: 'Explore Butter' })).toBeNull()
	const graph = screen.getByRole('img', {
		name: 'Ingredient force-directed knowledge graph',
	})
	const [x, y, width, height] = graph
		.getAttribute('viewBox')!
		.split(' ')
		.map(Number)
	expect(x + width / 2).toBeCloseTo(300)
	expect(y + height / 2).toBeCloseTo(300)
	fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
	expect(Number(graph.getAttribute('viewBox')!.split(' ')[2])).toBeLessThan(
		width,
	)
	expect(screen.getByLabelText('Ingredient details')).toHaveTextContent(
		'Ginger',
	)
})
