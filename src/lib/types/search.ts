/**
 * Search & Knowledge Graph types.
 * Maps to backend SearchController + KnowledgeGraphController responses.
 */

// ── Typesense search hit types ──

export interface SearchHighlight {
	field: string
	snippet: string
	matchedTokens: string[]
}

export interface SearchHit<T = Record<string, unknown>> {
	document: T
	highlights?: SearchHighlight[]
	text_match?: number
}

export interface SearchResult<T = Record<string, unknown>> {
	found: number
	hits: SearchHit<T>[]
	facet_counts?: unknown[]
}

// ── Collection-specific document shapes ──

export interface RecipeSearchDoc {
	id: string
	title: string
	description: string
	cuisine: string
	difficulty: string
	totalTime: number
	cookCount: number
	avgRating: number
	ingredients: string[]
	tags: string[]
	authorId: string
	authorName?: string
	authorAvatarUrl?: string
	authorVerified?: boolean
	coverImageUrl: string
	createdAt: number
	xpReward: number
}

export interface UserSearchDoc {
	id: string
	username: string
	displayName: string
	firstName: string
	lastName: string
	bio: string
	avatarUrl: string
	isVerified?: boolean
	followerCount: number
	recipeCount: number
}

export interface PostSearchDoc {
	id: string
	content: string
	authorId: string
	authorName?: string
	authorAvatarUrl?: string
	recipeTitle: string
	likeCount: number
	commentCount: number
	photoUrl?: string
}

export interface IngredientSearchDoc {
	id: string
	name: string
	aliases: string[]
	category: string
}

// ── Unified search response ──

export interface UnifiedSearchResponse {
	recipes?: SearchResult<RecipeSearchDoc>
	posts?: SearchResult<PostSearchDoc>
	users?: SearchResult<UserSearchDoc>
	ingredients?: SearchResult<IngredientSearchDoc>
}

// ── Knowledge Graph types ──

export interface IngredientSubstitution {
	alternative: string
	alternativeCkiId?: string | null
	context: string
	/** Null when the source does not establish a conversion ratio. */
	ratio: number | null
	/** Exact authored tags; absent means the use is unclassified, not incompatible. */
	culinaryUses?: Array<'BAKING' | 'SAUTEING' | 'ROASTING'> | null
	/** Optional source example for this exact saved relation; not a model suggestion. */
	techniqueEvidence?: SubstitutionTechniqueEvidence | null
}

export interface SubstitutionTechniqueEvidence {
	sourceIngredientCanonicalName: string
	alternativeCanonicalName: string
	job: 'AROMATICS_BEFORE_TOMATO' | null
	kind: 'SOURCE_EXAMPLE'
	sourceTitle: string
	sourceUrl: string
	sourceLocation: string
	sourceExample: string
	sourceExampleVi?: string
	limitations: string
	limitationsVi?: string
}

export interface KnowledgeIngredient {
	id: string
	canonicalName: string
	name: string
	aliases: string[]
	category: string
	commonUnits: string[]
	allergenFlags: string[]
	substitutions: IngredientSubstitution[]
	isCommon: boolean
	createdAt: string
	updatedAt: string
}

export interface KnowledgeTechnique {
	id: string
	canonicalName: string
	name: string
	description: string
	difficulty: string
	category: string
	relatedEquipment: string[]
	commonMistake: string
	visualCues: string[]
	relatedCuisines: string[]
	createdAt: string
	updatedAt: string
}

// ── Search params ──

export type SearchType = 'all' | 'recipes' | 'posts' | 'users' | 'ingredients'

export interface SearchParams {
	q: string
	type?: SearchType
	limit?: number
	page?: number
}
