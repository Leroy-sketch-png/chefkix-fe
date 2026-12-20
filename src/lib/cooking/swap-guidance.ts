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

	const amountFor = (replacementAmount?: string) =>
		replacementAmount ??
		formatAmount(parsedQuantity, parsedUnit, normalizedUnit, language)

	if (
		exactIngredient(originalName, 'butter') &&
		exactIngredient(replacementName, 'coconut oil') &&
		hasBakingJob &&
		!hasAny(normalizedStep, [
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
