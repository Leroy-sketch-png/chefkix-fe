import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import { GraphExplorer } from '../components/GraphExplorer'
import { useAuthStore } from '@/store/authStore'
import {
	getProductCompoundFoods,
	getProductFoodComposition,
	searchProductFoods,
	PRODUCT_GRAPH_EDGES_SHA256,
	PRODUCT_GRAPH_MANIFEST_SHA256,
	PRODUCT_GRAPH_NODES_SHA256,
} from '../services/productGraphService'
import { getLegacyIngredientGraphData } from '../services/graphExplorerService'

jest.mock('../services/productGraphService', () => ({
	...jest.requireActual('../services/productGraphService'),
	getProductCompoundFoods: jest.fn(),
	searchProductFoods: jest.fn(),
	getProductFoodComposition: jest.fn(),
}))
jest.mock('../services/graphExplorerService', () => ({
	...jest.requireActual('../services/graphExplorerService'),
	getLegacyIngredientGraphData: jest.fn(),
}))
jest.mock('../components/GraphCanvas', () => ({
	GraphCanvas: ({
		data,
		presenceOnly,
		sourceOnly,
		focusNodeId,
		signals,
		onNodeSelect,
		copy,
	}: {
		data: {
			nodes: { id: string; name: string; category: string }[]
			edges: { type: string; source: string; target: string }[]
		}
		presenceOnly: boolean
		sourceOnly?: boolean
		focusNodeId?: string
		signals: string[]
		onNodeSelect?: (nodeId: string) => void
		copy: {
			indexTitle: (count: number) => string
			indexItemLabel: (name: string, category: string, nodeId: string) => string
		}
	}) => (
		<>
			<div
				data-testid='presence-graph-canvas'
				data-node-count={data.nodes.length}
				data-edge-count={data.edges.length}
				data-edge-types={data.edges.map(edge => edge.type).join(',')}
				data-edge-pairs={data.edges
					.map(edge => `${edge.source}>${edge.target}`)
					.join('|')}
				data-presence-only={String(presenceOnly)}
				data-source-only={String(sourceOnly)}
				data-focus-node={focusNodeId ?? ''}
				data-signals={signals.join(',')}
			>
				{data.nodes.map(node => node.id).join('|')}
			</div>
			<section aria-label={copy.indexTitle(data.nodes.length)}>
				{data.nodes.map(node => (
					<button
						key={node.id}
						type='button'
						aria-label={copy.indexItemLabel(node.name, node.category, node.id)}
						onClick={() => onNodeSelect?.(node.id)}
					>
						{node.name}
					</button>
				))}
			</section>
		</>
	),
}))

