import {
	getGraphCompoundOverlap,
	getGraphData,
	getGraphEvidence,
	getGraphEvidenceSnapshot,
	getGraphNodeDetail,
	getLegacyIngredientGraphData,
	LEGACY_INGREDIENT_GRAPH_LIMIT,
	normalizeGraphEvidence,
	mergeGraphData,
	normalizeGraphData,
} from '../services/graphExplorerService'
import { aiApi, api } from '@/lib/axios'

jest.mock('@/lib/axios', () => ({
	api: { get: jest.fn() },
	aiApi: { get: jest.fn(), post: jest.fn() },
}))

beforeEach(() => {
	jest.clearAllMocks()
	delete process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED
})

describe('graph explorer data contract', () => {
	it('normalizes leader graph exports into the UI detail contract', () => {
		const graph = normalizeGraphData(
			{
				total_node_count: 16077,
				has_more: true,
				nodes: [
					{
						canonical_name: 'butter',
						name: 'Butter',
						category: 'fat',
						allergen_flags: ['milk'],
						compound_data: {
							primary_compounds: [
								{ name: 'butyric acid', concentration: 2.4, unit: 'mg/kg' },
							],
							flavor_profile: 'rich, creamy',
						},
						nutritionalSnapshot: { calories: 717, protein_g: 0.9 },
					},
					{ id: 'coconut-oil', name: 'Coconut Oil', category: 'fat' },
				],
				edges: [
					{
						source: 'butter',
						target: 'coconut-oil',
						type: 'substitution',
						confidence: 0.91,
						compound_overlap: 0.73,
						cook_validation_count: 42,
						technique_context: {
							works_for: ['baking'],
							not_recommended_for: ['frying'],
						},
					},
				],
			},
			'leader-api',
			{ rootId: 'butter' },
		)

		expect(graph.source).toBe('leader-api')
		expect(graph.totalNodeCount).toBe(16077)
		expect(graph.hasMore).toBe(true)
		expect(graph.nodes[0]).toMatchObject({
			id: 'butter',
			allergenFlags: ['milk'],
			nutrition: { calories: 717, proteinGrams: 0.9 },
		})
		expect(graph.nodes[0].compoundData?.primaryCompounds[0]).toEqual({
			name: 'butyric acid',
			concentration: 2.4,
			unit: 'mg/kg',
		})
		expect(graph.edges[0]).toMatchObject({
			compoundOverlap: 0.73,
			cookValidationCount: 42,
			techniqueContext: {
				worksFor: ['baking'],
				notRecommendedFor: ['frying'],
			},
		})
	})

	it('normalizes the numeric ids and edge labels from the verified Lead sample', () => {
		const graph = normalizeGraphData(
			{
				nodes: [
					{ id: 4, name: 'acai' },
					{ id: 5, name: 'acerola' },
				],
				edges: [{ source: 4, target: 5, type: 'substitutes', confidence: 0.8 }],
			},
			'leader-sample',
		)

		expect(graph.nodes.map(node => node.id)).toEqual(['4', '5'])
		expect(graph.edges[0]).toMatchObject({
			source: '4',
			target: '5',
			type: 'substitution',
		})
	})

	it('rejects graph payloads with missing or duplicate ingredient identities', () => {
		for (const nodes of [
			[{ id: '', name: 'Butter' }],
			[{ id: 'butter', name: '  ' }],
			[
				{ id: 'butter', name: 'Butter' },
				{ id: 'butter', name: 'Clarified Butter' },
			],
		]) {
			expect(() =>
				normalizeGraphData({ nodes, edges: [] }, 'leader-api'),
			).toThrow('invalid ingredient identity')
		}
	})

	it('rejects graph responses without node and edge arrays', () => {
		for (const graph of [{ edges: [] }, { nodes: [], edges: {} }]) {
			expect(() => normalizeGraphData(graph, 'leader-api')).toThrow(
				'ingredient graph response is invalid',
			)
		}
	})

	it('rejects unknown relationship types instead of labeling them as substitutions', () => {
		for (const type of [undefined, 'similar_to', 'subsitution']) {
			expect(() =>
				normalizeGraphData(
					{
						nodes: [
							{ id: 'butter', name: 'Butter' },
							{ id: 'coconut-oil', name: 'Coconut Oil' },
						],
						edges: [{ source: 'butter', target: 'coconut-oil', type }],
					},
					'leader-api',
				),
			).toThrow('unsupported relationship type')
		}
	})

	it('merges neighborhood pages without duplicate nodes or edges', () => {
		const base = normalizeGraphData(
			{
				nodes: [{ id: 'butter', name: 'Butter', category: 'fat' }],
				edges: [],
			},
			'leader-api',
		)
		const neighborhood = normalizeGraphData(
			{
				nodes: [
					{
						id: 'butter',
						name: 'Butter',
						category: 'fat',
						detailStatus: 'complete',
					},
					{ id: 'coconut-oil', name: 'Coconut Oil', category: 'fat' },
				],
				edges: [
					{
						source: 'butter',
						target: 'coconut-oil',
						type: 'substitution',
						confidence: 0.9,
					},
				],
			},
			'leader-api',
			{ rootId: 'butter' },
		)

		const merged = mergeGraphData(base, neighborhood)
		expect(merged.nodes).toHaveLength(2)
		expect(merged.nodes.find(node => node.id === 'butter')?.detailStatus).toBe(
			'complete',
		)
		expect(merged.edges).toHaveLength(1)
		expect(merged.loadedRootId).toBe('butter')
	})

	it('does not merge distinct edges whose IDs contain the edge-key delimiter', () => {
		const graph = normalizeGraphData(
			{
				nodes: [
					{ id: 'a:b', name: 'A:B' },
					{ id: 'c', name: 'C' },
					{ id: 'a', name: 'A' },
					{ id: 'b:c', name: 'B:C' },
				],
				edges: [
					{ source: 'a:b', target: 'c', type: 'substitution' },
					{ source: 'a', target: 'b:c', type: 'substitution' },
				],
			},
			'leader-api',
		)
		const merged = mergeGraphData(graph, {
			nodes: [],
			edges: [],
			source: 'leader-api',
		})

		expect(merged.edges).toHaveLength(2)
	})

	it('preserves the global hasMore flag after loading a neighborhood', () => {
		const base = normalizeGraphData(
			{ nodes: [{ id: 'butter', name: 'Butter' }], edges: [], hasMore: true },
			'leader-api',
		)
		const neighborhood = normalizeGraphData(
			{ nodes: [{ id: 'butter', name: 'Butter' }], edges: [], hasMore: false },
			'leader-api',
		)
		expect(mergeGraphData(base, neighborhood).hasMore).toBe(true)
	})

	it('keeps the focused neighborhood inside the 500-node render limit', () => {
		const base = normalizeGraphData(
			{
				nodes: Array.from({ length: 500 }, (_, index) => ({
					id: `ingredient-${index}`,
					name: `Ingredient ${index}`,
				})),
				edges: [
					{
						source: 'ingredient-0',
						target: 'ingredient-1',
						type: 'substitution',
					},
				],
			},
			'leader-api',
		)
		const addition = normalizeGraphData(
			{
				nodes: [
					{ id: 'ingredient-0', name: 'Ingredient 0' },
					{ id: 'new', name: 'New Ingredient' },
				],
				edges: [
					{ source: 'ingredient-0', target: 'new', type: 'substitution' },
				],
			},
			'leader-api',
		)

		const merged = mergeGraphData(base, addition)
		expect(merged.nodes).toHaveLength(500)
		expect(merged.nodes.map(node => node.id)).toContain('ingredient-0')
		expect(merged.nodes.map(node => node.id)).toContain('new')
		expect(merged.edges).toHaveLength(1)
		expect(merged.edges[0].target).toBe('new')
		expect(merged.hasMore).toBe(true)
	})

	it('bounds a large API response before it reaches the force layout', () => {
		const graph = normalizeGraphData(
			{
				totalNodeCount: 16077,
				nodes: [
					{ id: 'root', name: 'Root', category: 'ingredient' },
					{ id: 'one', name: 'One', category: 'ingredient' },
					{ id: 'two', name: 'Two', category: 'ingredient' },
				],
				edges: [
					{
						source: 'root',
						target: 'one',
						type: 'substitution',
						confidence: 0.8,
					},
					{
						source: 'root',
						target: 'two',
						type: 'substitution',
						confidence: 0.7,
					},
				],
			},
			'leader-api',
			{ rootId: 'root', limit: 2 },
		)

		expect(graph.nodes.map(node => node.id)).toEqual(['root', 'one'])
		expect(graph.edges).toHaveLength(1)
		expect(graph.totalNodeCount).toBe(16077)
		expect(graph.hasMore).toBe(true)
	})

	it('does not display out-of-range edge scores as confidence or overlap', () => {
		const graph = normalizeGraphData(
			{
				nodes: [
					{ id: 'a', name: 'A' },
					{ id: 'b', name: 'B' },
				],
				edges: [
					{
						source: 'a',
						target: 'b',
						type: 'substitution',
						confidence: 2,
						compoundOverlap: -1,
					},
				],
			},
			'leader-api',
		)
		expect(graph.edges[0].confidence).toBeUndefined()
		expect(graph.edges[0].compoundOverlap).toBeUndefined()
	})
})

