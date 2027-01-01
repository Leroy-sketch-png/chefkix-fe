import { cookingIngredientDisplay, localizePolicyMethod } from '../ingredient-display'

describe('cooking ingredient display', () => {
	it('preserves endpoints and does not translate parts of unrelated words', () => {
		expect(localizePolicyMethod('Nấu chicken thigh đến 74°C; tofuX.', ['Chicken thigh', 'tofu']))
			.toBe('Nấu đùi gà đến 74°C; tofuX.')
	})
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
		['soy milk', 'sữa đậu nành'],
		['rice milk', 'sữa gạo'],
		['oat milk', 'sữa yến mạch'],
		['sesame oil', 'dầu mè'],
		['cooking oil', 'dầu ăn'],
		['vinegar', 'giấm'],
		['balsamic vinegar', 'giấm balsamic'],
		['rice vinegar', 'giấm gạo'],
		['apple cider vinegar', 'giấm táo'],
		['white wine vinegar', 'giấm rượu vang trắng'],
		['red wine vinegar', 'giấm rượu vang đỏ'],
		['canola oil', 'dầu cải canola'],
		['peanut oil', 'dầu đậu phộng'],
		['sunflower oil', 'dầu hướng dương'],
		['avocado oil', 'dầu bơ'],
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
