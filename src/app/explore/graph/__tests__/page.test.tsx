import { render, screen } from '@testing-library/react'
import Link from 'next/link'
import PublicGraphExplorerPage from '../page'
import { PATHS } from '@/constants'

jest.mock('@/features/graph-explorer/components/GraphExplorer', () => ({
	GraphExplorer: ({
		initialOriginal,
		initialCandidate,
		signInReturnTo,
	}: {
		initialOriginal?: string
		initialCandidate?: string
		signInReturnTo?: string
	}) => (
		<div
			data-testid='graph-explorer'
			data-initial-original={initialOriginal}
			data-initial-candidate={initialCandidate}
			data-sign-in-return-to={signInReturnTo}
		>
			<Link href='/explore'>Back to Explore</Link>
			<h1>What do two foods have in common?</h1>
		</div>
	),
}))

const FLAG = 'NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED'

afterEach(() => {
	delete process.env[FLAG]
})

it('keeps the graph route off by default while verified data is unavailable', async () => {
	delete process.env[FLAG]

	const page = await PublicGraphExplorerPage({
		searchParams: Promise.resolve({}),
	})
	render(page)

	expect(
		screen.getByRole('heading', { name: 'Food comparison is unavailable' }),
	).toBeInTheDocument()
	expect(screen.getByTestId('graph-explorer-disabled')).toHaveTextContent(
		'The pinned product graph is not available right now.',
	)
	expect(screen.queryByTestId('graph-explorer')).toBeNull()
	expect(screen.getByRole('link', { name: 'Back to Explore' })).toHaveAttribute(
		'href',
		PATHS.EXPLORE,
	)
})

it('mounts the graph explorer only when the explicit build flag is true', async () => {
	process.env[FLAG] = 'true'

	const page = await PublicGraphExplorerPage({
		searchParams: Promise.resolve({}),
	})
	render(page)

	expect(
		screen.getByRole('heading', { name: 'What do two foods have in common?' }),
	).toBeInTheDocument()
	expect(screen.getByTestId('graph-explorer')).toHaveTextContent(
		'What do two foods have in common?',
	)
	expect(screen.queryByTestId('graph-explorer-preview-boundary')).toBeNull()
	expect(screen.queryByText(/Preview ingredient relationships/)).toBeNull()
	expect(screen.queryByTestId('graph-explorer-disabled')).toBeNull()
	expect(screen.getAllByRole('heading')).toHaveLength(1)
	expect(screen.getByRole('link', { name: 'Back to Explore' })).toHaveAttribute(
		'href',
		PATHS.EXPLORE,
	)
	expect(screen.getAllByRole('link', { name: 'Back to Explore' })).toHaveLength(
		1,
	)
})

it('forwards a prefilled Compare pair and preserves it through sign-in return', async () => {
	process.env[FLAG] = 'true'
	const page = await PublicGraphExplorerPage({
		searchParams: Promise.resolve({ original: '  rice  ', candidate: 'apple' }),
	})
	render(page)

	const explorer = screen.getByTestId('graph-explorer')
	expect(explorer).toHaveAttribute('data-initial-original', 'rice')
	expect(explorer).toHaveAttribute('data-initial-candidate', 'apple')
	expect(explorer).toHaveAttribute(
		'data-sign-in-return-to',
		'/explore/graph?original=rice&candidate=apple',
	)
})