describe('live graph API', () => {
	it('always reads the legacy route and retains only recorded substitution links', async () => {
		process.env.NEXT_PUBLIC_GRAPH_EXPLORER_MOCK = 'true'
		process.env.NEXT_PUBLIC_GRAPH_CANDIDATE_PREVIEW_ENABLED = 'true'
		;(api.get as jest.Mock).mockResolvedValue({
			data: {
				data: {
					nodes: [
						{ id: 'butter', name: 'Butter' },
						{ id: 'ghee', name: 'Ghee' },
						{ id: 'compound', name: 'Compound' },
					],
					edges: [
						{
							source: 'butter',
							target: 'ghee',
							type: 'substitution',
							context: 'cooking',
						},
						{
							source: 'butter',
							target: 'compound',
							type: 'chemical_similarity',
						},
						{ source: 'ghee', target: 'compound', type: 'co_occurrence' },
						{ source: 'butter', target: 'compound', type: 'has_compound' },
					],
					totalNodeCount: 92,
				},
			},
		})

		try {
			const result = await getLegacyIngredientGraphData({
				query: 'butter',
				limit: 500,
			})

			expect(api.get).toHaveBeenCalledWith(
				expect.stringMatching(/\/knowledge\/graph$/),
				{
					params: {
						root: undefined,
						q: 'butter',
						depth: 1,
						limit: LEGACY_INGREDIENT_GRAPH_LIMIT,
					},
				},
			)
			expect(result.source).toBe('leader-api')
			expect(result.totalNodeCount).toBe(92)
			expect(result.edges).toEqual([
				expect.objectContaining({
					source: 'butter',
					target: 'ghee',
					type: 'substitution',
					context: 'cooking',
				}),
			])
			expect(result.edges[0].source).toBe('butter')
		} finally {
			delete process.env.NEXT_PUBLIC_GRAPH_EXPLORER_MOCK
			delete process.env.NEXT_PUBLIC_GRAPH_CANDIDATE_PREVIEW_ENABLED
		}
	})

	it('rejects a missing legacy graph payload instead of presenting a synthetic empty graph', async () => {
		;(api.get as jest.Mock).mockResolvedValue({ data: { data: { nodes: [] } } })
		await expect(getLegacyIngredientGraphData()).rejects.toThrow(
			'The ingredient graph response is invalid.',
		)
	})

	it('sends a bounded remote search and unwraps the graph response', async () => {
		;(api.get as jest.Mock).mockResolvedValue({
			data: {
				data: {
					nodes: [{ id: 'peanut', name: 'Peanut' }],
					edges: [],
					totalNodeCount: 24,
					hasMore: true,
				},
			},
		})

		const result = await getGraphData({ query: 'pea', depth: 0, limit: 20 })

		expect(api.get).toHaveBeenCalledWith(
			expect.stringContaining('/knowledge/graph'),
			{ params: { root: undefined, q: 'pea', depth: 0, limit: 20 } },
		)
		expect(result.nodes[0].id).toBe('peanut')
		expect(result.totalNodeCount).toBe(24)
	})

	it('loads real ingredient details and only grounded official compounds', async () => {
		;(api.get as jest.Mock).mockResolvedValue({
			data: {
				data: {
					id: 'mongo-document-id',
					canonicalName: 'butter',
					name: 'Butter',
					allergenFlags: ['milk'],
				},
			},
		})
		;(aiApi.get as jest.Mock).mockResolvedValue({
			data: {
				success: true,
				data: { is_grounded: true, compounds: [{ name: 'butyric acid' }] },
			},
		})

		const node = await getGraphNodeDetail('butter')

		expect(node).toMatchObject({
			id: 'butter',
			allergenFlags: ['milk'],
			compoundData: {
				primaryCompounds: ['butyric acid'],
				source: 'FooDB official presence profile',
			},
		})
		expect(aiApi.get).toHaveBeenCalledWith('/api/v1/compound/profile/butter')
	})

	it('keeps ingredient detail when official compounds are unavailable', async () => {
		;(api.get as jest.Mock).mockResolvedValue({
			data: { data: { canonicalName: 'butter', name: 'Butter' } },
		})
		;(aiApi.get as jest.Mock).mockRejectedValue(
			new Error('index not installed'),
		)

		const node = await getGraphNodeDetail('butter')

		expect(node?.id).toBe('butter')
		expect(node?.compoundData).toBeUndefined()
	})

	it('does not request compounds for an ingredient the knowledge API did not find', async () => {
		;(api.get as jest.Mock).mockResolvedValue({
			data: { success: false, data: null },
		})
		expect(await getGraphNodeDetail('missing')).toBeUndefined()
		expect(aiApi.get).not.toHaveBeenCalled()
	})

	it('accepts only grounded pair overlap with a valid fraction', async () => {
		;(aiApi.post as jest.Mock)
			.mockResolvedValueOnce({
				data: {
					success: true,
					data: {
						is_compound_grounded: true,
						overlap_percentage: 0.42,
						overlap_semantics: 'Jaccard of official presence profiles',
					},
				},
			})
			.mockResolvedValueOnce({
				data: { is_compound_grounded: false, overlap_percentage: 0 },
			})
			.mockResolvedValueOnce({
				data: { is_compound_grounded: true, overlap_percentage: 2 },
			})

		expect(await getGraphCompoundOverlap('Butter', 'Coconut Oil')).toEqual({
			compoundOverlap: 0.42,
			compoundOverlapSemantics: 'Jaccard of official presence profiles',
		})
		expect(aiApi.post).toHaveBeenCalledWith('/api/v1/compound/analyze-pair', {
			original: 'Butter',
			substitute: 'Coconut Oil',
		})
		expect(await getGraphCompoundOverlap('Butter', 'Unknown')).toBeUndefined()
		expect(await getGraphCompoundOverlap('Butter', 'Invalid')).toBeUndefined()
	})

	it('keeps graph evidence disabled unless the explicit build flag is enabled', async () => {
		delete process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED
		expect(await getGraphEvidence('0', '1')).toBeUndefined()
		expect(api.get).not.toHaveBeenCalled()
	})

	const snapshotDigest = 'a'.repeat(64)
	const snapshotResponse = {
		contractVersion: 'graph-evidence-snapshot.v1',
		status: 'AVAILABLE',
		artifactIntegrity: {
			status: 'VERIFIED',
			expectedSha256: snapshotDigest,
			observedSha256: snapshotDigest,
		},
		center: { status: 'RESOLVED', requestedId: '1', canonicalId: '1' },
		snapshot: {
			stats: { totalNodes: 6633, totalEdges: 23185 },
			provenance: { manifestSha256: snapshotDigest },
		},
	}

	it('requests the monolith snapshot and returns its verified aggregate metadata', async () => {
		process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED = 'true'
		jest.mocked(api.get).mockResolvedValueOnce({ data: snapshotResponse })

		await expect(getGraphEvidenceSnapshot()).resolves.toEqual({
			manifestSha256: snapshotDigest,
			totalNodes: 6633,
			totalEdges: 23185,
		})
		expect(api.get).toHaveBeenCalledWith('/api/v1/graph/evidence/snapshot', {
			params: { centerIngredientId: '1', depth: 0, limit: 1 },
		})
	})

	it.each([
		['pair response version', { contractVersion: 'graph-evidence.v1' }],
		['typed refusal', { status: 'REFUSED' }],
		[
			'unverified integrity',
			{
				artifactIntegrity: {
					...snapshotResponse.artifactIntegrity,
					status: 'UNVERIFIED',
				},
			},
		],
		[
			'mismatched digests',
			{
				artifactIntegrity: {
					...snapshotResponse.artifactIntegrity,
					expectedSha256: 'b'.repeat(64),
				},
			},
		],
		[
			'mismatched provenance',
			{
				snapshot: {
					...snapshotResponse.snapshot,
					provenance: { manifestSha256: 'b'.repeat(64) },
				},
			},
		],
		[
			'mismatched center',
			{ center: { ...snapshotResponse.center, canonicalId: '2' } },
		],
		[
			'invalid totals',
			{
				snapshot: {
					...snapshotResponse.snapshot,
					stats: { totalNodes: -1, totalEdges: 0 },
				},
			},
		],
	])('omits an evidence artifact footer for %s', async (_label, overrides) => {
		process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED = 'true'
		jest
			.mocked(api.get)
			.mockResolvedValueOnce({ data: { ...snapshotResponse, ...overrides } })
		await expect(getGraphEvidenceSnapshot()).resolves.toBeUndefined()
	})

	it('does not request or return a live evidence snapshot in mock mode', async () => {
		process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED = 'true'
		process.env.NEXT_PUBLIC_GRAPH_EXPLORER_MOCK = 'true'
		try {
			await expect(getGraphEvidenceSnapshot()).resolves.toBeUndefined()
			expect(api.get).not.toHaveBeenCalled()
		} finally {
			delete process.env.NEXT_PUBLIC_GRAPH_EXPLORER_MOCK
		}
	})

	it('reads typed unavailable evidence from the backend refusal response', async () => {
		process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED = 'true'
		const unavailable = {
			contractVersion: 'graph-evidence.v1',
			status: 'UNAVAILABLE',
			unavailableReason: 'IDENTITY_UNKNOWN',
		}
		;(api.get as jest.Mock).mockResolvedValueOnce({
			data: {
				success: true,
				statusCode: 503,
				message: 'Request completed',
				data: unavailable,
			},
		})

		expect(await getGraphEvidence('12', '34')).toEqual(unavailable)
		const [, request] = (api.get as jest.Mock).mock.calls[0]
		expect(api.get).toHaveBeenCalledWith(
			'/api/v1/graph/evidence',
			expect.objectContaining({
				params: { sourceIngredientId: '12', candidateIngredientId: '34' },
				validateStatus: expect.any(Function),
			}),
		)
		expect(request.validateStatus(503)).toBe(true)
		expect(request.validateStatus(401)).toBe(false)
		expect(request.validateStatus(500)).toBe(false)
	})

	it('only exposes available graph evidence with a matching verified fingerprint and abstention', () => {
		const hash = 'a'.repeat(64)
		const available = normalizeGraphEvidence({
			contractVersion: 'graph-evidence.v1',
			status: 'AVAILABLE',
			artifactIntegrity: {
				status: 'VERIFIED',
				expectedSha256: hash,
				observedSha256: hash,
			},
			evidence: {
				identityResolution: {
					status: 'RESOLVED',
					requestedSourceIngredientId: '12',
					sourceIngredientId: '12',
					requestedCandidateIngredientId: '34',
					candidateIngredientId: '34',
				},
				trainPairEvidence: {
					seenInTrain: true,
					trainCount: 2,
					unit: 'TRAIN_PAIRS',
				},
				calibration: { status: 'no_guarantee' },
				decision: { decision: 'ABSTAIN', reason: 'No approved decision rule.' },
			},
		})

		expect(available.status).toBe('AVAILABLE')
		expect(available.artifactIntegrity?.observedSha256).toBe(hash)
		expect(available.evidence?.decision?.decision).toBe('ABSTAIN')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: 'b'.repeat(64),
				},
			}),
		).toThrow('The graph evidence artifact fingerprint is invalid.')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: { status: 'RESOLVED' },
					trainPairEvidence: {
						seenInTrain: true,
						trainCount: 2,
						unit: 'TRAIN_PAIRS',
					},
					calibration: { status: 'ok' },
					decision: { decision: 'SHOW' },
				},
			}),
		).toThrow('response is incomplete')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: { status: 'UNKNOWN' },
					trainPairEvidence: { seenInTrain: true, trainCount: 2 },
					calibration: { status: 'ok' },
					decision: { decision: 'ABSTAIN' },
				},
			}),
		).toThrow('response is incomplete')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: { status: 'RESOLVED' },
					trainPairEvidence: { seenInTrain: false, trainCount: 2 },
					calibration: { status: 'ok' },
					decision: { decision: 'ABSTAIN' },
				},
			}),
		).toThrow('response is incomplete')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: {
						status: 'RESOLVED',
						requestedSourceIngredientId: '12',
						sourceIngredientId: 'different-source',
						requestedCandidateIngredientId: '34',
						candidateIngredientId: 'different-candidate',
					},
					trainPairEvidence: { seenInTrain: true, trainCount: 2 },
					calibration: { status: 'ok' },
					decision: { decision: 'ABSTAIN' },
				},
			}),
		).toThrow('response is incomplete')
		expect(() =>
			normalizeGraphEvidence({
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: {
						status: 'RESOLVED',
						requestedSourceIngredientId: '12',
						sourceIngredientId: '12',
						requestedCandidateIngredientId: '34',
						candidateIngredientId: '34',
					},
					trainPairEvidence: {
						seenInTrain: true,
						trainCount: 2,
						unit: 'PAIR_ROWS',
					},
					calibration: { status: 'ok' },
					decision: { decision: 'ABSTAIN' },
				},
			}),
		).toThrow('response is incomplete')
	})

	it('rejects available evidence returned for a different requested pair', async () => {
		process.env.NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED = 'true'
		const hash = 'a'.repeat(64)
		;(api.get as jest.Mock).mockResolvedValueOnce({
			data: {
				contractVersion: 'graph-evidence.v1',
				status: 'AVAILABLE',
				artifactIntegrity: {
					status: 'VERIFIED',
					expectedSha256: hash,
					observedSha256: hash,
				},
				evidence: {
					identityResolution: {
						status: 'RESOLVED',
						requestedSourceIngredientId: 'other-source',
						sourceIngredientId: 'other-source',
						requestedCandidateIngredientId: 'other-candidate',
						candidateIngredientId: 'other-candidate',
					},
					trainPairEvidence: {
						seenInTrain: true,
						trainCount: 2,
						unit: 'TRAIN_PAIRS',
					},
					calibration: { status: 'no_guarantee' },
					decision: { decision: 'ABSTAIN' },
				},
			},
		})

		await expect(getGraphEvidence('12', '34')).rejects.toThrow(
			'does not match the requested ingredient pair',
		)
	})
})
