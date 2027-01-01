/** Display and validate the backend contract; do not infer allergies from names. */
export interface PolicySource {
	title: string
	url: string
	role?: string
}
export const ALLERGEN_GROUP_IDS = [
	'milk',
	'eggs',
	'wheat',
	'cereals_gluten',
	'soybeans',
	'peanuts',
	'tree_nuts',
	'fish',
	'crustaceans',
	'molluscs',
	'sesame',
	'mustard',
	'celery',
	'lupin',
	'sulphites',
] as const
export interface AllergenGroupEvidence {
	id: string
	labelVi: string
	labelEn: string
	status: 'present' | 'unknown' | 'not_indicated'
	requested: boolean
	matched: boolean
	noteVi?: string
	noteEn?: string
	sources: PolicySource[]
}
export interface BackendAllergenAssessment {
	selectionPolicy?: {
		mode: 'locked' | 'manual_confirmation' | 'eligible'
		reason: string
	}
	graphRevision?: string
	clarification?: {
		mode: string
		base: string[]
		recipeComponents: string[]
		recipeForm: string | null
		declaredComponents: string[]
		answers: Record<string, string>
		questions: { key: string; label: string; options?: { value: string; label: string }[] }[]
		note: string
		verifiedProduct: false
		needsCrossContact: boolean
		references: { title: string; url: string }[]
	}
	explanation?: {
		version: string
		summary: string
		summaryVi?: string
		summaryEn?: string
		claims: { id: string; kind: string; path: string[]; statement: string; statementVi?: string; statementEn?: string; source: PolicySource & { locator: string } }[]
	}

	assessmentVersion: 'chefkix-allergen-assessment-v2'
	decision: 'blocked' | 'unknown' | 'allow_bounded'
	reasonCode: string
	reason?: string
	catalogVersion?: string
	groupRegistryVersion: string
	presentGroups: string[]
	uncertainGroups: string[]
	requestedGroups: string[]
	matchedAllergens: string[]
	profileAllergenFlags: string[]
	profileCustomTerms: string[]
	matchedCustomTerms: string[]
	profileMatchStatus:
		| 'conflict'
		| 'needs_evidence'
		| 'no_conflict_in_reviewed_scope'
		| 'no_active_constraints'
	evidenceRecognized: boolean
	crossContactStatus: string
	groupEvidence: AllergenGroupEvidence[]
	sources: PolicySource[]
}
export function isBackendAllergenAssessment(
	value: unknown,
): value is BackendAllergenAssessment {
	if (!value || typeof value !== 'object') return false
	const row = value as Partial<BackendAllergenAssessment>
	if (
		row.assessmentVersion !== 'chefkix-allergen-assessment-v2' ||
		!['blocked', 'unknown', 'allow_bounded'].includes(row.decision ?? '')
	)
		return false
	if (
		![
			row.presentGroups,
			row.uncertainGroups,
			row.requestedGroups,
			row.matchedAllergens,
			row.profileAllergenFlags,
			row.profileCustomTerms,
			row.matchedCustomTerms,
		].every(xs => Array.isArray(xs) && xs.every(x => typeof x === 'string'))
	)
		return false
	if (
		![
			'conflict',
			'needs_evidence',
			'no_conflict_in_reviewed_scope',
			'no_active_constraints',
		].includes(row.profileMatchStatus ?? '')
	)
		return false
	if (
		!Array.isArray(row.groupEvidence) ||
		row.groupEvidence.length !== ALLERGEN_GROUP_IDS.length
	)
		return false
	const ids = new Set(row.groupEvidence.map(group => group.id))
	return (
		ALLERGEN_GROUP_IDS.every(id => ids.has(id)) &&
		row.groupEvidence.every(
			group =>
				typeof group.labelVi === 'string' &&
				typeof group.labelEn === 'string' &&
				['present', 'unknown', 'not_indicated'].includes(group.status) &&
				Array.isArray(group.sources) &&
				group.sources.length > 0 &&
				group.sources.every(
					source =>
						typeof source.title === 'string' && /^https:\/\//.test(source.url),
				),
		)
	)
}