jest.mock('next-intl', () => {
	const messages = require('../../../../messages/en.json')
	return {
		useTranslations:
			(namespace: string) =>
			(key: string, values?: Record<string, unknown>) => {
				const scopedMessages = namespace
					.split('.')
					.reduce((value: unknown, part: string) => {
						if (typeof value !== 'object' || value === null) return undefined
						return (value as Record<string, unknown>)[part]
					}, messages)
				const message = key
					.split('.')
					.reduce((value: unknown, part: string) => {
						if (typeof value !== 'object' || value === null) return undefined
						return (value as Record<string, unknown>)[part]
					}, scopedMessages)
				if (typeof message !== 'string') return key
				return message
					.replace(
						/\{(\w+), plural, one \{([^{}]*)\} other \{([^{}]*)\}\}/g,
						(
							_match: string,
							name: string,
							singular: string,
							plural: string,
						) => {
							const count = Number(values?.[name] ?? 0)
							const selected = count === 1 ? singular : plural
							return selected.replace(/#/g, String(count))
						},
					)
					.replace(/\{(\w+)\}/g, (_match: string, name: string) =>
						String(values?.[name] ?? `{${name}}`),
					)
			},
	}
})

const provenance = {
	manifestSha256: PRODUCT_GRAPH_MANIFEST_SHA256,
	nodesSha256: PRODUCT_GRAPH_NODES_SHA256,
	edgesSha256: PRODUCT_GRAPH_EDGES_SHA256,
	source: 'FooDB 1.0' as const,
	releaseDate: '2020-04-07' as const,
	license: 'CC BY-NC 4.0' as const,
	scope: 'Top-255 profile scope; export-eligible edges only',
	interpretation:
		'Missing relations are unknown; presence is not quantity or substitution evidence.',
}

function food(name: string, foodId: string) {
	return { name, foodId }
}

function relation(name: string, id: string) {
	return {
		id: `foodb:1.0:compound-id:${id}`,
		name,
		predicate: 'has_compound' as const,
		presence: 'PRESENT' as const,
		contentRowSupport: 8,
		exportEligibleSupport: 8,
	}
}

function composition(
	name: string,
	id: string,
	compounds: ReturnType<typeof relation>[],
	filteredKnownRelationCount = 0,
) {
	return {
		status: compounds.length
			? ('AVAILABLE' as const)
			: ('NO_ELIGIBLE_RELATION_UNKNOWN' as const),
		provenance,
		food: { id: `foodb:1.0:food-id:${id}`, name, type: 'Food' as const },
		compounds,
		filteredKnownRelationCount,
	}
}

function compoundFoods(
	foods: { foodId: string; name: string }[],
	compoundId = 'foodb:1.0:compound-id:42',
) {
	return {
		status: 'AVAILABLE' as const,
		provenance,
		compoundId,
		foods,
	}
}

beforeEach(() => {
	jest.clearAllMocks()
	jest.mocked(getLegacyIngredientGraphData).mockReset()
	jest.mocked(getLegacyIngredientGraphData).mockResolvedValue({
		nodes: [],
		edges: [],
		source: 'leader-api',
	})
	window.history.replaceState({}, '', '/explore/graph')
	window.sessionStorage.removeItem('chefkix:product-comparison-return:v1')
	useAuthStore.setState({
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		accessToken: 'fixture-token',
		user: null,
	})
})

async function chooseFood(side: 'first' | 'second', name: string) {
	fireEvent.change(
		screen.getByRole('textbox', { name: `Search ${side} food` }),
		{
			target: { value: name },
		},
	)
	fireEvent.click(
		await screen.findByRole('button', { name: new RegExp(`${name}.*Choose`) }),
	)
}

function openCompareTab() {
	fireEvent.click(screen.getByRole('tab', { name: 'Compare' }))
}

it('explains the sign-in requirement before showing unusable search fields', () => {
	useAuthStore.setState({ isAuthenticated: false, accessToken: null })
	render(
		<GraphExplorer
			initialOriginal='Apple'
			initialCandidate='Avocado'
			signInReturnTo='/explore/graph?original=Apple&candidate=Avocado'
		/>,
	)

	expect(
		screen.getByRole('heading', { name: 'Sign in to explore food records' }),
	).toBeInTheDocument()
	expect(
		screen.getByRole('link', { name: 'Sign in to continue' }),
	).toHaveAttribute(
		'href',
		'/auth/sign-in?returnTo=%2Fexplore%2Fgraph%3Foriginal%3DApple%26candidate%3DAvocado',
	)
	expect(
		screen.queryByRole('textbox', { name: 'Search first food' }),
	).toBeNull()
	expect(searchProductFoods).not.toHaveBeenCalled()
})

it('waits for auth hydration before choosing the guest experience', () => {
	useAuthStore.setState({ isAuthenticated: false, isHydrated: false })
	render(
		<GraphExplorer
			initialOriginal='Apple'
			initialCandidate='Avocado'
			signInReturnTo='/explore/graph?original=Apple&candidate=Avocado'
		/>,
	)

	expect(
		screen.getByRole('status', { name: 'Checking access' }),
	).toBeInTheDocument()
	expect(screen.queryByRole('link', { name: 'Sign in to continue' })).toBeNull()
	expect(
		screen.queryByRole('textbox', { name: 'Search first food' }),
	).toBeNull()

	act(() => useAuthStore.setState({ isHydrated: true }))
	expect(
		screen.getByRole('link', { name: 'Sign in to continue' }),
	).toBeInTheDocument()
})

it('turns two food selections into an honest shared-record comparison', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [
			query.toLowerCase() === 'apple'
				? food('Apple', '42')
				: food('Avocado', '84'),
		],
	}))
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			id === '42'
				? composition('Apple', id, [
						relation('Shared record', '9'),
						relation('Apple-only record', '10'),
					])
				: composition('Avocado', id, [
						relation('Shared record', '9'),
						relation('Avocado-only record', '11'),
					]),
		)

	render(<GraphExplorer initialOriginal='Apple' initialCandidate='Avocado' />)
	expect(screen.getByRole('tabpanel', { name: 'Compare' })).toBeInTheDocument()
	expect(screen.getByRole('tab', { name: 'Compare' })).toHaveAttribute(
		'aria-selected',
		'true',
	)
	expect(
		screen.getByRole('button', { name: /Show what they share/ }),
	).toBeDisabled()
	expect(screen.queryByTestId('graph-content')).not.toBeInTheDocument()

	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	expect(await screen.findByText('Shared record')).toBeInTheDocument()
	expect(screen.getByRole('tab', { name: 'Compare' })).toHaveAttribute(
		'aria-selected',
		'true',
	)
	expect(
		screen.getByRole('region', { name: 'Food comparison results' }),
	).toHaveTextContent(/1\s*matching compound/)
	expect(screen.getByText('Apple-only record')).not.toBeVisible()
	expect(screen.getByText('foodb:1.0:food-id:42')).toBeInTheDocument()
	expect(screen.getByText('foodb:1.0:food-id:84')).toBeInTheDocument()
	expect(
		screen.getByRole('link', { name: 'Search recipes for Apple' }),
	).toHaveAttribute('href', '/explore?q=Apple')
	expect(
		screen.getByRole('link', { name: 'Search recipes for Avocado' }),
	).toHaveAttribute('href', '/explore?q=Avocado')
	const recipeSearchLink = screen.getByRole('link', {
		name: 'Search recipes for Apple',
	})
	recipeSearchLink.addEventListener('click', event => event.preventDefault(), {
		once: true,
	})
	fireEvent.click(recipeSearchLink)
	expect(
		JSON.parse(
			window.sessionStorage.getItem('chefkix:product-comparison-return:v1') ??
				'null',
		),
	).toEqual({
		version: 1,
		userId: null,
		firstFoodId: '42',
		secondFoodId: '84',
	})
	expect(screen.getByText(/Listed in both records/i)).toBeInTheDocument()
	expect(
		screen.getByText(/This comparison covers listed compound presence/i),
	).toBeInTheDocument()
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(1, '42')
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(2, '84')
	fireEvent.click(screen.getByText('Where these records come from'))
	expect(screen.getAllByText(PRODUCT_GRAPH_MANIFEST_SHA256)).toHaveLength(1)
	expect(screen.getByText(PRODUCT_GRAPH_NODES_SHA256)).toBeInTheDocument()
	expect(screen.getByText(PRODUCT_GRAPH_EDGES_SHA256)).toBeInTheDocument()
	expect(window.location.search).toBe('')
	fireEvent.click(screen.getByText('Browse 1 matching compound name'))
	expect(screen.getByText('foodb:1.0:compound-id:9')).toBeInTheDocument()

	act(() =>
		useAuthStore.setState({ isAuthenticated: false, accessToken: null }),
	)
	await waitFor(() =>
		expect(
			window.sessionStorage.getItem('chefkix:product-comparison-return:v1'),
		).toBeNull(),
	)
	expect(
		screen.queryByRole('region', { name: 'Food comparison results' }),
	).not.toBeInTheDocument()
	expect(
		screen.getByRole('link', { name: 'Sign in to continue' }),
	).toBeInTheDocument()
})

