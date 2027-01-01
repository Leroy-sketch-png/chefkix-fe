import { isIP } from 'node:net'
import { NextRequest, NextResponse } from 'next/server'
import { getServerBackendUrl } from '@/lib/server-backend-url'
import {
	admitNamedOilPantry,
	exactNamedOilKey,
	NAMED_OIL_TECHNIQUE_POLICY,
} from '@/lib/confirmed-pantry-named-oils'

import {
	authenticateAiProxyCaller,
	readConfirmedPantryRestrictions,
} from '@/lib/ai-proxy-auth'
import {
	AI_RATE_LIMIT_SUBJECT_HEADER,
	createAiRateLimitSubject,
	isAiRateLimitSubjectSecretConfigured,
} from '@/lib/ai-rate-limit-subject'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const AI_PROXY_ERROR = 'AI proxy request failed'
const DEFAULT_AI_SERVICE_URL = 'http://localhost:8000'
const RESEARCH_AUTH_HEADER = 'X-Iron-Chef-Research-Key'
const RESEARCH_ROUTE = ['research', 'suggest_substitutions']
const RESEARCH_KEY_PLACEHOLDERS = new Set([
	'CHANGE_ME',
	'CHANGE_ME_IRON_CHEF_RESEARCH_API_KEY',
])
const MAX_RESEARCH_BODY_CHARS = 1024
const MAX_FOOD_VISION_BODY_BYTES = 10 * 1024 * 1024 + 64 * 1024
const MAX_SUBSTITUTION_INTENT_BODY_BYTES = 8 * 1024
// Covers the bounded AI model, including escaped Unicode and control characters.
const MAX_RECOVERY_BODY_BYTES = 1024 * 1024
const OPAQUE_AI_TRACE_PATTERN = /^[A-Za-z0-9_-]{20,32}$/
const ALLOWED_AI_PATHS = new Set([
	'process_recipe',
	'calculate_metas',
	'validate_recipe',
	'cooking_assistant',
	'moderate',
	'moderate/rules-only',
	'moderate/ai-only',
	'suggest_substitutions',
	'pantry/recover-step',
	'remix_recipe',
	'ml/calibrate-difficulty',
	'ml/content-guard',
	'ml/taste-dna',
	'ner/extract',
	'quality/score',
	'generate_meal_plan',
	'copilot/query',
	'compound/analyze-pair',
	'food-vision/analyze',
	'food-vision/parse-substitution-intent',
])

function isOpaqueAiTrace(value: string | null): value is string {
	return value !== null && OPAQUE_AI_TRACE_PATTERN.test(value)
}

const jsonFailure = (message: string, status: number) =>
	NextResponse.json(
		{
			success: false,
			message,
			statusCode: status,
		},
		{
			status,
			headers: {
				'Cache-Control': 'no-store',
			},
		},
	)

const normalizeEnvValue = (value: string) => {
	const trimmed = value.trim()
	if (
		(trimmed.startsWith('"') && trimmed.endsWith('"')) ||
		(trimmed.startsWith("'") && trimmed.endsWith("'"))
	) {
		return trimmed.slice(1, -1).trim()
	}
	return trimmed
}

async function readRequestBodyAtMost(request: NextRequest, maxBytes: number) {
	const reader = request.body?.getReader()
	if (!reader) return null

	const chunks: Uint8Array[] = []
	let byteLength = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			byteLength += value.byteLength
			if (byteLength > maxBytes) {
				await reader.cancel()
				return null
			}
			chunks.push(value)
		}
	} catch {
		return null
	}

	const body = new Uint8Array(byteLength)
	let offset = 0
	for (const chunk of chunks) {
		body.set(chunk, offset)
		offset += chunk.byteLength
	}
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(body)
	} catch {
		return null
	}
}

async function readRequestBytesAtMost(request: NextRequest, maxBytes: number) {
	const reader = request.body?.getReader()
	if (!reader) return null

	const chunks: Uint8Array[] = []
	let byteLength = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			byteLength += value.byteLength
			if (byteLength > maxBytes) {
				await reader.cancel()
				return null
			}
			chunks.push(value)
		}
	} catch {
		return null
	}

	const body = new Uint8Array(byteLength)
	let offset = 0
	for (const chunk of chunks) {
		body.set(chunk, offset)
		offset += chunk.byteLength
	}
	return body
}

