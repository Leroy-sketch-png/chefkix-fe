import { normalizeAllergenFlags, type AllergenFlag } from '../allergen-profile'
import type { RecoveryStep } from './step-recovery'

// Mention detection only. Never derive availability, clearance, or a saved
// restriction from these labels. Never interpolate arbitrary recipe text.
const families: Record<AllergenFlag, [string, string, string]> = {
	sesame: [
		'sesame',
		'mè (vừng)',
		'sesame|tahini|dầu mè|dầu vừng|hạt mè|hạt vừng|mè|vừng',
	],
	soybeans: [
		'soy',
		'đậu nành',
		'soy|soya|tofu|đậu nành|đậu phụ|đậu hũ|nước tương',
	],
	milk: [
		'milk',
		'sữa',
		'milk|butter|buttermilk|yogurt|cheese|heavy cream|sữa|phô mai',
	],
	eggs: ['egg', 'trứng', 'eggs?|egg yolks?|trứng'],
	peanuts: ['peanut', 'đậu phộng', 'peanuts?|groundnuts?|đậu phộng|lạc'],
	tree_nuts: [
		'tree nuts',
		'hạt cây',
		'almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|hạnh nhân|hạt điều|óc chó',
	],
	cereals_gluten: [
		'gluten cereals',
		'ngũ cốc chứa gluten',
		'wheat|barley|rye|bột mì|lúa mì|lúa mạch',
	],
	fish: ['fish', 'cá', 'fish|salmon|tuna|anchovies|nước mắm|cá hồi|cá ngừ'],
	crustaceans: [
		'crustaceans',
		'giáp xác',
		'shrimp|prawns?|crab|lobster|tôm|cua',
	],
	molluscs: [
		'molluscs',
		'nhuyễn thể',
		'oysters?|mussels?|clams?|nghêu|hàu|dầu hào',
	],
	mustard: ['mustard', 'mù tạt', 'mustard|mù tạt'],
	celery: ['celery', 'cần tây', 'celery|cần tây'],
	lupin: ['lupin', 'đậu lupin', 'lupin|lupine'],
	sulphites: ['sulphites', 'sulfit', 'sulphites?|sulfites?|sulfit'],
}
const action =
	/(?:^|[^\p{L}])(?:add|mix|combine|whisk|stir|toss|fold|blend|pour|heat|fry|sauté|season|sprinkle|drizzle|brush|coat|use|garnish|cook|beat|melt|trộn|thêm|cho|rắc|rưới|khuấy|đổ|nêm|xào|phi|đánh|phết|dùng|ướp|rang)(?!\p{L})/iu
const uncertain =
	/(?:\b(?:no|not|never|omit|skip|avoid|without|free|optional|optionally|unless|if|or|instead|replace|substitute|excluding|may|could|alternative|allergy|check|label|except|don['’]t)\b|không|chưa|đừng|bỏ qua|loại bỏ|tránh|tùy|tuỳ|nếu|hoặc|thay|có thể|dị ứng|kiểm tra|hay|miễn|\?)/iu

export function instructionPrecaution(
	steps: ReadonlyArray<RecoveryStep>,
	current: number,
	flags: string[],
	locale: string,
	protectedIndices: ReadonlySet<number>,
) {
	const saved = normalizeAllergenFlags(flags.map(f => f.toLowerCase()))
	for (let i = current; i >= 0; i--) {
		const step = steps[i]
		if (!step || step.step_index !== i || protectedIndices.has(i)) continue
		for (const clause of step.instruction
			.normalize('NFC')
			.split(/[.!;\n。]/u)) {
			if (uncertain.test(clause)) continue
			const verb = action.exec(clause)
			if (!verb) continue
			const tail = clause.slice(verb.index + verb[0].length)
			const names: string[] = []
			for (const [flag, [en, vi, words]] of Object.entries(families)) {
				if (!saved.includes(flag)) continue
				const source =
					flag === 'milk'
						? tail.replace(
								/(?:coconut|almond|oat|soy|rice|cashew|plant|nut)[ -]+milk|(?:peanut|almond|seed|nut|apple|cocoa|cashew)[ -]+butter|sữa (?:đậu nành|hạnh nhân|dừa|yến mạch)/giu,
								'',
							)
						: tail
				if (
					new RegExp(
						'(?:^|[^\\p{L}\\p{N}])(?:' + words + ')(?![\\p{L}\\p{N}])',
						'iu',
					).test(source)
				)
					names.push(locale.startsWith('vi') ? vi : en)
			}
			if (names.length) return { number: i + 1, allergen: names.join(', ') }
		}
	}
	return null
}
