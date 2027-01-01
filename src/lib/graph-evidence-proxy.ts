import { getServerBackendUrl } from '@/lib/server-backend-url'

const ID = /^(0|[1-9]\d{0,18})$/
const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }

function failure(status: number, message: string) {
  return Response.json({ success: false, statusCode: status, message }, { status, headers })
}

function targetQuery(params: URLSearchParams, snapshot: boolean): string | null {
  const allowed = snapshot
    ? ['centerIngredientId', 'depth', 'limit']
    : ['sourceIngredientId', 'candidateIngredientId']
  const required = snapshot ? ['centerIngredientId'] : allowed
  if ([...params.keys()].some(key => !allowed.includes(key)) ||
      allowed.some(key => params.getAll(key).length > 1) ||
      required.some(key => !ID.test(params.get(key) ?? ''))) return null
  if (snapshot) {
    const depth = params.get('depth'), limit = params.get('limit')
    if ((depth !== null && !/^[0-2]$/.test(depth)) ||
        (limit !== null && (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 500))) return null
  }
  return params.toString()
}

/** Forward the authenticated, bounded graph evidence requests to the monolith. */
export async function proxyGraphEvidence(request: Request, snapshot: boolean) {
  const query = targetQuery(new URL(request.url).searchParams, snapshot)
  if (query === null) return failure(400, 'Invalid graph evidence request')
  const authorization = request.headers.get('authorization')
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return failure(401, 'Authentication required')
  try {
    const upstream = await fetch(getServerBackendUrl() + '/api/v1/graph/evidence' +
      (snapshot ? '/snapshot' : '') + '?' + query, {
      method: 'GET', headers: { Authorization: authorization, Accept: 'application/json' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    return new Response(upstream.body, { status: upstream.status, headers })
  } catch {
    return failure(502, 'Graph evidence backend unavailable')
  }
}
