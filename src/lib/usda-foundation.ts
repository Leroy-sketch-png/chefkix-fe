export type UsdaFoundationNutrient = {
	foodNutrientId: number
	nutrientId: number
	name: string
	unitName: string
	amount: number | null
	dataPoints: number | null
	min: number | null
	max: number | null
	median: number | null
	derivation: string | null
	limitOfQuantification: number | null
}

export type UsdaFoundationFood = {
	fdcId: number
	description: string
	basis: '100 g'
	nutrients: Record<string, UsdaFoundationNutrient>
}

export type UsdaFoundationIndex = {
	source: {
		url: string
		release: string
		archiveSha256: string
		jsonSha256: string
		foodCount: number
		nutrientIds: number[]
		basis: '100 g'
		loqPolicy: string
	}
	foods: UsdaFoundationFood[]
}

export type UsdaFoundationPair = {
	first: UsdaFoundationFood
	second: UsdaFoundationFood
	rows: Array<{
		first: UsdaFoundationNutrient
		second: UsdaFoundationNutrient
	}>
}

export function normalizeFoundationLabel(value: string) {
	return value.trim().toLocaleLowerCase('en-US')
}

export function findExactFoundationFood(
	foods: UsdaFoundationFood[],
	label: string,
) {
	const normalized = normalizeFoundationLabel(label)
	if (!normalized) return undefined
	const matches = foods.filter(
		food => normalizeFoundationLabel(food.description) === normalized,
	)
	const match = matches.length === 1 ? matches[0] : undefined
	return match &&
		Number.isSafeInteger(match.fdcId) &&
		match.fdcId > 0 &&
		foods.filter(food => food.fdcId === match.fdcId).length === 1
		? match
		: undefined
}

// These are exact, reversible catalog inversions observed between maintained
// ChefKix ingredient labels and USDA Foundation descriptions. They are whole-
// label mappings only: qualifiers are not stripped, tokens are not sorted, and
// collisions still fail closed through findExactFoundationFood.
const FOUNDATION_CATALOG_INVERSIONS: Readonly<Record<string, string>> = {
	'heavy cream': 'Cream, heavy',
	'extra virgin olive oil': 'Oil, olive, extra virgin',
	'coconut oil': 'Oil, coconut',
}

export function hasMeasuredRawGarlicContext(context?: string) {
	if (!context) return false
	const normalizedContext = normalizeFoundationLabel(context)
	const measuredGarlic =
		/\b(?:\d+(?:\.\d+)?\s+cloves?\s+(?:of\s+)?garlic|garlic\s+(?:\d+(?:\.\d+)?\s+)?cloves?)\b/.exec(
			normalizedContext,
		)
	if (!measuredGarlic || measuredGarlic.index == null) return false
	const localContext = normalizedContext.slice(
		Math.max(0, measuredGarlic.index - 80),
		measuredGarlic.index + 120,
	)
	return (
		/\b(?:minc|chop|crush|grate|slice|saute|sauté|cook|add)\w*/.test(
			localContext,
		) &&
		!/\b(?:roast|roasted|preserv|pickl|dried|dry|powder|granulat|jarred|whole)\w*/.test(
			localContext,
		) &&
		!/\b(?:or|either|optional|as needed|to taste|paste)\b/.test(localContext)
	)
}

export function resolveFoundationFood(
	foods: UsdaFoundationFood[],
	label: string,
	context?: string,
) {
	const exact = findExactFoundationFood(foods, label)
	if (exact) return exact

	// A generic recipe label may be promoted only when its own measured form
	// and preparation context identify the USDA source-native form. This is not
	// a synonym table: drying, preserving, roasting, powdering, and ambiguous
	// references deliberately remain unmapped.
	const normalizedLabel = normalizeFoundationLabel(label)
	if (normalizedLabel === 'garlic' && hasMeasuredRawGarlicContext(context)) {
		return findExactFoundationFood(foods, 'Garlic, raw')
	}

	return findExactFoundationFood(
		foods,
		FOUNDATION_CATALOG_INVERSIONS[normalizedLabel] ?? '',
	)
}

export function compareExactFoundationFoods(
	foods: UsdaFoundationFood[],
	firstLabel: string,
	secondLabel: string,
	context?: string,
): UsdaFoundationPair | null {
	const first = resolveFoundationFood(foods, firstLabel, context)
	const second = resolveFoundationFood(foods, secondLabel)
	if (!first || !second || first.fdcId === second.fdcId) return null
	if (first.basis !== '100 g' || second.basis !== '100 g') return null
	const rows = Object.keys(first.nutrients)
		.filter(nutrientId => {
			const row = first.nutrients[nutrientId]
			return String(row.nutrientId) === nutrientId
		})
		.map(nutrientId => ({
			first: first.nutrients[nutrientId],
			second: second.nutrients[nutrientId],
		}))
		.filter(
			(
				row,
			): row is {
				first: UsdaFoundationNutrient
				second: UsdaFoundationNutrient
			} =>
				Boolean(row.second) &&
				Number.isSafeInteger(row.first.foodNutrientId) &&
				row.first.foodNutrientId > 0 &&
				Number.isSafeInteger(row.second.foodNutrientId) &&
				row.second.foodNutrientId > 0 &&
				Number.isSafeInteger(row.first.nutrientId) &&
				row.first.nutrientId > 0 &&
				Boolean(row.first.unitName.trim()) &&
				row.first.unitName === row.second.unitName &&
				row.first.nutrientId === row.second.nutrientId,
		)
	return rows.length > 0 ? { first, second, rows } : null
}

export function nutrientDisplayState(nutrient: UsdaFoundationNutrient) {
	if (typeof nutrient.amount !== 'number' || !Number.isFinite(nutrient.amount))
		return 'unknown' as const
	if (nutrient.limitOfQuantification !== null) {
		// FDC stores a censored component amount as zero and its positive bound
		// separately. Zero/invalid thresholds do not establish an exact amount.
		return Number.isFinite(nutrient.limitOfQuantification) &&
			nutrient.limitOfQuantification > 0 &&
			nutrient.amount === 0
			? ('loq' as const)
			: ('unknown' as const)
	}
	// Preserve unusual finite source values visibly instead of clamping to zero.
	// They are not eligible for the exact-difference presentation.
	if (nutrient.amount < 0) return 'reportedNegative' as const
	return nutrient.amount === 0
		? ('reportedZero' as const)
		: ('reported' as const)
}

/** Exact differences require two uncensored, finite values in the same unit. */
export function formatFoundationDelta(
	first: UsdaFoundationNutrient,
	second: UsdaFoundationNutrient,
) {
	const exact = (nutrient: UsdaFoundationNutrient) => {
		const state = nutrientDisplayState(nutrient)
		return state === 'reported' || state === 'reportedZero'
	}
	if (
		!exact(first) ||
		!exact(second) ||
		!first.unitName.trim() ||
		first.unitName !== second.unitName ||
		first.nutrientId !== second.nutrientId
	)
		return null
	const delta = (second.amount as number) - (first.amount as number)
	if (!Number.isFinite(delta)) return null
	const rounded = Number(delta.toFixed(4))
	return `${rounded > 0 ? '+' : ''}${rounded}`
}

export function formatFoundationAmount(
	nutrient: UsdaFoundationNutrient,
	unknown = 'unknown',
) {
	const state = nutrientDisplayState(nutrient)
	if (state === 'unknown') return unknown
	if (state === 'loq') {
		return `< ${nutrient.limitOfQuantification ?? 'threshold'} ${nutrient.unitName}`
	}
	return `${nutrient.amount ?? '—'} ${nutrient.unitName}`
}
