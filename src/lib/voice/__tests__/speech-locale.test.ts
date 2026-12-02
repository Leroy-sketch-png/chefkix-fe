import { parseCommand } from '../CommandParser'
import { speechLocaleForUiLocale, VoiceRecognition } from '../VoiceRecognition'

describe('cooking speech locale boundaries', () => {
	it('uses the selected app locale for speech capture and readout', () => {
		expect(speechLocaleForUiLocale('en')).toBe('en-US')
		expect(speechLocaleForUiLocale('vi')).toBe('vi-VN')
		expect(speechLocaleForUiLocale('unsupported')).toBe('en-US')
	})

	it('configures the existing Web Speech recognizer with the selected locale', () => {
		const originalDescriptor = Object.getOwnPropertyDescriptor(
			window,
			'SpeechRecognition',
		)
		class FakeSpeechRecognition {
			static latest: FakeSpeechRecognition
			lang = ''
			continuous = false
			interimResults = false
			maxAlternatives = 0
			onresult: ((event: Event) => void) | null = null
			onerror: ((event: Event) => void) | null = null
			onend: (() => void) | null = null

			constructor() {
				FakeSpeechRecognition.latest = this
			}

			start() {
				return true
			}

			stop() {}
		}

		Object.defineProperty(window, 'SpeechRecognition', {
			configurable: true,
			value: FakeSpeechRecognition,
		})
		try {
			new VoiceRecognition({
				language: speechLocaleForUiLocale('vi'),
				onResult: () => {},
				onError: () => {},
				onEnd: () => {},
			})
			expect(FakeSpeechRecognition.latest.lang).toBe('vi-VN')
		} finally {
			if (originalDescriptor) {
				Object.defineProperty(window, 'SpeechRecognition', originalDescriptor)
			} else {
				Reflect.deleteProperty(window, 'SpeechRecognition')
			}
		}
	})

	it('recognizes only explicit Vietnamese phrases for supported cooking actions', () => {
		expect(parseCommand('BƯỚC TIẾP THEO!', 0.99, 'vi')?.action).toBe(
			'NEXT_STEP',
		)
		expect(parseCommand('quay lại bước trước', 0.99, 'vi')?.action).toBe(
			'PREV_STEP',
		)
		expect(parseCommand('đọc lại hướng dẫn', 0.99, 'vi')?.action).toBe(
			'READ_STEP',
		)
		expect(parseCommand('bắt đầu đếm giờ', 0.99, 'vi')?.action).toBe(
			'START_TIMER',
		)
		expect(parseCommand('hủy hẹn giờ', 0.99, 'vi')?.action).toBe('STOP_TIMER')
	})

	it('preserves English behavior and refuses uncertain or unsupported Vietnamese phrases', () => {
		expect(parseCommand('next step', 0.99)?.action).toBe('NEXT_STEP')
		expect(parseCommand('next step please', 0.99, 'en')?.action).toBe(
			'NEXT_STEP',
		)
		expect(parseCommand('next step', 0.99, 'vi')?.action).toBe('NEXT_STEP')
		expect(
			parseCommand('đừng chuyển sang bước tiếp theo', 0.99, 'vi'),
		).toBeNull()
		expect(parseCommand('tiếp tục hẹn giờ', 0.99, 'vi')).toBeNull()
		expect(parseCommand('bước tiếp theo', 0.59, 'vi')).toBeNull()
	})
})
