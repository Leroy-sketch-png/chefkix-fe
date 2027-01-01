type Ingredient = {
	name: string
	quantity?: string | number | null
	unit?: string | null
}
type Step = {
	stepNumber: number
	description: string
	ingredients?: Ingredient[]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

const quantityToken = '(?:\\d+(?:\\.\\d+)?(?:\\s*\\/\\s*\\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])'
const unitToken =
	'(?:tbsp|tablespoons?|tsp|teaspoons?|cups?|ml|millilit(?:er|re)s?|muỗng\\s+c(?:a|à)nh|thìa\\s+c(?:a|à)nh|muỗng\\s+c(?:a|à)\\s*phê|thìa\\s+c(?:a|à)\\s*phê)'

const aliasesFor = (name: string) => {
	const normalized = name
		.normalize('NFC')
		.trim()
		.replace(/^fresh\s+/iu, '')
	const lower = normalized.toLowerCase()
	const aliases = [normalized]
	if (lower === 'lime juice')
		aliases.push('nước cốt chanh xanh', 'nước cốt chanh')
	if (lower === 'lemon juice') aliases.push('nước cốt chanh vàng')
	return [...new Set(aliases)].sort((a, b) => b.length - a.length)
}

/** A recipe total belongs to a step only when the ingredient occurs once in
 * the complete instructions, without a partial-use qualifier. Otherwise omit
 * the amount rather than inventing a per-step allocation. */
export function stepIngredientMeasure(
	ingredient: Ingredient,
	steps: Step[],
	stepNumber: number,
) {
	// A structured step amount is already allocated to this step. Never
	// replace it with the recipe total, even when the prose omits the name.
	const selected = steps.filter(step => step.stepNumber === stepNumber)
	if (selected.length !== 1) return null
	const key = (name: string) =>
		name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
	const structured = (selected[0].ingredients ?? []).filter(
		item => key(item.name) === key(ingredient.name),
	)
	if (structured.length > 1) return null
	if (structured.length === 1) {
		const item = structured[0]
		return item.quantity != null && item.unit?.trim()
			? { quantity: item.quantity, unit: item.unit }
			: null
	}
	const name = ingredient.name.trim().replace(/^fresh\s+/iu, '')
	if (!name || ingredient.quantity == null || !ingredient.unit?.trim())
		return null
	const aliasPattern = aliasesFor(ingredient.name).map(escape).join('|')
	const pattern = new RegExp(
		`(?<![\\p{L}\\p{N}-])(?:${aliasPattern})(?![\\p{L}\\p{N}-])`,
		'giu',
	)
	const occurrences = steps.flatMap(step =>
		[...step.description.matchAll(pattern)].map(match => ({
			stepNumber: step.stepNumber,
			description: step.description,
			matchIndex: match.index ?? 0,
			before: step.description.slice(0, match.index),
		})),
	)
	if (occurrences.length !== 1 || occurrences[0].stepNumber !== stepNumber)
		return null
	const occurrence = occurrences[0]
	const partialBefore =
		/\b(?:some|half|one half|a half|part|remaining|rest of|a little|a pinch of|a splash of|to taste|bottled|frozen|concentrated|powdered|dried|canned)\s+(?:of\s+)?(?:the\s+)?$/iu
	const partialVietnameseBefore =
		/(?:một nửa|nửa|một ít|còn lại|phần còn lại|một chút|một nhúm|một chút ít)\s*$/iu
	const unsafeAfter =
		/\b(?:divided|split|remaining|rest|reserve|reserved|to taste)\b|(?:chia đều|để lại|phần còn lại)/iu
	if (
		partialBefore.test(occurrence.before) ||
		partialVietnameseBefore.test(occurrence.before) ||
		unsafeAfter.test(occurrence.description)
	)
		return null
	if (
		/^fresh\s+/iu.test(ingredient.name) &&
		steps.some(step =>
			new RegExp(
				`${escape(name)}\\s+(?:concentrate|powder|syrup)\\b`,
				'iu',
			).test(step.description),
		)
	)
		return null
	const explicit = new RegExp(
		`${quantityToken}\\s+(${unitToken})\\s+(?:the\\s+)?(?:fresh\\s+)?(?:${aliasPattern})\\b`,
		'iu',
	).exec(occurrence.description)
	if (explicit) {
		const quantityMatch = new RegExp(quantityToken, 'iu').exec(explicit[0])
		if (quantityMatch) return { quantity: quantityMatch[0], unit: explicit[1] }
	}
	return { quantity: ingredient.quantity, unit: ingredient.unit }
}
