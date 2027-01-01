import {
	cookingIngredientDisplay,
	cookingIngredientSourceNames,
} from './ingredient-display'
import { confirmedPantryName } from './confirmed-pantry-names'

export type PantryInput = {
	names: string[]
	uncertain: string[]
}

const SAFE_TYPO_HINTS: Readonly<Record<string, string>> = {
	'dau dua': 'coconut oil',
	'dau dua ': 'coconut oil',
	'nuoc mam': 'fish sauce',
	'nuoc tuong': 'soy sauce',
	'nuoc cot chanh vang': 'lemon juice',
	'nuoc cot chanh xanh': 'lime juice',
}

const GENERIC_HINTS: Readonly<Record<string, string>> = {
	chanh: 'chanh',
	dầu: 'dầu',
	dau: 'dầu',
	'dầu ăn': 'dầu ăn',
	'dau an': 'dầu ăn',
	'cooking oil': 'cooking oil',
}

const LOCAL_FORMS: Readonly<Record<string, string>> = {
	'đậu hũ': 'tofu',
	'đậu hủ': 'tofu',
	giấm: 'vinegar',
	vinegar: 'vinegar',
}

const CONTRAST = /\b(?:but|however|except|although|nhưng|trừ(?:\s+khi)?|mà)\b/iu
const ALTERNATIVE = /\b(?:or|either|hoặc|hay)\b/iu
const QUESTION_OR_UNKNOWN =
	/[?]|\b(?:maybe|perhaps|might|could|not sure|unsure|unknown|can'?t tell)\b|(?:có thể|không chắc|không biết|hình như|chắc là)/iu
const ALLERGY = /\b(?:allerg(?:y|ic)|sensitive to|dị ứng|mẫn cảm)\b/iu
const NEGATION =
	/\b(?:no|none|without|out of|used up|not available|don't have|do not have|cannot find|can't find|don't like|do not like|avoid)\b|\bkhông\s+(?:có|còn|dùng|thích)|\btránh\b|\bhết\b|\bchẳng\s+có\b/iu
const POSITIVE_CUE =
	/\b(?:have|has|with|available|still|still have)\b|\b(?:có|còn|vẫn còn)\b/iu
const NATURAL_PREFIX =
	/^(?:i|we|you|they|have|has|with|available|my|our|there|mình|tôi|có|trong|nhà|còn|vẫn)\b/iu

const normalize = (value: string) =>
	value.normalize('NFC').replace(/\s+/gu, ' ').trim()

const canonical = (name: string) => {
	const key = name.toLocaleLowerCase('en-US')
	if (key === 'eggs') return 'egg'
	if (key === 'mushroom') return 'mushrooms'
	return key
}

const unique = (values: readonly string[]) => [...new Set(values)]

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const containsWhole = (text: string, phrase: string) =>
	new RegExp(
		`(?<![\\p{L}\\p{N}_])${escaped(phrase)}(?![\\p{L}\\p{N}_])`,
		'iu',
	).test(text)

const ingredientVariants = (name: string) => [
	name,
	cookingIngredientDisplay('vi', name),
	cookingIngredientDisplay('en', name),
	...Object.entries(LOCAL_FORMS)
		.filter(([, candidate]) => candidate === name)
		.map(([form]) => form),
]

function isEmbeddedGeneric(text: string, name: string): boolean {
	const source = text.toLocaleLowerCase('vi-VN')
	return ingredientVariants(name).some(variant => {
		const value = variant.toLocaleLowerCase('vi-VN')
		const match = source.match(
			new RegExp(
				`(?<![\\p{L}\\p{N}_])${escaped(value)}(?![\\p{L}\\p{N}_])`,
				'iu',
			),
		)
		const index = match?.index ?? -1
		if (index < 0) return false
		const before = source.slice(0, index).trim()
		const after = source.slice(index + value.length).trim()
		const beforeAllowed =
			!before ||
			/[,;]$/u.test(before) ||
			/(?:^|\s)(?:i|we|you|they|have|has|with|available|my|our|there|mình|tôi|có|con|không|trong bếp|nhà|còn|vẫn còn|hết|thích|mùi|and|or|và|hoặc|với|,)$/iu.test(
				before,
			)
		const afterAllowed =
			!after ||
			/^(?:and|or|và|hoặc|với|ăn\s+với|only|just|thôi|,|;|\.|\?|!|rồi|nhé|nha|vẫn còn|still)/iu.test(
				after,
			)
		return !beforeAllowed || !afterAllowed
	})
}

function directEntryName(text: string): string | null {
	const value = normalize(text)
	if (
		!value ||
		value.length > 100 ||
		NATURAL_PREFIX.test(value) ||
		NEGATION.test(value) ||
		QUESTION_OR_UNKNOWN.test(value) ||
		ALTERNATIVE.test(value) ||
		CONTRAST.test(value) ||
		/(?:,|;|\s+(?:and|or|with|và|hoặc|với)\s+)/iu.test(value) ||
		/^(?:anything|everything|nothing|something)$/iu.test(value) ||
		value.toLocaleLowerCase('vi-VN') === 'chanh'
	)
		return null
	const confirmed = confirmedPantryName(value)
	return confirmed ? canonical(confirmed) : null
}

function exactNames(text: string): string[] {
	const found = [
		...cookingIngredientSourceNames(text).map(canonical),
		...Object.entries(LOCAL_FORMS)
			.filter(([form]) => containsWhole(text, form))
			.map(([, name]) => name),
	]
	const names = unique(found)
	const specific = names.filter(
		name =>
			!isEmbeddedGeneric(text, name) &&
			!names.some(
				other =>
					other !== name &&
					(other.endsWith(` ${name}`) || other.startsWith(`${name} `)),
			),
	)
	const source = text.toLocaleLowerCase('vi-VN')
	const position = (name: string) => {
		const variants = [
			name,
			cookingIngredientDisplay('vi', name),
			cookingIngredientDisplay('en', name),
			...Object.entries(LOCAL_FORMS)
				.filter(([, candidate]) => candidate === name)
				.map(([form]) => form),
			...(name === 'tofu' ? ['đậu hũ', 'đậu hủ'] : []),
		]
		const indexes = variants
			.map(value => source.indexOf(value.toLocaleLowerCase('vi-VN')))
			.filter(index => index >= 0)
		return indexes.length ? Math.min(...indexes) : Number.MAX_SAFE_INTEGER
	}
	return specific.sort((a, b) => position(a) - position(b))
}

function splitContrastive(
	text: string,
): Array<{ text: string; blocked: boolean }> {
	const pieces: Array<{ text: string; blocked: boolean }> = []
	let carryNegation = false
	const clauses = text.split(
		/(\b(?:but|however|except|although|nhưng|trừ(?:\s+khi)?|mà)\b)/iu,
	)

	for (let index = 0; index < clauses.length; index += 1) {
		const clause = clauses[index]
		if (!clause) continue
		if (CONTRAST.test(clause)) {
			// An exception excludes what follows; a normal contrast starts a
			// fresh assertion so a prior "no" does not leak across "but".
			carryNegation = /\b(?:except|trừ(?:\s+khi)?)\b/iu.test(clause)
			continue
		}

		for (const part of clause.split(/[,.;!\n]+/u)) {
			const value = normalize(part)
			if (!value) continue
			const negative = NEGATION.test(value)
			const positive =
				POSITIVE_CUE.test(value) && !/\bkhông\s+(?:có|còn)\b/iu.test(value)
			if (carryNegation && positive && !negative) carryNegation = false
			const blocked = carryNegation
			pieces.push({ text: value, blocked })
			if (negative) carryNegation = true
			else if (positive) carryNegation = false
		}
	}
	return pieces
}

function hintForUnknown(text: string): string[] {
	const lowered = text.toLocaleLowerCase('vi-VN')
	const hints: string[] = []
	const phrases = Object.entries(GENERIC_HINTS).sort(
		([a], [b]) => b.length - a.length,
	)
	for (const [phrase, hint] of phrases) {
		if (
			hints.some(
				existing =>
					phrase !== existing &&
					(existing.includes(phrase) || phrase.includes(existing)),
			)
		) {
			continue
		}
		if (containsWhole(lowered, phrase)) {
			hints.push(hint)
		}
	}
	for (const typo of Object.keys(SAFE_TYPO_HINTS)) {
		if (lowered.includes(typo.trim())) {
			return hints.filter(
				hint => !['dầu', 'dầu ăn', 'cooking oil'].includes(hint),
			)
		}
	}
	return hints
}

function hintPosition(hint: string, text: string): number {
	const lowered = text.toLocaleLowerCase('vi-VN')
	const variants = [
		hint,
		cookingIngredientDisplay('vi', hint),
		cookingIngredientDisplay('en', hint),
		...Object.entries(SAFE_TYPO_HINTS)
			.filter(([, value]) => value === hint)
			.map(([phrase]) => phrase),
		...Object.entries(GENERIC_HINTS)
			.filter(([, value]) => value === hint)
			.map(([phrase]) => phrase),
		...Object.entries(LOCAL_FORMS)
			.filter(([, value]) => value === hint)
			.map(([phrase]) => phrase),
	]
		.map(value => lowered.indexOf(value.toLocaleLowerCase('vi-VN')))
		.filter(index => index >= 0)
	return variants.length ? Math.min(...variants) : Number.MAX_SAFE_INTEGER
}

function typoHints(text: string): string[] {
	const lowered = text.toLocaleLowerCase('vi-VN')
	return Object.entries(SAFE_TYPO_HINTS)
		.filter(([phrase]) => {
			const escaped = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
			return new RegExp(
				`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`,
				'iu',
			).test(lowered)
		})
		.map(([, hint]) => hint)
}

/**
 * Parse a cook's free-form pantry note without turning uncertainty into stock.
 * Only maintained complete names in positive clauses become `names`; all other
 * signals are clarification hints and must not be sent as confirmed pantry.
 */
export function parsePantryInput(text: string): PantryInput {
	if (typeof text !== 'string' || !text.trim())
		return { names: [], uncertain: [] }

	const input = normalize(text).slice(0, 1000)
	const names: string[] = []
	const knownInInput = exactNames(input)
	const genericHints = hintForUnknown(input).filter(
		hint =>
			!knownInInput.some(name =>
				[
					name,
					cookingIngredientDisplay('vi', name),
					cookingIngredientDisplay('en', name),
				].some(variant =>
					variant
						.toLocaleLowerCase('vi-VN')
						.includes(hint.toLocaleLowerCase('vi-VN')),
				),
			),
	)
	const uncertain: string[] = [...typoHints(input), ...genericHints]

	for (const piece of splitContrastive(input)) {
		const direct = directEntryName(piece.text)
		const candidates = direct ? [direct] : exactNames(piece.text)
		if (!candidates.length) continue
		if (
			piece.blocked ||
			NEGATION.test(piece.text) ||
			ALLERGY.test(piece.text) ||
			QUESTION_OR_UNKNOWN.test(piece.text) ||
			ALTERNATIVE.test(piece.text) ||
			CONTRAST.test(piece.text)
		) {
			uncertain.push(...candidates)
		} else {
			names.push(...candidates)
		}
	}

	const disputed = new Set(uncertain)
	const orderedUncertain = unique(uncertain).sort(
		(a, b) => hintPosition(a, input) - hintPosition(b, input),
	)
	return {
		names: unique(names).filter(name => !disputed.has(name)),
		uncertain: orderedUncertain,
	}
}
