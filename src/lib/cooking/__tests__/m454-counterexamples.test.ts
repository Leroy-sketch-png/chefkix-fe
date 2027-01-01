import { parsePantryInput } from '../pantry-input'
import { recipeGroundedDiscovery } from '../recipe-grounded-discovery'
import { stepIngredientMeasure } from '../step-ingredient-measure'
import { cookingIngredientDisplay } from '../ingredient-display'

describe('M454 independent Cook Now counterexamples', () => {
	it('rejects role inversion when pantry confirmation conflicts with the graph note', () => {
		const result = recipeGroundedDiscovery(
			[
				{
					alternative: 'water',
					context: 'Use for soup.',
					ratio: null,
				},
			],
			{
				stepContext: 'Whisk lime juice, sesame oil and honey for the dressing.',
				pantry: ['water'],
				locale: 'en',
			},
		)

		expect(result).toEqual([])
	})

	it('keeps a real batch measure instead of silently turning it into a per-serving amount', () => {
		const measure = stepIngredientMeasure(
			{ name: 'lime juice', quantity: '2', unit: 'tbsp' },
			[
				{
					stepNumber: 1,
					description: 'Mix fish sauce, sugar and lime juice for dressing.',
				},
			],
			1,
		)

		// The source recipe is four servings, so 2 tbsp is the authored batch
		// amount. The current measure contract has no serving denominator.
		expect(measure).toEqual({ quantity: '2', unit: 'tbsp' })
	})

	it('preserves a familiar Vietnamese fish-sauce to soy-sauce choice when both job and pantry match', () => {
		const result = recipeGroundedDiscovery(
			[
				{
					alternative: 'soy sauce',
					context: 'Use to season simmering broth.',
					ratio: null,
				},
			],
			{
				stepContext: 'Season the simmering broth with fish sauce.',
				// CookingSubstitutionButton normalizes the Vietnamese pantry label
				// through confirmedPantryName before this helper is called.
				pantry: ['soy sauce'],
				locale: 'vi',
			},
		)

		expect(result).toMatchObject([
			{ name: 'soy sauce', screenedPantry: true, source: 'knowledge_graph' },
		])
		expect(cookingIngredientDisplay('vi', result[0].name)).toBe('nước tương')
	})

	it('keeps a qualified silken-tofu form distinct from generic tofu availability', () => {
		expect(parsePantryInput('Có đậu phụ non')).toEqual({
			names: ['silken tofu'],
			uncertain: [],
		})

		const generic = recipeGroundedDiscovery(
			[
				{
					alternative: 'tofu',
					context: 'Mix into the filling.',
					ratio: null,
				},
			],
			{
				stepContext: 'Mix the filling with the seasonings.',
				pantry: ['silken tofu'],
				locale: 'vi',
			},
		)
		const exact = recipeGroundedDiscovery(
			[
				{
					alternative: 'silken tofu',
					context: 'Mix into the filling.',
					ratio: null,
				},
			],
			{
				stepContext: 'Mix the filling with the seasonings.',
				pantry: ['silken tofu'],
				locale: 'vi',
			},
		)

		// Generic tofu may be technically ranked from its role note, but it must
		// not be mislabeled as the cook's confirmed silken-tofu form.
		expect(generic[0]).not.toHaveProperty('screenedPantry', true)
		expect(exact[0]).toHaveProperty('screenedPantry', true)
	})
})
