/** Collapse spacing and canonical Unicode composition for ingredient identity. */
export function ingredientIdentityKey(value: string): string {
	return cleanIngredientQuery(value).toLowerCase().normalize('NFC')
}

/** Canonicalize transport text without folding accents or changing letter case. */
export function cleanIngredientQuery(value: string): string {
	return value.trim().replace(/\s+/gu, ' ').normalize('NFC')
}
