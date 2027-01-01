import type { ProductGraphPairIdentity, Substitution } from '@/services/ai'

/** A recipe candidate returned by the ingredient graph or cross-modal index. */
export interface PhotoRecipeMatch {
	recipeId: string
	recipeTitle: string
	coverImageUrl?: string | null
	totalTimeMinutes?: number
	difficulty?: string
	matchScore?: number
	matchMethod?: 'backend' | 'exact-ingredient-overlap'
	inputIngredientCount?: number
	/** null means the source did not provide a complete ingredient-match list. */
	matchedIngredients: string[] | null
	/** null means missing-ingredient coverage was not reported by the source. */
	missingIngredients: string[] | null
	substitutions?: Record<string, Substitution[]>
}

export type PhotoIntelligenceSource = 'backend'

export interface IngredientRecipeMatchResponse {
	matches: PhotoRecipeMatch[]
	queryIngredients: string[]
	source: 'backend' | 'stored-overlap'
	withheldRecipeCount?: number
	/** True when one or more bounded catalog queries had additional pages. */
	searchTruncated?: boolean
	model?: string
}

export interface DishPhotoRetrievalResponse {
	matches: PhotoRecipeMatch[]
	source: PhotoIntelligenceSource
	model?: string
}

export type FoodImageAnalysisStatus = 'identified' | 'uncertain' | 'not_food'

export interface FoodImageIngredientGuess {
	name: string
	basis: 'visible' | 'inferred'
	evidence?: string
	evidence_source?: 'image' | 'context' | 'dish_prior'
	needs_review?: boolean
	region?: number[]
}

export interface FoodImageAnalysis {
	status: FoodImageAnalysisStatus
	dishName: string | null
	possibleDishes: string[]
	ingredients: FoodImageIngredientGuess[]
	uncertainIngredients?: FoodImageIngredientGuess[]
	scanMetadata?: {
		pipelineVersion: string
		reviewStatus: 'not_needed' | 'completed' | 'unavailable'
		width: number
		height: number
		lowResolution: boolean
		elapsedMs: number
	}
	source: PhotoIntelligenceSource
	model?: string
}

/** Parsed user constraints; this contract contains no generated substitute names. */
export interface ParsedSubstitutionIntent {
	ingredientToReplace: string | null
	allergenConstraints: string[]
	dietaryConstraints: string[]
	needsClarification: boolean
}

export interface PhotoGraphSubstitution {
	alternative: string
	context: string
	ratio: number | null
	targetResolved: boolean
	productGraphIdentity?: ProductGraphPairIdentity
	/** Authored cooking uses for this exact graph relation. Missing means unclassified. */
	culinaryUses?: Array<'BAKING' | 'SAUTEING' | 'ROASTING'> | null
	contextSources?: Array<{
		kind: 'SUBSTITUTION_GUIDE' | 'RECIPE_EXAMPLE'
		title: string
		url: string
		description: string
		descriptionVi: string
	}> | null
}

export interface PhotoSubstitutionRequest {
	ingredientToReplace: string
	dishName: string
	dishIngredients: string[]
	allergenConstraints: string[]
	dietaryConstraints: string[]
}

export type PhotoSubstitutionStatus =
	| 'ingredient_not_in_dish'
	| 'ambiguous_source'
	| 'source_not_in_graph'
	| 'no_graph_edges'
	| 'constraint_evidence_incomplete'
	| 'allergen_profile_unavailable'
	| 'no_candidates_after_filter'
	| 'recommendations'

export interface PhotoSubstitutionResult {
	status: PhotoSubstitutionStatus
	dishName: string
	sourceIngredient: string
	allergenConstraints: string[]
	candidates: PhotoGraphSubstitution[]
	excludedCandidates?: { alternative: string; allergenAssessment: unknown }[]
	withheldCount: number
	blockedCount: number
	graphScope: 'ingredient_level'
}
