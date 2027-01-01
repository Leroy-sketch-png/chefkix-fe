import { aiApi } from '@/lib/axios'
import { API_ENDPOINTS } from '@/constants/api'
import type { ApiResponse } from '@/lib/types'
import type { IngredientPolicyResult } from '@/components/recipe/BackendIngredientPolicy'

export interface CookAIEstimate {
	origin: 'ai_estimate'
	amount: string | null
	amountReason?: string | null
	method: string | null
	components: string[]
}

export interface CookContextOption {
	name: string
	reason: string
	aiGuidance: CookAIEstimate
	policy: IngredientPolicyResult
	candidateReceipt?: string
	suggestionId?: string
}

export interface CookContextResult {
	substitutions: CookContextOption[]
	pantryAssessment: { name: string; suitable: boolean; reason: string }[]
	message?: string
	provenance: 'ai_context_estimate_v1'
}

export async function suggestCookContext(
	input: {
		ingredient: string
		recipeTitle: string
		currentStep: string
		pantryContext: string
		cookState: string
		quantity?: string | number | null
		unit?: string | null
		sessionId?: string
		locale: string
	},
	signal?: AbortSignal,
): Promise<CookContextResult> {
	const { data } = await aiApi.post<ApiResponse<CookContextResult>>(
		API_ENDPOINTS.AI.SUGGEST_SUBSTITUTIONS,
		{
			ingredient: input.ingredient,
			reason: 'unavailable',
			discovery_mode: 'cook_context',
			recipe_title: input.recipeTitle,
			recipe_context: input.recipeTitle.slice(0, 500),
			current_step: input.currentStep,
			pantry_context: input.pantryContext,
			cook_state: input.cookState,
			original_quantity: input.quantity == null ? null : String(input.quantity),
			original_unit: input.unit ?? '',
			locale: input.locale,
			ingredient_action_state: 'unfinished',
			...(input.sessionId && { session_id: input.sessionId }),
		},
		{ signal, timeout: 30000 },
	)
	if (
		!data.success ||
		!data.data ||
		data.data.provenance !== 'ai_context_estimate_v1'
	)
		throw new Error('Cook context suggestions unavailable')
	return data.data
}