it('connects a prefilled Butter to Coconut oil fixture only after exact source records are selected', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods:
			query.toLowerCase() === 'butter'
				? [food('Butter, unsalted', '901'), food('Butter oil', '902')]
				: [food('Coconut oil', '903')],
	}))
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			id === '901'
				? composition('Butter, unsalted', id, [relation('Lauric acid', '90')])
				: composition('Coconut oil', id, [relation('Lauric acid', '90')]),
		)

	render(
		<GraphExplorer initialOriginal='Butter' initialCandidate='Coconut oil' />,
	)

	expect(screen.getByRole('tab', { name: 'Compare' })).toHaveAttribute(
		'aria-selected',
		'true',
	)
	expect(
		screen.getByRole('textbox', { name: 'Search first food' }),
	).toHaveValue('Butter')
	expect(
		screen.getByRole('textbox', { name: 'Search second food' }),
	).toHaveValue('Coconut oil')
	expect(screen.getByRole('note')).toHaveTextContent(
		'Choose the exact FooDB record for each food. Similar names alone do not confirm identity or substitution suitability.',
	)
	expect(
		screen.getByRole('button', { name: /Show what they share/ }),
	).toBeDisabled()
	expect(getProductFoodComposition).not.toHaveBeenCalled()

	const butterOptions = await screen.findAllByRole('button', {
		name: /Butter.*Choose/,
	})
	expect(butterOptions).toHaveLength(2)
	fireEvent.click(
		screen.getByRole('button', { name: /Butter, unsalted.*Choose/ }),
	)
	await chooseFood('second', 'Coconut oil')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	expect(await screen.findByText('Lauric acid')).toBeInTheDocument()
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(1, '901')
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(2, '903')
	expect(
		screen.getByText(
			/does not describe amounts, nutrition, flavor, safety, allergens, or whether one food can replace another/i,
		),
	).toBeInTheDocument()
})

it('restores the selected comparison after returning from recipe search', async () => {
	window.sessionStorage.setItem(
		'chefkix:product-comparison-return:v1',
		JSON.stringify({
			version: 1,
			userId: null,
			firstFoodId: '42',
			secondFoodId: '84',
		}),
	)
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			id === '42'
				? composition('Apple', id, [relation('Shared record', '9')])
				: composition('Avocado', id, [relation('Shared record', '9')]),
		)

	render(<GraphExplorer />)

	expect(await screen.findByText('Shared record')).toBeInTheDocument()
	expect(screen.getByRole('tab', { name: 'Compare' })).toHaveAttribute(
		'aria-selected',
		'true',
	)
	expect(screen.getByText('foodb:1.0:food-id:42')).toBeInTheDocument()
	expect(screen.getByText('foodb:1.0:food-id:84')).toBeInTheDocument()
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(1, '42')
	expect(getProductFoodComposition).toHaveBeenNthCalledWith(2, '84')
	expect(
		window.sessionStorage.getItem('chefkix:product-comparison-return:v1'),
	).toBeNull()
})

it('rejects malformed or duplicate comparison IDs without requesting graph data', async () => {
	window.sessionStorage.setItem(
		'chefkix:product-comparison-return:v1',
		JSON.stringify({
			version: 1,
			userId: null,
			firstFoodId: '42',
			secondFoodId: '42',
		}),
	)
	render(<GraphExplorer />)

	await waitFor(() =>
		expect(
			window.sessionStorage.getItem('chefkix:product-comparison-return:v1'),
		).toBeNull(),
	)
	expect(getProductFoodComposition).not.toHaveBeenCalled()
})

it('does not restore another authenticated user’s comparison', async () => {
	useAuthStore.setState({ user: { userId: 'current-user' } as never })
	window.sessionStorage.setItem(
		'chefkix:product-comparison-return:v1',
		JSON.stringify({
			version: 1,
			userId: 'previous-user',
			firstFoodId: '42',
			secondFoodId: '84',
		}),
	)
	render(<GraphExplorer />)

	await waitFor(() =>
		expect(
			window.sessionStorage.getItem('chefkix:product-comparison-return:v1'),
		).toBeNull(),
	)
	expect(getProductFoodComposition).not.toHaveBeenCalled()
	openCompareTab()
	expect(
		screen.getByRole('textbox', { name: 'Search first food' }),
	).toBeInTheDocument()
})

it('keeps the compound list collapsed while showing its incompleteness warning', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			composition('Food', id, [relation('Shared record', '9')], 1),
		)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	const results = await screen.findByRole('region', {
		name: 'Food comparison results',
	})
	const browseLabel = within(results).getByText(
		'Browse 1 matching compound name',
	)
	const disclosure = browseLabel.closest('details')
	expect(disclosure).not.toHaveAttribute('open')
	expect(
		within(results).getByText(/source export withheld additional known links/i),
	).toBeVisible()
	expect(within(results).getByText('Shared record')).not.toBeVisible()

	fireEvent.click(browseLabel)
	expect(disclosure).toHaveAttribute('open')
	expect(within(results).getByText('Shared record')).toBeVisible()
})

it('separates shared and one-sided returned links and filters their names', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			id === '42'
				? composition('Apple', id, [
						relation('Malic acid', '9'),
						relation('Apple-listed link', '10'),
					])
				: composition('Pear', id, [
						relation('Malic acid', '9'),
						relation('Pear-listed link', '11'),
					]),
		)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Pear')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	const results = await screen.findByRole('region', {
		name: 'Food comparison results',
	})
	expect(
		within(results).getByText('In Apple’s returned list, not Pear’s'),
	).toBeInTheDocument()
	expect(
		within(results).getByText('In Pear’s returned list, not Apple’s'),
	).toBeInTheDocument()
	expect(within(results).getByText('Apple-listed link')).not.toBeVisible()
	expect(within(results).getByText('Pear-listed link')).not.toBeVisible()

	fireEvent.change(
		within(results).getByRole('searchbox', { name: 'Find a listed compound' }),
		{ target: { value: 'malic acid' } },
	)
	const sharedList = within(results).getByText(
		'Browse 1 matching compound name',
	)
	fireEvent.click(sharedList)
	expect(within(results).getByText('Malic acid')).toBeVisible()
	expect(
		within(results).getByText('Showing 1 of 1 matching name “malic acid”.'),
	).toBeVisible()
	const pearOnly = within(results).getByText(
		'Browse 1 compound listed for Pear, not Apple',
	)
	fireEvent.click(pearOnly)
	expect(
		within(results).getAllByText(
			/No listed compound name matches “malic acid”/,
		),
	).toHaveLength(2)
})

it('does not turn no shared listed links into a claim of absence', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	jest
		.mocked(getProductFoodComposition)
		.mockImplementation(async id =>
			id === '42'
				? composition('Apple', id, [relation('Apple link', '1')], 2)
				: composition('Avocado', id, [relation('Avocado link', '2')]),
		)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	expect(
		await screen.findByText(/No compound appears in both displayed records/i),
	).toBeInTheDocument()
	expect(
		screen.getByText(/not proof the foods have nothing in common/i),
	).toBeInTheDocument()
	expect(
		screen.getByText(/export withheld additional known links/i),
	).toBeInTheDocument()
})

