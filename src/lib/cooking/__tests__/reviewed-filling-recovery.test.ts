import { reviewedFillingRecovery } from '../reviewed-filling-recovery'
import type { SubstitutionResponse } from '@/services/ai'

const response: SubstitutionResponse = {
	originalIngredient: 'Ground pork',
	reason: 'unavailable',
	currentStepGrounded: true,
	suggestionDisposition: 'abstain',
	substitutions: [],
}

const input = {
	response,
	available: ['Tofu'],
	emptyBowl: true,
	original: 'Ground pork',
	stepTitle: 'Prepare filling',
	step: 'Finely chop cabbage, salt and squeeze out water. Mix with pork, garlic, ginger, soy, sesame oil.',
	recipeTitle: 'Vegetable parcels',
	locale: 'en',
	allergenFlags: [],
}

it('recovers only the exact confirmed name for the reviewed filling job', () => {
	expect(reviewedFillingRecovery(input)).toMatchObject({
		name: 'Tofu',
		screenedPantry: true,
		ratio: null,
	})
})

it('does not override safety, grounding, provenance, or an ambiguous pantry', () => {
	for (const overrides of [
		{ emptyBowl: false },
		{ allergenFlags: ['soybeans'] },
		{ available: ['silken tofu'] },
		{ available: ['Tofu', 'tofu'] },
		{ original: 'Pork broth' },
		{ stepTitle: 'Fry filling' },
		{ step: 'Mix with pork, garlic and ginger. Fry until cooked.' },
		{ step: 'Do not mix with pork, cabbage, garlic and ginger.' },
		{ response: { ...response, currentStepGrounded: false } },
		{ response: { ...response, suggestionDisposition: 'withheld' as const } },
		{
			response: {
				...response,
				suggestionAbstentionReason: 'saved_diet_unverified' as const,
			},
		},
		{
			response: {
				...response,
				suggestionWithheldReasons: ['current_step_grounding'],
			},
		},
		{ response: { ...response, confirmedPantryPolicyWithheldCount: 1 } },
		{
			response: {
				...response,
				savedDietOriginScope: 'codex_named_oil' as const,
			},
		},
		{
			response: {
				...response,
				suggestionProvenance: 'screened_pantry_v1' as const,
			},
		},
	]) {
		expect(reviewedFillingRecovery({ ...input, ...overrides })).toBeNull()
	}
})
