import { transformProcessedRecipe } from '../recipeCreateUtils'

type Processed = Parameters<typeof transformProcessedRecipe>[0]

const transform = (ingredients: Array<{ name: string; quantity: string | null; unit: string | null }>) =>
	transformProcessedRecipe({
		title: 'Test recipe',
		description: '',
		cookTimeMinutes: 0,
		difficulty: 'Intermediate',
		servings: 1,
		fullIngredientList: ingredients,
		steps: [],
	} as unknown as Processed)?.ingredients

describe('parsed ingredient review fields', () => {
	it('keeps source names and leaves unknown amounts blank rather than rendering null', () => {
		expect(transform([
			{ name: '1 large cucumber', quantity: null, unit: null },
			{ name: '1 tablespoon fresh lime juice', quantity: '1 tablespoon fresh lime juice', unit: null },
			{ name: '1 teaspoon honey', quantity: '1 teaspoon', unit: null },
		])).toEqual([
			{ id: 'ing-0', quantity: '', name: '1 large cucumber' },
			{ id: 'ing-1', quantity: '', name: '1 tablespoon fresh lime juice' },
			{ id: 'ing-2', quantity: '1 teaspoon', name: 'honey' },
		])
	})

	it('preserves explicit separate amounts and units without guessing missing ones', () => {
		expect(transform([
			{ name: 'flour', quantity: '2', unit: 'cups' },
			{ name: 'large cucumber', quantity: '1', unit: null },
			{ name: '1 teaspoon salt', quantity: '1', unit: 'teaspoon' },
		])).toEqual([
			{ id: 'ing-0', quantity: '2 cups', name: 'flour' },
			{ id: 'ing-1', quantity: '1', name: 'large cucumber' },
			{ id: 'ing-2', quantity: '1 teaspoon', name: 'salt' },
		])
	})
})
