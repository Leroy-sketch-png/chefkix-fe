export const SUPPORTED_LOCALES = ['en', 'vi'] as const
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: SupportedLocale = 'en'
export const LOCALE_COOKIE = 'NEXT_LOCALE'

export function parseLocale(value: string | undefined): SupportedLocale {
	return value === 'vi' ? 'vi' : DEFAULT_LOCALE
}

export function mergeMessages(
	base: Record<string, unknown>,
	overrides: Record<string, unknown>,
): Record<string, unknown> {
	const merged: Record<string, unknown> = { ...base }
	for (const [key, value] of Object.entries(overrides)) {
		const current = merged[key]
		if (
			value &&
			typeof value === 'object' &&
			!Array.isArray(value) &&
			current &&
			typeof current === 'object' &&
			!Array.isArray(current)
		) {
			merged[key] = mergeMessages(
				current as Record<string, unknown>,
				value as Record<string, unknown>,
			)
		} else {
			merged[key] = value
		}
	}
	return merged
}