it('locks food choices while the comparison is loading', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	let resolveFirst:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	let resolveSecond:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	jest.mocked(getProductFoodComposition).mockImplementation(
		id =>
			new Promise<ReturnType<typeof composition>>(resolve => {
				if (id === '42') resolveFirst = resolve
				else resolveSecond = resolve
			}),
	)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))

	const changeButtons = await screen.findAllByRole('button', { name: 'Change' })
	expect(changeButtons).toHaveLength(2)
	changeButtons.forEach(button => expect(button).toBeDisabled())
	expect(
		screen.getByRole('button', { name: 'Comparing records…' }),
	).toBeDisabled()

	resolveFirst?.(composition('Apple', '42', [relation('Shared record', '9')]))
	resolveSecond?.(
		composition('Avocado', '84', [relation('Shared record', '9')]),
	)
	expect(await screen.findByText('Shared record')).toBeInTheDocument()
})

it('does not let a comparison started before logout appear in the next session', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	let resolveFirst:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	let resolveSecond:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	jest.mocked(getProductFoodComposition).mockImplementation(
		id =>
			new Promise<ReturnType<typeof composition>>(resolve => {
				if (id === '42') resolveFirst = resolve
				else resolveSecond = resolve
			}),
	)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))
	await waitFor(() =>
		expect(getProductFoodComposition).toHaveBeenCalledTimes(2),
	)

	act(() =>
		useAuthStore.setState({ isAuthenticated: false, accessToken: null }),
	)
	await act(async () => {
		resolveFirst?.(
			composition('Apple from prior session', '42', [
				relation('Prior session link', '9'),
			]),
		)
		resolveSecond?.(
			composition('Avocado from prior session', '84', [
				relation('Prior session link', '9'),
			]),
		)
	})
	act(() =>
		useAuthStore.setState({
			isAuthenticated: true,
			isHydrated: true,
			accessToken: 'next-session-token',
		}),
	)

	expect(
		screen.getByRole('textbox', { name: 'Search first food' }),
	).toBeInTheDocument()
	expect(
		screen.queryByRole('region', { name: 'Food comparison results' }),
	).not.toBeInTheDocument()
	expect(screen.queryByText('Prior session link')).not.toBeInTheDocument()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	expect(
		screen.getByRole('button', { name: /Show what they share/ }),
	).toBeEnabled()
})

it('clears a pending comparison when the authenticated account changes', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	let resolveFirst:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	let resolveSecond:
		| ((value: ReturnType<typeof composition>) => void)
		| undefined
	jest.mocked(getProductFoodComposition).mockImplementation(
		id =>
			new Promise<ReturnType<typeof composition>>(resolve => {
				if (id === '42') resolveFirst = resolve
				else resolveSecond = resolve
			}),
	)
	useAuthStore.setState({ user: { userId: 'first-user' } as never })
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))
	await waitFor(() =>
		expect(getProductFoodComposition).toHaveBeenCalledTimes(2),
	)

	act(() => useAuthStore.setState({ user: { userId: 'next-user' } as never }))
	await waitFor(() =>
		expect(
			screen.getByRole('textbox', { name: 'Search first food' }),
		).toHaveValue(''),
	)
	await act(async () => {
		resolveFirst?.(
			composition('Apple from prior account', '42', [
				relation('Prior account link', '9'),
			]),
		)
		resolveSecond?.(
			composition('Avocado from prior account', '84', [
				relation('Prior account link', '9'),
			]),
		)
	})

	expect(
		screen.queryByRole('region', { name: 'Food comparison results' }),
	).toBeNull()
	expect(screen.queryByText('Prior account link')).not.toBeInTheDocument()
})

it('discards a pending food search when the authenticated account changes', async () => {
	let resolveSearch:
		| ((value: Awaited<ReturnType<typeof searchProductFoods>>) => void)
		| undefined
	jest.mocked(searchProductFoods).mockImplementation(
		() =>
			new Promise<Awaited<ReturnType<typeof searchProductFoods>>>(resolve => {
				resolveSearch = resolve
			}),
	)
	useAuthStore.setState({ user: { userId: 'first-user' } as never })
	render(<GraphExplorer />)
	openCompareTab()
	fireEvent.change(screen.getByRole('textbox', { name: 'Search first food' }), {
		target: { value: 'Apple' },
	})
	await waitFor(() => expect(searchProductFoods).toHaveBeenCalledWith('Apple'))

	act(() => useAuthStore.setState({ user: { userId: 'next-user' } as never }))
	await waitFor(() =>
		expect(
			screen.getByRole('textbox', { name: 'Search first food' }),
		).toHaveValue(''),
	)
	await act(async () => {
		resolveSearch?.({ provenance, foods: [food('Prior account Apple', '42')] })
	})

	expect(screen.queryByText('Prior account Apple')).not.toBeInTheDocument()
	expect(
		screen.queryByRole('button', { name: /Prior account Apple.*Choose/ }),
	).toBeNull()
})

it('clears the selected graph food and does not refetch it for another account', async () => {
	useAuthStore.setState({ user: { userId: 'first-user' } as never })
	jest.mocked(searchProductFoods).mockResolvedValue({
		provenance,
		foods: [food('Rice', '42')],
	})
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValue(composition('Rice', '42', [relation('Amylose', '9')]))
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{ target: { value: 'Rice' } },
	)
	fireEvent.click(
		await screen.findByRole('button', {
			name: /Rice.*View recorded links/,
		}),
	)
	await waitFor(() =>
		expect(getProductFoodComposition).toHaveBeenCalledWith('42'),
	)
	await waitFor(() =>
		expect(screen.getByText('Rice', { selector: 'p' })).toBeInTheDocument(),
	)

	act(() => useAuthStore.setState({ user: { userId: 'second-user' } as never }))
	await waitFor(() =>
		expect(
			screen.getByRole('textbox', {
				name: 'Choose one food from the pinned records',
			}),
		).toHaveValue(''),
	)
	expect(screen.queryByText('Amylose')).not.toBeInTheDocument()
	expect(getProductFoodComposition).toHaveBeenCalledTimes(1)
})

