import { api } from '@/lib/axios'
import { API_PREFIX } from '@/constants'
import type {
	ProductFoodCandidate,
	ProductFoodCompositionResponse,
	ProductFoodSearchResponse,
	ProductCompoundFoodsResponse,
	ProductGraphProvenance,
} from '../types/productGraph'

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
	const term = query.trim()
	if (!term || term.length > 120 || limit < 1 || limit > 20) {
		throw new Error('Enter a food name to search the source graph.')
	}
	const response = await api.get(`${API_PREFIX}/knowledge/product/foods`, {
		params: { q: term, limit },
	})
	const payload = unwrap(response.data)
	if (!isRecord(payload) || !Array.isArray(payload.foods)) {
		throw new Error('The product graph search response is invalid.')
	}
	return {
		provenance: provenance(payload.provenance),
		foods: payload.foods.map(candidate),
	} satisfies ProductFoodSearchResponse
}

export async function getProductFoodComposition(foodId: string) {
	if (!FOOD_ID.test(foodId))
		throw new Error('The selected source Food ID is invalid.')
	const response = await api.get(
		`${API_PREFIX}/knowledge/product/foods/${encodeURIComponent(foodId)}/compounds`,
	)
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
	const compounds = payload.compounds.map(item => {
		if (
			!isRecord(item) ||
			typeof item.id !== 'string' ||
			!COMPOUND_NODE_ID.test(item.id) ||
			typeof item.name !== 'string' ||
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
