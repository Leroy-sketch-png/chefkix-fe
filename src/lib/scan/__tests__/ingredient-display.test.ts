import { scanIngredientDisplay } from '../ingredient-display'

it('localizes only known complete names for display', () => {
	expect(scanIngredientDisplay('vi-VN', 'rice')).toBe('Gạo hoặc cơm')
	expect(scanIngredientDisplay('vi', 'flour')).toBe('Bột (chưa rõ loại)')
	expect(scanIngredientDisplay('vi', 'cauliflower rice')).toBe(
		'Cơm súp lơ trắng',
	)
	expect(scanIngredientDisplay('vi', 'quinoa')).toBe('Hạt diêm mạch (quinoa)')
	expect(scanIngredientDisplay('en', 'cauliflower rice')).toBe(
		'cauliflower rice',
	)
	expect(scanIngredientDisplay('en', 'quinoa')).toBe('quinoa')
	expect(scanIngredientDisplay('vi', 'constructor')).toBe('constructor')
	expect(scanIngredientDisplay('vi', 'tofu')).toBe('Đậu phụ')
	expect(scanIngredientDisplay('en', 'rice')).toBe('rice')
	expect(scanIngredientDisplay('vi', 'rice flour blend')).toBe(
		'rice flour blend',
	)
})
it('localizes turkey for display only without changing qualified or English labels', () => {
	expect(scanIngredientDisplay('vi', 'turkey')).toBe('Gà tây')
	expect(scanIngredientDisplay('en', 'turkey')).toBe('turkey')
	expect(scanIngredientDisplay('vi', 'smoked turkey')).toBe('smoked turkey')
})