it('explains when a selected food cannot be compared from this subset', async () => {
	jest.mocked(searchProductFoods).mockImplementation(async query => ({
		provenance,
		foods: [food(query, query === 'Apple' ? '42' : '84')],
	}))
	jest.mocked(getProductFoodComposition).mockImplementation(async id =>
		id === '42'
			? composition('Apple', id, [relation('Apple link', '1')])
			: {
					status: 'UNKNOWN_OR_OUT_OF_SCOPE' as const,
					provenance,
					food: null,
					compounds: [],
					filteredKnownRelationCount: 0,
				},
	)
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	await chooseFood('second', 'Avocado')
	fireEvent.click(screen.getByRole('button', { name: /Show what they share/ }))
	expect(
		await screen.findByText(
			/We can’t make this comparison from the available records/i,
		),
	).toBeInTheDocument()
	expect(
		screen.getByText(/outside the selected record scope/i),
	).toBeInTheDocument()
})

it('keeps authentication and access errors distinct', async () => {
	jest
		.mocked(searchProductFoods)
		.mockRejectedValue({ response: { status: 401 } })
	render(<GraphExplorer />)
	openCompareTab()
	fireEvent.change(screen.getByRole('textbox', { name: 'Search first food' }), {
		target: { value: 'Apple' },
	})

	const alert = await screen.findByRole('alert')
	expect(alert).toHaveTextContent('Sign in to search the pinned food records.')
	expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
		'href',
		'/auth/sign-in?returnTo=%2Fexplore%2Fgraph',
	)
	expect(alert).not.toHaveTextContent('could not be reached')
})

it('requires two distinct selected source records', async () => {
	jest.mocked(searchProductFoods).mockResolvedValue({
		provenance,
		foods: [food('Apple', '42')],
	})
	render(<GraphExplorer />)
	openCompareTab()
	await chooseFood('first', 'Apple')
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search second food' }),
		{
			target: { value: 'Apple' },
		},
	)
	expect(
		await screen.findByRole('button', { name: /Already chosen/ }),
	).toBeDisabled()
	expect(
		screen.getByRole('button', { name: /Show what they share/ }),
	).toBeDisabled()
})

it('does not display source hashes before a record response is loaded', async () => {
	render(<GraphExplorer />)
	const disclosure = screen
		.getByText('Where these records come from')
		.closest('details')
	expect(disclosure).not.toHaveAttribute('open')
	expect(
		within(disclosure as HTMLElement).getByText(/Select a food and load/),
	).toBeInTheDocument()
	expect(
		screen.queryByText(PRODUCT_GRAPH_MANIFEST_SHA256),
	).not.toBeInTheDocument()
	fireEvent.click(screen.getByText('Where these records come from'))
})

it('renders a one-hop recorded-presence graph from the selected detail response', async () => {
	jest.mocked(searchProductFoods).mockResolvedValue({
		provenance,
		foods: [food('Rice', '2')],
	})
	jest.mocked(getProductFoodComposition).mockResolvedValue({
		...composition(
			'Rice',
			'2',
			[relation('Amylose', '42'), relation('Water', '43')],
			1,
		),
		// The mocked service bypasses pin validation to verify the view uses its response.
		provenance: { ...provenance, manifestSha256: 'b'.repeat(64) },
	})
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{
			target: { value: 'rice' },
		},
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)

	const canvas = await screen.findByTestId('presence-graph-canvas')
	expect(canvas).toHaveAttribute('data-presence-only', 'true')
	expect(canvas).toHaveAttribute('data-signals', 'compound_presence')
	expect(canvas).toHaveAttribute('data-node-count', '3')
	expect(canvas).toHaveAttribute('data-edge-count', '2')
	expect(canvas).toHaveAttribute(
		'data-edge-types',
		'compound_presence,compound_presence',
	)
	expect(canvas).toHaveTextContent('foodb:1.0:food-id:2')
	expect(canvas).toHaveTextContent('foodb:1.0:compound-id:42')
	expect(await screen.findByText('b'.repeat(64))).toBeInTheDocument()
	expect(
		screen.queryByText(PRODUCT_GRAPH_MANIFEST_SHA256),
	).not.toBeInTheDocument()
	expect(
		screen.getByText(/FooDB 1.0 · released 2020-04-07 · CC BY-NC 4.0/),
	).toBeInTheDocument()
	expect(
		screen.getByText(/additional known relation.*withheld/),
	).toBeInTheDocument()
	expect(getProductFoodComposition).toHaveBeenCalledTimes(1)
})

