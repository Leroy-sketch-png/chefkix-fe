import { notFound } from 'next/navigation'
import ResearchLookup from './ResearchLookup'

export const dynamic = 'force-dynamic'

export default function ResearchPage() {
	if (process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED !== 'true') notFound()
	return <ResearchLookup />
}
