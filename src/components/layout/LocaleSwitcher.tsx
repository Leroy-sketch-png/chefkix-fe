'use client'

import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { LOCALE_COOKIE } from '@/i18n/locale'

interface LocaleSwitcherProps {
	className?: string
}

export function LocaleSwitcher({ className }: LocaleSwitcherProps) {
	const locale = useLocale()
	const router = useRouter()
	const t = useTranslations('topbar')
	const nextLocale = locale === 'vi' ? 'en' : 'vi'
	const label =
		nextLocale === 'vi' ? t('tbSwitchToVietnamese') : t('tbSwitchToEnglish')

	const switchLocale = () => {
		const secure = window.location.protocol === 'https:' ? '; Secure' : ''
		document.cookie = `${LOCALE_COOKIE}=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
		router.refresh()
	}

	return (
		<button
			type='button'
			onClick={switchLocale}
			aria-label={label}
			title={label}
			className={className}
		>
			<span aria-hidden='true'>{locale === 'vi' ? 'VI' : 'EN'}</span>
		</button>
	)
}