it('traverses only the selected compound and renders capped returned Food links', async () => {
	jest
		.mocked(searchProductFoods)
		.mockResolvedValue({ provenance, foods: [food('Rice', '2')] })
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValueOnce(
			composition('Rice', '2', [
				relation('Amylose', '42'),
				relation('Water', '43'),
			]),
		)
		.mockResolvedValueOnce(composition('Pear', '8', [relation('Pectin', '44')]))
	jest
		.mocked(getProductCompoundFoods)
		.mockResolvedValueOnce(
			compoundFoods([
				{ foodId: '7', name: 'Apple' },
				{ foodId: '8', name: 'Pear' },
			]),
		)
		.mockResolvedValueOnce(
			compoundFoods(
				[{ foodId: '9', name: 'Mango' }],
				'foodb:1.0:compound-id:44',
			),
		)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{ target: { value: 'rice' } },
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)
	fireEvent.click(await screen.findByRole('button', { name: 'Select Amylose' }))
	expect(await screen.findByRole('status')).toHaveTextContent(
		'Loading foods with a recorded presence edge to this compound',
	)

	const canvas = await screen.findByTestId('presence-graph-canvas')
	expect(getProductCompoundFoods).toHaveBeenCalledWith(
		'foodb:1.0:compound-id:42',
		'2',
	)
	expect(canvas).toHaveAttribute('data-node-count', '4')
	expect(canvas).toHaveAttribute('data-edge-count', '3')
	expect(canvas).toHaveAttribute(
		'data-edge-types',
		'compound_presence,compound_presence,compound_presence',
	)
	expect(canvas).toHaveAttribute(
		'data-edge-pairs',
		'foodb:1.0:food-id:2>foodb:1.0:compound-id:42|foodb:1.0:food-id:7>foodb:1.0:compound-id:42|foodb:1.0:food-id:8>foodb:1.0:compound-id:42',
	)
	expect(
		screen.getByRole('region', { name: 'Foods and source nodes (4)' }),
	).toBeInTheDocument()
	expect(
		screen.getByRole('button', { name: 'Continue exploring from Pear' }),
	).toBeInTheDocument()
	expect(
		screen.getByText(/Focused on Amylose · recorded presence only/),
	).toBeInTheDocument()
	expect(canvas).toHaveAttribute('data-signals', 'compound_presence')
	// A related Food becomes the next exact-source anchor, so exploration continues.
	fireEvent.click(
		screen.getByRole('button', { name: 'Continue exploring from Pear' }),
	)
	await waitFor(() =>
		expect(getProductFoodComposition).toHaveBeenCalledWith('8'),
	)
	expect(getProductCompoundFoods).toHaveBeenCalledTimes(1)
	expect(
		await screen.findByRole('button', { name: 'Select Pectin' }),
	).toBeInTheDocument()
	expect(await screen.findByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-edge-pairs',
		'foodb:1.0:food-id:8>foodb:1.0:compound-id:44',
	)
	fireEvent.click(screen.getByRole('button', { name: 'Select Pectin' }))
	expect(
		await screen.findByText(/Focused on Pectin · recorded presence only/),
	).toBeInTheDocument()
	expect(getProductCompoundFoods).toHaveBeenLastCalledWith(
		'foodb:1.0:compound-id:44',
		'8',
	)
	expect(screen.getByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-edge-pairs',
		'foodb:1.0:food-id:8>foodb:1.0:compound-id:44|foodb:1.0:food-id:9>foodb:1.0:compound-id:44',
	)
})

it('renders explicit no-recorded-links and unavailable traversal states', async () => {
	jest
		.mocked(searchProductFoods)
		.mockResolvedValue({ provenance, foods: [food('Rice', '2')] })
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValue(
			composition('Rice', '2', [
				relation('Amylose', '42'),
				relation('Water', '43'),
			]),
		)
	jest
		.mocked(getProductCompoundFoods)
		.mockResolvedValueOnce({
			status: 'NO_ELIGIBLE_RELATION_UNKNOWN',
			provenance,
			compoundId: 'foodb:1.0:compound-id:42',
			foods: [],
		})
		.mockResolvedValueOnce({
			status: 'UNKNOWN_OR_OUT_OF_SCOPE',
			provenance,
			compoundId: null,
			foods: [],
		})
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{ target: { value: 'rice' } },
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)
	fireEvent.click(await screen.findByRole('button', { name: 'Select Amylose' }))
	expect(
		await screen.findByText(/No other eligible Food links are shown/),
	).toBeInTheDocument()
	fireEvent.click(
		screen.getByRole('button', { name: 'Inspect compound Water' }),
	)
	expect(
		await screen.findByText(/unavailable in the selected source scope/),
	).toBeInTheDocument()
})

it('discards a pending compound traversal when a newer compound is selected', async () => {
	jest
		.mocked(searchProductFoods)
		.mockResolvedValue({ provenance, foods: [food('Rice', '2')] })
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValue(
			composition('Rice', '2', [
				relation('Amylose', '42'),
				relation('Water', '43'),
			]),
		)
	let resolveAmylose:
		| ((value: ReturnType<typeof compoundFoods>) => void)
		| undefined
	jest
		.mocked(getProductCompoundFoods)
		.mockImplementationOnce(
			() =>
				new Promise(resolve => {
					resolveAmylose = resolve
				}),
		)
		.mockResolvedValueOnce({
			...compoundFoods([{ foodId: '8', name: 'Pear' }]),
			compoundId: 'foodb:1.0:compound-id:43',
		})
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{ target: { value: 'rice' } },
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)
	fireEvent.click(await screen.findByRole('button', { name: 'Select Amylose' }))
	fireEvent.click(
		screen.getByRole('button', { name: 'Inspect compound Water' }),
	)
	expect(await screen.findByTestId('presence-graph-canvas')).toHaveTextContent(
		'foodb:1.0:compound-id:43',
	)
	await act(async () =>
		resolveAmylose?.(compoundFoods([{ foodId: '7', name: 'Apple' }])),
	)
	expect(screen.getByTestId('presence-graph-canvas')).toHaveTextContent(
		'foodb:1.0:compound-id:43',
	)
	expect(screen.getByTestId('presence-graph-canvas')).not.toHaveTextContent(
		'foodb:1.0:food-id:7',
	)
})

it('discards a pending compound traversal when the authenticated account changes', async () => {
	useAuthStore.setState({ user: { userId: 'first-user' } as never })
	jest
		.mocked(searchProductFoods)
		.mockResolvedValue({ provenance, foods: [food('Rice', '2')] })
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValue(composition('Rice', '2', [relation('Amylose', '42')]))
	let resolveTraversal:
		| ((value: ReturnType<typeof compoundFoods>) => void)
		| undefined
	jest.mocked(getProductCompoundFoods).mockImplementation(
		() =>
			new Promise(resolve => {
				resolveTraversal = resolve
			}),
	)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{ target: { value: 'rice' } },
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)
	fireEvent.click(await screen.findByRole('button', { name: 'Select Amylose' }))
	act(() => useAuthStore.setState({ user: { userId: 'next-user' } as never }))
	await act(async () =>
		resolveTraversal?.(
			compoundFoods([{ foodId: '7', name: 'Prior session food' }]),
		),
	)
	expect(screen.queryByText('Prior session food')).not.toBeInTheDocument()
	expect(getProductCompoundFoods).toHaveBeenCalledTimes(1)
})

