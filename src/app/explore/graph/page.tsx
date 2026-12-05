import { GraphExplorer } from '@/features/graph-explorer/components/GraphExplorer'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PATHS } from '@/constants'

interface PublicGraphExplorerPageProps {
	searchParams: Promise<{
		original?: string | string[]
		candidate?: string | string[]
	}>
}

function firstSafeSearchTerm(value: string | string[] | undefined) {
	const term = Array.isArray(value) ? value[0] : value
	return typeof term === 'string' ? term.trim().slice(0, 120) : ''
}

export default async function PublicGraphExplorerPage({
	searchParams,
}: PublicGraphExplorerPageProps) {
	const params = await searchParams
	const initialOriginal = firstSafeSearchTerm(params.original)
	const initialCandidate = firstSafeSearchTerm(params.candidate)
	const returnParams = new URLSearchParams()
	if (initialOriginal) returnParams.set('original', initialOriginal)
	if (initialCandidate) returnParams.set('candidate', initialCandidate)
	const returnQuery = returnParams.toString()
	const signInReturnTo = returnQuery
		? `${PATHS.EXPLORE_GRAPH}?${returnQuery}`
		: PATHS.EXPLORE_GRAPH
	const graphExplorerEnabled =
		process.env.NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED === 'true'

	return (
		<main className='mx-auto w-full max-w-[1440px] space-y-6 px-4 py-8 md:px-8'>
			{graphExplorerEnabled ? (
				<GraphExplorer
					initialOriginal={initialOriginal}
					initialCandidate={initialCandidate}
					signInReturnTo={signInReturnTo}
				/>
			) : (
				<>
					<Link
						href={PATHS.EXPLORE}
						className='inline-flex items-center gap-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2'
					>
						<ArrowLeft aria-hidden='true' className='size-4' />
						Back to Explore
					</Link>
					<section
						aria-label='Graph Explorer availability'
						className='rounded-2xl border border-border-subtle bg-bg-card p-5 text-sm text-text-muted'
						data-testid='graph-explorer-disabled'
						role='status'
					>
						<h1 className='mb-2 text-xl font-bold text-text-primary'>
							Food comparison is unavailable
						</h1>
						The pinned product graph is not available right now.
					</section>
				</>
			)}
		</main>
	)
}
