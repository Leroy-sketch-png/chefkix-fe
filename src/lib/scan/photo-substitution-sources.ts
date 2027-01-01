import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'

type ContextSource = NonNullable<PhotoGraphSubstitution['contextSources']>[number]

/** A graph identity or an arbitrary URL alone is not a pair-specific source. */
export function isUsablePhotoSubstitutionSource(source: ContextSource): boolean {
	try {
		const url = new URL(source.url)
		return (
			url.protocol === 'https:' &&
			Boolean(url.hostname) &&
			(source.kind === 'SUBSTITUTION_GUIDE' || source.kind === 'RECIPE_EXAMPLE') &&
			Boolean(source.title?.trim())
		)
	} catch {
		return false
	}
}

export function hasPhotoSubstitutionEvidence(candidate: PhotoGraphSubstitution): boolean {
	return candidate.targetResolved && (candidate.contextSources ?? []).some(isUsablePhotoSubstitutionSource)
}
