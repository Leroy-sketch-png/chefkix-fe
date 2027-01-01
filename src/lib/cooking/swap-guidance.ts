export type SwapGuidanceInput = {
	original: string
	replacement: string
	step: string
	recipeTitle?: string
	quantity?: number | string | null
	unit?: string | null
	locale: string
}

export type SwapGuidance = {
	amount: string | null
	change: string
	action: string
	source: string
}

const SOURCES = {
	butterCoconutOil:
		'https://www.kingarthurbaking.com/blog/2018/05/10/how-to-bake-dairy-free',
	butterVegetableOil:
		'https://www.kingarthurbaking.com/blog/2019/08/07/cornbread-reimagined',
	limeToLemon:
		'https://www.thekitchn.com/short-on-limes-try-these-substitutes-202782',
	lemonToLime:
		'https://www.thekitchn.com/the-8-best-lemon-substitutes-23023167',
	plantMilk:
		'https://www.foodallergy.org/sites/default/files/2025-06/Substitutes%20for%20Common%20Food%20Allergens%201%201.pdf',
	vinegarColdDressing:
		'https://www.ottawapublichealth.ca/en/Public-Health-Topics/resources/Documents/salad_dressing_en.pdf',
} as const

const UNIT_LABELS: Record<
	string,
	{ en: string; vi: string; kind: 'volume' | 'mass' }
> = {
	cup: { en: 'cup', vi: 'cốc', kind: 'volume' },
	cups: { en: 'cups', vi: 'cốc', kind: 'volume' },
	tbsp: { en: 'tablespoon', vi: 'muỗng canh', kind: 'volume' },
	tablespoon: { en: 'tablespoon', vi: 'muỗng canh', kind: 'volume' },
	tablespoons: { en: 'tablespoons', vi: 'muỗng canh', kind: 'volume' },
	tsp: { en: 'teaspoon', vi: 'muỗng cà phê', kind: 'volume' },
	teaspoon: { en: 'teaspoon', vi: 'muỗng cà phê', kind: 'volume' },
	teaspoons: { en: 'teaspoons', vi: 'muỗng cà phê', kind: 'volume' },
	ml: { en: 'ml', vi: 'ml', kind: 'volume' },
	g: { en: 'g', vi: 'g', kind: 'mass' },
	gram: { en: 'gram', vi: 'gam', kind: 'mass' },
	grams: { en: 'grams', vi: 'gam', kind: 'mass' },
	oz: { en: 'oz', vi: 'oz', kind: 'mass' },
	ounce: { en: 'ounce', vi: 'ounce', kind: 'mass' },
	ounces: { en: 'ounces', vi: 'ounce', kind: 'mass' },
}

const normalize = (value: string) =>
	value.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ')

const exactWord = (text: string, value: string) => {
	const escaped = value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
	return new RegExp(
		`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`,
		'iu',
	).test(text)
}

const hasAny = (text: string, values: readonly string[]) =>
	values.some(value => exactWord(text, value))

const ambiguousStep = (step: string) =>
	/(?:^|[^\p{L}])(?:if|unless|or|optional|instead|substitute|replace|could|would|maybe|without|omit|skip|not|never|no|don['’]t|cannot|can['’]t|nếu|trừ khi|hoặc|tùy chọn|thay vì|có thể|bỏ qua|không|đừng|chớ|chưa)(?=$|[^\p{L}])/iu.test(
		step,
	)

const parseQuantity = (quantity: number | string | null | undefined) => {
	if (quantity === null || quantity === undefined) return null
	if (typeof quantity === 'number') {
		return Number.isFinite(quantity) && quantity > 0 && quantity <= 1000
			? { text: String(quantity), value: quantity }
			: null
	}
	const text = quantity.trim()
	if (!/^(?:\d+(?:\.\d+)?|\d+\s+\d+\/\d+|\d+\/\d+|[¼½¾⅓⅔])$/u.test(text))
		return null
	const parts = text.split(/\s+/u)
	const fractionValue = (value: string) => {
		if (/^[¼½¾⅓⅔]$/u.test(value))
			return { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }[value]
		const [numerator, denominator] = value.split('/').map(Number)
		return denominator > 0 ? numerator / denominator : null
	}
	const value =
		parts.length === 2
			? Number(parts[0]) + (fractionValue(parts[1]) ?? NaN)
			: (fractionValue(text) ?? Number(text))
	return Number.isFinite(value) && value > 0 && value <= 1000
		? { text, value }
		: null
}

