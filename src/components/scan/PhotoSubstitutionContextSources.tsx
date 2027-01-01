'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'
import { isUsablePhotoSubstitutionSource } from '@/lib/scan/photo-substitution-sources'

export function PhotoSubstitutionContextSources({
	sources,
}: {
	sources: NonNullable<PhotoGraphSubstitution['contextSources']>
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
			{validSources.map(source => (
				<div key={`${source.kind}:${source.url}`}>
					<p className='font-medium'>
						{t(
							source.kind === 'SUBSTITUTION_GUIDE'
								? 'scanSubstitutionSourceGuide'
								: 'scanSubstitutionSourceExample',
						)}
					</p>
					<p>
						{locale.startsWith('vi')
							? source.descriptionVi
							: source.description}
					</p>
					<a
						href={source.url}
						target='_blank'
						rel='noopener noreferrer'
						className='text-brand underline underline-offset-2'
					>
						{source.title}
					</a>
				</div>
			))}
		</section>
	)
}
