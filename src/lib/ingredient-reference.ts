import sourceRules from '@/features/graph-explorer/data/ingredientSourceRules.json'

export type ParsedIngredientReference = {
	name: string
	qualifiers: string[]
	components: string[]
}

const rules = sourceRules as {
	aliases: Record<string, string[]>
	mixtures: Record<string, string[]>
	usda: Record<string, unknown>
}
const aliasOwners = new Map<string, Set<string>>()

export function normalizeIngredientReference(value: string) {
	return value
		.normalize('NFC')
		.toLocaleLowerCase('en-US')
		.replace(/[’‘]/g, "'")
		.replace(/[_‐‑–—-]/g, ' ')
		.replace(/\s+/gu, ' ')
		.trim()
}

for (const [canonical, aliases] of Object.entries(rules.aliases)) {
	for (const alias of [canonical, ...aliases]) {
		const key = normalizeIngredientReference(alias)
		const owners = aliasOwners.get(key) ?? new Set<string>()
		owners.add(canonical)
		aliasOwners.set(key, owners)
	}
}

for (const canonical of Object.keys(rules.usda)) {
	const key = normalizeIngredientReference(canonical)
	const owners = aliasOwners.get(key) ?? new Set<string>()
	owners.add(canonical)
	aliasOwners.set(key, owners)
}

// These qualifiers affect source selection and are retained after parsing.
const qualifierPatterns: Array<[string, RegExp]> = [
	['raw', /\b(?:raw|uncooked)\b/],
	['cooked', /\b(?:cooked|boiled|steamed)\b/],
	['dry', /\b(?:dry|dried|dehydrated)\b/],
	['canned', /\bcanned\b/],
	['roasted', /\broasted\b/],
	['frozen', /\bfrozen\b/],
	[
		'unsalted',
		/\b(?:unsalted|without (?:added )?salt(?: added)?|no salt added)\b/,
	],
	['salted', /\b(?:salted|with (?:added )?salt(?: added)?|salt added)\b/],
	['unsweetened', /\bunsweetened\b/],
	['sweetened', /\bsweetened\b/],
	['nonfat', /\b(?:nonfat|fat free|skim)\b/],
	['lowfat', /\blow\s?fat\b/],
	['powder', /\b(?:powder|powdered|ground)\b/],
	['in oil', /\b(?:in oil|oil packed)\b/],
	['all purpose', /\ball purpose\b/],
	['fresh', /\bfresh\b/],
]

function stripQuantity(value: string) {
	// Remove a measured prefix only. An unmeasured word such as "ground" stays.
	return value
		.replace(
			/^(?:(?:\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?|[¼½¾⅓⅔⅛⅜⅝⅞])\s*)(?:(?:kg|g|mg|ml|l|oz|lb|tsp|tbsp|tablespoons?|teaspoons?|cups?|grams?|kilograms?|milliliters?|liters?|pounds?|ounces?|cloves?)\b\.?\s*(?:of\s+)?)?/i,
			'',
		)
		.trim()
}

function canonicalName(value: string) {
	const owners = aliasOwners.get(value)
	return owners?.size === 1 ? [...owners][0] : value
}

// An alias may be more specific than the canonical category. Do not discard
// "all-purpose" when its alias resolves to "flour", for example.
function aliasQualifiers(alias: string, canonical: string) {
	const inherent = parseQualifiers(
		normalizeIngredientReference(canonical),
	).qualifiers
	return parseQualifiers(alias).qualifiers.filter(q => !inherent.includes(q))
}

