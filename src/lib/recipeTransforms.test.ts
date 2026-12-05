import { formDataToRecipe, parsedRecipeToRecipe } from './recipeTransforms'

const authoredVariation = {
	id: 'shiitake-form-1',
	originalForm: 'nấm hương tươi',
	alternativeForm: 'nấm hương khô',
	instruction:
		'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
}

describe('recipe step variation transforms', () => {
	it('preserves authored variation from the AI-flow recipe representation', () => {
		const recipe = parsedRecipeToRecipe({
			title: 'Miến xào nấm hương',
			description: '',
			cookTime: '20 min',
			difficulty: 'Beginner',
			servings: 2,
			cuisine: 'Vietnamese',
			ingredients: [],
			steps: [
				{
					id: 'step-1',
					instruction: 'Thái lát nấm hương tươi.',
					variations: [authoredVariation],
				},
			],
			detectedBadges: [],
		})

		expect(recipe.steps[0].description).toBe('Thái lát nấm hương tươi.')
		expect(recipe.steps[0].variations).toEqual([authoredVariation])
	})

	it('preserves authored variation from the manual creator form', () => {
		const recipe = formDataToRecipe({
			title: 'Miến xào nấm hương',
			description: '',
			prepTimeMinutes: 5,
			cookTimeMinutes: 15,
			servings: 2,
			difficulty: 'Beginner',
			category: 'Vietnamese',
			ingredients: [],
			steps: [
				{
					id: 'step-1',
					instruction: 'Thái lát nấm hương tươi.',
					variations: [authoredVariation],
				},
			],
			tips: '',
			tags: [],
		})

		expect(recipe.steps[0].description).toBe('Thái lát nấm hương tươi.')
		expect(recipe.steps[0].variations).toEqual([authoredVariation])
	})

	it('normalizes omitted or null optional variations in parsed and manual steps', () => {
		const parsed = parsedRecipeToRecipe({
			title: 'Miến xào nấm hương',
			description: '',
			cookTime: '20 min',
			difficulty: 'Beginner',
			servings: 2,
			cuisine: 'Vietnamese',
			ingredients: [],
			steps: [
				{ id: 'step-1', instruction: 'Rửa rau.', variations: null },
				{ id: 'step-2', instruction: 'Chuẩn bị nấm.' },
			],
			detectedBadges: [],
		})
		const manual = formDataToRecipe({
			title: 'Miến xào nấm hương',
			description: '',
			prepTimeMinutes: 5,
			cookTimeMinutes: 15,
			servings: 2,
			difficulty: 'Beginner',
			category: 'Vietnamese',
			ingredients: [],
			steps: [{ id: 'step-1', instruction: 'Rửa rau.', variations: null }],
			tips: '',
			tags: [],
		})

		expect(parsed.steps.map(step => step.variations)).toEqual([[], []])
		expect(manual.steps[0].variations).toEqual([])
	})
})
