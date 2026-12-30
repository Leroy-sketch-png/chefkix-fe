import { cookingIngredientDisplay } from '../ingredient-display'

describe('cooking ingredient display', () => {
	it('localizes exact names without changing unknown or qualified forms', () => {
		expect(cookingIngredientDisplay('vi-VN', ' Ground pork ')).toBe(
			'thịt heo xay',
		)
		expect(cookingIngredientDisplay('vi', 'tofu')).toBe('đậu phụ')
		expect(cookingIngredientDisplay('vi', 'firm tofu')).toBe('đậu phụ cứng')
		expect(cookingIngredientDisplay('vi', 'smoked tofu')).toBe('smoked tofu')
		expect(cookingIngredientDisplay('en', 'đậu phụ')).toBe('tofu')
		expect(cookingIngredientDisplay('en', 'Ground pork')).toBe('Ground pork')
		expect(cookingIngredientDisplay('fr', 'tofu')).toBe('tofu')
	})

	it.each([
		['fresh lime juice', 'nước cốt chanh xanh tươi'],
		['mayonnaise', 'sốt mayonnaise'],
		['sour cream', 'kem chua'],
		['plain (Greek) yogurt', 'sữa chua nguyên vị (kiểu Hy Lạp)'],
		['(fresh) chives', 'lá hẹ (tươi)'],
		['(chopped) green onion tops', 'phần lá hành lá (thái nhỏ)'],
		['chicken broth', 'nước dùng gà'],
		['vegetable broth', 'nước dùng rau củ'],
		['half-and-half', 'hỗn hợp sữa và kem béo'],
		['(undiluted) evaporated milk', 'sữa cô đặc không đường (chưa pha loãng)'],
	])('displays %s in both languages', (en, vi) => {
		expect(cookingIngredientDisplay('vi', en)).toBe(vi)
		expect(cookingIngredientDisplay('en', vi)).toBe(en)
	})
})
