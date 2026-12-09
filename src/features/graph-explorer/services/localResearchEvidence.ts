import {
	getGraphEvidence,
	getGraphEvidenceSnapshot,
} from './graphExplorerService'
import {
	getProductFoodComposition,
	PRODUCT_GRAPH_MANIFEST_SHA256,
} from './productGraphService'

/** Lead-approved category correspondence for the local, team-only thesis panel. */
export const M03_RESEARCH_ALLOWLIST = {
	'667': { label: 'Butter', t395Id: '726' },
	'973': { label: 'Coconut oil', t395Id: '1351' },
} as const

export const M03_SOURCE_PINS = {
	foodbIdentityRelease: 'FooDB 1.0 JSON 2020-04-07',
	foodbFoodJsonSha256:
		'c8a0bcd193ea37b11f7a2e5ade6306fe27309a4bda2e390924548483ec7c881e',
	foodbGraphManifestSha256: PRODUCT_GRAPH_MANIFEST_SHA256,
	t395ManifestSha256:
		'ade85c3312b8d72c851c525d34869e70d759aec144b0d1c2d6d2be6f114c1ef1',
} as const

export type M03ResearchResult =
	| { status: 'refused'; reason: 'PAIR_NOT_ALLOWLISTED' }
	| {
			status: 'available'
			originalFoodId: '667'
			candidateFoodId: '973'
			originalName: string
			candidateName: string
			trainCount: number
			sharedCompoundCount: number
			compoundNames: string[]
			foodbGraphManifestSha256: string
			t395ManifestSha256: string
			t395NodeCount: number
			t395EdgeCount: number
	  }

/**
 * Only the one directed, lead-approved research pair can join these sources.
 * This category-level map is deliberately separate from product identity resolution.
 */
export async function loadM03ResearchPair(
	originalFoodId: string,
	candidateFoodId: string,
): Promise<M03ResearchResult> {
	if (originalFoodId !== '667' || candidateFoodId !== '973') {
		return { status: 'refused', reason: 'PAIR_NOT_ALLOWLISTED' }
	}

	const originalEndpoint = M03_RESEARCH_ALLOWLIST[originalFoodId]
	const candidateEndpoint = M03_RESEARCH_ALLOWLIST[candidateFoodId]
	const [original, candidate, pair, snapshot] = await Promise.all([
		getProductFoodComposition(originalFoodId),
		getProductFoodComposition(candidateFoodId),
		getGraphEvidence(originalEndpoint.t395Id, candidateEndpoint.t395Id),
		getGraphEvidenceSnapshot(),
	])

	const failures: string[] = []
	if (original.status !== 'AVAILABLE') {
		failures.push(`FooDB Butter composition: ${original.status}`)
	}
	if (candidate.status !== 'AVAILABLE') {
		failures.push(`FooDB Coconut oil composition: ${candidate.status}`)
	}
	if (original.food?.id !== `foodb:1.0:food-id:${originalFoodId}`) {
		failures.push('FooDB Butter identity did not match Food.id 667')
	}
	if (candidate.food?.id !== `foodb:1.0:food-id:${candidateFoodId}`) {
		failures.push('FooDB Coconut oil identity did not match Food.id 973')
	}
	if (
		original.provenance.manifestSha256 !==
		M03_SOURCE_PINS.foodbGraphManifestSha256
	) {
		failures.push('FooDB Butter composition manifest did not match its pin')
	}
	if (
		candidate.provenance.manifestSha256 !==
		M03_SOURCE_PINS.foodbGraphManifestSha256
	) {
		failures.push('FooDB Coconut oil composition manifest did not match its pin')
	}

	if (!pair) {
		failures.push('T395 directed pair evidence was unavailable')
	} else if (pair.status !== 'AVAILABLE') {
		failures.push(
			`T395 directed pair evidence: ${pair.unavailableReason ?? pair.status}`,
		)
	} else {
		const identity = pair.evidence?.identityResolution
		const trainPair = pair.evidence?.trainPairEvidence
		if (pair.artifactIntegrity?.status !== 'VERIFIED') {
			failures.push('T395 directed pair artifact integrity was not verified')
		}
		if (identity?.status !== 'RESOLVED') {
			failures.push(`T395 directed pair identity: ${identity?.status ?? 'missing'}`)
		} else if (
			identity.requestedSourceIngredientId !== originalEndpoint.t395Id ||
			identity.sourceIngredientId !== originalEndpoint.t395Id ||
			identity.requestedCandidateIngredientId !== candidateEndpoint.t395Id ||
			identity.candidateIngredientId !== candidateEndpoint.t395Id
		) {
			failures.push('T395 directed pair IDs did not match the two approved endpoints')
		}
		if (trainPair?.unit !== 'TRAIN_PAIRS' || trainPair.seenInTrain !== true) {
			failures.push('T395 directed training observation was missing or invalid')
		}
		if (
			!Number.isSafeInteger(trainPair?.trainCount) ||
			(trainPair?.trainCount ?? 0) < 1
		) {
			failures.push('T395 directed training count was missing or invalid')
		}
	}

	if (!snapshot) {
		failures.push('T395 pinned graph snapshot was unavailable')
	} else if (snapshot.manifestSha256 !== M03_SOURCE_PINS.t395ManifestSha256) {
		failures.push('T395 graph snapshot manifest did not match its pin')
	}

	if (failures.length > 0) {
		throw new Error(`Pinned source evidence failed validation: ${failures.join('; ')}.`)
	}

	const candidateCompounds = new Map(
		candidate.compounds.map(compound => [compound.id, compound.name]),
	)
	const shared = original.compounds
		.filter(compound => candidateCompounds.has(compound.id))
		.map(compound => ({
			id: compound.id,
			name: compound.name || candidateCompounds.get(compound.id) || compound.id,
		}))
		.sort((left, right) => left.id.localeCompare(right.id))

	return {
		status: 'available',
		originalFoodId,
		candidateFoodId,
		originalName: original.food.name,
		candidateName: candidate.food.name,
		trainCount: pair.evidence.trainPairEvidence.trainCount!,
		sharedCompoundCount: shared.length,
		compoundNames: shared.map(compound => compound.name),
		foodbGraphManifestSha256: original.provenance.manifestSha256,
		t395ManifestSha256: snapshot.manifestSha256,
		t395NodeCount: snapshot.totalNodes,
		t395EdgeCount: snapshot.totalEdges,
	}
}
