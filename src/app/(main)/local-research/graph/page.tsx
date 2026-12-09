import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { LocalM03ResearchPanel } from '@/features/graph-explorer/components/LocalM03ResearchPanel'
import { isLocalM03ResearchEnabled } from '@/features/graph-explorer/services/localResearchGate'

export const dynamic = 'force-dynamic'

export default async function LocalM03ResearchPage() {
	const requestHeaders = await headers()
	if (
		!isLocalM03ResearchEnabled({
			host: requestHeaders.get('host'),
			localPreview: process.env.CHEFKIX_LOCAL_PREVIEW === '1',
			featureFlag:
				process.env.NEXT_PUBLIC_M03_RESEARCH_PANEL_ENABLED === 'true',
		})
	) {
		notFound()
	}

	return (
		<main className='mx-auto w-full max-w-5xl space-y-5 px-4 py-8 md:px-8'>
			<LocalM03ResearchPanel />
		</main>
	)
}