const resolveAiConfig = () => {
	const apiKey = normalizeEnvValue(process.env.AI_SERVICE_API_KEY || '')
	const baseUrl = normalizeEnvValue(
		process.env.AI_SERVICE_URL || DEFAULT_AI_SERVICE_URL,
	).replace(/\/+$/, '')
	const backendUrl = getServerBackendUrl()

	const rateLimitSubjectSecret = normalizeEnvValue(
		process.env.AI_RATE_LIMIT_SUBJECT_SECRET || '',
	)
	const rateLimitPseudonymSecret = normalizeEnvValue(
		process.env.AI_RATE_LIMIT_PSEUDONYM_SECRET || '',
	)
	const researchApiKey = normalizeEnvValue(
		process.env.IRON_CHEF_RESEARCH_API_KEY || '',
	)

	return {
		apiKey,
		baseUrl,
		backendUrl,
		rateLimitSubjectSecret,
		rateLimitPseudonymSecret,
		researchApiKey,
	}
}

type ProxyContext = { params: Promise<{ aiPath?: string[] }> }

function allowedPath(parts: string[], method: 'GET' | 'POST') {
	if (method === 'POST') {
		const path = parts.join('/')
		return ALLOWED_AI_PATHS.has(path) ? path : null
	}
	const name = parts[2]?.trim()
	return parts.length === 3 &&
		parts[0] === 'compound' &&
		parts[1] === 'profile' &&
		name &&
		name.length <= 120 &&
		!/[\\/]/.test(name) &&
		name !== '.' &&
		name !== '..'
		? `compound/profile/${encodeURIComponent(name)}`
		: null
}

function getClientAddressForRateLimit(request: NextRequest) {
	// These headers must be set or sanitized by the deployment's trusted edge proxy.
	const candidates = [
		request.headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
		request.headers.get('x-real-ip')?.trim(),
	]
	return candidates.find(value => value && isIP(value)) || 'unknown'
}

async function createResearchRequestBody(request: NextRequest) {
	const contentLength = Number(request.headers.get('content-length'))
	if (
		Number.isFinite(contentLength) &&
		contentLength > MAX_RESEARCH_BODY_CHARS * 4
	) {
		return null
	}
	if (
		!request.headers
			.get('content-type')
			?.toLowerCase()
			.includes('application/json')
	) {
		return null
	}

	let value: unknown
	try {
		const body = await readRequestBodyAtMost(
			request,
			MAX_RESEARCH_BODY_CHARS * 4,
		)
		if (body === null) return null
		if (body.length > MAX_RESEARCH_BODY_CHARS) return null
		value = JSON.parse(body)
	} catch {
		return null
	}

	if (
		typeof value !== 'object' ||
		value === null ||
		Array.isArray(value) ||
		Object.keys(value).length !== 1 ||
		!('ingredient' in value) ||
		typeof value.ingredient !== 'string' ||
		value.ingredient.length < 1 ||
		value.ingredient.trim().length === 0 ||
		value.ingredient.length > 200
	) {
		return null
	}

	return JSON.stringify({ ingredient: value.ingredient, reason: 'unavailable' })
}

