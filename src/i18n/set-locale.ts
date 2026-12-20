'use server'

import { cookies, headers } from 'next/headers'
import { LOCALE_COOKIE, parseLocale, type SupportedLocale } from './locale'

const LOCALE_MAX_AGE_SECONDS = 31536000

/** Persist a supported locale for the next server-rendered message read. */
export async function setLocale(
	locale: SupportedLocale,
): Promise<SupportedLocale> {
	const nextLocale = parseLocale(locale)
	const cookieStore = await cookies()
	const requestHeaders = await headers()
	const forwardedProtocol = requestHeaders
		.get('x-forwarded-proto')
		?.split(',')[0]
		.trim()
	const originProtocol = (() => {
		const origin = requestHeaders.get('origin')
		if (!origin) return undefined
		try {
			return new URL(origin).protocol
		} catch {
			return undefined
		}
	})()
	const refererProtocol = (() => {
		const referer = requestHeaders.get('referer')
		if (!referer) return undefined
		try {
			return new URL(referer).protocol
		} catch {
			return undefined
		}
	})()

	cookieStore.set(LOCALE_COOKIE, nextLocale, {
		path: '/',
		maxAge: LOCALE_MAX_AGE_SECONDS,
		sameSite: 'lax',
		secure:
			forwardedProtocol === 'https' ||
			originProtocol === 'https:' ||
			refererProtocol === 'https:',
	})
	return nextLocale
}
