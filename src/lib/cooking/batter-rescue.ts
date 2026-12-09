const butter = new Set([
	'butter',
	'unsalted butter',
	'salted butter',
	'melted butter',
	'melted unsalted butter',
	'bơ',
	'bơ lạt',
	'bơ nhạt',
	'bơ đun chảy',
])

const normalize = (value: string) =>
	value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')

/** A narrow method match, not evidence that a different formula can be substituted. */
export function matchesMeltedButterBatter(
	ingredient: string,
	steps: readonly { description: string }[],
) {
	if (!butter.has(normalize(ingredient))) return false
	const text = steps.map(step => normalize(step.description))
	if (
		text.some(step =>
			/cream (?:the )?butter|beat (?:the )?butter|đánh bông bơ/u.test(step),
		)
	)
		return false
	const wet = text.findIndex(step =>
		/melted (?:unsalted )?butter|bơ (?:đã )?đun chảy/u.test(step),
	)
	const dry = text.findIndex(
		(step, i) =>
			i > wet && /fold (?:in )?(?:the )?flour|trộn nhẹ.*bột/u.test(step),
	)
	return (
		wet >= 0 &&
		dry > wet &&
		text.some(
			(step, i) =>
				i > dry &&
				/\bbake\b|nướng/u.test(step) &&
				/loaf (?:pan|tin)|khuôn bánh mì/u.test(step),
		)
	)
}
