import {
	getGraphEvidence,
	getGraphEvidenceSnapshot,
} from '../services/graphExplorerService'
import { getProductFoodComposition } from '../services/productGraphService'
import {
	loadM03ResearchPair,
	M03_SOURCE_PINS,
} from '../services/localResearchEvidence'
import { isLocalM03ResearchEnabled } from '../services/localResearchGate'

jest.mock('../services/graphExplorerService', () => ({
	getGraphEvidence: jest.fn(),
	getGraphEvidenceSnapshot: jest.fn(),
}))
jest.mock('../services/productGraphService', () => ({
	getProductFoodComposition: jest.fn(),
	PRODUCT_GRAPH_MANIFEST_SHA256:
		'a187fe108dc2e716169344f3cb120c881a8e481b923351acfd49881cf5a6a01f',
}))

const foodComposition = (id: string, compoundIds: string[]) => ({
	status: 'AVAILABLE' as const,
	provenance: {
		manifestSha256: M03_SOURCE_PINS.foodbGraphManifestSha256,
		nodesSha256: 'n',
		edgesSha256: 'e',
		source: 'FooDB 1.0' as const,
		releaseDate: '2020-04-07' as const,
		license: 'CC BY-NC 4.0' as const,
		scope: 'Top-255 profile scope; export-eligible edges only',
		interpretation:
			'Missing relations are unknown; presence is not quantity or substitution evidence.',
	},
	food: {
		id: `foodb:1.0:food-id:${id}`,
		name: id === '667' ? 'Butter' : 'Coconut oil',
		type: 'Food' as const,
	},
	compounds: compoundIds.map((compoundId, index) => ({
		id: `foodb:1.0:compound-id:${compoundId}`,
		name: `compound ${index}`,
		predicate: 'has_compound' as const,
		presence: 'PRESENT' as const,
		contentRowSupport: 1,
		exportEligibleSupport: 1,
	})),
	filteredKnownRelationCount: 0,
})

describe('local M-03 research join', () => {
	beforeEach(() => jest.clearAllMocks())

	it('joins only the exact approved directed endpoints against both pinned sources', async () => {
		jest
			.mocked(getProductFoodComposition)
			.mockResolvedValueOnce(foodComposition('667', ['1', '2', '3']))
			.mockResolvedValueOnce(foodComposition('973', ['2', '3', '4']))
		jest.mocked(getGraphEvidenceSnapshot).mockResolvedValue({
			manifestSha256: M03_SOURCE_PINS.t395ManifestSha256,
			totalNodes: 6633,
			totalEdges: 23185,
		})
		jest.mocked(getGraphEvidence).mockResolvedValue({
			contractVersion: 'graph-evidence.v1',
			status: 'AVAILABLE',
			artifactIntegrity: { status: 'VERIFIED' },
			evidence: {
				identityResolution: {
					status: 'RESOLVED',
					requestedSourceIngredientId: '726',
					sourceIngredientId: '726',
					requestedCandidateIngredientId: '1351',
					candidateIngredientId: '1351',
				},
				trainPairEvidence: {
					unit: 'TRAIN_PAIRS',
					seenInTrain: true,
					trainCount: 106,
				},
			},
		})

		await expect(loadM03ResearchPair('667', '973')).resolves.toMatchObject({
			status: 'available',
			trainCount: 106,
			sharedCompoundCount: 2,
		})
		expect(getGraphEvidence).toHaveBeenCalledWith('726', '1351')
		expect(getProductFoodComposition).toHaveBeenNthCalledWith(1, '667')
		expect(getProductFoodComposition).toHaveBeenNthCalledWith(2, '973')
	})

	it('refuses out-of-allowlist or reversed pairs before requesting either source', async () => {
		await expect(loadM03ResearchPair('667', '941')).resolves.toEqual({
			status: 'refused',
			reason: 'PAIR_NOT_ALLOWLISTED',
		})
		await expect(loadM03ResearchPair('973', '667')).resolves.toMatchObject({
			status: 'refused',
		})
		expect(getGraphEvidence).not.toHaveBeenCalled()
		expect(getProductFoodComposition).not.toHaveBeenCalled()
	})

	it('fails closed when source pins disagree or a T395 endpoint is mismatched', async () => {
		jest
			.mocked(getProductFoodComposition)
			.mockResolvedValueOnce(foodComposition('667', ['1']))
			.mockResolvedValueOnce({
				...foodComposition('973', ['1']),
				provenance: {
					...foodComposition('973', ['1']).provenance,
					manifestSha256: 'b'.repeat(64),
				},
			})
		jest.mocked(getGraphEvidenceSnapshot).mockResolvedValue({
			manifestSha256: M03_SOURCE_PINS.t395ManifestSha256,
			totalNodes: 1,
			totalEdges: 0,
		})
		jest.mocked(getGraphEvidence).mockResolvedValue({
			contractVersion: 'graph-evidence.v1',
			status: 'UNAVAILABLE',
			unavailableReason: 'IDENTITY_UNKNOWN',
		})

		await expect(loadM03ResearchPair('667', '973')).rejects.toThrow(
			/FooDB Coconut oil composition manifest did not match its pin; T395 directed pair evidence: IDENTITY_UNKNOWN/,
		)
	})

	it('names a missing pinned snapshot and keeps the approved pair unavailable', async () => {
		jest
			.mocked(getProductFoodComposition)
			.mockResolvedValueOnce(foodComposition('667', ['1']))
			.mockResolvedValueOnce(foodComposition('973', ['1']))
		jest.mocked(getGraphEvidenceSnapshot).mockResolvedValue(undefined)
		jest.mocked(getGraphEvidence).mockResolvedValue({
			contractVersion: 'graph-evidence.v1',
			status: 'AVAILABLE',
			artifactIntegrity: { status: 'VERIFIED' },
			evidence: {
				identityResolution: {
					status: 'RESOLVED',
					requestedSourceIngredientId: '726',
					sourceIngredientId: '726',
					requestedCandidateIngredientId: '1351',
					candidateIngredientId: '1351',
				},
				trainPairEvidence: {
					unit: 'TRAIN_PAIRS',
					seenInTrain: true,
					trainCount: 106,
				},
			},
		})

		await expect(loadM03ResearchPair('667', '973')).rejects.toThrow(
			'T395 pinned graph snapshot was unavailable',
		)
	})
})

describe('local M-03 route gate', () => {
	it.each([
		[
			'local preview host',
			{ host: '127.0.0.1:3001', localPreview: true, featureFlag: true },
			true,
		],
		[
			'hosted domain',
			{ host: 'chefkix.example:3001', localPreview: true, featureFlag: true },
			false,
		],
		[
			'local flag off',
			{ host: 'localhost:3001', localPreview: false, featureFlag: true },
			false,
		],
		[
			'panel flag off',
			{ host: 'localhost:3001', localPreview: true, featureFlag: false },
			false,
		],
		[
			'missing host',
			{ host: null, localPreview: true, featureFlag: true },
			false,
		],
	])('allows only the guarded local route (%s)', (_name, input, expected) => {
		expect(isLocalM03ResearchEnabled(input)).toBe(expected)
	})
})
