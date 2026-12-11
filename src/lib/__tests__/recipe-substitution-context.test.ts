import { buildRecipeSubstitutionContext } from '../recipe-substitution-context'

it('formats the recipe, ingredient list, and active step in a stable order', () => {
	expect(
		buildRecipeSubstitutionContext({
			recipeTitle: '  Noodle bowl  ',
			recipeIngredients: [' sesame oil ', '', 'noodles'],
			stepContext: '  Stir-fry over high heat.  ',
		}),
	).toBe(
		'Recipe: Noodle bowl\nRecipe ingredients: sesame oil, noodles\nCurrent step: Stir-fry over high heat.',
	)
})

it('returns no context when every context field is blank', () => {
	expect(
		buildRecipeSubstitutionContext({
			recipeTitle: '  ',
			recipeIngredients: [' ', ''],
			stepContext: '\n ',
		}),
	).toBeUndefined()
})
