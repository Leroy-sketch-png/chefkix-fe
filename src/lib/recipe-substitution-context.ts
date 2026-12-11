export const MAX_SUBSTITUTION_CONTEXT_LENGTH = 500

export function buildRecipeSubstitutionContext({
	recipeTitle,
	recipeIngredients = [],
	stepContext,
}: {
	recipeTitle?: string
	recipeIngredients?: string[]
	stepContext?: string
}) {
	const ingredientList = recipeIngredients
		.map(ingredient => ingredient.trim())
		.filter(Boolean)
		.join(', ')

	return (
		[
			recipeTitle?.trim() ? `Recipe: ${recipeTitle.trim()}` : '',
			ingredientList ? `Recipe ingredients: ${ingredientList}` : '',
			stepContext?.trim() ? `Current step: ${stepContext.trim()}` : '',
		]
			.filter(Boolean)
			.join('\n') || undefined
	)
}
