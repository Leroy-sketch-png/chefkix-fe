// Presentation only: keep the stored recovery instructions and safety checks intact.
export function recoveryDisplayCopy(text: string): string {
	return text
		.replace(
			/; không đoán lượng và không nếm khi còn sống\./gu,
			'. Không nếm khi còn sống.',
		)
		.replace(/, không tự đoán lượng\./gu, '.')
		.replace(
			/, không tự đoán để thêm nước và không nếm khi còn sống\./gu,
			'. Không nếm khi còn sống.',
		)
		.replace(
			/, không tự đoán để thêm nước và không nếm khi còn sống;/gu,
			'. Không nếm khi còn sống;',
		)
		.replace(
			/, không tự đoán để thêm nước và không nếm khi còn sống;/gu,
			'. Không nếm khi còn sống;',
		)
		.replace(
			/; do not guess an amount or taste it raw\./gu,
			'. Do not taste it raw.',
		)
		.replace(
			/, do not guess an amount of water or taste it raw\./gu,
			'. Do not taste it raw.',
		)
		.replace(
			/\. Do not guess an amount of water or taste it raw\./gu,
			'. Do not taste it raw.',
		)
		.replace(
			/, do not guess an amount of water or taste it raw;/gu,
			'. Do not taste it raw;',
		)
}
