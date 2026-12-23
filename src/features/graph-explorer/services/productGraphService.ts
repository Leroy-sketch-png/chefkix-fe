import { api } from '@/lib/axios'
import { API_PREFIX } from '@/constants'
import type {
	ProductFoodCandidate,
	ProductFoodCompositionResponse,
	ProductFoodSearchResponse,
	ProductCompoundFoodsResponse,
	ProductGraphProvenance,
} from '../types/productGraph'
import type { ProductGraphPairIdentity } from '@/services/ai'

export const PRODUCT_GRAPH_MANIFEST_SHA256 =
	'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f'
export const PRODUCT_GRAPH_NODES_SHA256 =
	'ca26f6001a50c0ebe668019541fe392e6aee87cecd78c89b2429c3090ddbac94'
export const PRODUCT_GRAPH_EDGES_SHA256 =
	'd611e9effb7a0b2b7fd2d5bd9e09d78bb8822681d2955bb1f024cec39a8f403f'

const FOOD_ID = /^[1-9]\d{0,18}$/
const FOOD_NODE_ID = /^foodb:1\.0:food-id:[1-9]\d{0,18}$/
const COMPOUND_NODE_ID = /^foodb:1\.0:compound-id:([1-9]\d{0,18})$/
const EXPECTED_SCOPE = 'Top-255 profile scope; export-eligible edges only'
const EXPECTED_INTERPRETATION =
	'Missing relations are unknown; presence is not quantity or substitution evidence.'
const EXPECTED_FOOD_CROSSWALK_RELEASE = 'FooDB 1.0 JSON 2020-04-07'
const EXPECTED_FOOD_CROSSWALK_SHA256 =
	'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e'

/**
 * Reviewed culinary translations only. These are search hints, not identity
 * or substitution evidence; the user must still choose the exact FooDB record.
 */
const REVIEWED_TRANSLATED_LOOKUPS = new Map([
	['thịt gà', 'chicken'],
	['gạo', 'rice'],
])

