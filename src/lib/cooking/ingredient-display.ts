// Exact display names only. Never use these labels as ingredient identities or payloads.
const NAMES = [
	['ground pork', 'thịt heo xay'],
	['pork mince', 'thịt heo xay'],
	['ground beef', 'thịt bò xay'],
	['ground chicken', 'thịt gà xay'],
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
	const pair = NAMES.find(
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
	for (const [en, vi] of NAMES) {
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
