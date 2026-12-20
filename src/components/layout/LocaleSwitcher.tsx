'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { setLocale } from '@/i18n/set-locale'
import type { SupportedLocale } from '@/i18n/locale'

interface LocaleSwitcherProps {
	className?: string
}

export function LocaleSwitcher({ className }: LocaleSwitcherProps) {
	const locale = useLocale()
	const router = useRouter()
	const t = useTranslations('topbar')
	const [isSaving, setIsSaving] = useState(false)
	const nextLocale: SupportedLocale = locale === 'vi' ? 'en' : 'vi'
	const label =
		nextLocale === 'vi' ? t('tbSwitchToVietnamese') : t('tbSwitchToEnglish')

	const switchLocale = async () => {
		if (isSaving) return
		setIsSaving(true)
		try {
			await setLocale(nextLocale)
			// Refresh merges the server action's cookie-selected messages without
			// reloading the page or discarding the cooking store.
			router.refresh()
		} catch {
			// Keep the current locale visible when persistence is unavailable.
		} finally {
			setIsSaving(false)
		}
	}

	return (
		<button
			type='button'
			onClick={() => void switchLocale()}
			disabled={isSaving}
			aria-busy={isSaving}
			aria-label={label}
			title={label}
			className={className}
		>
			<span aria-hidden='true'>{locale === 'vi' ? 'VI' : 'EN'}</span>
		</button>
	)
}