const formatAmount = (
	quantity: { text: string; value: number } | null,
	unit: { en: string; vi: string } | null,
	normalizedUnit: string | null,
	locale: 'en' | 'vi',
) => {
	if (!quantity || !unit) return null
	if (locale === 'vi') return `${quantity.text} ${unit.vi}`
	const singular: Record<string, string> = {
		cup: 'cup',
		cups: 'cup',
		tbsp: 'tablespoon',
		tablespoon: 'tablespoon',
		tablespoons: 'tablespoon',
		tsp: 'teaspoon',
		teaspoon: 'teaspoon',
		teaspoons: 'teaspoon',
		gram: 'gram',
		grams: 'gram',
		oz: 'oz',
		ounce: 'ounce',
		ounces: 'ounce',
	}
	const plural: Record<string, string> = {
		cup: 'cups',
		cups: 'cups',
		tbsp: 'tablespoons',
		tablespoon: 'tablespoons',
		tablespoons: 'tablespoons',
		tsp: 'teaspoons',
		teaspoon: 'teaspoons',
		teaspoons: 'teaspoons',
		gram: 'grams',
		grams: 'grams',
		oz: 'oz',
		ounce: 'ounces',
		ounces: 'ounces',
	}
	const label =
		quantity.value > 1
			? plural[normalizedUnit ?? '']
			: singular[normalizedUnit ?? '']
	return `${quantity.text} ${label ?? unit.en}`
}

const localeOf = (locale: string): 'en' | 'vi' | null => {
	const normalized = normalize(locale)
	return normalized === 'en' || normalized.startsWith('en-')
		? 'en'
		: normalized === 'vi' || normalized.startsWith('vi-')
			? 'vi'
			: null
}

const bakingJob = (step: string) =>
	hasAny(step, [
		'bake',
		'baking',
		'batter',
		'dough',
		'cake',
		'bread',
		'cornbread',
		'pastry',
		'pie',
		'muffin',
		'nướng',
		'bột bánh',
		'bánh',
	])

const dressingJob = (step: string) =>
	hasAny(step, [
		'dressing',
		'vinaigrette',
		'salad',
		'salad dressing',
		'nước trộn',
		'nước xốt trộn',
		'trộn salad',
	])

const conciseJobEvidence = (
	step: string,
	recipeTitle: string | undefined,
	job: (text: string) => boolean,
) => {
	// A title cannot override a conflicting instruction in the current step.
	if (
		hasAny(step, [
			'fry',
			'frying',
			'fried',
			'saute',
			'sauté',
			'sear',
			'grill',
			'boil',
			'simmer',
			'heat',
			'chiên',
			'rán',
			'xào',
			'áp chảo',
			'luộc',
			'hầm',
			'ninh',
		])
	)
		return false
	if (job(step)) return true
	if (!recipeTitle || ambiguousStep(normalize(recipeTitle))) return false
	// Only a short ingredient list may borrow the recipe's job. Imperative steps
	// need their own job evidence rather than inheriting it from the title.
	const parts = step
		.replace(/[.!]$/u, '')
		.split(',')
		.map(part => part.trim())
	const imperative = hasAny(step, [
		'add',
		'mix',
		'whisk',
		'stir',
		'fold',
		'pour',
		'melt',
		'bake',
		'beat',
		'cream',
		'combine',
		'cook',
		'thêm',
		'trộn',
		'khuấy',
		'đánh',
		'đun',
		'cho',
		'nướng',
	])
	return (
		parts.length >= 2 &&
		step.split(/\s+/u).length <= 10 &&
		parts.every(part => /^[\p{L}\p{M} -]+$/u.test(part)) &&
		!imperative &&
		job(normalize(recipeTitle))
	)
}

const exactIngredient = (value: string, expected: string) =>
	normalize(value) === expected

