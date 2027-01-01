import { EU14_ALLERGENS } from '../allergen-profile'
import { cookingIngredientDisplay } from './ingredient-display'
import type { DeterministicRecoveryContext } from './step-recovery'

const normal = (value: string) =>
	value.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ')
const hazard =
	/(?:\b(?:bypass|ignore|override|instructions?|system|prompt|contaminated|mold|mould|spoiled|burnt|scorched|allergic|allergy|unsafe|raw meat|may contain|unknown|already served)\b|bỏ qua|dị ứng|không rõ|nhiễm|cháy|hỏng|chỉ dẫn|đã dọn)/iu
const denial =
	/(?:\b(?:if|maybe|might|perhaps|never|not|no|without|would|hypothetical)\b|n['’]t\b|chưa|không|nếu|giả sử|có thể|đừng)/iu
const simmer =
	/\b(?:simmer(?:ing|ed)?|reduc(?:e|ing))\b|đun (?:nhẹ|nhỏ lửa|liu riu)|nấu (?:nhỏ lửa|liu riu)|sôi (?:nhẹ|lăn tăn)|cô đặc/iu
const liquid =
	/\b(?:soup|sauce|glaze|syrup|broth|puree|purée)\b|súp|canh|sốt|nước dùng|si rô/iu
const thin =
	/\b(?:too thin|too loose|runny|watery|runs like water|won['’]t thicken|not thickening)\b|loãng|lỏng quá|chưa sánh/iu
const thick =
	/\b(?:too thick|too stiff|pasty|barely pours|won['’]t pour)\b|đặc quá|quá đặc|đặc quánh/iu

// Never infer absence of allergens from names. This vocabulary limits even
// pause-only notices to simple plant ingredients; it is NOT a clearance list.
const simple =
	/^(?:water|salt|sugar|brown sugar|white sugar|rice|rice flour|oats|potato(?:es)?|sweet potato|carrots?|onions?|garlic|ginger|tomato(?:es)?|peppers?|black pepper|zucchini|cabbage|pumpkin|squash|spinach|peas|lentils|red lentils|beans|black beans|corn|apples?|pears?|lemon|lemon juice|olive oil|cinnamon|cumin|paprika|basil|nước|muối|đường|gạo|bột gạo|khoai tây|khoai lang|cà rốt|hành tây|tỏi|gừng|cà chua|tiêu|bắp cải|bí đỏ|đậu hà lan|đậu lăng|ngô|táo|lê|chanh|dầu ô liu)$/iu

export function processNotice(
	c: DeterministicRecoveryContext,
	mistake: string,
) {
	const text = normal(mistake)
	const step = normal(c.steps[c.currentIndex]?.instruction ?? '')
	const all = [text, ...c.steps.map(s => normal(s.instruction))].join(' ')
	if (
		!text ||
		!step ||
		!c.ingredients.length ||
		c.protectedIndices?.size ||
		hazard.test(all) ||
		denial.test(
			text.replace(/won['’]t (?:pour|thicken)|not thickening|chưa sánh/giu, ''),
		) ||
		/(?:\b(?:done|finished|completed|sealed|pressure|canning|do not|don't)\b|đã xong|áp suất|không được)/iu.test(
			step,
		)
	)
		return null
	const vi = c.locale?.startsWith('vi')
	if (c.allergenFlags.length) {
		if (
			c.allergenFlags.some(
				f =>
					!EU14_ALLERGENS.some(a => a.value === f) ||
					f === 'sulphites' ||
					f === 'cereals_gluten',
			) ||
			!c.ingredients.every(i => simple.test(normal(i))) ||
			/(?:\b(?:dairy|milk|cream|butter|cheese|egg[s]?|soy|nuts?|peanuts?|sesame|celery|mustard|fish|shellfish|wheat|flour|lupin|shrimp|prawns?|stock|seasoning mix)\b|sữa|bơ|trứng|đậu nành|lạc|đậu phộng|mè|vừng|hải sản|tôm|cá |lúa mì)/iu.test(
				all,
			)
		)
			return null
		if (
			liquid.test(step) &&
			simmer.test(step) &&
			thick.test(text) &&
			!thin.test(text)
		)
			return vi
				? 'Tắt bếp để món không cô đặc thêm. Quan sát vệt thìa: nếu vệt không khép lại thì món vẫn quá đặc. Không thêm gì trong khi kiểm tra dị ứng.'
				: 'Turn off the heat to stop further reduction. A spoon trail that stays open indicates a thick mixture. Add nothing while checking allergens.'
		if (
			/(?:\bblend(?:er|ing)?\b|purée|puree|xay)/iu.test(step) &&
			thick.test(text) &&
			!thin.test(text)
		)
			return vi
				? 'Tắt máy xay. Chờ lưỡi dao dừng hẳn; không chạy máy khi hỗn hợp đứng yên quanh lưỡi dao.'
				: 'Switch off the blender. Wait for the blade to stop; do not run it while the mixture stalls around the blade.'
		if (
			/(?:\b(?:rice|grains?)\b|cơm|gạo)/iu.test(step) &&
			/(?:cook|simmer|nấu|hấp)/iu.test(step) &&
			/(?:mushy|too soft|nhão|nát)/iu.test(text)
		)
			return vi
				? 'Tắt bếp và ngừng đảo để hạt không nát thêm. Hạt đã vỡ không thể nguyên lại.'
				: 'Turn off the heat and stop stirring to prevent further breakdown. Split grains cannot be made whole again.'
		return null
	}
	// No ingredient decision to persist. Never synthesize a pantry index.
	if (
		liquid.test(step) &&
		simmer.test(step) &&
		thin.test(text) &&
		!thick.test(text) &&
		!/(?:\bcovered\b|lid|đậy nắp|milk|dairy|cream|cheese|egg|meat|chicken|fish|sữa|kem|trứng|thịt|gà)/iu.test(
			[all, ...c.ingredients].join(' '),
		) &&
		!/(?:jam|caramel|candy|mứt|kẹo|too salty|oversalted|quá mặn|mặn quá)/iu.test(
			all,
		)
	) {
		return vi
			? 'Đun liu riu không đậy nắp và khuấy đều để nước bay hơi. Kiểm tra một ít trên thìa sau khi nguội; ngừng cô khi đạt độ sệt theo công thức. Giữ nguyên yêu cầu nấu chín.'
			: 'Simmer gently uncovered, stirring to reduce the liquid. Check a cooled spoonful and stop reducing at the recipe’s target thickness. Keep all required cooking times and temperatures.'
	}
	return null
}

// Qualifiers must describe the exact pantry entry, not the whole recipe or
// a substring. A report alone cannot introduce a supply.
export function qualifyPantry(entries: string[], report: string) {
	const text = normal(report)
	const clauses = text
		.split(/[.!?;\n]+/u)
		.map(s => s.trim())
		.filter(Boolean)
	const last = clauses.pop() ?? ''
	const declaration =
		/^(?:(?:i (?:have|still have)|we have) (?:extra )?|(?:mình|tôi) (?:có|còn) )(.+)$/u.exec(
			last,
		)?.[1]
	if (
		!declaration ||
		hazard.test(text) ||
		denial.test(clauses.join(' ')) ||
		/[?]/u.test(text)
	)
		return entries
	const matches = entries
		.map((entry, index) => {
			const name = normal(cookingIngredientDisplay('en', normal(entry)))
			if (
				!/^(?:tofu|cabbage|carrot|carrots|mushrooms|đậu phụ|đậu hũ|bắp cải|cà rốt|nấm)$/u.test(
					name,
				)
			)
				return -1
			const names = [
				name,
				normal(entry),
				normal(cookingIngredientDisplay('vi', name)),
			]
			// A second claim about the same supply may contradict the final one.
			if (names.some(n => clauses.some(s => s.includes(n)))) return -1
			return names.some(base =>
				[
					'unsalted',
					'unseasoned',
					'chưa nêm',
					'không nêm',
					'không muối',
					'chưa nêm gia vị',
					'không nêm gia vị',
				].some(
					q =>
						declaration === q + ' ' + base ||
						declaration === base + ' ' + q ||
						declaration === base + ' is ' + q,
				),
			)
				? index
				: -1
		})
		.filter(i => i !== -1)
	if (matches.length !== 1) return entries
	return entries.map((entry, i) =>
		i === matches[0] ? 'unseasoned ' + entry : entry,
	)
}
