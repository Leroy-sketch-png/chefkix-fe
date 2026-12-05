import { api } from '@/lib/axios'
import { API_PREFIX } from '@/constants'
import {
	getProductCompoundFoods,
	getProductFoodComposition,
	PRODUCT_GRAPH_EDGES_SHA256,
	PRODUCT_GRAPH_MANIFEST_SHA256,
	PRODUCT_GRAPH_NODES_SHA256,
	searchProductFoods,
} from '../services/productGraphService'

jest.mock('@/lib/axios', () => ({
	api: { get: jest.fn() },
	aiApi: { get: jest.fn(), post: jest.fn() },
}))

const provenance = {
	manifestSha256: PRODUCT_GRAPH_MANIFEST_SHA256,
	nodesSha256: PRODUCT_GRAPH_NODES_SHA256,
	edgesSha256: PRODUCT_GRAPH_EDGES_SHA256,
	source: 'FooDB 1.0',
	releaseDate: '2020-04-07',
	license: 'CC BY-NC 4.0',
	scope: 'Top-255 profile scope; export-eligible edges only',
	interpretation:
		'Missing relations are unknown; presence is not quantity or substitution evidence.',
}

beforeEach(() => jest.clearAllMocks())

it('uses the product-only endpoint and verifies pinned search provenance', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: { provenance, foods: [{ foodId: '42', name: 'Apple' }] },
		},
	})

	await expect(searchProductFoods('apple')).resolves.toEqual({
		provenance,
		foods: [{ foodId: '42', name: 'Apple' }],
	})
	expect(api.get).toHaveBeenCalledWith(
		`${API_PREFIX}/knowledge/product/foods`,
		{
			params: { q: 'apple', limit: 10 },
		},
	)
})

it('rejects a response from a different manifest instead of accepting a graph substitute', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: {
				provenance: { ...provenance, manifestSha256: '0'.repeat(64) },
				foods: [],
			},
		},
	})

	await expect(searchProductFoods('apple')).rejects.toThrow(
		'did not match its pinned source manifest',
	)
})

it('keeps filtered or missing relations explicitly unknown', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: {
				status: 'NO_ELIGIBLE_RELATION_UNKNOWN',
				provenance,
				food: { id: 'foodb:1.0:food-id:42', name: 'Apple', type: 'Food' },
				compounds: [],
				filteredKnownRelationCount: 3,
			},
		},
	})

	await expect(getProductFoodComposition('42')).resolves.toMatchObject({
		status: 'NO_ELIGIBLE_RELATION_UNKNOWN',
		filteredKnownRelationCount: 3,
		compounds: [],
	})
	expect(api.get).toHaveBeenCalledWith(
		`${API_PREFIX}/knowledge/product/foods/42/compounds`,
	)
})

it('rejects composition data for a different Food ID than requested', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: {
				status: 'AVAILABLE',
				provenance,
				food: { id: 'foodb:1.0:food-id:84', name: 'Avocado', type: 'Food' },
				compounds: [
					{
						id: 'foodb:1.0:compound-id:9',
						name: 'Example compound',
						predicate: 'has_compound',
						presence: 'PRESENT',
						contentRowSupport: 2,
						exportEligibleSupport: 2,
					},
				],
				filteredKnownRelationCount: 0,
			},
		},
	})

	await expect(getProductFoodComposition('42')).rejects.toThrow(
		'different Food ID than requested',
	)
})

it('rejects contradictory status and data rather than converting it into an empty graph', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: {
				status: 'UNKNOWN_OR_OUT_OF_SCOPE',
				provenance,
				food: { id: 'foodb:1.0:food-id:42', name: 'Apple', type: 'Food' },
				compounds: [],
				filteredKnownRelationCount: 0,
			},
		},
	})

	await expect(getProductFoodComposition('42')).rejects.toThrow(
		'contradicts its typed source relations',
	)
})

it('requests capped compound neighbors with exact pinned provenance and root exclusion', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			data: {
				status: 'AVAILABLE',
				provenance,
				compoundId: 'foodb:1.0:compound-id:9',
				foods: [{ foodId: '84', name: 'Pear' }],
			},
		},
	})
	await expect(
		getProductCompoundFoods('foodb:1.0:compound-id:9', '42'),
	).resolves.toEqual({
		status: 'AVAILABLE',
		provenance,
		compoundId: 'foodb:1.0:compound-id:9',
		foods: [{ foodId: '84', name: 'Pear' }],
	})
	expect(api.get).toHaveBeenCalledWith(
		`${API_PREFIX}/knowledge/product/compounds/9/foods`,
		{ params: { limit: 8, excludeFoodId: '42' } },
	)
})

it('rejects wrong compound identity, wrong provenance, root IDs, duplicates and over-cap payloads', async () => {
	const valid = {
		status: 'AVAILABLE',
		provenance,
		compoundId: 'foodb:1.0:compound-id:9',
		foods: [{ foodId: '84', name: 'Pear' }],
	}
	for (const payload of [
		{ ...valid, compoundId: 'foodb:1.0:compound-id:10' },
		{ ...valid, provenance: { ...provenance, nodesSha256: '0'.repeat(64) } },
		{ ...valid, foods: [{ foodId: '42', name: 'Rice' }] },
		{
			...valid,
			foods: [
				{ foodId: '84', name: 'Pear' },
				{ foodId: '84', name: 'Pear' },
			],
		},
		{
			...valid,
			foods: Array.from({ length: 9 }, (_, index) => ({
				foodId: String(index + 100),
				name: `Food ${index}`,
			})),
		},
	]) {
		jest.mocked(api.get).mockResolvedValueOnce({ data: payload })
		await expect(
			getProductCompoundFoods('foodb:1.0:compound-id:9', '42'),
		).rejects.toThrow()
	}
})

it('keeps unknown and no-eligible traversal statuses explicit and consistent', async () => {
	jest.mocked(api.get).mockResolvedValueOnce({
		data: {
			status: 'UNKNOWN_OR_OUT_OF_SCOPE',
			provenance,
			compoundId: null,
			foods: [],
		},
	})
	await expect(
		getProductCompoundFoods('foodb:1.0:compound-id:9', '42'),
	).resolves.toMatchObject({
		status: 'UNKNOWN_OR_OUT_OF_SCOPE',
		compoundId: null,
	})

	jest.mocked(api.get).mockResolvedValueOnce({
		data: {
			status: 'NO_ELIGIBLE_RELATION_UNKNOWN',
			provenance,
			compoundId: 'foodb:1.0:compound-id:9',
			foods: [],
		},
	})
	await expect(
		getProductCompoundFoods('foodb:1.0:compound-id:9', '42'),
	).resolves.toMatchObject({
		status: 'NO_ELIGIBLE_RELATION_UNKNOWN',
		foods: [],
	})
})
