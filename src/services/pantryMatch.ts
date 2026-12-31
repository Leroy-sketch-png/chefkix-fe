import { API_ENDPOINTS } from '@/constants'
import { api } from '@/lib/axios'
import type { ApiResponse } from '@/lib/types/common'

export type PantryDiet =
	| 'none'
	| 'vegetarian'
	| 'vegan'
	| 'no_pork'
	| 'pork_allowed'
export interface PantryRequest {
	recipeId: string
	stepNumber: number
	ingredient: string
	available: string[]
	diet: PantryDiet
	actionState: 'unfinished'
}
export type PantryResult =
	| { status: 'withheld' | 'no_match' | 'unavailable' }
	| {
			status: 'matched'
			candidate: string
			context?: string
			sourceUrl?: string
			changesVegetarian?: boolean
	  }

export async function checkPantry(
	request: PantryRequest,
	signal: AbortSignal,
): Promise<PantryResult> {
	const { data: envelope } = await api.post<ApiResponse<PantryResult>>(
		API_ENDPOINTS.KNOWLEDGE.PANTRY_MATCH,
		request,
		{ signal },
	)
	const result = envelope?.data
	if (envelope?.success !== true || !result) return { status: 'unavailable' }
	if (result.status === 'withheld' || result.status === 'no_match')
		return { status: result.status }
	if (result.status !== 'matched' || typeof result.candidate !== 'string')
		return { status: 'unavailable' }
	const candidate = request.available.find(
		name => name.toLowerCase() === result.candidate.trim().toLowerCase(),
	)
	if (
		!candidate ||
		candidate.toLowerCase() === request.ingredient.trim().toLowerCase()
	)
		return { status: 'unavailable' }
	if (request.diet !== 'pork_allowed' && result.changesVegetarian !== false)
		return { status: 'withheld' }
	let sourceUrl: string | undefined
	if (typeof result.sourceUrl === 'string') {
		try {
			const url = new URL(result.sourceUrl)
			if (url.protocol === 'https:' && !url.username && !url.password)
				sourceUrl = url.href
		} catch {
			// A malformed optional link must never become a local navigation.
		}
	}
	return {
		status: 'matched',
		candidate,
		context: typeof result.context === 'string' ? result.context : undefined,
		sourceUrl,
		changesVegetarian: result.changesVegetarian === true,
	}
}
