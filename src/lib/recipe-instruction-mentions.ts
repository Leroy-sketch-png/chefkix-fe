// A limited text consistency cue, not an ingredient or allergen classifier.
const mentions = [
	{ key: 'soySauce', pattern: /\b(soy sauce|nuoc tuong|xi dau)\b/i },
	{ key: 'sesameOil', pattern: /\b(sesame oil|dau me|dau vung)\b/i },
	{ key: 'soy', pattern: /\bsoy\b(?! sauce)/i },
] as const

function normalize(text: string) {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/đ/gi, 'd')
		.toLowerCase()
}

export function unlistedInstructionMentions(
	names: string[] | null,
	steps: string[],
) {
	// An unavailable or incomplete ingredient list cannot establish an omission.
	if (!names) return []
	const listed = names.map(normalize)
	// Do not infer intent from optional, negative or alternative instructions.
	const positive = steps
		.map(normalize)
		.filter(
			s =>
				!/\b(no|not|never|without|optional|optionally|instead|or|khong|tuy chon|thay vi|hoac)\b/.test(
					s,
				),
		)
	return mentions
		.filter(
			m =>
				!listed.some(n => m.pattern.test(n)) &&
				positive.some(s => m.pattern.test(s)),
		)
		.map(m => m.key)
}
