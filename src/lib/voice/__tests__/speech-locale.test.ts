import { parseCommand } from '../CommandParser'
import { speechLocaleForUiLocale } from '../VoiceRecognition'

describe('cooking speech locale boundaries', () => {
	it('uses the selected app locale for speech capture and readout', () => {
		expect(speechLocaleForUiLocale('en')).toBe('en-US')
		expect(speechLocaleForUiLocale('vi')).toBe('vi-VN')
		expect(speechLocaleForUiLocale('unsupported')).toBe('en-US')
	})

	it('keeps cooking command recognition honest while its grammar is English-only', () => {
		expect(parseCommand('next step', 0.99)?.action).toBe('NEXT_STEP')
		expect(parseCommand('bước tiếp theo', 0.99)).toBeNull()
	})
})
