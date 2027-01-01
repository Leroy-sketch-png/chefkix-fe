import type { BackendAllergenAssessment } from '@/lib/backend-allergen-assessment'
import { ALLERGEN_GROUP_IDS } from '@/lib/backend-allergen-assessment'
const milk = {
	title: 'FARE — Milk Allergy',
	url: 'https://www.foodallergy.org/living-food-allergy/food-allergy-essentials/common-allergens/milk',
}
const fsa = {
	title: 'FSA — Allergen guidance',
	url: 'https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance',
}
export const assessment = (
	decision: BackendAllergenAssessment['decision'] = 'allow_bounded',
): BackendAllergenAssessment => ({
	assessmentVersion: 'chefkix-allergen-assessment-v2',
	decision,
	reasonCode: 'fixture',
	groupRegistryVersion: 'fixture-v1',
	presentGroups: ['milk'],
	uncertainGroups: [],
	requestedGroups: decision === 'blocked' ? ['milk'] : ['eggs'],
	matchedAllergens: decision === 'blocked' ? ['milk'] : [],
	profileAllergenFlags: decision === 'blocked' ? ['milk'] : ['eggs'],
	profileCustomTerms: [],
	matchedCustomTerms: [],
	evidenceRecognized: true,
	profileMatchStatus:
		decision === 'blocked'
			? 'conflict'
			: decision === 'unknown'
				? 'needs_evidence'
				: 'no_conflict_in_reviewed_scope',
	crossContactStatus: 'unknown',
	sources: [milk, fsa],
	groupEvidence: ALLERGEN_GROUP_IDS.map(id => ({
		id,
		labelVi: id === 'milk' ? 'Sữa' : id === 'eggs' ? 'Trứng' : id,
		labelEn: id === 'milk' ? 'Milk' : id,
		status: id === 'milk' ? 'present' : 'not_indicated',
		requested: decision === 'blocked' ? id === 'milk' : id === 'eggs',
		matched: decision === 'blocked' && id === 'milk',
		sources: id === 'milk' ? [milk] : [fsa],
	})),
})
