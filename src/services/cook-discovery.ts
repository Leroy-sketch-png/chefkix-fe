import { aiApi } from '@/lib/axios'
import type { ApiResponse } from '@/lib/types'
import { API_ENDPOINTS } from '@/constants/api'
import type { Substitution, SubstitutionReason } from './ai'
import { handleDirectAiError } from './directAiClient'

export type CookDiscoveryCandidate = {
	candidateId: string
	name: string
}

export type DiscoverCookSwapRequest = {
	ingredient: string
	reason: SubstitutionReason
	recipeContext: string
	currentStep: string
	candidateSlate: CookDiscoveryCandidate[]
	pantryContext?: string
	dietaryTags?: string[]
	recipeTitle?: string
	sessionId?: string
	ingredientActionState?: 'unfinished' | 'fully_added'
}

export type CookDiscoverySubstitution = Substitution & {
	candidateId?: string
}

export type SwapHint={role:'aromatic'|'garnish';tspPerClove?:number}
export type CookDiscoveryResponse = {
 culinaryHints?:Record<string,SwapHint>
	originalIngredient: string
	reason: string
	substitutions: CookDiscoverySubstitution[]
	discoveryMode?: 'recipe_grounded'
	discoveryDisposition?: 'ranked' | 'clarify' | 'abstain' | 'graph_reference'
	discoveryFallbackReason?: string
	graphRevision?: string
	discoveryAvailability?: 'not_verified'
	discoveryStepProvided?: boolean
	discoveryClarification?: string
	discoveryWithheldReason?: string
	discoveryProvenance?: string
	discoveryProvider?: string
	ingredientPolicy?: {
		mode?: string
		medicalSafetyGuarantee?: boolean
		caveat?: string
	}
}

/**
 * Ask the AI route to rank only the FE-vetted slate for the active recipe step.
 * Saved allergen restrictions are resolved by the authenticated FE proxy; this
 * client deliberately has no allergenFlags parameter and never trusts a caller
 * supplied header as the saved profile.
 */
export async function discoverCookSwap(
	request: DiscoverCookSwapRequest,
): Promise<ApiResponse<CookDiscoveryResponse>> {
	try {
		const response = await aiApi.post<ApiResponse<CookDiscoveryResponse>>(
			API_ENDPOINTS.AI.SUGGEST_SUBSTITUTIONS,
			{
				ingredient: request.ingredient,
				reason: request.reason,
				recipe_context: request.recipeContext,
				current_step: request.currentStep,
				discovery_mode: 'recipe_grounded',
				candidate_slate: request.candidateSlate,
				...(request.pantryContext?.trim() && {
					pantry_context: request.pantryContext.trim(),
				}),
				...(request.dietaryTags?.length && {
					dietary_tags: request.dietaryTags,
				}),
				...(request.recipeTitle?.trim() && {
					recipe_title: request.recipeTitle.trim(),
				}),
				...(request.sessionId && { session_id: request.sessionId }),
				...(request.ingredientActionState && {
					ingredient_action_state: request.ingredientActionState,
				}),
			},
			{
				headers: { 'X-ChefKix-Cook-Graph-Fallback': 'v1' },
				timeout: 12000,
			},
		)
		return response.data
	} catch (error) {
		// Preserve an actual HTTP failure even if the upstream envelope has no statusCode.
		const transport = error as {
			response?: { status?: number }
			code?: string
		} | null
		const failure = handleDirectAiError<CookDiscoveryResponse>(
			error,
			'Cook discovery is unavailable right now. Keep the original ingredient or try again later.',
		)
		return {
			...failure,
			success: false,
			statusCode:
				transport?.response?.status ??
				(['ECONNABORTED', 'ETIMEDOUT'].includes(transport?.code ?? '')
					? 504
					: failure.statusCode),
		}
	}
}
