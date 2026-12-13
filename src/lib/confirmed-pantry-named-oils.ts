// Codex CXS 210-1999 §§2.1 (origin), 2.2 (virgin form), and 4 (additives).
// Exact admitted ingredient names only. This does not verify a packaged item.
export const NAMED_OIL_ORIGIN_SOURCE =
	'https://workspace.fao.org/sites/codex/Standards/CXS%20210-1999/CXS_210e.pdf#page=3'

const names = new Set(['virgin coconut oil', 'virgin sunflower oil'])
const supportedDiets = new Set(['vegetarian', 'no_pork'])
export const NAMED_OIL_TECHNIQUE_POLICY = 'egg-white-peaks-exact-fats-v1'

export function exactNamedOilKey(value: unknown): string | undefined {
	if (typeof value !== 'string') return
	const key = value.trim().toLowerCase()
	return names.has(key) ? key : undefined
}

export function admitNamedOilPantry(
	diets: string[],
	allergies: string[],
	pantry: unknown,
	original: string,
): Map<string, string> {
	const admitted = new Map<string, string>()
	if (
		!diets.length ||
		diets.some(diet => !supportedDiets.has(diet.trim().toLowerCase())) ||
		allergies.length ||
		!Array.isArray(pantry) ||
		pantry.length > 60 ||
		pantry.some(item => typeof item !== 'string')
	)
		return admitted
	for (const item of pantry) {
		const key = exactNamedOilKey(item)
		if (key && key !== exactNamedOilKey(original) && !admitted.has(key))
			admitted.set(key, item.trim())
	}
	return admitted
}
