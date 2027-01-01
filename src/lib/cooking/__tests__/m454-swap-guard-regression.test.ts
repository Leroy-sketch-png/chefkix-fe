import { swapGuidance } from '../swap-guidance'

const mayonnaise = {
	original: 'mayonnaise',
	candidate: 'plain yogurt',
	recipeTitle: 'Potato Salad',
	amount: '2',
	unit: 'tablespoons',
	locale: 'en',
} as const

describe('M454 independent Cook Now guard regressions', () => {
	it('distinguishes an already-added ingredient from a missing ingredient', () => {
		expect(
			swapGuidance({
				...mayonnaise,
				step: 'The salad already has mayonnaise.',
			}),
		).toBeNull()
		expect(
			swapGuidance({
				...mayonnaise,
				step: 'The salad is missing mayonnaise. Fold mayonnaise into the salad.',
			}),
		).not.toBeNull()
	})

	it('withholds a substitution when the step explicitly says there is no alternative', () => {
		expect(
			swapGuidance({
				original: 'lime juice',
				candidate: 'lemon juice',
				recipeTitle: 'Cucumber Salad',
				step: 'There is no alternative for lime juice in this dressing.',
				amount: '1',
				unit: 'tablespoon',
				locale: 'en',
			}),
		).toBeNull()
	})

	it('withholds multiple substitutions when one step contains conflicting instructions', () => {
		expect(
			swapGuidance({
				original: 'lime juice',
				candidate: 'lemon juice',
				recipeTitle: 'Cucumber Salad',
				step: 'Whisk lime juice with the dressing, then replace lemon juice with vinegar if needed.',
				amount: '1',
				unit: 'tablespoon',
				locale: 'en',
			}),
		).toBeNull()
	})
})
