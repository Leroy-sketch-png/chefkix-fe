import { cookingIngredientDisplay } from './ingredient-display'

// Exact, reviewed input aliases only. These are not substitutions or safety
// decisions. Never strip accents, infer a form, or match a substring.
const aliases: Readonly<Record<string, string>> = {
	'sữa chua không đường': 'plain yogurt',
	'nước cốt chanh vàng': 'lemon juice',
	'nước cốt chanh xanh': 'lime juice',
	'dầu dừa': 'coconut oil',
	'đậu phụ': 'tofu',
	'đậu hũ': 'tofu',
	'đậu hủ': 'tofu',
	'đậu phụ cứng': 'firm tofu',
	'đậu phụ non': 'silken tofu',
}

export function confirmedPantryName(value: string): string | null {
	const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ')
	if (!name) return null
	const key = name.toLocaleLowerCase('vi')
	const alias = Object.hasOwn(aliases, key) ? aliases[key] : undefined
	if (alias) return alias
	const translated = cookingIngredientDisplay('en', name)
	if (translated !== name) return translated
	// Preserve original English identities; unknown accented names must be
	// clarified rather than silently treated as a recognized ingredient.
	return /^[a-z0-9][a-z0-9 ()'.,/-]*$/iu.test(name) ? name : null
}
