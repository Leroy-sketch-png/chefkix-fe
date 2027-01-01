import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import { confirmedPantryName } from './confirmed-pantry-names'
import { cookingIngredientDisplay } from './ingredient-display'

const EXCLUSION_CUE =
	/(?:\b(?:no|none|without|out of|ran out of|used up|not available|unavailable|don't have|do not have|cannot find|can't find|avoid)\b|\b(?:het|khong co|khong con|thieu|da het|tranh)\b)/iu
const EXCLUSION_BEFORE =
	/(?:^|\s)(?:no|none|without|out of|ran out of|used up|not available|unavailable|don't have|do not have|cannot find|can't find|avoid|het|khong co|khong con|thieu|da het|tranh)(?:\s+[\p{L}\p{M}]+){0,3}\s*$/iu
const EXCLUSION_AFTER =
	/^\s*(?:is|are|was|were)?\s*(?:not available|unavailable|gone|missing|used up|het|khong con|khong co)\b/iu
const CLAUSE_BREAK =
	/[,;.!?\n]+|\b(?:but|however|although|except|nhung|ma|tru(?: khi)?)\b/iu

const fold = (value: string) =>
	value
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/gu, '')
		.replace(/[đĐ]/gu, 'd')
		.toLocaleLowerCase('en-US')
		.replace(/\s+/gu, ' ')
		.trim()

const clean = (value: string) =>
	value.normalize('NFC').trim().replace(/\s+/gu, ' ')

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

function aliasesFor(
	name: string,
): { value: string; juiceQualified: boolean }[] {
	const resolved = confirmedPantryName(name) ?? clean(name)
	const canonical = ingredientIdentityKey(resolved)
	const values = new Set([name, resolved])
	values.add(cookingIngredientDisplay('en', resolved))
	values.add(cookingIngredientDisplay('vi', resolved))
	const isJuice = /\bjuice$/iu.test(canonical)
	if (isJuice) {
		const base = canonical.replace(/\s+juice$/iu, '').replace(/^fresh\s+/iu, '')
		values.add(base)
		values.add(cookingIngredientDisplay('en', base))
		values.add(cookingIngredientDisplay('vi', base))
	}
	return [...values]
		.map(clean)
		.filter(Boolean)
		.sort((left, right) => right.length - left.length)
		.map(value => ({ value, juiceQualified: isJuice }))
}

function wholeAlias(clause: string, alias: string) {
	return new RegExp(
		`(?<![\\p{L}\\p{N}_])${escapeRegExp(fold(alias))}(?![\\p{L}\\p{N}_])`,
		'iu',
	).exec(fold(clause))
}

/** Explicit unavailability only; positive stock is never inferred. */
export function isExplicitlyExcluded(name: string, context: string): boolean {
	if (typeof name !== 'string' || typeof context !== 'string') return false
	const aliases = aliasesFor(name)
	if (!aliases.length) return false
	// Vietnamese "chanh" alone covers both citrus options. A named variety
	// still excludes only that variety, never its sibling.
	const citrus = aliases.some(alias =>
		/^(?:fresh )?(?:lemon|lime)(?: juice)?$/.test(fold(alias.value)),
	)
	for (const clause of fold(context).split(CLAUSE_BREAK)) {
		if (!clause || !EXCLUSION_CUE.test(fold(clause))) continue
		const foldedClause = fold(clause)
		if (citrus) {
			const bare =
				/\bchanh(?=\s+(?:roi|nua|luon|mat|nha|thoi|va|voi)\b|$)/u.exec(
					foldedClause,
				)
			if (bare && EXCLUSION_BEFORE.test(foldedClause.slice(0, bare.index)))
				return true
		}
		for (const alias of aliases) {
			const match = wholeAlias(foldedClause, alias.value)
			if (!match || match.index == null) continue
			const before = foldedClause.slice(0, match.index)
			const after = foldedClause.slice(match.index + match[0].length)
			if (!EXCLUSION_BEFORE.test(before) && !EXCLUSION_AFTER.test(after))
				continue
			if (!alias.juiceQualified) {
				if (/\bjuice\b/iu.test(after)) continue
				if (/(?:nuoc cot|nuoc chanh)\s*$/iu.test(before)) continue
			}
			return true
		}
	}
	return false
}
