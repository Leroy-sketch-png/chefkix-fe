// Compatibility guard for older AI replies and local choices, which may never
// pass through pantry.py. Keep this exact, block-only rule aligned with the AI.
const milkEN = "(?:(?:whole|cow's) )?milk"
const milkVI = 'sữa(?: tươi(?: tiệt trùng)?| bò)?'
const milk = new RegExp(`^(?:${milkEN}|${milkVI})$`, 'u')
const extract =
	/^(?:(?:pure )?(?:vanilla|almond) extract|(?:chiết xuất|tinh chất) (?:vani(?:lla)?|hạnh nhân)(?: nguyên chất)?)$/u
const quantity = String.raw`(?:\p{Nd}+ \p{Nd}+/\p{Nd}+|\p{Nd}+/\p{Nd}+|\p{Nd}+(?:[.,]\p{Nd}+)?|[¼½¾⅓⅔])`
const amountEN = `(?:${quantity} *(?:ml|l|cups?|tbsp|tsp|tablespoons?|teaspoons?|fl oz)(?: of)? )?`
const amountVI = `(?:${quantity} *(?:ml|l|lít|cốc|chén|muỗng canh|thìa canh) )?`
const batterAction = new RegExp(
	`^(?:(?:whisk|mix|stir|pour|beat|add|fold) (?:the )?${amountEN}${milkEN} ` +
		'into (?:the )?(?:[a-z]+ )?batter(?:(?:,| and)? then (?:mix|stir|whisk) until (?:smooth|combined))?' +
		`|(?:từ từ )?(?:cho|thêm|đổ|trộn|khuấy) ${amountVI}${milkVI} ` +
		'vào (?:(?:tô|âu|bát) )?(?:hỗn hợp )?bột(?: bánh(?: kếp| quế)?)?' +
		'(?:(?:,| rồi|, rồi) (?:khuấy|trộn) (?:đều(?: tay)?|cho mịn|đến khi mịn))?)$',
	'u',
)
const ambiguous =
	/(?:^|[^\p{L}\p{N}_])(?:not|never|don't|do not|không|đừng|chưa|if|unless|whether|or|instead|optional|avoid|without|omit|skip|nếu|trừ khi|hoặc|thay vì|tùy chọn|tránh|bỏ qua|khỏi)(?:$|[^\p{L}\p{N}_])|\?/u
function instructions(text: string): string[] {
	// Capture punctuation, then rejoin decimal points, without JS lookbehind.
	const parts = text.split(/([.!;\r\n])/u)
	const result = [parts[0]]
	for (let i = 1; i < parts.length; i += 2) {
		if (
			parts[i] === '.' &&
			/\p{Nd}$/u.test(parts[i - 1]) &&
			/^\p{Nd}/u.test(parts[i + 1])
		) {
			result[result.length - 1] += '.' + parts[i + 1]
		} else {
			result.push(parts[i + 1])
		}
	}
	return result
}
const normalized = (value: string) =>
	value.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ')

export function hasBatterLiquidConflict(
	original: string,
	candidate: string,
	step: string | undefined,
): boolean {
	if (
		!step ||
		!milk.test(normalized(original)) ||
		!extract.test(normalized(candidate))
	)
		return false
	const text = step.normalize('NFC').toLowerCase()
	return (
		!ambiguous.test(text) &&
		instructions(text).some(clause => batterAction.test(normalized(clause)))
	)
}