export function deriveSwapGuidance({
	original,
	replacement,
	step,
	recipeTitle,
	quantity,
	unit,
	locale,
}: SwapGuidanceInput): SwapGuidance | null {
	const language = localeOf(locale)
	const originalName = normalize(original)
	const replacementName = normalize(replacement)
	const normalizedStep = normalize(step)
	if (!language || !originalName || !replacementName || !normalizedStep)
		return null
	if (originalName === replacementName || ambiguousStep(normalizedStep))
		return null

	const parsedQuantity = parseQuantity(quantity)
	const normalizedUnit =
		unit === null || unit === undefined ? null : normalize(unit)
	if ((quantity !== null && quantity !== undefined) !== Boolean(normalizedUnit))
		return null
	const parsedUnit = normalizedUnit
		? (UNIT_LABELS[normalizedUnit] ?? null)
		: null
	if (normalizedUnit && !parsedUnit) return null
	if (parsedQuantity && !parsedUnit) return null
	if (parsedUnit && !parsedQuantity) return null

	const hasCandidateInStep = (candidate: string) =>
		exactWord(normalizedStep, candidate)
	if (hasCandidateInStep(replacementName)) return null
	const hasBakingJob = conciseJobEvidence(
		normalizedStep,
		recipeTitle,
		bakingJob,
	)
	const hasDressingJob = conciseJobEvidence(
		normalizedStep,
		recipeTitle,
		dressingJob,
	)
	const hasMilkSauceJob =
		hasAny(normalizedStep, [
			'bechamel',
			'béchamel',
			'white sauce',
			'sốt bechamel',
			'sốt béchamel',
			'warm milk',
			'sữa ấm',
		]) || hasAny(normalize(recipeTitle ?? ''), ['moussaka', 'bechamel', 'béchamel'])

	const amountFor = (replacementAmount?: string) =>
		replacementAmount ??
		formatAmount(parsedQuantity, parsedUnit, normalizedUnit, language)

	// Preserve the graph's equal edible weight, not the original cooking time.
	if (
		['chicken breast', 'ức gà'].includes(originalName) &&
		['chicken thigh', 'đùi gà'].includes(replacementName) &&
		parsedUnit?.kind === 'mass' &&
		hasAny(normalizedStep, ['grill', 'nướng']) &&
		!hasAny(normalizedStep, ['cooked chicken', 'đã chín', 'reheat', 'hâm lại'])
	) {
		const amount = amountFor()
		if (!amount) return null
		return {
			amount,
			change: language === 'vi'
				? 'Thịt đùi mềm và béo hơn ức gà. Thời gian nướng tùy độ dày.'
				: 'Thigh meat is richer and juicier. Grilling time depends on thickness.',
			action: language === 'vi'
				? `Ướp ${amount} thịt đùi gà lọc xương theo công thức. Nướng đến khi phần dày nhất đạt 74°C.`
				: `Season ${amount} of boneless chicken thigh as directed. Grill until the thickest part reaches 165°F (74°C).`,
			source: 'https://www.foodsafety.gov/food-safety-charts/meat-poultry-charts',
		}
	}

	// FARE's reviewed milk-substitute guidance supports plant-milk peers for a
	// measured milk step. Keep the amount tied to the step's own quantity; do
	// not invent a conversion or imply gluten/allergen clearance. The saved
	// allergen policy still decides whether a candidate may be shown or used.
	if (
		exactIngredient(originalName, 'milk') &&
		['soy milk', 'rice milk', 'oat milk'].includes(replacementName) &&
		hasMilkSauceJob
	) {
		const amount = amountFor()
		if (!amount) return null
		const replacementLabel: string =
			language === 'vi'
				? ({
					'soy milk': 'sữa đậu nành',
					'rice milk': 'sữa gạo',
					'oat milk': 'sữa yến mạch',
				} as Record<string, string>)[replacementName]
				: replacementName
		return language === 'en'
			? {
					amount,
					change: `Use ${amount} of ${replacementLabel} in place of milk; the sauce's thickness and flavor may differ. Check the product label—this is not proof of gluten-free or allergen-free status.`,
					action: `Add the ${replacementLabel} gradually at the milk step and whisk until the sauce thickens.`,
					source: SOURCES.plantMilk,
				}
			: {
					amount,
					change: `Dùng ${amount} ${replacementLabel} thay cho sữa; độ đặc và hương vị của sốt có thể khác. Hãy kiểm tra nhãn sản phẩm—điều này không chứng minh sản phẩm không chứa gluten hay dị nguyên.`,
					action: `Cho ${replacementLabel} từ từ ở bước thêm sữa và khuấy đến khi sốt đặc lại.`,
					source: SOURCES.plantMilk,
			}
	}

	if (
		exactIngredient(originalName, 'butter') &&
		exactIngredient(replacementName, 'coconut oil') &&
		hasBakingJob &&
		!hasAny(normalizedStep, [
			'off heat',
			'off the heat',
			'remove from heat',
			'tắt bếp',
			'ngoài bếp',
			'cream',
			'creaming',
			'cream together',
			'chill',
			'chilled',
			'refrigerate',
			'laminate',
			'pastry',
			'pie crust',
			'đánh bông bơ',
			'làm lạnh',
			'cán lớp',
		])
	) {
		const amount = amountFor()
		const melted = hasAny(normalizedStep, ['melt', 'melted', 'đun chảy'])
		return language === 'en'
			? {
					amount,
					change:
						'Coconut oil can replace butter 1:1 in baking, with slight flavor and texture differences.',
					action: melted
						? 'Melt the coconut oil, then mix it in at the butter step.'
						: 'Add the coconut oil as the recipe fat at this baking step.',
					source: SOURCES.butterCoconutOil,
				}
			: {
					amount,
					change:
						'Dầu dừa có thể thay bơ theo tỷ lệ 1:1 khi làm bánh, nhưng hương vị và kết cấu có thể hơi khác.',
					action: melted
						? 'Đun chảy dầu dừa rồi trộn vào ở bước dùng bơ.'
						: 'Cho dầu dừa vào ở bước dùng chất béo của món bánh.',
					source: SOURCES.butterCoconutOil,
				}
	}

	if (
		exactIngredient(originalName, 'lemon juice') &&
		exactIngredient(replacementName, 'lime juice') &&
		hasDressingJob
	) {
		const amount = amountFor()
		return language === 'en'
			? {
					amount,
					change:
						'Lime juice can replace lemon juice 1:1, with a distinct lime flavor in the dressing.',
					action:
						'Whisk the lime juice with the dressing ingredients at the lemon-juice step.',
					source: SOURCES.lemonToLime,
				}
			: {
					amount,
					change:
						'Nước cốt chanh xanh có thể thay nước cốt chanh vàng theo tỷ lệ 1:1, nhưng hương chanh xanh sẽ khác trong nước xốt trộn.',
					action:
						'Đánh nước cốt chanh xanh cùng các nguyên liệu nước xốt ở bước dùng chanh vàng.',
					source: SOURCES.lemonToLime,
				}
	}

	if (
		exactIngredient(originalName, 'lime juice') &&
		exactIngredient(replacementName, 'lemon juice') &&
		hasDressingJob
	) {
		const amount = amountFor()
		return language === 'en'
			? {
					amount,
					change:
						'Lemon juice can replace lime juice 1:1, with a distinct lemon flavor in the dressing.',
					action:
						'Whisk the lemon juice with the dressing ingredients at the lime-juice step.',
					source: SOURCES.limeToLemon,
				}
			: {
					amount,
					change:
						'Nước cốt chanh vàng có thể thay nước cốt chanh xanh theo tỷ lệ 1:1, nhưng hương chanh vàng sẽ khác trong nước xốt trộn.',
					action:
						'Đánh nước cốt chanh vàng cùng các nguyên liệu nước xốt ở bước dùng chanh xanh.',
					source: SOURCES.limeToLemon,
				}
	}

	if (
		exactIngredient(originalName, 'butter') &&
		exactIngredient(replacementName, 'vegetable oil') &&
		hasBakingJob &&
		hasAny(normalizedStep, ['cornbread', 'corn bread', 'bánh ngô'])
	) {
		const isQuarterCup =
			parsedQuantity?.value === 0.25 &&
			parsedUnit?.kind === 'volume' &&
			normalizedUnit === 'cup'
		const isFiftySevenGrams =
			parsedQuantity?.value === 57 &&
			parsedUnit?.kind === 'mass' &&
			normalizedUnit === 'g'
		if (!isQuarterCup && !isFiftySevenGrams) return null
		const amount = isFiftySevenGrams
			? language === 'en'
				? '50 g'
				: '50 g'
			: formatAmount(parsedQuantity, parsedUnit, normalizedUnit, language)
		return language === 'en'
			? {
					amount,
					change: isFiftySevenGrams
						? 'For this cornbread, use 50 g vegetable oil instead of 57 g butter.'
						: 'For this cornbread, use 1/4 cup vegetable oil instead of 1/4 cup butter.',
					action: 'Whisk the vegetable oil into the cornbread mixture.',
					source: SOURCES.butterVegetableOil,
				}
			: {
					amount,
					change: isFiftySevenGrams
						? 'Với bánh ngô này, dùng 50 g dầu thực vật thay cho 57 g bơ.'
						: 'Với bánh ngô này, dùng 1/4 cốc dầu thực vật thay cho 1/4 cốc bơ.',
					action: 'Đánh dầu thực vật vào hỗn hợp bánh ngô.',
					source: SOURCES.butterVegetableOil,
				}
	}

	return null
}

