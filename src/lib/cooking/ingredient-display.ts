// Exact display names only. Never use these labels as ingredient identities or payloads.
const NAMES = [
	['ground pork', 'thịt heo xay'],
	['pork mince', 'thịt heo xay'],
	['ground beef', 'thịt bò xay'],
	['ground chicken', 'thịt gà xay'],
	['chicken breast', 'ức gà'],
	['chicken thigh', 'đùi gà'],
	['tofu', 'đậu phụ'],
	['firm tofu', 'đậu phụ cứng'],
	['silken tofu', 'đậu phụ non'],
	['butter', 'bơ'],
	['ghee', 'bơ ghee'],
	['coconut oil', 'dầu dừa'],
	['vegetable oil', 'dầu thực vật'],
	['olive oil', 'dầu ô liu'],
	['soy sauce', 'nước tương'],
	['fish sauce', 'nước mắm'],
	['oyster sauce', 'dầu hào'],
	['garlic', 'tỏi'],
	['ginger', 'gừng'],
	['onion', 'hành tây'],
	['green onion', 'hành lá'],
	['cabbage', 'bắp cải'],
	['mushrooms', 'nấm'],
	['egg', 'trứng'],
	['eggs', 'trứng'],
	['milk', 'sữa'],
	['soy milk', 'sữa đậu nành'],
	['rice milk', 'sữa gạo'],
	['oat milk', 'sữa yến mạch'],
	['coconut milk', 'nước cốt dừa'],
	['flour', 'bột mì'],
	['sugar', 'đường'],
	['salt', 'muối'],
	['lemon', 'chanh vàng'],
	['lime', 'chanh xanh'],
	['lemon juice', 'nước cốt chanh vàng'],
	['lime juice', 'nước cốt chanh xanh'],
	['fresh lime juice', 'nước cốt chanh xanh tươi'],
	['peanut butter', 'bơ đậu phộng'],
	['sunflower seed butter', 'bơ hạt hướng dương'],
	['mayonnaise', 'sốt mayonnaise'],
	['sour cream', 'kem chua'],
	['plain yogurt', 'sữa chua nguyên vị'],
	['greek yogurt', 'sữa chua Hy Lạp'],
	['plain greek yogurt', 'sữa chua Hy Lạp nguyên vị'],
	['plain (Greek) yogurt', 'sữa chua nguyên vị (kiểu Hy Lạp)'],
	['chives', 'lá hẹ'],
	['fresh chives', 'lá hẹ tươi'],
	['(fresh) chives', 'lá hẹ (tươi)'],
	['green onion tops', 'phần lá hành lá'],
	['chopped green onion tops', 'phần lá hành lá thái nhỏ'],
	['(chopped) green onion tops', 'phần lá hành lá (thái nhỏ)'],
	['chicken broth', 'nước dùng gà'],
	['vegetable broth', 'nước dùng rau củ'],
	['half-and-half', 'hỗn hợp sữa và kem béo'],
	['evaporated milk', 'sữa cô đặc không đường'],
	['undiluted evaporated milk', 'sữa cô đặc không đường chưa pha loãng'],
	['(undiluted) evaporated milk', 'sữa cô đặc không đường (chưa pha loãng)'],
] as const

// Display-only labels remain clarification hints in pantry parsing. They are
// translated in UI copy without becoming confirmed ingredient identities.
const DISPLAY_ONLY = [
	['extra virgin olive oil', 'dầu ô liu nguyên chất (extra virgin)'],
	['extra-virgin olive oil', 'dầu ô liu nguyên chất (extra virgin)'],
	['cooking oil', 'dầu ăn'],
	['vinegar', 'giấm'],
	['sesame oil', 'dầu mè'],
	['canola oil', 'dầu cải canola'],
	['peanut oil', 'dầu đậu phộng'],
	['sunflower oil', 'dầu hướng dương'],
	['avocado oil', 'dầu bơ'],
	['balsamic vinegar', 'giấm balsamic'],
	['rice vinegar', 'giấm gạo'],
	['apple cider vinegar', 'giấm táo'],
	['white wine vinegar', 'giấm rượu vang trắng'],
	['red wine vinegar', 'giấm rượu vang đỏ'],
] as const

// These display-only names are also safe, complete pantry identities when a
// cook states them in a positive clause. Keep this allowlist narrow: generic
// labels such as "dầu ăn" still require clarification rather than becoming a
// confirmed identity.
const PANTRY_IDENTITIES = new Set([
	'vinegar',
	'sesame oil',
	'soy milk',
	'rice milk',
	'oat milk',
])

const DISPLAY_NAMES = [...NAMES, ...DISPLAY_ONLY]

/** Translate only the bound ingredient names in a Vietnamese policy sentence. */
export function localizePolicyMethod(method: string, names: string[]) {
	return names.reduce((text, name) => {
		const key = name.trim()
		const label = cookingIngredientDisplay('vi', key)
		if (!key || key === label) return text
		const literal = key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
		return text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'giu'), () => label)
	}, method)
}

const normalize = (value: string) =>
	value.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ')

/** Translate known complete names, leaving unknown or qualified forms intact. */
export function cookingIngredientDisplay(
	locale: string,
	value: string,
): string {
	const language = locale.toLowerCase().split('-')[0]
	if (language !== 'en' && language !== 'vi') return value
	const name = normalize(value)
	const pair = DISPLAY_NAMES.find(
		([en, vi]) => normalize(en) === name || normalize(vi) === name,
	)
	if (!pair) return value
	if (language === 'vi') return pair[1]
	return normalize(pair[0]) === name ? value : pair[0]
}

/** Return only maintained ingredient identities occurring as complete words. */
export function cookingIngredientSourceNames(value: string): string[] {
	if (typeof value !== 'string' || !value.trim()) return []
	const normalized = value.normalize('NFC')
	const found: string[] = []
	for (const [en, vi] of [...NAMES, ...DISPLAY_ONLY]) {
		if (!PANTRY_IDENTITIES.has(en) && !NAMES.some(([name]) => name === en))
			continue
		if (
			[en, vi].some(alias => {
				const escaped = alias.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')
				return new RegExp(
					`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`,
					'iu',
				).test(normalized)
			})
		) {
			found.push(en)
		}
	}
	return [...new Set(found)]
}
