/**
 * Returns true only for a simple, single authored "A or B" ingredient line.
 * The line is never rewritten or split for display; ambiguous preparation text
 * remains untouched and does not receive an options label.
 */
export function hasExplicitRecipeOption(ingredientName: string): boolean {
	const value = ingredientName.trim()
	if (!value || value.length > 100 || /[,;:()\d]/u.test(value)) return false
	const parts = value.split(/\s+(?:or|hoặc)\s+/iu)
	if (parts.length !== 2) return false
	const disallowedWords = new Set([
		'as',
		'divided',
		'for',
		'optional',
		'reserve',
		'taste',
		'to',
		'with',
		'without',
	])
	const isSimpleIngredientName = (part: string) => {
		const name = part.trim().normalize('NFKC').toLowerCase()
		const words = name.split(/\s+/u)
		return (
			words.length > 0 &&
			words.length <= 5 &&
			/^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u.test(part.trim()) &&
			!words.some(word => disallowedWords.has(word)) &&
			// A negative clause is neither an ingredient name nor an author option.
			!/(?:^|\s)(?:no|not|never|don't|avoid|omit|đừng|chớ|tránh|không\s+(?:dùng|sử\s+dụng|cho|thêm|thay|nên|được|bao\s+giờ))(?:\s|$)/u.test(
				name,
			)
		)
	}
	return parts.every(isSimpleIngredientName)
}

/** A verbatim, standalone ingredient choice in the active instruction. */
export function getExplicitStepOption(
	step: string | undefined,
	ingredientName: string,
): string | undefined {
	return getExplicitStepChoice(step, ingredientName)?.quote
}

/** Reuse the same narrow parser for the quote and the exact alternative form. */
export function getExplicitStepChoice(
	step: string | undefined,
	ingredientName: string,
): { quote: string; alternative: string } | undefined {
	const quote = step?.trim()
	const choice = quote?.match(/^(.+)\s+(?:to taste|tùy khẩu vị)\.?$/iu)?.[1]
	if (!quote || !choice || !hasExplicitRecipeOption(choice)) return undefined
	const [first, second] = choice.split(/\s+(?:or|hoặc)\s+/iu)
	const normalize = (value: string) =>
		value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
	const alternative = normalize(second)
	if (
		normalize(first) === alternative ||
		/^(?:omit|skip|leave out|wait|stir|add|remove|sweeten|bỏ|bỏ qua|chờ|khuấy|thêm|nêm|tạo ngọt)(?:\s|$)/iu.test(
			alternative,
		)
	)
		return undefined
	// Bind to the original named ingredient, not a clause or another ingredient.
	return normalize(first) === normalize(ingredientName)
		? { quote, alternative: second.trim() }
		: undefined
}