function parseQualifiers(value: string) {
	let remaining = value
	const qualifiers: string[] = []
	for (const [qualifier, pattern] of qualifierPatterns) {
		if (pattern.test(remaining)) {
			qualifiers.push(qualifier)
			remaining = remaining.replace(pattern, ' ')
		}
	}
	remaining = remaining
		.replace(/\b(?:finely|minced|chopped|diced|sliced)\b/g, ' ')
		.replace(/[(),]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
	return { qualifiers, remaining }
}

export function parseIngredientReference(
	value: string,
): ParsedIngredientReference {
	let text = stripQuantity(normalizeIngredientReference(value))
	const mixture = Object.entries(rules.mixtures).find(
		([name]) => normalizeIngredientReference(name) === text,
	)
	if (mixture)
		return { name: mixture[0], qualifiers: [], components: mixture[1] }
	if (/\+|\s(?:and|or|mixed with|combined with)\s|\//.test(text)) {
		return {
			name: text,
			qualifiers: [],
			components: text
				.split(/\+|\s(?:and|or|mixed with|combined with)\s|\//)
				.map(s => s.trim())
				.filter(Boolean),
		}
	}
	const direct = canonicalName(text)
	if (direct !== text || aliasOwners.has(text)) {
		return {
			name: direct,
			qualifiers: aliasQualifiers(text, direct),
			components: [],
		}
	}
	// Match the complete ingredient phrase before removing extra form qualifiers.
	for (const alias of [...aliasOwners.keys()].sort(
		(a, b) => b.length - a.length,
	)) {
		const escaped = alias.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
		const phrase = new RegExp('(?:^|[\\s,(])' + escaped + '(?=$|[\\s,)])')
		if (!phrase.test(text)) continue
		const { qualifiers, remaining } = parseQualifiers(text.replace(phrase, ' '))
		if (remaining === '') {
			const canonical = canonicalName(alias)
			return {
				name: canonical,
				qualifiers: [
					...new Set([...qualifiers, ...aliasQualifiers(alias, canonical)]),
				],
				components: [],
			}
		}
	}
	const parsed = parseQualifiers(text)
	return {
		name: canonicalName(parsed.remaining),
		qualifiers: parsed.qualifiers,
		components: [],
	}
}

export function sourceHasQualifiers(description: string, qualifiers: string[]) {
	const normalized = normalizeIngredientReference(description)
	const conflicts = [
		['raw', 'cooked'],
		['salted', 'unsalted'],
		['sweetened', 'unsweetened'],
		['nonfat', 'lowfat'],
	]
	if (conflicts.some(pair => pair.every(q => qualifiers.includes(q))))
		return false
	return qualifiers.every(qualifier => {
		if (qualifier === 'fresh') {
			return (
				/\b(?:fresh|raw)\b/.test(normalized) &&
				!/\b(?:dried|dry|dehydrated|canned|frozen|powder)\b/.test(normalized)
			)
		}
		const pattern = qualifierPatterns.find(([name]) => name === qualifier)?.[1]
		if (!pattern?.test(normalized)) return false
		if (
			qualifier === 'raw' &&
			/\b(?:cooked|boiled|steamed|fried|roasted)\b/.test(normalized)
		)
			return false
		if (qualifier === 'cooked' && /\b(?:raw|uncooked)\b/.test(normalized))
			return false
		// Salt-free tops do not establish that the cracker dough is unsalted.
		if (
			qualifier === 'unsalted' &&
			/\bunsalted (?:tops|surface)\b/.test(normalized)
		)
			return false
		if (
			qualifier === 'salted' &&
			/\b(?:unsalted|without salt|no salt added)\b/.test(normalized)
		)
			return false
		return true
	})
}

/** Only modifiers directly attached to this ingredient can refine its source form. */
export function ingredientQualifiersInContext(name: string, context?: string) {
	if (!context) return []
	const text = normalizeIngredientReference(context)
	const aliases = [...aliasOwners].filter(
		([, owners]) => owners.size === 1 && owners.has(name),
	)
	const modifiers =
		'(?:unsalted|salted|raw|uncooked|cooked|boiled|steamed|dry|dried|roasted|canned|frozen|unsweetened|sweetened|nonfat|low fat)'
	const result = new Set<string>()
	for (const [alias] of aliases) {
		const escaped = alias.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')
		const pattern = new RegExp(
			'(?:^|\\s)(' +
				modifiers +
				'(?:\\s+' +
				modifiers +
				')*\\s+' +
				escaped +
				')(?=$|[\\s,.;])',
			'g',
		)
		for (const match of text.matchAll(pattern)) {
			const preceding = text.slice(Math.max(0, match.index! - 50), match.index)
			const following = text.slice(
				match.index! + match[0].length,
				match.index! + match[0].length + 25,
			)
			if (
				/\b(?:not|avoid|instead of|rather than|optional|either|or)\b/.test(
					preceding + ' ' + following,
				)
			)
				continue
			const parsed = parseIngredientReference(match[1])
			if (parsed.name === name)
				parsed.qualifiers.forEach(value => result.add(value))
		}
	}
	return [...result]
}