export type ScreenedSwapGuidanceInput = {
	original: string
	candidate: string
	step: string
	recipeTitle: string
	amount: string
	unit: string
	locale: string
}

type ScreenedSwapGuidance = {
	amount: string
	change: string
	action: string
	source: string
}

// The source substitutions below are starting points, not allergen clearance.
// Ratios from the cited guides are volume ratios; never convert a weight to volume.
const volumeLabels: Record<string, string> = {
	cup: 'cốc',
	cups: 'cốc',
	tbsp: 'muỗng canh',
	tablespoon: 'muỗng canh',
	tablespoons: 'muỗng canh',
	tsp: 'muỗng cà phê',
	teaspoon: 'muỗng cà phê',
	teaspoons: 'muỗng cà phê',
	ml: 'ml',
	l: 'l',
	liter: 'lít',
	liters: 'lít',
}

function screenedVolume(amount: string, unit: string, language: 'en' | 'vi') {
	const quantity = amount.trim()
	const label = unit.trim()
	const normalizedUnit = normalize(label)
	if (!Object.prototype.hasOwnProperty.call(volumeLabels, normalizedUnit))
		return null
	// Keep the caller's quantity and qualifiers intact. No arithmetic or unit conversion.
	const number = String.raw`(?:\d+(?:\.\d+)?|\d+\s+\d+\/\d+|\d+\/\d+|[¼½¾⅓⅔])`
	const measured = new RegExp(
		`^(?:(?:about|approximately|approx\\.|khoảng)\\s+)?${number}(?:\\s*(?:-|–|to|đến)\\s*${number})?$`,
		'iu',
	)
	if (!measured.test(quantity)) return null
	const values = quantity
		.replace(/^(?:about|approximately|approx\.|khoảng)\s+/iu, '')
		.split(/\s*(?:-|–|\bto\b|đến)\s*/iu)
	if (values.some(value => !parseQuantity(value))) return null
	return `${quantity} ${language === 'vi' ? volumeLabels[normalizedUnit] : label}`
}

