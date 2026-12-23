import { api } from '@/lib/axios'
import { API_PREFIX } from '@/constants'
import {
	getProductCompoundFoods,
	getProductFoodComposition,
	PRODUCT_GRAPH_EDGES_SHA256,
	PRODUCT_GRAPH_MANIFEST_SHA256,
	PRODUCT_GRAPH_NODES_SHA256,
	getProductFoodPairEvidence,
	resolveProductGraphPairIdentities,
	searchProductFoods,
} from '../services/productGraphService'

jest.mock('@/lib/axios', () => ({
	api: { get: jest.fn(), post: jest.fn() },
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

const foodComposition = (
	foodId: string,
	name: string,
	compounds: Array<{ id: string; name: string }>,
) => ({
	data: {
		success: true,
		data: {
			status: 'AVAILABLE',
			provenance,
			food: { id: `foodb:1.0:food-id:${foodId}`, name, type: 'Food' },
			compounds: compounds.map(compound => ({
				...compound,
				predicate: 'has_compound',
				presence: 'PRESENT',
				contentRowSupport: 1,
				exportEligibleSupport: 1,
			})),
			filteredKnownRelationCount: 0,
		},
	},
})

beforeEach(() => jest.clearAllMocks())

it('resolves cooking proposals only through the exact pinned pair crosswalk', async () => {
	const resolved = {
		status: 'resolved',
		originalFoodId: '667',
		originalFoodName: 'Butter',
		originalFoodPublicId: 'FOOD00648',
		candidateFoodId: '973',
		candidateFoodName: 'Coconut oil',
		candidateFoodPublicId: 'FOOD00941',
		sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
		sourceFoodJsonSha256:
			'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
	}
	const unresolved = {
		...resolved,
		status: 'unresolved',
		candidateFoodId: null,
		candidateFoodName: null,
		candidateFoodPublicId: null,
	}
	jest.mocked(api.post).mockResolvedValue({
		data: {
			success: true,
			data: {
				originalIngredient: 'butter',
				candidates: [
					{
						candidateIngredient: 'coconut oil',
						productGraphIdentity: resolved,
					},
					{ candidateIngredient: 'ghee', productGraphIdentity: unresolved },
				],
			},
		},
	})

	await expect(
		resolveProductGraphPairIdentities('butter', ['coconut oil', 'ghee']),
	).resolves.toMatchObject([
		{ status: 'resolved', originalFoodId: '667', candidateFoodId: '973' },
		{ status: 'unresolved', originalFoodId: '667', candidateFoodId: null },
	])
	expect(api.post).toHaveBeenCalledWith(
		`${API_PREFIX}/knowledge/product/pair-identities`,
		{
			originalIngredient: 'butter',
			candidateIngredients: ['coconut oil', 'ghee'],
		},
	)
})

it('preserves independent FooDB states for mixed English and Vietnamese labels', async () => {
	const resolved = {
		status: 'resolved',
		originalFoodId: '334',
		originalFoodName: 'Chicken',
		originalFoodPublicId: 'FOOD00329',
		candidateFoodId: '125',
		candidateFoodName: 'Rice',
		candidateFoodPublicId: 'FOOD00125',
		sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
		sourceFoodJsonSha256:
			'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
	}
	const unresolved = {
		...resolved,
		status: 'unresolved',
		originalFoodId: null,
		originalFoodName: null,
		originalFoodPublicId: null,
		candidateFoodId: null,
		candidateFoodName: null,
		candidateFoodPublicId: null,
	}
	const ambiguous = {
		...unresolved,
		status: 'ambiguous',
	}
	jest.mocked(api.post).mockResolvedValue({
		data: {
			success: true,
			data: {
				originalIngredient: 'chicken',
				candidates: [
					{ candidateIngredient: 'rice', productGraphIdentity: resolved },
					{ candidateIngredient: 'gạo', productGraphIdentity: unresolved },
					{ candidateIngredient: 'cơm', productGraphIdentity: ambiguous },
				],
			},
		},
	})

	await expect(
		resolveProductGraphPairIdentities('chicken', ['rice', 'gạo', 'cơm']),
	).resolves.toEqual([resolved, unresolved, ambiguous])
})

it('rejects an ambiguous state that smuggles in a FooDB ID', async () => {
	jest.mocked(api.post).mockResolvedValue({
		data: {
			success: true,
			data: {
				originalIngredient: 'chicken',
				candidates: [
					{
						candidateIngredient: 'gạo',
						productGraphIdentity: {
							status: 'ambiguous',
							originalFoodId: '334',
							candidateFoodId: null,
							sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
							sourceFoodJsonSha256:
								'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
						},
					},
				],
			},
		},
	})

	await expect(
		resolveProductGraphPairIdentities('chicken', ['gạo']),
	).rejects.toThrow('status contradicts its IDs')
})

it('rejects a pair response that changes the proposed candidate label', async () => {
	jest.mocked(api.post).mockResolvedValue({
		data: {
			success: true,
			data: {
				originalIngredient: 'lemon',
				candidates: [
					{
						candidateIngredient: 'lime',
						productGraphIdentity: {
							status: 'resolved',
							originalFoodId: '54',
							candidateFoodId: '53',
							sourceRelease: 'FooDB 1.0 JSON 2020-04-07',
							sourceFoodJsonSha256:
								'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
						},
					},
				],
			},
		},
	})

	await expect(
		resolveProductGraphPairIdentities('lemon', ['lime juice']),
	).rejects.toThrow('order or candidate name changed')
})

it('loads a fixed-ID Butter/Coconut oil fixture and intersects by source compound ID', async () => {
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(
			foodComposition('667', 'Butter', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
				{ id: 'foodb:1.0:compound-id:1', name: 'Shared name, different ID' },
			]),
		)
		.mockResolvedValueOnce(
			foodComposition('973', 'Coconut oil', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
				{ id: 'foodb:1.0:compound-id:2', name: 'Shared name, different ID' },
			]),
		)

	const result = await getProductFoodPairEvidence(
		{
			status: 'resolved',
			originalFoodId: '667',
			candidateFoodId: '973',
		},
		'Butter',
		'Coconut oil',
	)

	expect(result).toMatchObject({
		status: 'available',
		originalFoodId: '667',
		candidateFoodId: '973',
		sharedCompounds: [
			{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
		],
	})
	expect(api.get).toHaveBeenNthCalledWith(
		1,
		`${API_PREFIX}/knowledge/product/foods/667/compounds`,
	)
	expect(api.get).toHaveBeenNthCalledWith(
		2,
		`${API_PREFIX}/knowledge/product/foods/973/compounds`,
	)
})

it('passes cancellation to both source composition requests', async () => {
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(
			foodComposition('667', 'Butter', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)
		.mockResolvedValueOnce(
			foodComposition('973', 'Coconut oil', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)
	const signal = new AbortController().signal

	await getProductFoodPairEvidence(
		{ status: 'resolved', originalFoodId: '667', candidateFoodId: '973' },
		'Butter',
		'Coconut oil',
		signal,
	)

	expect(api.get).toHaveBeenNthCalledWith(
		1,
		`${API_PREFIX}/knowledge/product/foods/667/compounds`,
		{ signal },
	)
	expect(api.get).toHaveBeenNthCalledWith(
		2,
		`${API_PREFIX}/knowledge/product/foods/973/compounds`,
		{ signal },
	)
})

it('does not request source compositions when already aborted', async () => {
	const controller = new AbortController()
	controller.abort()

	await expect(
		getProductFoodPairEvidence(
			{ status: 'resolved', originalFoodId: '667', candidateFoodId: '973' },
			'Butter',
			'Coconut oil',
			controller.signal,
		),
	).resolves.toMatchObject({ status: 'unavailable', sharedCompounds: [] })
	expect(api.get).not.toHaveBeenCalled()
})

it('uses crosswalk official FooDB names when scan labels are graph aliases', async () => {
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(
			foodComposition('54', 'Lemon', [
				{ id: 'foodb:1.0:compound-id:10', name: 'Citric acid' },
			]),
		)
		.mockResolvedValueOnce(
			foodComposition('53', 'Lime', [
				{ id: 'foodb:1.0:compound-id:10', name: 'Citric acid' },
			]),
		)

	await expect(
		getProductFoodPairEvidence(
			{
				status: 'resolved',
				originalFoodId: '54',
				originalFoodName: 'Lemon',
				candidateFoodId: '53',
				candidateFoodName: 'Lime',
			},
			'lemon juice',
			'fresh lime',
		),
	).resolves.toMatchObject({
		status: 'available',
		originalName: 'Lemon',
		candidateName: 'Lime',
		sharedCompounds: [{ id: 'foodb:1.0:compound-id:10', name: 'Citric acid' }],
	})
})

it.each([
	[
		'unresolved',
		{ status: 'unresolved', originalFoodId: null, candidateFoodId: null },
	],
	[
		'ambiguous',
		{ status: 'ambiguous', originalFoodId: null, candidateFoodId: null },
	],
] as const)(
	'does not query FooDB for an %s pair identity',
	async (_label, identity) => {
		await expect(
			getProductFoodPairEvidence(identity, 'Butter', 'Coconut oil'),
		).resolves.toMatchObject({ status: identity.status, sharedCompounds: [] })
		expect(api.get).not.toHaveBeenCalled()
	},
)

it('withholds evidence when a fixed ID returns a different Food name or identity', async () => {
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(
			foodComposition('667', 'Butter substitute', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)
		.mockResolvedValueOnce(
			foodComposition('973', 'Coconut oil', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)

	await expect(
		getProductFoodPairEvidence(
			{
				status: 'resolved',
				originalFoodId: '667',
				candidateFoodId: '973',
			},
			'Butter',
			'Coconut oil',
		),
	).resolves.toMatchObject({ status: 'unavailable', sharedCompounds: [] })
})

it('withholds evidence when the source API returns a different Food ID than requested', async () => {
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(
			foodComposition('999', 'Butter', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)
		.mockResolvedValueOnce(
			foodComposition('973', 'Coconut oil', [
				{ id: 'foodb:1.0:compound-id:565', name: 'alpha-Tocopherol' },
			]),
		)

	await expect(
		getProductFoodPairEvidence(
			{
				status: 'resolved',
				originalFoodId: '667',
				candidateFoodId: '973',
			},
			'Butter',
			'Coconut oil',
		),
	).resolves.toMatchObject({ status: 'unavailable', sharedCompounds: [] })
})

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

it('maps only reviewed Vietnamese labels to canonical search queries and preserves the typed label', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			success: true,
			data: { provenance, foods: [{ foodId: '334', name: 'Chicken' }] },
		},
	})

	await expect(searchProductFoods(' thịt  gà ')).resolves.toEqual({
		provenance,
		foods: [
			{
				foodId: '334',
				name: 'Chicken',
				matchedAlias: { typedLabel: 'thịt gà', canonicalQuery: 'chicken' },
			},
		],
	})
	expect(api.get).toHaveBeenCalledWith(
		`${API_PREFIX}/knowledge/product/foods`,
		{ params: { q: 'chicken', limit: 10 } },
	)
})

it('does not translate bare or cooked Vietnamese forms', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: { success: true, data: { provenance, foods: [] } },
	})

	await searchProductFoods('gà')
	await searchProductFoods('cơm')

	expect(api.get).toHaveBeenNthCalledWith(
		1,
		`${API_PREFIX}/knowledge/product/foods`,
		{ params: { q: 'gà', limit: 10 } },
	)
	expect(api.get).toHaveBeenNthCalledWith(
		2,
		`${API_PREFIX}/knowledge/product/foods`,
		{ params: { q: 'cơm', limit: 10 } },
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
it('refuses duplicate compounds for Explorer composition as well as pairs', async () => {
	const duplicate = { id: 'foodb:1.0:compound-id:10', name: 'Citric acid' }
	jest
		.mocked(api.get)
		.mockResolvedValue(foodComposition('54', 'Lemon', [duplicate, duplicate]))
	await expect(getProductFoodComposition('54')).rejects.toThrow(
		'invalid source relation',
	)
})
it.each(['', '   '])('refuses blank compound names %s', async name => {
	jest
		.mocked(api.get)
		.mockResolvedValue(
			foodComposition('54', 'Lemon', [
				{ id: 'foodb:1.0:compound-id:10', name },
			]),
		)
	await expect(getProductFoodComposition('54')).rejects.toThrow(
		'invalid source relation',
	)
})
it.each([NaN, Infinity, 1.5])(
	'rejects a noninteger search limit %s without a request',
	async limit => {
		await expect(searchProductFoods('lemon', limit)).rejects.toThrow()
		expect(api.get).not.toHaveBeenCalled()
	},
)
it('refuses duplicated search identities and responses over the requested limit', async () => {
	jest.mocked(api.get).mockResolvedValue({
		data: {
			data: {
				provenance,
				foods: [
					{ foodId: '54', name: 'Lemon' },
					{ foodId: '54', name: 'Other' },
				],
			},
		},
	})
	await expect(searchProductFoods('lemon', 2)).rejects.toThrow('duplicate Food')
	await expect(searchProductFoods('lemon', 1)).rejects.toThrow(
		'search response is invalid',
	)
})
it('retains source incompleteness on the exact pair, including zero returned overlap', async () => {
	const original = foodComposition('54', 'Lemon', [
		{ id: 'foodb:1.0:compound-id:10', name: 'Citric acid' },
	])
	original.data.data.filteredKnownRelationCount = 1
	const candidate = foodComposition('53', 'Lime', [
		{ id: 'foodb:1.0:compound-id:11', name: 'Other acid' },
	])
	jest
		.mocked(api.get)
		.mockResolvedValueOnce(original)
		.mockResolvedValueOnce(candidate)
	await expect(
		getProductFoodPairEvidence(
			{ status: 'resolved', originalFoodId: '54', candidateFoodId: '53' },
			'Lemon',
			'Lime',
		),
	).resolves.toMatchObject({
		status: 'available',
		sharedCompounds: [],
		overlapMayBeIncomplete: true,
	})
})
it.each([
	{ sourceRelease: 'different release' },
	{ sourceFoodJsonSha256: '0'.repeat(64) },
])(
	'withholds a pair with contradictory source identity metadata %s',
	async metadata => {
		await expect(
			getProductFoodPairEvidence(
				{
					status: 'resolved',
					originalFoodId: '54',
					candidateFoodId: '53',
					...metadata,
				},
				'Lemon',
				'Lime',
			),
		).resolves.toMatchObject({ status: 'unavailable', sharedCompounds: [] })
		expect(api.get).not.toHaveBeenCalled()
	},
)
