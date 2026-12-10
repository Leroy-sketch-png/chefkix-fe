import { hasExplicitRecipeOption } from './explicit-recipe-option'

describe('hasExplicitRecipeOption', () => {
	it.each([
		'Tonnarelli or spaghetti',
		'olive oil or ghee',
		'bột mì hoặc bột gạo',
	])('recognizes a simple authored alternative line: %s', line => {
		expect(hasExplicitRecipeOption(line)).toBe(true)
	})

	it.each([
		'butter',
		'salt or pepper to taste',
		'cream or milk, divided',
		'flour or sugar for dusting',
		'water or broth or milk',
		'2 tbsp oil or butter',
	])('does not label an ambiguous or non-alternative line: %s', line => {
		expect(hasExplicitRecipeOption(line)).toBe(false)
	})
})
