import { cookingIngredientDisplay } from './ingredient-display'

const normalize = (value: string) =>
	value.normalize('NFC').toLocaleLowerCase().replace(/\s+/gu, ' ').trim()

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A selected supply is a cook's assertion, not evidence that overrides a
// contradictory report. Reject rather than guess which statement is current.
export function conflictingUnseasonedSupply(report: string, selected: readonly string[]) {
	const clauses = normalize(report).split(/[.!?;\n]+/u)
	const contradiction = /\b(?:no|none|without|out of|used up|not (?:have|available)|already seasoned|already salted|already cooked)\b|không (?:còn|có|dùng)|hết|đã nêm|đã ướp|đã dùng|đã nấu/iu
	return selected.some(name => {
		const names = [name, cookingIngredientDisplay('vi', name), cookingIngredientDisplay('en', name)]
		return names.some(alias => {
			const normalized = normalize(alias)
			if (!normalized) return false
			const mention = new RegExp(`(?<![\\p{L}\\p{N}_])${escape(normalized)}(?![\\p{L}\\p{N}_])`, 'u')
			return clauses.some(clause => mention.test(clause) && contradiction.test(clause))
		})
	})
}
