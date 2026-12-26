'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'
import { isUsablePhotoSubstitutionSource } from '@/lib/scan/photo-substitution-sources'

export function PhotoSubstitutionContextSources({
	sources,
	linkFirst = false,
}: {
	sources: NonNullable<PhotoGraphSubstitution['contextSources']>
	linkFirst?: boolean
}) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const validSources = sources.filter(isUsablePhotoSubstitutionSource)
	if (!validSources.length) {
		return (
			<p className='mt-2 text-xs text-text-secondary' role='note'>
				{t('scanSubstitutionSourceUnavailable')}
			</p>
		)
	}
	return (
		<section
			aria-label={t('scanSubstitutionContextSources')}
			className='mt-2 space-y-2 rounded-lg border border-border-subtle p-2 text-xs text-text-secondary'
		>
			<p className='font-medium text-text-primary'>
				{t('scanSubstitutionContextSources')}
			</p>
			{validSources.map(source => {
				const link = (
					<a
						href={source.url}
						target='_blank'
						rel='noopener noreferrer'
						className='text-brand underline underline-offset-2'
					>
						{source.title}
					</a>
				)
				return (
					<div key={`${source.kind}:${source.url}`}>
						<p className='font-medium'>
							{t(
								source.kind === 'SUBSTITUTION_GUIDE'
									? 'scanSubstitutionSourceGuide'
									: 'scanSubstitutionSourceExample',
							)}
						</p>
						{linkFirst && link}
						<p>
							{locale.startsWith('vi')
								? source.descriptionVi
								: source.description}
						</p>
						{!linkFirst && link}
					</div>
				)
			})}
		</section>
	)
}
