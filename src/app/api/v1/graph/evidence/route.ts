import { proxyGraphEvidence } from '@/lib/graph-evidence-proxy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = (request: Request) => proxyGraphEvidence(request, false)
