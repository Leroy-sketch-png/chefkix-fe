import { hasExplicitRecipeOption } from './explicit-recipe-option'

describe('hasExplicitRecipeOption', () => {
	it.each([
		'Tonnarelli or spaghetti',
		'olive oil or ghee',
		'bột mì hoặc bột gạo',
		'no-salt butter or olive oil',
		'sữa không đường hoặc sữa yến mạch',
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
		'do not use milk or cream',
		'milk or no cream',
		'milk or ｎｏ cream',
		'no salt added tomatoes or tomatoes',
		'no sugar added applesauce or applesauce',
		'đừng dùng sữa hoặc kem',
		'sữa hoặc không dùng kem',
	])('does not label an ambiguous or non-alternative line: %s', line => {
		expect(hasExplicitRecipeOption(line)).toBe(false)
	})
})
