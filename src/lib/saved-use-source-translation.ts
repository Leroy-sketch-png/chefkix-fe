import { cookingIngredientDisplay } from './cooking/ingredient-display'

export type SavedUseSourceField = 'alternative' | 'context'

export type SavedUseSourceTranslationKey =
	| 'savedUseContextHigherHeatDisplay'
	| 'savedUseContextVeganBakingDisplay'
	| 'savedUseAlternativeGheeDisplay'
	| 'savedUseAlternativeCoconutOilDisplay'
	| 'savedUseIngredientButterDisplay'

const CONTEXT_TRANSLATIONS: Record<string, SavedUseSourceTranslationKey> = {
	'for higher heat': 'savedUseContextHigherHeatDisplay',
	'vegan baking': 'savedUseContextVeganBakingDisplay',
	'for vegan baking': 'savedUseContextVeganBakingDisplay',
}

const INGREDIENT_TRANSLATIONS: Record<string, SavedUseSourceTranslationKey> = {
	butter: 'savedUseIngredientButterDisplay',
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
			: INGREDIENT_TRANSLATIONS[exactValue]) ?? null
	)
}

/** Exact ingredient names only; unknown source wording remains untouched. */
export function getSavedUseIngredientTranslationKey(
	value: string,
): SavedUseSourceTranslationKey | null {
	const exactValue = value.trim().toLowerCase()
	return INGREDIENT_TRANSLATIONS[exactValue] ?? null
}

export function getSavedUseIngredientDisplay(
	locale: string,
	value: string,
	translate: (key: SavedUseSourceTranslationKey) => string,
): string {
	const translationKey =
		locale.split('-')[0] === 'vi'
			? getSavedUseIngredientTranslationKey(value)
			: null
	return translationKey
		? translate(translationKey)
		: locale.split('-')[0] === 'vi'
			? cookingIngredientDisplay(locale, value)
			: value
}