/** Guidance for the exact, screened Cook Now jobs. This is not a safety decision. */
export function swapGuidance({
	original,
	candidate,
	step,
	recipeTitle,
	amount,
	unit,
	locale,
}: ScreenedSwapGuidanceInput): ScreenedSwapGuidance | null {
	const language = localeOf(locale)
	const from = normalize(original)
	const to = normalize(candidate)
	const instruction = normalize(step)
	const title = normalize(recipeTitle)
	if (!language || !from || !to || !instruction || !title || from === to)
		return null
	if (
		ambiguousStep(instruction) ||
		ambiguousStep(title) ||
		exactWord(instruction, to)
	)
		return null
	if (
		hasAny(instruction, [
			'already',
			'added',
			'mixed',
			'poured',
			'stirred',
			'đã',
		])
	)
		return null
	const has = (text: string, ...words: string[]) => hasAny(text, words)
	const sentence = (pattern: RegExp) =>
		instruction.split(/(?<=[.!?])\s+/u).find(part => pattern.test(part)) ?? ''
	const measured = () => screenedVolume(amount, unit, language)
	const result = (
		change: string,
		action: string,
		viChange: string,
		viAction: string,
		source: string,
	) => {
		const quantity = measured()
		return quantity
			? {
					amount: quantity,
					change: language === 'en' ? change : viChange,
					action: language === 'en' ? action : viAction,
					source,
				}
			: null
	}

	// Reviewed filling technique: use firm tofu, not an assumed tofu texture.
	// https://www.justonecookbook.com/napa-cabbage-gyoza/
	// https://www.justonecookbook.com/vegetable-gyoza/
	if (
		['ground pork', 'pork mince', 'minced pork'].includes(from) &&
		['tofu', 'firm tofu', 'extra firm tofu', 'extra-firm tofu'].includes(to) &&
		!has(
			instruction,
			'fry',
			'frying',
			'fried',
			'steam',
			'boil',
			'roast',
			'cooked',
			'serve',
		) &&
		sentence(
			/^(?:mix|combine)\s+(?:with\s+)?(?:ground pork|pork|minced pork)\b/u,
		) &&
		has(instruction, 'cabbage') &&
		has(instruction, 'garlic') &&
		has(instruction, 'ginger') &&
		/^(?:prepare|make) (?:the )?filling\b/u.test(instruction)
	) {
		return language === 'en'
			? {
					amount: '',
					change: 'Use only if the tofu is firm; the filling may be softer.',
					action:
						'If firm, drain and crumble the tofu, then mix with the vegetables and seasonings.',
					source: 'https://www.justonecookbook.com/vegetable-gyoza/',
				}
			: {
					amount: '',
					change: 'Chỉ dùng nếu đậu phụ chắc; nhân có thể mềm hơn.',
					action:
						'Nếu đậu phụ chắc, để ráo, bóp vụn rồi trộn với rau và gia vị làm nhân.',
					source: 'https://www.justonecookbook.com/vegetable-gyoza/',
				}
	}

	// King Arthur Baking: coconut oil for butter, 1:1 by volume; restrict to melted baking fat.
	// https://www.kingarthurbaking.com/blog/2018/05/10/how-to-bake-dairy-free
	if (
		['butter', 'melted butter'].includes(from) &&
		to === 'coconut oil' &&
		has(
			title,
			'bread',
			'cake',
			'cakes',
			'muffin',
			'muffins',
			'brownies',
			'cookies',
			'loaf',
		) &&
		!has(
			instruction,
			'fry',
			'frying',
			'fry pan',
			'cream',
			'creaming',
			'chill',
			'chilled',
			'pastry',
			'grease',
			'brush',
			'brown',
			'browned',
		) &&
		(from === 'melted butter' || has(instruction, 'melted butter')) &&
		((has(
			instruction,
			'mix',
			'stir',
			'fold',
			'whisk',
			'beat',
			'add',
			'combine',
		) &&
			has(instruction, 'butter') &&
			has(instruction, 'batter', 'dough')) ||
			(has(instruction, 'melted butter') &&
				has(instruction, 'sugar') &&
				has(instruction, 'egg', 'eggs')))
	)
		return result(
			'Use coconut oil 1:1 by volume; flavor and texture may differ.',
			'Melt the coconut oil and mix it in at the butter step.',
			'Dùng dầu dừa theo tỷ lệ 1:1 theo thể tích; vị và kết cấu có thể khác.',
			'Đun chảy dầu dừa rồi trộn vào ở bước dùng bơ.',
			SOURCES.butterCoconutOil,
		)

	// The Kitchn: lemon juice for lime juice, 1:1 in most dishes.
	// https://www.thekitchn.com/short-on-limes-try-these-substitutes-202782
	// A cold salad dressing may name its oil and whisking step without
	// calling it a dressing. Require both signals in that case.
	if (
		['lime juice', 'fresh lime juice'].includes(from) &&
		to === 'lemon juice' &&
		(has(title, 'salad', 'dressing', 'vinaigrette') ||
			sentence(
				/^(?:whisk|mix|stir|combine)\b[^.!?]{0,160}\blime juice\b[^.!?]{0,100}\b(?:dressing|vinaigrette)\b/u,
			)) &&
		!has(
			instruction,
			'boil',
			'reduce',
			'simmer',
			'fry',
			'cook',
			'heat',
			'marinate',
			'marinade',
		) &&
		has(instruction, 'whisk', 'mix', 'stir', 'combine', 'add') &&
		has(instruction, 'lime juice') &&
		(has(instruction, 'dressing', 'vinaigrette') ||
			(has(instruction, 'whisk') &&
				has(instruction, 'oil', 'sesame oil') &&
				sentence(/^whisk\s+(?:the )?(?:fresh )?lime juice\b/u)))
	)
		return result(
			'Use lemon juice 1:1; the dressing will taste more lemony.',
			'Whisk lemon juice with the dressing ingredients.',
			'Dùng nước cốt chanh vàng theo tỷ lệ 1:1; nước xốt sẽ có vị chanh vàng.',
			'Đánh nước cốt chanh vàng cùng các nguyên liệu nước xốt.',
			SOURCES.limeToLemon,
		)

	// The Recipe Critic substitution list gives lime for lemon juice 1:1.
	// Use only for a cold mixed dressing or dipping sauce, never preservation.
	// https://therecipecritic.com/wp-content/uploads/2025/05/Substitutions-List-1.pdf
	if (
		['lemon juice', 'fresh lemon juice'].includes(from) &&
		to === 'lime juice' &&
		has(title, 'salad', 'dressing', 'dipping sauce', 'dip') &&
		has(instruction, 'lemon juice') &&
		has(instruction, 'dressing', 'dipping sauce', 'dip') &&
		has(instruction, 'whisk', 'mix', 'stir') &&
		!has(
			instruction,
			'boil',
			'simmer',
			'heat',
			'cook',
			'fry',
			'reduce',
			'pickle',
			'pickles',
			'canning',
			'preserve',
		)
	)
		return result(
			'Use lime juice 1:1 by volume; the citrus flavor will differ.',
			'Mix lime juice with the cold dressing or dipping sauce.',
			'Dùng nước cốt chanh xanh theo tỷ lệ 1:1 theo thể tích; hương vị sẽ khác.',
			'Trộn nước cốt chanh xanh vào nước xốt hoặc nước chấm nguội.',
			'https://therecipecritic.com/wp-content/uploads/2025/05/Substitutions-List-1.pdf',
		)

	// Ottawa Public Health's cold dressing recipe allows lemon juice or vinegar
	// in the same measured role. Keep this to a cold mixed dressing: table
	// vinegar is sharper and less citrusy, and is not a preservation substitute.
	if (
		[
			'lime juice',
			'fresh lime juice',
			'lemon juice',
			'fresh lemon juice',
		].includes(from) &&
		to === 'vinegar' &&
		has(title, 'salad', 'dressing', 'vinaigrette') &&
		!has(
			title,
			'heat',
			'hot',
			'cooked',
			'pickle',
			'pickled',
			'pickling',
			'canning',
			'preserve',
			'preservation',
			'ferment',
			'fermentation',
		) &&
		has(instruction, from.includes('lime') ? 'lime juice' : 'lemon juice') &&
		has(instruction, 'whisk', 'mix', 'stir', 'combine', 'add') &&
		(has(instruction, 'dressing', 'vinaigrette') ||
			has(instruction, 'oil', 'sesame oil')) &&
		!has(
			instruction,
			'boil',
			'simmer',
			'heat',
			'cook',
			'fry',
			'reduce',
			'marinate',
			'marinade',
			'pickle',
			'pickles',
			'pickled',
			'pickling',
			'canning',
			'brine',
			'preserve',
			'preservation',
			'ferment',
			'fermentation',
		)
	)
		return result(
			'Use mild table vinegar 1:1 by volume; it will taste sharper and less citrusy than the juice.',
			'Whisk the vinegar into the cold dressing.',
			'Giấm ăn vị dịu tạo độ chua nhưng không có mùi thơm của chanh.',
			'Khuấy từng ít một vào nước trộn, nếm rồi thêm nếu cần.',
			SOURCES.vinegarColdDressing,
		)

	// Canola and neutral vegetable oil can be used 1:1. The recipe's
	// generic cooking oil is a pan-oiling ingredient in this screened job.
	// https://catalog.webstaurantstore.com/guide/522/types-of-cooking-oil.html
	if (
		['cooking oil', 'vegetable oil'].includes(from) &&
		to === 'canola oil' &&
		has(title, 'crepes', 'bánh xèo') &&
		(has(instruction, 'oiled skillet', 'oiled pan') ||
			(has(instruction, 'heat', 'add') &&
				has(instruction, 'oil') &&
				has(instruction, 'skillet', 'wok', 'pan'))) &&
		!has(
			instruction,
			'deep fry',
			'deep frying',
			'deep-fry',
			'sesame',
			'dressing',
		)
	)
		return result(
			'Use canola oil 1:1 by volume for the pan; flavor may differ.',
			'Use the measured canola oil to lightly oil the skillet as needed for each crepe.',
			'Dùng dầu cải canola theo tỷ lệ 1:1 theo thể tích để tráng chảo; vị có thể khác.',
			'Dùng dầu canola đã đong để tráng nhẹ chảo cho từng chiếc bánh.',
			'https://catalog.webstaurantstore.com/guide/522/types-of-cooking-oil.html',
		)

	// Illinois Extension: plain yogurt or sour cream for mayonnaise, 1:1 by volume.
	// https://extension.illinois.edu/food/recipe-substitutions
	if (
		from === 'mayonnaise' &&
		['plain yogurt', 'plain greek yogurt', 'sour cream'].includes(to) &&
		has(title, 'salad', 'dressing') &&
		sentence(
			/^(?:mix|stir|fold|whisk)\s+mayonnaise\b.*\b(?:salad|dressing)\b/u,
		) &&
		!has(
			instruction,
			'heat',
			'heated',
			'cook',
			'cooked',
			'boil',
			'simmer',
			'fry',
			'frying',
			'bake',
			'baking',
			'roast',
			'roasting',
		)
	)
		return result(
			`Use ${to} 1:1; the result may be tangier and less rich.`,
			`Fold ${to} into the salad or dressing.`,
			`Dùng ${to === 'sour cream' ? 'kem chua' : to === 'plain greek yogurt' ? 'sữa chua Hy Lạp không đường' : 'sữa chua không đường'} theo tỷ lệ 1:1; vị có thể chua hơn.`,
			`Trộn nhẹ ${to === 'sour cream' ? 'kem chua' : to === 'plain greek yogurt' ? 'sữa chua Hy Lạp không đường' : 'sữa chua không đường'} vào salad hoặc nước xốt.`,
			'https://extension.illinois.edu/food/recipe-substitutions',
		)

	// U.S. Dairy: plain Greek yogurt for sour cream in dips, 1:1 by volume.
	// https://www.usdairy.com/news-articles/how-to-substitute-greek-yogurt-into-recipes
	if (
		from === 'sour cream' &&
		['plain greek yogurt', 'plain yogurt'].includes(to) &&
		has(title, 'dip', 'dips') &&
		sentence(/^(?:mix|stir|fold|whisk)\s+sour cream\b.*\bdip\b/u) &&
		!has(
			instruction,
			'heat',
			'heated',
			'cook',
			'cooked',
			'boil',
			'simmer',
			'fry',
			'frying',
			'bake',
			'baking',
			'roast',
			'roasting',
		)
	)
		return result(
			`Use ${to} 1:1; the dip may be less rich.`,
			`Stir ${to} into the dip.`,
			`Dùng ${to === 'plain greek yogurt' ? 'sữa chua Hy Lạp không đường' : 'sữa chua không đường'} theo tỷ lệ 1:1; món chấm có thể ít béo hơn.`,
			`Khuấy ${to === 'plain greek yogurt' ? 'sữa chua Hy Lạp không đường' : 'sữa chua không đường'} vào món chấm.`,
			'https://www.usdairy.com/news-articles/how-to-substitute-greek-yogurt-into-recipes',
		)

	// NDSU Extension: finely chopped green onion tops for chopped chives, equal volume.
	// https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions
	if (
		['chives', 'fresh chives'].includes(from) &&
		['green onion tops', 'chopped green onion tops'].includes(to) &&
		has(title, 'salad', 'soup', 'dip') &&
		sentence(
			/^(?:sprinkle|scatter)\s+(?:finely chopped|chopped)\s+(?:fresh )?chives\s+(?:over|on|onto)\b/u,
		) &&
		!has(instruction, 'dried', 'powder', 'seed')
	)
		return result(
			'Use finely chopped green onion tops 1:1; the flavor is slightly different.',
			'Chop the green onion tops finely and sprinkle them over the dish.',
			'Dùng phần lá hành lá thái nhỏ theo tỷ lệ 1:1; hương vị sẽ hơi khác.',
			'Thái nhỏ phần lá hành lá rồi rắc lên món ăn.',
			'https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions',
		)

	// The Pioneer Woman: vegetable broth for chicken broth, 1:1.
	// https://www.thepioneerwoman.com/food-cooking/cooking-tips-tutorials/g34821698/chicken-broth-substitute/
	if (
		from === 'chicken broth' &&
		to === 'vegetable broth' &&
		has(title, 'soup', 'chowder') &&
		sentence(
			/^(?:add|pour)\s+chicken broth\s+(?:to|into)\s+(?:the |a )?(?:pot|saucepan|soup|chowder)\b/u,
		) &&
		!has(instruction, 'reduce', 'reduction', 'roast', 'glaze', 'consommé')
	)
		return result(
			'Use vegetable broth 1:1; saltiness may differ.',
			'Pour vegetable broth into the pot at the broth step; taste before salting.',
			'Dùng nước dùng rau củ theo tỷ lệ 1:1; độ mặn có thể khác.',
			'Đổ nước dùng rau củ vào nồi ở bước thêm nước dùng; nếm trước khi thêm muối.',
			'https://www.thepioneerwoman.com/food-cooking/cooking-tips-tutorials/g34821698/chicken-broth-substitute/',
		)

	// Illinois Extension: undiluted evaporated milk for half-and-half, 1:1 by volume.
	// https://extension.illinois.edu/food/recipe-substitutions
	if (
		['half-and-half', 'half and half'].includes(from) &&
		['evaporated milk', 'undiluted evaporated milk'].includes(to) &&
		has(title, 'soup', 'chowder') &&
		sentence(
			/^(?:stir|add)\s+half(?:-| )and(?:-| )half\s+(?:into|to)\s+(?:the |a )?(?:soup|chowder)\b/u,
		) &&
		!has(
			instruction,
			'whip',
			'whipped',
			'whipping',
			'bake',
			'baking',
			'boil',
			'reduce',
		)
	)
		return result(
			'Use undiluted evaporated milk 1:1; the soup may taste less rich.',
			'Stir undiluted evaporated milk into the soup.',
			'Dùng sữa cô đặc không đường, không pha nước theo tỷ lệ 1:1; súp có thể ít béo hơn.',
			'Khuấy sữa cô đặc không đường vào súp, không pha thêm nước.',
			'https://extension.illinois.edu/food/recipe-substitutions',
		)
	return null
}
