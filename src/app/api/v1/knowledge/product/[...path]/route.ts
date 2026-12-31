import { getServerBackendUrl } from '@/lib/server-backend-url'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ path: string[] }> }
const ID = /^[1-9]\d{0,18}$/
const MAX_BODY_BYTES = 8192
const responseHeaders = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }

function failure(status: number, message: string) {
  return Response.json({ success: false, statusCode: status, message }, { status, headers: responseHeaders })
}

function validLimit(value: string) {
  return /^(?:[1-9]|1[0-9]|20)$/.test(value)
}

function productPath(parts: string[], method: string, query: URLSearchParams): string | null {
  if (new Set(query.keys()).size !== Array.from(query.keys()).length) return null
  const keys = Array.from(query.keys())
  if (method === 'POST' && parts.length === 1 && parts[0] === 'pair-identities' && keys.length === 0) {
    return '/pair-identities'
  }
  if (method !== 'GET') return null
  if (parts.length === 3 && parts[0] === 'food-forms' && /^FDF-[a-f0-9]{16}$/.test(parts[1]) && parts[2] === 'compounds' && keys.length === 0) {
    return '/food-forms/' + parts[1] + '/compounds'
  }
  if (parts.length === 1 && parts[0] === 'foods') {
    const q = query.get('q')?.trim()
    if (!q || q.length > 120 || keys.some(k => k !== 'q' && k !== 'limit') ||
      (query.has('limit') && !validLimit(query.get('limit')!))) return null
    return '/foods?' + new URLSearchParams({ q, ...(query.has('limit') ? { limit: query.get('limit')! } : {}) })
  }
  if (parts.length === 3 && parts[0] === 'foods' && ID.test(parts[1]) && parts[2] === 'compounds' && keys.length === 0) {
    return '/foods/' + parts[1] + '/compounds'
  }
  if (parts.length === 3 && parts[0] === 'compounds' && ID.test(parts[1]) && parts[2] === 'foods') {
    if (keys.some(k => k !== 'limit' && k !== 'excludeFoodId') ||
      (query.has('limit') && !validLimit(query.get('limit')!)) ||
      (query.has('excludeFoodId') && !ID.test(query.get('excludeFoodId')!))) return null
    const suffix = query.toString()
    return '/compounds/' + parts[1] + '/foods' + (suffix ? '?' + suffix : '')
  }
  return null
}

async function readPairBody(request: Request): Promise<string | null> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null
  const reader = request.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > MAX_BODY_BYTES) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const pair = value as Record<string, unknown>
    const validName = (name: unknown): name is string =>
      typeof name === 'string' && !!name.trim() && name.length <= 120
    if (!validName(pair.originalIngredient) || !Array.isArray(pair.candidateIngredients) ||
      pair.candidateIngredients.length < 1 || pair.candidateIngredients.length > 20 ||
      !pair.candidateIngredients.every(validName)) return null
    return JSON.stringify({ originalIngredient: pair.originalIngredient, candidateIngredients: pair.candidateIngredients })
  } catch {
    return null
  }
}

async function forward(request: Request, context: RouteContext) {
  const { path } = await context.params
  const target = productPath(path, request.method, new URL(request.url).searchParams)
  if (!target) return failure(400, 'Invalid product graph request')
  const authorization = request.headers.get('authorization')
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return failure(401, 'Authentication required')
  const body = request.method === 'POST' ? await readPairBody(request) : undefined
  if (request.method === 'POST' && !body) return failure(400, 'Invalid ingredient pair request')
  try {
    const upstream = await fetch(getServerBackendUrl() + '/api/v1/knowledge/product' + target, {
      method: request.method,
      headers: { Authorization: authorization, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body } : {}),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders })
  } catch {
    return failure(502, 'Product graph backend unavailable')
  }
}

export const GET = forward
export const POST = forward
