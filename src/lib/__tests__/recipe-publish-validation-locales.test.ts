import en from '../../../messages/en.json'
import vi from '../../../messages/vi.json'
import { validateRecipeForPublish } from '../recipeCreateUtils'
import type { ParsedRecipe } from '../types/recipeCreate'

describe('recipe publish validation translations', () => {
	it('provides every message and hint in the namespace used by the recipe flow', () => {
		const emptyRecipe: ParsedRecipe = {
			title: '',
			description: '',
			cookTime: '',
			difficulty: 'Intermediate',
			servings: 1,
			cuisine: '',
			ingredients: [],
			steps: [],
			detectedBadges: [],
		}
		const errors = [
			...validateRecipeForPublish(null),
			...validateRecipeForPublish(emptyRecipe),
		]
		const keys = [
			...errors.flatMap(error => [error.messageKey, error.hintKey]),
			'validationFixFollowing',
		]
		for (const messages of [en, vi]) {
			const recipe = messages.recipe as Record<string, string>
			for (const key of keys) {
				expect(recipe[key]).toEqual(expect.any(String))
				expect(recipe[key].trim()).not.toBe('')
			}
		}
	})
})
