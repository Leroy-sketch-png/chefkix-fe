import type { QualityTier } from '@/lib/types/recipe'

/**
 * Utility: Get tier from score
 */
export function getTierFromScore(score: number): QualityTier {
	if (score >= 85) return 'Foolproof'
	if (score >= 65) return 'Good'
	if (score >= 40) return 'Needs Work'
	return 'Draft Quality'
}

export function hasConsistentQuality(
	tier?: string | null,
	score?: number | null,
) {
	if (
		!tier ||
		score == null ||
		!Number.isInteger(score) ||
		score < 0 ||
		score > 100
	)
		return false
	const key = tier.toLowerCase().replace(/[\s_-]/g, '')
	return key === getTierFromScore(score).toLowerCase().replace(/\s/g, '')
}
