import { scanIngredientDisplay } from '../ingredient-display'

it('localizes only known complete names for display', () => {
	expect(scanIngredientDisplay('vi-VN', 'rice')).toBe('Gạo hoặc cơm')
	expect(scanIngredientDisplay('vi', 'flour')).toBe('Bột (chưa rõ loại)')
	expect(scanIngredientDisplay('vi', 'constructor')).toBe('constructor')
	expect(scanIngredientDisplay('vi', 'tofu')).toBe('Đậu phụ')
	expect(scanIngredientDisplay('en', 'rice')).toBe('rice')
	expect(scanIngredientDisplay('vi', 'rice flour blend')).toBe(
		'rice flour blend',
	)
})
