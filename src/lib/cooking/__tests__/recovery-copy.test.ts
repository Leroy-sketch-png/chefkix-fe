import { recoveryDisplayCopy } from '../recovery-copy'
import { localizedRecoveryInstruction } from '../localized-step'

it.each([
	[
		'Only combine the confirmed unseasoned cabbage gradually; do not guess an amount or taste it raw.',
		'Only combine the confirmed unseasoned cabbage gradually. Do not taste it raw.',
	],
	[
		'Chỉ trộn dần phần bắp cải không nêm đã được xác nhận; không đoán lượng và không nếm khi còn sống.',
		'Chỉ trộn dần phần bắp cải không nêm đã được xác nhận. Không nếm khi còn sống.',
	],
	[
		'If it is already mixed in, do not guess an amount of water or taste it raw; do not add more salt.',
		'If it is already mixed in. Do not taste it raw; do not add more salt.',
	],
])(
	'shortens generated guidance without removing the raw-food warning',
	(source, expected) => {
		expect(recoveryDisplayCopy(source)).toBe(expected)
		expect(localizedRecoveryInstruction(source, '', 'en')).toBe(expected)
	},
)

it('leaves unrelated text unchanged', () => {
	expect(recoveryDisplayCopy('Add water gradually.')).toBe(
		'Add water gradually.',
	)
})
