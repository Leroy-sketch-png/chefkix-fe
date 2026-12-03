import { ingredientIdentityKey } from '@/lib/ingredient-identity'

export interface ExactIngredientFit {
	provided: string[]
	matched: string[]
	missing: string[]
}

/** Returns comparable names only when the recipe supplied a nonempty complete list. */
export function getRecipeIngredientNamesForFit(
	value: unknown,
): string[] | null {
	if (!Array.isArray(value) || value.length === 0) return null
	const names: string[] = []
	for (const item of value) {
		if (!item || typeof item !== 'object' || Array.isArray(item)) return null
		const name = (item as { name?: unknown }).name
		if (typeof name !== 'string' || !name.trim()) return null
		names.push(name.trim())
	}
	return names
}

/** Mirrors stored-recipe matching: canonical Unicode, case/space-folded exact names. */
export function getExactIngredientFit(
	providedIngredients: string[],
	recipeIngredients: string[],
): ExactIngredientFit {
	const provided = uniqueInputNames(providedIngredients)
	const providedKeys = new Set(provided.map(ingredientIdentityKey))
	const recipeNames = uniqueRecipeNames(recipeIngredients)
	const matched = recipeNames.filter(name =>
		providedKeys.has(ingredientIdentityKey(name)),
	)
	const matchedKeys = new Set(matched.map(ingredientIdentityKey))

	return {
		provided,
		matched,
		missing: recipeNames.filter(
			name => !matchedKeys.has(ingredientIdentityKey(name)),
		),
	}
}

function uniqueInputNames(names: string[]) {
	const seen = new Set<string>()
	return names.flatMap(name => {
		if (typeof name !== 'string') return []
		const cleaned = name.trim()
		if (!cleaned) return []
		const key = ingredientIdentityKey(cleaned)
		if (seen.has(key)) return []
		seen.add(key)
		return [cleaned]
	})
}

function uniqueRecipeNames(names: string[]) {
	const unique = new Map<string, string>()
	for (const name of names) {
		if (typeof name !== 'string') continue
		const cleaned = name.trim()
		if (!cleaned) continue
		const key = ingredientIdentityKey(cleaned)
		unique.set(key, cleaned)
	}
	return [...unique.values()]
}
