import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'

// Display labels only: requests, confirmation and identity keys keep the source name.
export function scanIngredientDisplay(locale: string, name: string): string {
	if (locale.toLowerCase().split(/[-_]/)[0] !== 'vi') return name
	// Generic source labels do not establish preparation or flour type.
	const generic = name.trim().toLowerCase()
	if (generic === 'chicken') return 'Thịt gà'
	if (generic === 'rice') return 'Gạo hoặc cơm'
	if (generic === 'flour') return 'Bột (chưa rõ loại)'
	if (generic === 'cauliflower rice') return 'Cơm súp lơ trắng'
	if (generic === 'quinoa') return 'Hạt diêm mạch (quinoa)'
	if (generic === 'turkey') return 'Gà tây'
	const translated = cookingIngredientDisplay('vi', name)
	return translated === name
		? name
		: translated.charAt(0).toLocaleUpperCase('vi') + translated.slice(1)
}

const contexts = new Map([
	[
		'higher protein, similar cooking method',
		'Hàm lượng đạm cao hơn, cách nấu tương tự.',
	],
	['low-carb alternative', 'Lựa chọn ít tinh bột hơn.'],
])

export function scanContextDisplay(locale: string, context: string) {
	if (!/^vi(?:[-_]|$)/i.test(locale)) return context
	return contexts.get(context.trim().toLowerCase().replace(/\.$/, '')) ?? null
}