function translatedLookup(query: string) {
	const typedLabel = query.trim().replace(/\s+/g, ' ')
	const canonicalQuery = REVIEWED_TRANSLATED_LOOKUPS.get(
		typedLabel.toLocaleLowerCase(),
	)
	return canonicalQuery
		? { typedLabel, canonicalQuery }
		: { typedLabel, canonicalQuery: null }
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unwrap(value: unknown): unknown {
	if (isRecord(value) && 'data' in value) return value.data
	return value
}

function provenance(value: unknown): ProductGraphProvenance {
	if (
		!isRecord(value) ||
		value.manifestSha256 !== PRODUCT_GRAPH_MANIFEST_SHA256 ||
		value.nodesSha256 !== PRODUCT_GRAPH_NODES_SHA256 ||
		value.edgesSha256 !== PRODUCT_GRAPH_EDGES_SHA256 ||
		value.source !== 'FooDB 1.0' ||
		value.releaseDate !== '2020-04-07' ||
		value.license !== 'CC BY-NC 4.0' ||
		value.scope !== EXPECTED_SCOPE ||
		value.interpretation !== EXPECTED_INTERPRETATION
	) {
		throw new Error(
			'The product graph did not match its pinned source manifest.',
		)
	}
	return value as unknown as ProductGraphProvenance
}

function candidate(value: unknown): ProductFoodCandidate {
	if (
		!isRecord(value) ||
		typeof value.foodId !== 'string' ||
		!FOOD_ID.test(value.foodId) ||
		typeof value.name !== 'string' ||
		!value.name.trim()
	) {
		throw new Error('The product graph returned an invalid Food identity.')
	}
	return { foodId: value.foodId, name: value.name }
}

export async function searchProductFoods(query: string, limit = 10) {
	const { typedLabel, canonicalQuery } = translatedLookup(query)
	const term = canonicalQuery ?? typedLabel
	if (
		!term ||
		term.length > 120 ||
		!Number.isSafeInteger(limit) ||
		limit < 1 ||
		limit > 20
	) {
		throw new Error('Enter a food name to search the source graph.')
	}
	const response = await api.get(`${API_PREFIX}/knowledge/product/foods`, {
		params: { q: term, limit },
	})
	const payload = unwrap(response.data)
	if (
		!isRecord(payload) ||
		!Array.isArray(payload.foods) ||
		payload.foods.length > limit
	) {
		throw new Error('The product graph search response is invalid.')
	}
	const seenIds = new Set<string>()
	return {
		provenance: provenance(payload.provenance),
		foods: payload.foods.map(value => {
			const result = candidate(value)
			if (seenIds.has(result.foodId))
				throw new Error('The product graph returned a duplicate Food identity.')
			seenIds.add(result.foodId)
			return canonicalQuery
				? { ...result, matchedAlias: { typedLabel, canonicalQuery } }
				: result
		}),
	} satisfies ProductFoodSearchResponse
}

/** Attach exact IDs to the proposed pair through the backend's pinned crosswalk. */
export async function resolveProductGraphPairIdentities(
	originalIngredient: string,
	candidateIngredients: string[],
): Promise<ProductGraphPairIdentity[]> {
	const original = originalIngredient.trim()
	if (
		!original ||
		original.length > 120 ||
		candidateIngredients.length < 1 ||
		candidateIngredients.length > 20 ||
		candidateIngredients.some(name => !name.trim() || name.length > 120)
	) {
		throw new Error('The proposed ingredient pair is invalid.')
	}
	const response = await api.post(
		`${API_PREFIX}/knowledge/product/pair-identities`,
		{ originalIngredient: original, candidateIngredients },
	)
	const payload = unwrap(response.data)
	if (
		!isRecord(payload) ||
		payload.originalIngredient !== original ||
		!Array.isArray(payload.candidates) ||
		payload.candidates.length !== candidateIngredients.length
	) {
		throw new Error('The product graph pair identity response is invalid.')
	}
	return payload.candidates.map((entry, index) => {
		if (
			!isRecord(entry) ||
			entry.candidateIngredient !== candidateIngredients[index]
		) {
			throw new Error('The product graph pair order or candidate name changed.')
		}
		const value = entry.productGraphIdentity
		if (
			!isRecord(value) ||
			(value.status !== 'resolved' &&
				value.status !== 'unresolved' &&
				value.status !== 'ambiguous') ||
			(value.originalFoodId !== null &&
				(typeof value.originalFoodId !== 'string' ||
					!FOOD_ID.test(value.originalFoodId))) ||
			(value.candidateFoodId !== null &&
				(typeof value.candidateFoodId !== 'string' ||
					!FOOD_ID.test(value.candidateFoodId))) ||
			typeof value.sourceRelease !== 'string' ||
			value.sourceRelease !== EXPECTED_FOOD_CROSSWALK_RELEASE ||
			value.sourceFoodJsonSha256 !== EXPECTED_FOOD_CROSSWALK_SHA256
		) {
			throw new Error(
				'The product graph pair identity is not from the pinned crosswalk.',
			)
		}
		if (
			(value.status === 'resolved' &&
				(!value.originalFoodId || !value.candidateFoodId)) ||
			(value.status === 'unresolved' &&
				value.originalFoodId != null &&
				value.candidateFoodId != null) ||
			(value.status === 'ambiguous' &&
				(value.originalFoodId != null || value.candidateFoodId != null))
		) {
			throw new Error(
				'The product graph pair identity status contradicts its IDs.',
			)
		}
		return value as unknown as ProductGraphPairIdentity
	})
}

export async function getProductFoodComposition(
	foodId: string,
	signal?: AbortSignal,
) {
	if (!FOOD_ID.test(foodId))
		throw new Error('The selected source Food ID is invalid.')
	const endpoint = `${API_PREFIX}/knowledge/product/foods/${encodeURIComponent(foodId)}/compounds`
	const response = signal
		? await api.get(endpoint, { signal })
		: await api.get(endpoint)
	const payload = unwrap(response.data)
	const status = isRecord(payload) ? payload.status : undefined
	if (
		!isRecord(payload) ||
		(status !== 'AVAILABLE' &&
			status !== 'NO_ELIGIBLE_RELATION_UNKNOWN' &&
			status !== 'UNKNOWN_OR_OUT_OF_SCOPE') ||
		!Array.isArray(payload.compounds) ||
		typeof payload.filteredKnownRelationCount !== 'number' ||
		!Number.isSafeInteger(payload.filteredKnownRelationCount) ||
		payload.filteredKnownRelationCount < 0
	) {
		throw new Error('The product graph response is invalid.')
	}
	const food = payload.food
	if (
		food !== null &&
		(!isRecord(food) ||
			typeof food.id !== 'string' ||
			!FOOD_NODE_ID.test(food.id) ||
			typeof food.name !== 'string' ||
			!food.name.trim() ||
			food.type !== 'Food')
	) {
		throw new Error('The product graph returned an invalid Food node.')
	}
	if (
		food !== null &&
		isRecord(food) &&
		food.id !== `foodb:1.0:food-id:${foodId}`
	) {
		throw new Error(
			'The product graph returned a different Food ID than requested.',
		)
	}
	const compoundIds = new Set<string>()
	const compounds = payload.compounds.map(item => {
		if (
			!isRecord(item) ||
			typeof item.id !== 'string' ||
			!COMPOUND_NODE_ID.test(item.id) ||
			typeof item.name !== 'string' ||
			!item.name.trim() ||
			compoundIds.has(item.id) ||
			item.predicate !== 'has_compound' ||
			item.presence !== 'PRESENT' ||
			typeof item.contentRowSupport !== 'number' ||
			!Number.isSafeInteger(item.contentRowSupport) ||
			item.contentRowSupport < 1 ||
			typeof item.exportEligibleSupport !== 'number' ||
			!Number.isSafeInteger(item.exportEligibleSupport) ||
			item.exportEligibleSupport < 1 ||
			item.exportEligibleSupport > item.contentRowSupport
		) {
			throw new Error('The product graph returned an invalid source relation.')
		}
		compoundIds.add(item.id)
		return item as unknown as ProductFoodCompositionResponse['compounds'][number]
	})
	if (
		(status === 'AVAILABLE' && (!food || compounds.length === 0)) ||
		(status === 'NO_ELIGIBLE_RELATION_UNKNOWN' &&
			(!food || compounds.length > 0)) ||
		(status === 'UNKNOWN_OR_OUT_OF_SCOPE' &&
			(food !== null ||
				compounds.length > 0 ||
				payload.filteredKnownRelationCount !== 0))
	) {
		throw new Error(
			'The product graph status contradicts its typed source relations.',
		)
	}
	return {
		status: status as ProductFoodCompositionResponse['status'],
		provenance: provenance(payload.provenance),
		food: food as ProductFoodCompositionResponse['food'],
		compounds,
		filteredKnownRelationCount: payload.filteredKnownRelationCount,
	} satisfies ProductFoodCompositionResponse
}

export type ProductFoodPairEvidence =
	| {
			status: 'unresolved' | 'ambiguous' | 'unavailable'
			originalFoodId: string | null
			candidateFoodId: string | null
			sharedCompounds: []
	  }
	| {
			status: 'available'
			originalFoodId: string
			candidateFoodId: string
			originalName: string
			candidateName: string
			originalCompoundCount: number
			candidateCompoundCount: number
			provenance: ProductGraphProvenance
			sharedCompounds: Array<{ id: string; name: string }>
			overlapMayBeIncomplete?: boolean
	  }

const unavailablePair = (
	status: 'unresolved' | 'ambiguous' | 'unavailable',
	originalFoodId: string | null,
	candidateFoodId: string | null,
): ProductFoodPairEvidence => ({
	status,
	originalFoodId,
	candidateFoodId,
	sharedCompounds: [],
})

/**
 * Compare only an exact pair supplied by a trusted identity resolver. This
 * function never searches or maps ingredient display names to FooDB IDs.
 */
export async function getProductFoodPairEvidence(
	identity: ProductGraphPairIdentity | undefined,
	expectedOriginalName: string,
	expectedCandidateName: string,
	signal?: AbortSignal,
): Promise<ProductFoodPairEvidence> {
	if (!identity || identity.status === 'unresolved') {
		return unavailablePair(
			'unresolved',
			identity?.originalFoodId ?? null,
			identity?.candidateFoodId ?? null,
		)
	}
	if (identity.status === 'ambiguous') {
		return unavailablePair('ambiguous', null, null)
	}
	if (identity.status !== 'resolved') {
		return unavailablePair('unavailable', null, null)
	}
	const originalFoodId = identity.originalFoodId
	const candidateFoodId = identity.candidateFoodId
	if (
		typeof originalFoodId !== 'string' ||
		typeof candidateFoodId !== 'string' ||
		!FOOD_ID.test(originalFoodId) ||
		!FOOD_ID.test(candidateFoodId) ||
		originalFoodId === candidateFoodId
	) {
		return unavailablePair('unavailable', originalFoodId, candidateFoodId)
	}
	if (
		(identity.sourceRelease !== undefined &&
			identity.sourceRelease !== EXPECTED_FOOD_CROSSWALK_RELEASE) ||
		(identity.sourceFoodJsonSha256 !== undefined &&
			identity.sourceFoodJsonSha256 !== EXPECTED_FOOD_CROSSWALK_SHA256)
	)
		return unavailablePair('unavailable', originalFoodId, candidateFoodId)
	if (signal?.aborted) {
		return unavailablePair('unavailable', originalFoodId, candidateFoodId)
	}

	try {
		const [original, candidate] = await Promise.all([
			getProductFoodComposition(originalFoodId, signal),
			getProductFoodComposition(candidateFoodId, signal),
		])
		if (
			original.status !== 'AVAILABLE' ||
			candidate.status !== 'AVAILABLE' ||
			!original.food ||
			!candidate.food ||
			!matchesExactSourceName(
				original.food.name,
				identity.originalFoodName ?? expectedOriginalName,
			) ||
			!matchesExactSourceName(
				candidate.food.name,
				identity.candidateFoodName ?? expectedCandidateName,
			) ||
			original.provenance.manifestSha256 !== candidate.provenance.manifestSha256
		) {
			return unavailablePair('unavailable', originalFoodId, candidateFoodId)
		}

		const originalById = new Map<string, string>()
		for (const compound of original.compounds) {
			if (originalById.has(compound.id)) {
				return unavailablePair('unavailable', originalFoodId, candidateFoodId)
			}
			originalById.set(compound.id, compound.name)
		}
		const candidateById = new Map<string, string>()
		for (const compound of candidate.compounds) {
			if (candidateById.has(compound.id)) {
				return unavailablePair('unavailable', originalFoodId, candidateFoodId)
			}
			candidateById.set(compound.id, compound.name)
		}

		const sharedCompounds: Array<{ id: string; name: string }> = []
		for (const [id, name] of originalById) {
			const candidateName = candidateById.get(id)
			if (candidateName === undefined) continue
			if (candidateName !== name) {
				return unavailablePair('unavailable', originalFoodId, candidateFoodId)
			}
			sharedCompounds.push({ id, name })
		}
		sharedCompounds.sort((left, right) => left.id.localeCompare(right.id))

		return {
			status: 'available',
			originalFoodId,
			candidateFoodId,
			originalName: original.food.name,
			candidateName: candidate.food.name,
			originalCompoundCount: original.compounds.length,
			candidateCompoundCount: candidate.compounds.length,
			provenance: original.provenance,
			sharedCompounds,
			...((original.filteredKnownRelationCount > 0 ||
				candidate.filteredKnownRelationCount > 0) && {
				overlapMayBeIncomplete: true,
			}),
		}
	} catch {
		return unavailablePair('unavailable', originalFoodId, candidateFoodId)
	}
}

function matchesExactSourceName(sourceName: string, expectedName: string) {
	const normalize = (value: string) =>
		value.trim().replace(/\s+/g, ' ').toLowerCase()
	return normalize(sourceName) === normalize(expectedName)
}

export async function getProductCompoundFoods(
	compoundId: string,
	excludeFoodId: string,
) {
	const match = COMPOUND_NODE_ID.exec(compoundId)
	if (!match || !FOOD_ID.test(excludeFoodId)) {
		throw new Error('The selected source identity is invalid.')
	}
	const sourceId = match[1]
	const limit = 8
	const response = await api.get(
		`${API_PREFIX}/knowledge/product/compounds/${sourceId}/foods`,
		{ params: { limit, excludeFoodId } },
	)
	const payload = unwrap(response.data)
	if (
		!isRecord(payload) ||
		(payload.status !== 'AVAILABLE' &&
			payload.status !== 'NO_ELIGIBLE_RELATION_UNKNOWN' &&
			payload.status !== 'UNKNOWN_OR_OUT_OF_SCOPE') ||
		!Array.isArray(payload.foods) ||
		payload.foods.length > limit
	) {
		throw new Error('The compound traversal response is invalid.')
	}
	const returnedCompoundId = payload.compoundId
	if (
		returnedCompoundId !== null &&
		(typeof returnedCompoundId !== 'string' ||
			!COMPOUND_NODE_ID.test(returnedCompoundId))
	) {
		throw new Error('The compound traversal returned an invalid identity.')
	}
	if (
		payload.status !== 'UNKNOWN_OR_OUT_OF_SCOPE' &&
		returnedCompoundId !== compoundId
	) {
		throw new Error('The compound traversal returned a different compound ID.')
	}
	const foods = payload.foods.map(item => candidate(item))
	const ids = new Set<string>()
	for (const food of foods) {
		if (food.foodId === excludeFoodId || ids.has(food.foodId)) {
			throw new Error(
				'The compound traversal returned a duplicate or root Food.',
			)
		}
		ids.add(food.foodId)
	}
	if (
		(payload.status === 'AVAILABLE' && foods.length === 0) ||
		(payload.status === 'NO_ELIGIBLE_RELATION_UNKNOWN' && foods.length > 0) ||
		(payload.status === 'UNKNOWN_OR_OUT_OF_SCOPE' &&
			(returnedCompoundId !== null || foods.length > 0))
	) {
		throw new Error('The compound traversal status contradicts its relations.')
	}
	return {
		status: payload.status,
		provenance: provenance(payload.provenance),
		compoundId: returnedCompoundId as string | null,
		foods,
	} satisfies ProductCompoundFoodsResponse
}