it('caps the visible graph without treating omitted or filtered relations as absent', async () => {
	const compounds = Array.from({ length: 45 }, (_, index) =>
		relation(`Compound ${index + 1}`, String(index + 1)),
	)
	jest.mocked(searchProductFoods).mockResolvedValue({
		provenance,
		foods: [food('Rice', '2')],
	})
	jest
		.mocked(getProductFoodComposition)
		.mockResolvedValue(composition('Rice', '2', compounds, 3))
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{
			target: { value: 'rice' },
		},
	)
	fireEvent.click(
		await screen.findByRole('button', { name: /Rice.*View recorded links/ }),
	)

	const canvas = await screen.findByTestId('presence-graph-canvas')
	expect(canvas).toHaveAttribute('data-node-count', '41')
	expect(canvas).toHaveAttribute('data-edge-count', '40')
	expect(
		screen.getByText(/Showing the first 40 of 45 returned eligible links/),
	).toBeInTheDocument()
	expect(
		screen.getByText(/additional known relation.*withheld/),
	).toBeInTheDocument()
})

it('keeps an out-of-scope response unknown instead of drawing an empty graph', async () => {
	jest.mocked(searchProductFoods).mockResolvedValue({
		provenance,
		foods: [food('Unlisted Food', '9')],
	})
	jest.mocked(getProductFoodComposition).mockResolvedValue({
		status: 'UNKNOWN_OR_OUT_OF_SCOPE',
		provenance,
		food: null,
		compounds: [],
		filteredKnownRelationCount: 0,
	})
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	fireEvent.change(
		screen.getByRole('textbox', {
			name: 'Choose one food from the pinned records',
		}),
		{
			target: { value: 'unlisted' },
		},
	)
	fireEvent.click(
		await screen.findByRole('button', {
			name: /Unlisted Food.*View recorded links/,
		}),
	)

	expect(
		await screen.findByText(/outside the returned source scope/),
	).toBeInTheDocument()
	expect(screen.queryByTestId('presence-graph-canvas')).toBeNull()
	expect(getProductFoodComposition).toHaveBeenCalledTimes(1)
})

it('keeps the existing Compare table and supports keyboard tab navigation', () => {
	render(<GraphExplorer />)
	const compareTab = screen.getByRole('tab', { name: 'Compare' })
	const graphTab = screen.getByRole('tab', { name: 'Graph' })
	expect(graphTab).toHaveAttribute('aria-selected', 'true')
	expect(
		screen.getByRole('tabpanel', {
			name: 'Graph',
		}),
	).toBeInTheDocument()
	fireEvent.keyDown(graphTab, { key: 'ArrowRight' })
	expect(compareTab).toHaveAttribute('aria-selected', 'true')
	expect(compareTab).toHaveFocus()
	expect(screen.getByRole('tabpanel', { name: 'Compare' })).toBeInTheDocument()
})

it('loads legacy ingredient links only when selected and keeps Compare as a separate tab', async () => {
	const graph = {
		nodes: [
			{ id: 'butter', name: 'Butter', category: 'ingredient' },
			{ id: 'ghee', name: 'Ghee', category: 'ingredient' },
		],
		edges: [{ source: 'butter', target: 'ghee', type: 'substitution' }],
		source: 'leader-api' as const,
	}
	const lookup = {
		nodes: [{ id: 'shallot', name: 'Shallot', category: 'ingredient' }],
		edges: [],
		source: 'leader-api' as const,
	}
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce(graph as never)
		.mockResolvedValueOnce(lookup as never)
		.mockResolvedValueOnce(graph as never)
		.mockResolvedValueOnce(lookup as never)
		.mockResolvedValueOnce(graph as never)
		.mockResolvedValue(graph as never)
	render(<GraphExplorer />)

	expect(screen.getByRole('tab', { name: 'Graph' })).toHaveAttribute(
		'aria-selected',
		'true',
	)
	expect(getLegacyIngredientGraphData).not.toHaveBeenCalled()
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	expect(await screen.findByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-source-only',
		'true',
	)
	expect(getLegacyIngredientGraphData).toHaveBeenCalledWith({
		query: undefined,
		depth: 1,
		limit: 80,
	})
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'shallot' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledWith({
			rootId: 'shallot',
			depth: 1,
			limit: 80,
		}),
	)
	expect(screen.getByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-edge-types',
		'substitution',
	)
	fireEvent.click(screen.getByRole('button', { name: 'Focus Ghee' }))
	expect(screen.getByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-focus-node',
		'ghee',
	)
	fireEvent.click(screen.getByRole('tab', { name: 'Compare' }))
	expect(screen.getByRole('tabpanel', { name: 'Compare' })).toBeVisible()
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	expect(await screen.findByTestId('presence-graph-canvas')).toBeInTheDocument()
})

it('resolves an exact Lemon lookup to its rooted neighborhood before drawing links', async () => {
	const overview = { nodes: [], edges: [], source: 'leader-api' as const }
	const lookup = {
		nodes: [{ id: 'Lemon', name: 'Lemon', category: 'ingredient' }],
		edges: [],
		source: 'leader-api' as const,
	}
	const neighborhood = {
		nodes: [
			{ id: 'Lemon', name: 'Lemon', category: 'ingredient' },
			{ id: 'Rice Vinegar', name: 'Rice Vinegar', category: 'ingredient' },
		],
		edges: [
			{
				source: 'Lemon',
				target: 'Rice Vinegar',
				type: 'substitution',
				context: 'for acidity',
			},
		],
		source: 'leader-api' as const,
	}
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce(overview as never)
		.mockResolvedValueOnce(lookup as never)
		.mockResolvedValueOnce(neighborhood as never)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'Lemon' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenNthCalledWith(2, {
			query: 'Lemon',
			depth: 1,
			limit: 80,
		}),
	)
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenNthCalledWith(3, {
			rootId: 'Lemon',
			depth: 1,
			limit: 80,
		}),
	)
	expect(await screen.findByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-edge-pairs',
		'Lemon>Rice Vinegar',
	)
})

