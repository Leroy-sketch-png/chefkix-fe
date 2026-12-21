import { resolveAllergenSafety } from '@/lib/allergen-safety'
import type { Substitution, SubstitutionResponse } from '@/services/ai'
import { hasBatterLiquidConflict } from './batter-liquid-conflict'
import { swapGuidance } from './swap-guidance'

/** Recover only the reviewed, still-unmixed filling from a clean model abstention. */
export function reviewedFillingRecovery({
	response,
	available,
	emptyBowl,
	original,
	stepTitle,
	step,
	recipeTitle,
	locale,
	allergenFlags,
}: {
	response: SubstitutionResponse
	available: string[]
	emptyBowl: boolean
	original: string
	stepTitle?: string
	step: string
	recipeTitle: string
	locale: string
	allergenFlags?: string[] | null
}): Substitution | null {
	if (
		!emptyBowl ||
		!stepTitle ||
		response.suggestionDisposition !== 'abstain' ||
		response.currentStepGrounded !== true ||
		response.suggestionAbstentionReason !== undefined ||
		response.suggestionProvenance !== undefined ||
		response.savedDietOriginScope !== undefined ||
		(response.confirmedPantryPolicyWithheldCount !== undefined &&
			response.confirmedPantryPolicyWithheldCount !== 0) ||
		response.confirmedPantryPolicyWithheldReason !== undefined ||
		(response.suggestionWithheldReasons !== undefined &&
			(!Array.isArray(response.suggestionWithheldReasons) ||
				response.suggestionWithheldReasons.length !== 0)) ||
		!Array.isArray(response.substitutions) ||
		response.substitutions.length !== 0
	)
		return null

	const matches = available.filter(
		name => name.normalize('NFC').trim().toLowerCase() === 'tofu',
	)
	if (matches.length !== 1) return null
	const candidate: Substitution = {
		name: matches[0],
		ratio: null,
		notes: '',
		confidenceScore: null,
		screenedPantry: true,
	}
	if (
		resolveAllergenSafety(candidate, allergenFlags).status === 'blocked' ||
		hasBatterLiquidConflict(original, candidate.name, step) ||
		!swapGuidance({
			original,
			candidate: candidate.name,
			step: `${stepTitle}. ${step}`,
			recipeTitle,
			amount: '',
			unit: '',
			locale,
		})
	)
		return null
	return candidate
}
