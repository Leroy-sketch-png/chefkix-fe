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
		const words = part.trim().split(/\s+/u)
		return (
			words.length > 0 &&
			words.length <= 5 &&
			/^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u.test(part.trim()) &&
			!words.some(word => disallowedWords.has(word.toLowerCase()))
		)
	}
	return parts.every(isSimpleIngredientName)
}
