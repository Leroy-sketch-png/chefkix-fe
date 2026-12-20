'use client'

import { useLocale, useTranslations } from 'next-intl'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import {
	getSavedUseSourceTranslationKey,
	type SavedUseSourceField,
} from '@/lib/saved-use-source-translation'

interface SavedUseSourceTextProps {
	value: string
	field: SavedUseSourceField
	className?: string
	entryLabel?: boolean
}

/** Displays only exact reviewed Vietnamese equivalents and keeps source wording available. */
export function SavedUseSourceText({
	value,
	field,
	className,
	entryLabel = false,
}: SavedUseSourceTextProps) {
	const locale = useLocale()
	const t = useTranslations('cooking')
	const translationKey =
		locale.split('-')[0] === 'vi'
			? getSavedUseSourceTranslationKey(field, value)
			: null
	const fallbackDisplay =
		field === 'alternative' ? cookingIngredientDisplay(locale, value) : value
	const displayedValue = translationKey ? t(translationKey) : fallbackDisplay
	const translated = Boolean(translationKey) || fallbackDisplay !== value
	const sourceText =
		field === 'context'
			? t('savedUseSourceContext', { context: displayedValue })
			: entryLabel
				? t('savedUseEntryAlternative', { alternative: displayedValue })
				: displayedValue

	return (
		<div className={className}>
			<p>{sourceText}</p>
			{translated && (
				<div className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted'>
					<span>{t('savedUseSourceTranslationLabel')}</span>
					<details>
						<summary className='cursor-pointer underline underline-offset-2 focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-brand/50'>
							{t('savedUseSourceOriginalLabel')}
						</summary>
						<p className='mt-1 break-words text-text-secondary'>
							{t('savedUseSourceOriginalValue', { value })}
						</p>
					</details>
				</div>
			)}
		</div>
	)
}