async function proxyAiRequest(
	request: NextRequest,
	context: ProxyContext,
	method: 'GET' | 'POST',
) {
	const params = await context.params
	const pathParts = params.aiPath ?? []
	const researchRoute =
		method === 'POST' &&
		pathParts.length === RESEARCH_ROUTE.length &&
		pathParts.every((part, index) => part === RESEARCH_ROUTE[index])
	const targetPath = researchRoute
		? 'suggest_substitutions'
		: allowedPath(pathParts, method)

	if (!targetPath) {
		return jsonFailure('AI route not found', 404)
	}
	const foodVisionUpload =
		method === 'POST' && targetPath === 'food-vision/analyze'
	const substitutionIntentParse =
		method === 'POST' && targetPath === 'food-vision/parse-substitution-intent'
	const recoveryRequest =
		method === 'POST' && targetPath === 'pantry/recover-step'

	const {
		apiKey,
		baseUrl,
		backendUrl,
		rateLimitSubjectSecret,
		rateLimitPseudonymSecret,
		researchApiKey,
	} = resolveAiConfig()
	if (
		!apiKey ||
		!isAiRateLimitSubjectSecretConfigured(
			rateLimitPseudonymSecret,
			rateLimitSubjectSecret,
			apiKey,
		)
	) {
		return jsonFailure(
			'AI proxy trust configuration is incomplete on the server.',
			503,
		)
	}
	if (
		researchRoute &&
		(process.env.IRON_CHEF_RESEARCH_ROUTE_ENABLED !== 'true' ||
			researchApiKey.length < 32 ||
			RESEARCH_KEY_PLACEHOLDERS.has(researchApiKey) ||
			researchApiKey === apiKey ||
			researchApiKey === rateLimitSubjectSecret ||
			researchApiKey === rateLimitPseudonymSecret)
	) {
		return jsonFailure(
			'Research substitution is not enabled on the server.',
			503,
		)
	}

	let rateLimitIdentity: string
	let savedAllergenFlags: string[] | undefined
	if (foodVisionUpload || substitutionIntentParse) {
		// Photo analysis and intent parsing are public; rate-limit guests by trusted IP.
		rateLimitIdentity = `food-vision-guest:${getClientAddressForRateLimit(request)}`
	} else {
		const caller = await authenticateAiProxyCaller(
			request.headers.get('authorization'),
			backendUrl,
		)
		if (caller.authenticated === false) {
			return jsonFailure(caller.message, caller.status)
		}
		rateLimitIdentity = caller.userId
		savedAllergenFlags = caller.allergenFlags
	}
	const rateLimitSubject = createAiRateLimitSubject(
		rateLimitIdentity,
		rateLimitPseudonymSecret,
		rateLimitSubjectSecret,
	)

	const declaredBodyLength = Number(request.headers.get('content-length'))
	if (
		foodVisionUpload &&
		Number.isFinite(declaredBodyLength) &&
		declaredBodyLength > MAX_FOOD_VISION_BODY_BYTES
	) {
		return jsonFailure('Image must be 10 MiB or smaller.', 413)
	}
	if (
		foodVisionUpload &&
		!request.headers
			.get('content-type')
			?.toLowerCase()
			.includes('multipart/form-data')
	) {
		return jsonFailure('Please provide an image upload.', 400)
	}
	if (
		substitutionIntentParse &&
		Number.isFinite(declaredBodyLength) &&
		declaredBodyLength > MAX_SUBSTITUTION_INTENT_BODY_BYTES
	) {
		return jsonFailure('The request is too long.', 413)
	}
	if (
		substitutionIntentParse &&
		!request.headers
			.get('content-type')
			?.toLowerCase()
			.includes('application/json')
	) {
		return jsonFailure('Please provide a JSON cooking request.', 400)
	}
	if (
		recoveryRequest &&
		(!request.headers
			.get('content-type')
			?.toLowerCase()
			.includes('application/json') ||
			(Number.isFinite(declaredBodyLength) &&
				declaredBodyLength > MAX_RECOVERY_BODY_BYTES))
	) {
		return jsonFailure('Please provide a bounded JSON cooking request.', 400)
	}
	let requestBody = researchRoute
		? await createResearchRequestBody(request)
		: foodVisionUpload
			? await readRequestBytesAtMost(request, MAX_FOOD_VISION_BODY_BYTES)
			: recoveryRequest
				? await readRequestBodyAtMost(request, MAX_RECOVERY_BODY_BYTES)
				: substitutionIntentParse
					? await readRequestBytesAtMost(
							request,
							MAX_SUBSTITUTION_INTENT_BODY_BYTES,
						)
					: method === 'POST'
						? await request.text()
						: undefined
	if (researchRoute && !requestBody) {
		return jsonFailure(
			'Research substitution accepts only a source ingredient.',
			400,
		)
	}
	if (foodVisionUpload && !requestBody) {
		return jsonFailure('Image must be 10 MiB or smaller.', 413)
	}
	if (substitutionIntentParse && !requestBody) {
		return jsonFailure('The request is too long.', 413)
	}
	if (recoveryRequest && !requestBody) {
		return jsonFailure('Please provide a bounded JSON cooking request.', 400)
	}
	let usesSavedAllergenFlags = false
	let cookGraphDiscovery = false
	if (method === 'POST' && targetPath === 'pantry/recover-step') {
		let submission: unknown
		try {
			submission =
				typeof requestBody === 'string' ? JSON.parse(requestBody) : null
		} catch {
			return jsonFailure('Please provide a JSON cooking request.', 400)
		}
		if (
			!submission ||
			typeof submission !== 'object' ||
			Array.isArray(submission)
		) {
			return jsonFailure('Please provide a JSON cooking request.', 400)
		}
		const clientFlags = (submission as Record<string, unknown>).allergen_flags
		if (
			!Array.isArray(clientFlags) ||
			clientFlags.length > 100 ||
			!clientFlags.every(
				flag => typeof flag === 'string' && !!flag.trim() && flag.length <= 100,
			)
		) {
			return jsonFailure('Please provide valid cooking restrictions.', 400)
		}
		const restrictions = await readConfirmedPantryRestrictions(
			request.headers.get('authorization'),
			backendUrl,
			savedAllergenFlags,
		)
		if (!restrictions || restrictions.dietaryRestrictions.length > 20) {
			return jsonFailure(
				'Could not verify your saved cooking restrictions.',
				503,
			)
		}
		const flags = [...restrictions.allergenFlags]
		for (const flag of clientFlags) {
			if (
				!flags.some(
					saved => saved.trim().toLowerCase() === flag.trim().toLowerCase(),
				)
			)
				flags.push(flag.trim())
		}
		if (flags.length > 100) {
			return jsonFailure(
				'Could not verify your saved cooking restrictions.',
				503,
			)
		}
		usesSavedAllergenFlags = true
		requestBody = JSON.stringify({
			...submission,
			allergen_flags: flags,
			dietary_restrictions: restrictions.dietaryRestrictions,
		})
	}
	let namedOilScope:
		| { admitted: Map<string, string>; ingredient: string; reason: string }
		| undefined
	const savedDietAbstention = (ingredient: string, reason: string) =>
		NextResponse.json(
			{
				success: true,
				statusCode: 200,
				data: {
					originalIngredient: ingredient,
					reason,
					currentStepGrounded: false,
					substitutions: [],
					suggestionDisposition: 'abstain',
					suggestionAbstentionReason: 'saved_diet_unverified',
				},
			},
			{ headers: { 'Cache-Control': 'no-store' } },
		)
	if (
		!researchRoute &&
		method === 'POST' &&
		targetPath === 'suggest_substitutions' &&
		typeof requestBody === 'string'
	) {
		let submission: unknown
		try {
			submission = JSON.parse(requestBody)
		} catch {
			return jsonFailure('Please provide a JSON cooking request.', 400)
		}
		if (
			typeof submission === 'object' &&
			submission !== null &&
			(['recipe_grounded', 'cook_context'].includes(String((submission as Record<string, unknown>).discovery_mode)) ||
				['recipe_grounded', 'cook_context'].includes(String((submission as Record<string, unknown>).discoveryMode)))
		) {
			const restrictions = await readConfirmedPantryRestrictions(
				request.headers.get('authorization'),
				backendUrl,
				savedAllergenFlags,
			)
			if (!restrictions) {
				return jsonFailure(
					'Could not verify your saved cooking restrictions. Try again before requesting a swap.',
					503,
				)
			}
			cookGraphDiscovery = request.headers.get('x-chefkix-cook-graph-fallback') === 'v1'
			const submissionRecord = submission as Record<string, unknown>
			const dietaryTags = Array.isArray(submissionRecord.dietary_tags)
				? submissionRecord.dietary_tags.filter(
						(value): value is string => typeof value === 'string',
					)
				: []
			requestBody = JSON.stringify({
				...submissionRecord,
				allergen_flags: restrictions.allergenFlags,
				dietary_tags: [
					...new Set([...dietaryTags, ...restrictions.dietaryRestrictions]),
				],
			})
			usesSavedAllergenFlags = true
		}
		if (
			typeof submission === 'object' &&
			submission !== null &&
			'ingredient_action_state' in submission &&
			submission.ingredient_action_state === 'fully_added'
		) {
			return jsonFailure(
				'The ingredient is already fully added for this step.',
				409,
			)
		}
		if (
			typeof submission === 'object' &&
			submission !== null &&
			'confirmed_available' in submission
		) {
			const restrictions = await readConfirmedPantryRestrictions(
				request.headers.get('authorization'),
				backendUrl,
				savedAllergenFlags,
			)
			if (!restrictions) {
				return jsonFailure(
					'Could not verify your saved cooking restrictions. Try again before requesting a swap.',
					503,
				)
			}
			if (restrictions.dietaryRestrictions.length) {
				if (
					!('ingredient' in submission) ||
					typeof submission.ingredient !== 'string' ||
					!('reason' in submission) ||
					typeof submission.reason !== 'string'
				)
					return jsonFailure('Please provide a JSON cooking request.', 400)
				if (
					submission.reason !== 'unavailable' ||
					!('ingredient_action_state' in submission) ||
					submission.ingredient_action_state !== 'unfinished' ||
					!('current_step' in submission) ||
					typeof submission.current_step !== 'string' ||
					!submission.current_step.trim()
				)
					return savedDietAbstention(submission.ingredient, submission.reason)
				const admitted = admitNamedOilPantry(
					restrictions.dietaryRestrictions,
					restrictions.allergenFlags,
					submission.confirmed_available,
					submission.ingredient,
				)
				if (!admitted.size)
					return savedDietAbstention(submission.ingredient, submission.reason)
				namedOilScope = {
					admitted,
					ingredient: submission.ingredient,
					reason: submission.reason,
				}
			}
			usesSavedAllergenFlags = true
			requestBody = JSON.stringify({
				...submission,
				...(namedOilScope && {
					confirmed_available: [...namedOilScope.admitted.values()],
				}),
				allergen_flags: restrictions.allergenFlags,
			})
		}
	}
	const upstreamUrl = `${baseUrl}/api/v1/${targetPath}`

	try {
		const headers: Record<string, string> = {
			'Content-Type': researchRoute
				? 'application/json'
				: request.headers.get('content-type') || 'application/json',
			'X-AI-Service-Key': apiKey,
			[AI_RATE_LIMIT_SUBJECT_HEADER]: rateLimitSubject,
		}
		if (researchRoute) {
			headers[RESEARCH_AUTH_HEADER] = researchApiKey
		} else if (
			!usesSavedAllergenFlags &&
			request.headers.get('x-chefkix-allergen-flags')
		) {
			headers['X-ChefKix-Allergen-Flags'] = request.headers.get(
				'x-chefkix-allergen-flags',
			) as string
		}
		if (
			!researchRoute &&
			targetPath === 'suggest_substitutions' &&
			request.headers.get('x-chefkix-cook-pantry-fallback') === 'v1'
		) {
			headers['X-ChefKix-Cook-Pantry-Fallback'] = 'v1'
		}

		// Only the authenticated recipe path with a fresh restrictions read can opt in.
		if (cookGraphDiscovery) headers['X-ChefKix-Cook-Graph-Fallback'] = 'v1'
		const upstreamResponse = await fetch(upstreamUrl, {
			method,
			headers,
			body: requestBody,
			cache: 'no-store',
		})

		const responseText = await upstreamResponse.text()
		if (namedOilScope) {
			const { admitted, ingredient, reason } = namedOilScope
			if (!upstreamResponse.ok) return jsonFailure(AI_PROXY_ERROR, 503)
			const envelope = JSON.parse(responseText)
			if (
				envelope?.success !== true ||
				envelope.data?.currentStepGrounded !== true ||
				envelope.data.currentStepTechniquePolicy !==
					NAMED_OIL_TECHNIQUE_POLICY ||
				envelope.data.originalIngredient !== ingredient ||
				envelope.data.reason !== reason ||
				!Array.isArray(envelope.data.substitutions)
			)
				return jsonFailure(AI_PROXY_ERROR, 503)
			const returned = new Set<string>()
			if (envelope.data.suggestionDisposition == null) {
				for (const candidate of envelope.data.substitutions) {
					const key = exactNamedOilKey(candidate?.name)
					if (key && admitted.has(key)) returned.add(key)
				}
			}
			return NextResponse.json(
				{
					success: true,
					statusCode: 200,
					data: {
						originalIngredient: ingredient,
						reason,
						currentStepGrounded: true,
						...(returned.size
							? { savedDietOriginScope: 'codex_named_oil' }
							: { suggestionDisposition: 'abstain' }),
						substitutions: [...returned].map(key => ({
							name: admitted.get(key),
							notes: '',
							ratio: null,
							confidenceScore: null,
							source: 'llm',
						})),
					},
				},
				{ headers: { 'Cache-Control': 'no-store' } },
			)
		}

		return new NextResponse(responseText, {
			status: upstreamResponse.status,
			headers: {
				'Content-Type':
					upstreamResponse.headers.get('content-type') || 'application/json',
				'Cache-Control': 'no-store',
				...(isOpaqueAiTrace(upstreamResponse.headers.get('x-chefkix-ai-trace'))
					? {
							'X-ChefKix-AI-Trace': upstreamResponse.headers.get(
								'x-chefkix-ai-trace',
							) as string,
						}
					: {}),
			},
		})
	} catch {
		return jsonFailure(AI_PROXY_ERROR, 503)
	}
}

export function GET(request: NextRequest, context: ProxyContext) {
	return proxyAiRequest(request, context, 'GET')
}

export function POST(request: NextRequest, context: ProxyContext) {
	return proxyAiRequest(request, context, 'POST')
}
