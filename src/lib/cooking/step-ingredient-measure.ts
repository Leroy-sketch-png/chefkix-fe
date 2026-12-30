type Ingredient = { name: string; quantity?: string | number | null; unit?: string | null }
type Step = { stepNumber: number; description: string; ingredients?: Ingredient[] }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

/** A recipe total belongs to a step only when the ingredient occurs once in
 * the complete instructions, without a partial-use qualifier. Otherwise omit
 * the amount rather than inventing a per-step allocation. */
export function stepIngredientMeasure(ingredient: Ingredient, steps: Step[], stepNumber: number) {
	// A structured step amount is already allocated to this step. Never
	// replace it with the recipe total, even when the prose omits the name.
	const selected = steps.filter(step => step.stepNumber === stepNumber)
	if (selected.length !== 1) return null
	const key = (name: string) => name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
	const structured = (selected[0].ingredients ?? []).filter(item => key(item.name) === key(ingredient.name))
	if (structured.length > 1) return null
	if (structured.length === 1) {
		const item = structured[0]
		return item.quantity != null && item.unit?.trim()
			? { quantity: item.quantity, unit: item.unit }
			: null
	}
	const name = ingredient.name.trim().replace(/^fresh\s+/iu, '')
	if (!name || ingredient.quantity == null || !ingredient.unit?.trim()) return null
	const pattern = new RegExp(`(?<![\\p{L}\\p{N}-])${escape(name)}(?![\\p{L}\\p{N}-])`, 'giu')
	const occurrences = steps.flatMap(step =>
		[...step.description.matchAll(pattern)].map(match => ({
			stepNumber: step.stepNumber,
			before: step.description.slice(0, match.index),
		})),
	)
	if (occurrences.length !== 1 || occurrences[0].stepNumber !== stepNumber ||
		/\b(?:some|half|part|remaining|rest of|a little|a pinch of|a splash of|to taste|bottled|frozen|concentrated|powdered|dried|canned)\s+(?:the\s+)?$/iu.test(occurrences[0].before)) return null
	if (/^fresh\s+/iu.test(ingredient.name) && steps.some(step =>
		new RegExp(`${escape(name)}\\s+(?:concentrate|powder|syrup)\\b`, 'iu').test(step.description)
	)) return null
	return { quantity: ingredient.quantity, unit: ingredient.unit }
}
