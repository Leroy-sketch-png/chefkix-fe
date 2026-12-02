export type SavedUseSourceField = 'alternative' | 'context'

export type SavedUseSourceTranslationKey =
	| 'savedUseContextHigherHeatDisplay'
	| 'savedUseContextVeganBakingDisplay'
	| 'savedUseAlternativeGheeDisplay'
	| 'savedUseAlternativeCoconutOilDisplay'

const CONTEXT_TRANSLATIONS: Record<string, SavedUseSourceTranslationKey> = {
	'for higher heat': 'savedUseContextHigherHeatDisplay',
	'vegan baking': 'savedUseContextVeganBakingDisplay',
	'for vegan baking': 'savedUseContextVeganBakingDisplay',
}

const ALTERNATIVE_TRANSLATIONS: Record<string, SavedUseSourceTranslationKey> = {
	ghee: 'savedUseAlternativeGheeDisplay',
	'coconut oil': 'savedUseAlternativeCoconutOilDisplay',
}

/** Only exact reviewed source values are translated; new content stays verbatim. */
export function getSavedUseSourceTranslationKey(
	field: SavedUseSourceField,
	value: string,
): SavedUseSourceTranslationKey | null {
	const exactValue = value.trim().toLowerCase()
	if (!exactValue) return null

	return (
		(field === 'context'
			? CONTEXT_TRANSLATIONS[exactValue]
			: ALTERNATIVE_TRANSLATIONS[exactValue]) ?? null
	)
}