it('requires an explicit choice when the ingredient lookup is ambiguous', async () => {
	const overview = { nodes: [], edges: [], source: 'leader-api' as const }
	const matches = {
		nodes: [
			{ id: 'lemon-a', name: 'Lemon', category: 'ingredient' },
			{ id: 'lemon-b', name: 'Lemon', category: 'ingredient' },
		],
		edges: [],
		source: 'leader-api' as const,
	}
	const neighborhood = {
		nodes: [
			{ id: 'lemon-b', name: 'Lemon', category: 'ingredient' },
			{ id: 'Rice Vinegar', name: 'Rice Vinegar', category: 'ingredient' },
		],
		edges: [
			{ source: 'lemon-b', target: 'Rice Vinegar', type: 'substitution' },
		],
		source: 'leader-api' as const,
	}
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce(overview as never)
		.mockResolvedValueOnce(matches as never)
		.mockResolvedValueOnce(neighborhood as never)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'Lemon' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	const choices = await screen.findAllByRole('button', {
		name: 'Show recorded links for Lemon',
	})
	expect(choices).toHaveLength(2)
	expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2)
	fireEvent.click(choices[1])
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenNthCalledWith(3, {
			rootId: 'lemon-b',
			depth: 1,
			limit: 80,
		}),
	)
	expect(await screen.findByTestId('presence-graph-canvas')).toHaveAttribute(
		'data-edge-pairs',
		'lemon-b>Rice Vinegar',
	)
})

it('requires an explicit choice when the exact lookup is truncated', async () => {
	const overview = { nodes: [], edges: [], source: 'leader-api' as const }
	const truncatedLookup = {
		nodes: [{ id: 'Lemon', name: 'Lemon', category: 'ingredient' }],
		edges: [],
		hasMore: true,
		source: 'leader-api' as const,
	}
	const neighborhood = {
		nodes: [{ id: 'Lemon', name: 'Lemon', category: 'ingredient' }],
		edges: [],
		source: 'leader-api' as const,
	}
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce(overview as never)
		.mockResolvedValueOnce(truncatedLookup as never)
		.mockResolvedValueOnce(neighborhood as never)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'Lemon' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	const choice = await screen.findByRole('button', {
		name: 'Show recorded links for Lemon',
	})
	expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2)
	fireEvent.click(choice)
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenNthCalledWith(3, {
			rootId: 'Lemon',
			depth: 1,
			limit: 80,
		}),
	)
})

it('does not turn an empty lookup into a claim about missing relationships', async () => {
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce({
			nodes: [],
			edges: [],
			source: 'leader-api',
		} as never)
		.mockResolvedValueOnce({
			nodes: [],
			edges: [],
			source: 'leader-api',
		} as never)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'Lemon' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	expect(
		await screen.findByText(/No ingredient records matched this search/),
	).toBeInTheDocument()
	expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2)
	expect(
		screen.queryByText(/No recorded substitution links are available/),
	).toBeNull()
})

it('does not root-fetch from a lookup that resolves after leaving the tab', async () => {
	let resolveLookup!: (value: { nodes: never[]; edges: never[] }) => void
	const pendingLookup = new Promise<{ nodes: never[]; edges: never[] }>(
		resolve => {
			resolveLookup = resolve
		},
	)
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockResolvedValueOnce({
			nodes: [],
			edges: [],
			source: 'leader-api',
		} as never)
		.mockReturnValueOnce(pendingLookup as never)
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	fireEvent.change(
		screen.getByRole('textbox', { name: 'Search ingredient relationships' }),
		{ target: { value: 'Lemon' } },
	)
	fireEvent.click(screen.getByRole('button', { name: 'Search' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2),
	)
	fireEvent.click(screen.getByRole('tab', { name: 'Graph' }))
	await act(async () => {
		resolveLookup({
			nodes: [{ id: 'Lemon', name: 'Lemon', category: 'ingredient' }] as never,
			edges: [],
		})
	})
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2),
	)
})

it.each([
	[401, 'Your sign-in session expired.'],
	[403, 'Your account cannot access the ingredient relationship records.'],
])(
	'shows the legacy graph access state for HTTP %s',
	async (status, message) => {
		jest.mocked(getLegacyIngredientGraphData).mockRejectedValueOnce({
			response: { status },
		})
		render(<GraphExplorer />)
		fireEvent.click(
			screen.getByRole('tab', { name: 'Ingredient relationships' }),
		)
		expect(await screen.findByRole('alert')).toHaveTextContent(message)
		if (status === 401) {
			expect(
				screen.getByRole('link', { name: 'Sign in again' }),
			).toHaveAttribute('href', '/auth/sign-in?returnTo=%2Fexplore%2Fgraph')
		}
	},
)

it('preserves a prefilled Compare deep link when switching to ingredient relationships and back', () => {
	render(<GraphExplorer initialOriginal='Apple' initialCandidate='Avocado' />)
	const compareTab = screen.getByRole('tab', { name: 'Compare' })
	expect(compareTab).toHaveAttribute('aria-selected', 'true')
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	fireEvent.click(compareTab)
	expect(compareTab).toHaveAttribute('aria-selected', 'true')
	expect(
		screen.getByRole('textbox', { name: 'Search first food' }),
	).toHaveValue('Apple')
	expect(
		screen.getByRole('textbox', { name: 'Search second food' }),
	).toHaveValue('Avocado')
})

it('does not render an in-flight ingredient graph after the authenticated account changes', async () => {
	let resolveFirst!: (value: { nodes: never[]; edges: never[] }) => void
	const firstRequest = new Promise<{ nodes: never[]; edges: never[] }>(
		resolve => {
			resolveFirst = resolve
		},
	)
	jest
		.mocked(getLegacyIngredientGraphData)
		.mockReturnValueOnce(firstRequest as never)
		.mockResolvedValueOnce({
			nodes: [
				{ id: 'new-user-food', name: 'New User Food', category: 'ingredient' },
			],
			edges: [],
			source: 'leader-api',
		} as never)
	useAuthStore.setState({ user: { userId: 'account-a' } as never })
	render(<GraphExplorer />)
	fireEvent.click(screen.getByRole('tab', { name: 'Ingredient relationships' }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(1),
	)
	act(() => useAuthStore.setState({ user: { userId: 'account-b' } as never }))
	await waitFor(() =>
		expect(getLegacyIngredientGraphData).toHaveBeenCalledTimes(2),
	)
	await act(async () => {
		resolveFirst({
			nodes: [
				{ id: 'old-user-food', name: 'Old User Food', category: 'ingredient' },
			] as never,
			edges: [],
		})
	})
	await waitFor(() =>
		expect(
			screen.getByText(/No recorded substitution links are available/),
		).toBeInTheDocument(),
	)
	expect(screen.queryByText('Old User Food')).not.toBeInTheDocument()
})
