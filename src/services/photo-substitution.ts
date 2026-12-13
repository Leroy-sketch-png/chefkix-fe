import type { ApiResponse } from '@/lib/types/common'
import type {
	FoodImageAnalysis,
	ParsedSubstitutionIntent,
	PhotoSubstitutionRequest,
	PhotoSubstitutionResult,
} from '@/lib/types/photo-intelligence'
import { aiApi } from '@/lib/axios'
import { getUserFriendlyMessage } from '@/lib/error-utils'

const PHOTO_SUBSTITUTIONS_ENDPOINT =
	'/api/photo-intelligence/photo-substitutions'

/** Ask the public culinary API to validate and resolve KG edges for this photo. */
export async function findPhotoDishSubstitutions(
	analysis: FoodImageAnalysis,
	intent: ParsedSubstitutionIntent,
	signal?: AbortSignal,
): Promise<PhotoSubstitutionResult> {
	if (!intent.ingredientToReplace) {
		throw new Error('Name one ingredient to replace.')
	}
	return findIngredientGraphSubstitutions(
		intent.ingredientToReplace,
		analysis.ingredients
			.filter(
				ingredient =>
					ingredient.basis === 'visible' &&
					!ingredient.needs_review &&
					(!ingredient.evidence_source ||
						ingredient.evidence_source === 'image'),
			)
			.map(ingredient => ingredient.name),
		{
			dishName: analysis.dishName ?? '',
			allergenConstraints: intent.allergenConstraints,
			dietaryConstraints: intent.dietaryConstraints,
		},
		signal,
	)
}

/** Query the same graph endpoint with a user-confirmed scan ingredient list. */
export async function findIngredientGraphSubstitutions(
	ingredientToReplace: string,
	dishIngredients: string[],
	options: {
		dishName?: string
		allergenConstraints?: string[]
		dietaryConstraints?: string[]
	} = {},
	signal?: AbortSignal,
): Promise<PhotoSubstitutionResult> {
	if (!ingredientToReplace.trim() || dishIngredients.length === 0) {
		throw new Error('Choose an ingredient from the confirmed scan list.')
	}
	const request: PhotoSubstitutionRequest = {
		ingredientToReplace,
		dishName: options.dishName ?? '',
		dishIngredients,
		allergenConstraints: options.allergenConstraints ?? [],
		dietaryConstraints: options.dietaryConstraints ?? [],
	}
	const response = await aiApi
		.post<ApiResponse<PhotoSubstitutionResult>>(
			PHOTO_SUBSTITUTIONS_ENDPOINT,
			request,
			{ signal },
		)
		.catch(error => {
			throw new Error(getUserFriendlyMessage(error))
		})
	if (!response.data.success || !response.data.data) {
		throw new Error(response.data.message || 'Knowledge graph lookup failed.')
	}
	return response.data.data
}
