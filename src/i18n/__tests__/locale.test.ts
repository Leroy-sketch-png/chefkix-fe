import { mergeMessages, parseLocale } from '../locale'
import englishMessages from '../../../messages/en.json'
import vietnameseMessages from '../../../messages/vi.json'

function assertMatchingPlaceholders(
	english: unknown,
	vietnamese: unknown,
	path: string[] = [],
) {
	if (typeof vietnamese === 'string') {
		if (typeof english !== 'string') {
			throw new Error(`Missing English source message at ${path.join('.')}`)
		}
		const placeholders = (value: string) =>
			[
				...new Set(
					[...value.matchAll(/\{([\w]+)(?:,[^{}]*)?\}/g)].map(m => m[1]),
				),
			].sort()
		const englishPlaceholders = placeholders(english)
		const vietnamesePlaceholders = placeholders(vietnamese)
		if (
			JSON.stringify(vietnamesePlaceholders) !==
			JSON.stringify(englishPlaceholders)
		) {
			throw new Error(
				`Placeholder mismatch at ${path.join('.')}: ${vietnamesePlaceholders.join(',')} vs ${englishPlaceholders.join(',')}`,
			)
		}
		expect(vietnamese.trim()).not.toBe('')
		return
	}
	if (
		!vietnamese ||
		typeof vietnamese !== 'object' ||
		Array.isArray(vietnamese)
	)
		throw new Error(`Invalid Vietnamese message at ${path.join('.')}`)
	for (const [key, value] of Object.entries(vietnamese)) {
		assertMatchingPlaceholders(
			(english as Record<string, unknown>)[key],
			value,
			[...path, key],
		)
	}
}

describe('cookie-selected locale support', () => {
	it('fails back to English for absent or unsupported locale values', () => {
		expect(parseLocale(undefined)).toBe('en')
		expect(parseLocale('fr')).toBe('en')
		expect(parseLocale('vi')).toBe('vi')
	})

	it('overrides translated path labels while preserving English fallback keys', () => {
		const merged = mergeMessages(
			{
				cooking: { step: 'Step {number}', timer: 'Timer' },
				nav: { explore: 'Explore' },
			},
			{ cooking: { step: 'Bước {number}' } },
		) as { cooking: { step: string; timer: string }; nav: { explore: string } }

		expect(merged.cooking.step).toBe('Bước {number}')
		expect(merged.cooking.timer).toBe('Timer')
		expect(merged.nav.explore).toBe('Explore')
	})

	it('keeps every Vietnamese override aligned with the English interpolation contract', () => {
		assertMatchingPlaceholders(englishMessages, vietnameseMessages)
	})
})
