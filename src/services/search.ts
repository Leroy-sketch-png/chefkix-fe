import { api } from '@/lib/axios'
import { ApiResponse } from '@/lib/types/common'
import {
	UnifiedSearchResponse,
	KnowledgeIngredient,
	KnowledgeTechnique,
	IngredientSubstitution,
	SearchType,
} from '@/lib/types/search'
import { API_ENDPOINTS } from '@/constants'
import { logDevError } from '@/lib/dev-log'
import type { AxiosError } from 'axios'
import { reviewedRecipeSearchQuery } from '@/lib/recipe-localization'

// ── Unified Search ──

export interface UnifiedRecipeSearchFilters {
	difficulty?: string[]
	cuisine?: string[]
	dietary?: string[]
	maxTime?: number
	minRating?: number
	qualityTier?: string
}

export async function unifiedSearch(
	q: string,
	type: SearchType = 'all',
	limit = 10,
	page = 1,
	filters?: UnifiedRecipeSearchFilters,
): Promise<ApiResponse<UnifiedSearchResponse>> {
	try {
		const response = await api.get(API_ENDPOINTS.SEARCH.UNIFIED, {
			params: {
				q: type === 'recipes' ? reviewedRecipeSearchQuery(q) : q,
				type,
				limit,
				page,
				...filters,
			},
			paramsSerializer: { indexes: null },
		})
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<UnifiedSearchResponse>>
		if ((axiosError.response?.status ?? 0) >= 500) {
			logDevError('[search] unifiedSearch failed', axiosError)
		}
		throw axiosError
	}
}

// The reviewed recipe query is independent of the all-category response.
export function startInitialSearch(q: string) {
	const all = unifiedSearch(q, 'all', 20)
	const recipes =
		reviewedRecipeSearchQuery(q) !== q
			? unifiedSearch(q, 'recipes', 20).catch(() => null)
			: null
	return { all, recipes }
}

export async function autocompleteSearch(
	q: string,
	type: SearchType = 'all',
	limit = 5,
): Promise<ApiResponse<UnifiedSearchResponse>> {
	try {
		const response = await api.get(API_ENDPOINTS.SEARCH.AUTOCOMPLETE, {
			params: {
				q: type === 'recipes' ? reviewedRecipeSearchQuery(q) : q,
				type,
				limit,
			},
		})
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<UnifiedSearchResponse>>
		logDevError('[search] autocomplete failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Autocomplete failed',
			}
		)
	}
}

export async function getTrendingSearches(
	limit = 10,
): Promise<ApiResponse<string[]>> {
	try {
		const response = await api.get(API_ENDPOINTS.SEARCH.TRENDING, {
			params: { limit },
		})
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<string[]>>
		logDevError('[search] trendingSearches failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Trending searches failed',
			}
		)
	}
}

// ── Knowledge Graph: Ingredients ──

export async function searchIngredients(
	q?: string,
	category?: string,
): Promise<ApiResponse<KnowledgeIngredient[]>> {
	try {
		const response = await api.get(API_ENDPOINTS.KNOWLEDGE.INGREDIENTS, {
			params: { q, category },
		})
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<KnowledgeIngredient[]>>
		logDevError('[knowledge] searchIngredients failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Ingredient search failed',
			}
		)
	}
}

export async function getIngredientByName(
	name: string,
): Promise<ApiResponse<KnowledgeIngredient>> {
	try {
		const response = await api.get(API_ENDPOINTS.KNOWLEDGE.INGREDIENT(name))
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<KnowledgeIngredient>>
		logDevError('[knowledge] getIngredient failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Ingredient not found',
			}
		)
	}
}

export async function getSubstitutions(
	ingredientName: string,
	ckiId?: string,
): Promise<ApiResponse<IngredientSubstitution[]>> {
	try {
		if (ckiId) {
			const response = await api.get(API_ENDPOINTS.KNOWLEDGE.RESOLVE_SUBSTITUTIONS, {
				params: { name: ingredientName, ckiId },
			})
			return response.data
		}
		// Fractional quantities such as "1/4 tsp" cannot be a path segment.
		// Search uses a query parameter. Only one exact identity may supply
		// edges, and each candidate still goes through the shared policy.
		if (/[/?#]/.test(ingredientName)) {
			const key = ingredientName.trim().toLowerCase()
			const response = await searchIngredients(key)
			if (!response.success) return { ...response, data: [] }
			const exact = (response.data ?? []).filter(
				item => item.canonicalName?.trim().toLowerCase() === key,
			)
			if (exact.length !== 1) return { ...response, data: [] }
			const item = exact[0]
			const names = new Set([key, ...(item.aliases ?? []).map(n => n.trim().toLowerCase())])
			const data = (item.substitutions ?? []).filter(edge => {
				const target = edge.alternative?.trim().toLowerCase()
				return target && !names.has(target)
			})
			return { ...response, data }
		}
		const response = await api.get(
			API_ENDPOINTS.KNOWLEDGE.SUBSTITUTIONS(ingredientName),
		)
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<
			ApiResponse<IngredientSubstitution[]>
		>
		logDevError('[knowledge] getSubstitutions failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Substitutions not found',
			}
		)
	}
}

// ── Knowledge Graph: Techniques ──

export async function searchTechniques(
	q?: string,
	category?: string,
	difficulty?: string,
): Promise<ApiResponse<KnowledgeTechnique[]>> {
	try {
		const response = await api.get(API_ENDPOINTS.KNOWLEDGE.TECHNIQUES, {
			params: { q, category, difficulty },
		})
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<KnowledgeTechnique[]>>
		logDevError('[knowledge] searchTechniques failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Technique search failed',
			}
		)
	}
}

export async function getTechniqueByName(
	name: string,
): Promise<ApiResponse<KnowledgeTechnique>> {
	try {
		const response = await api.get(API_ENDPOINTS.KNOWLEDGE.TECHNIQUE(name))
		return response.data
	} catch (error) {
		const axiosError = error as AxiosError<ApiResponse<KnowledgeTechnique>>
		logDevError('[knowledge] getTechnique failed', axiosError)
		return (
			axiosError.response?.data ?? {
				success: false,
				statusCode: 500,
				message: 'Technique not found',
			}
		)
	}
}
