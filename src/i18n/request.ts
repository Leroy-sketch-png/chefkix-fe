import { getRequestConfig } from 'next-intl/server'
import { cookies } from 'next/headers'
import { LOCALE_COOKIE, mergeMessages, parseLocale } from './locale'

/**
 * Cookie-selected locale keeps the existing route structure stable. Vietnamese
 * is additive and falls back to the complete English catalog for untranslated
 * messages until each product surface is localized.
 */
export default getRequestConfig(async () => {
	const cookieStore = await cookies()
	const locale = parseLocale(cookieStore.get(LOCALE_COOKIE)?.value)
	const english = (await import('../../messages/en.json')).default
	const messages =
		locale === 'vi'
			? mergeMessages(
					english as Record<string, unknown>,
					(await import('../../messages/vi.json')).default as Record<
						string,
						unknown
					>,
				)
			: english
	return {
		locale,
		messages,
	}
})
