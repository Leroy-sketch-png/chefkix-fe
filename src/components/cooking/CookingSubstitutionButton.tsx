'use client'

import { CookNowSubstitutionDialog } from './CookNowSubstitutionDialog'
import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'
import { graphCkiForLookup, ingredientIdentityKey } from '@/lib/ingredient-identity'

import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Check, ChevronDown, Loader2, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { PantryCheck } from './PantryCheck'
import { CookSwapSummary } from './CookSwapSummary'
import { SubstitutionNutrition } from '@/components/recipe/SubstitutionNutrition'
import { cookingSuggestionErrorKey } from '@/lib/cooking/suggestion-error'
import {
	exactNamedOilKey,
	NAMED_OIL_ORIGIN_SOURCE,
} from '@/lib/confirmed-pantry-named-oils'
import { getCookingPreferences } from '@/services/settings'
import {
	suggestSubstitutions,
	type ProductGraphPairIdentity,
	type Substitution,
} from '@/services/ai'
import {
	type SubstitutionFeedbackChoice,
	SubstitutionFeedbackRequest,
} from '@/services/cookingSession'
import { cn } from '@/lib/utils'
import {
	CompoundComparison,
	CompoundExplanation,
} from '@/components/recipe/CompoundExplanation'
import { USDAFoundationInlineDifference } from '@/components/recipe/USDAFoundationInlineDifference'
import { SwapMap, CompoundMap, ReviewNode, manualReview, Hint } from '@/components/recipe/SwapMap'
import type {SwapHint} from '@/services/cook-discovery'
import { CheckIngredientAllergens } from '@/components/recipe/CheckIngredientAllergens'
import { useIngredientPolicies } from '@/components/recipe/BackendIngredientPolicy'
import { AllergenSafetyIndicator } from '@/components/recipe/AllergenSafetyIndicator'
import { SavedUseSourceText } from './SavedUseSourceText'
import { CookAllergenProfileSetup } from './CookAllergenProfileSetup'
import { HistoricalPackageRecallCheck } from './HistoricalPackageRecallCheck'
import {
	SavedTechniqueEvidenceCard,
	type TechniqueEvidenceJobChoice,
} from './SavedTechniqueEvidenceCard'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import {
	getExplicitStepChoice,
	hasExplicitRecipeOption,
} from '@/lib/explicit-recipe-option'
import { findRecipeAllergenConflicts } from '@/lib/allergen-safety'
import { getSubstitutions } from '@/services/search'
import { resolveProductGraphPairIdentities } from '@/features/graph-explorer/services/productGraphService'
import type { IngredientSubstitution } from '@/lib/types/search'
import type { IngredientIdentity } from '@/lib/types/recipe'
import { rankSubstitutionsForPresentation } from '@/lib/cooking/presentation-ranking'
import { deriveSwapGuidance, swapGuidance } from '@/lib/cooking/swap-guidance'
import { swapDecision, swapDecisionCopy } from '@/lib/cooking/swap-decision'
import { reviewedFillingRecovery } from '@/lib/cooking/reviewed-filling-recovery'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import { confirmedPantryName } from '@/lib/cooking/confirmed-pantry-names'
import { reviewedCurrentCitrusInstruction } from '@/lib/cooking/applied-remaining-instructions'
import { localizedStepText } from '@/lib/cooking/localized-step'
import {
	recipeModelCandidates,
	validatedSwapCandidates,
} from '@/lib/cooking/recipe-grounded-discovery'
import { parsePantryInput } from '@/lib/cooking/pantry-input'
import { isExplicitlyExcluded } from '@/lib/cooking/pantry-exclusions'
import { discoverCookSwap } from '@/services/cook-discovery'
import {
	partitionSavedSubstitutions,
	type CulinaryUse,
} from '@/lib/cooking/saved-substitution-context'

const graphLookupIngredient = (value: string) =>
	confirmedPantryName(value) ?? cookingIngredientDisplay('en', value)

export interface CookingSubstitutionButtonProps {
	recipeId?: string
	ingredientName: string
	ingredientIdentity?: IngredientIdentity
	recipeAmount?: string
	recipeQuantity?: string | number | null
	recipeUnit?: string | null
	recipeTitle: string
	recipeDescription?: string
	recipeIngredients?: string[]
	confirmCookInputs?: boolean
	stepNumber?: number
	stepContext?: string
	stepTitle?: string
	/** The selected step's own measure, not the recipe-wide ingredient amount. */
	stepQuantity?: string | number | null
	stepUnit?: string | null
	authoredReference?: { stepNumber: number; quote: string }
	onReturnToStep?: () => void
	/** Current player step, distinct from a selected target step in the full list. */
	activeStepNumber?: number
	activeStepContext?: string
	sessionId?: string
	onChoice: (
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		modelNote?: string,
		screenedPantry?: true,
	) => Promise<boolean>
	onUserChoice?: (
		substituteIngredient: string,
		savedUseContext?: string,
		verifySelection?: () => Promise<boolean>,
	) => boolean
}

const MAX_SUBSTITUTION_CONTEXT_LENGTH = 500

const PANTRY_CONVERSATIONAL_CUE =
	/\b(?:i|we|have|has|with|available|still|maybe|perhaps|might|could|not|none|without|used\s+up|out\s+of|don't|do\s+not|cannot|can't|avoid|allergy|allergic)\b|\b(?:có|còn|vẫn|không|hết|tránh|dị ứng|mẫn cảm)\b/iu

function confirmedCookPantryEntry(value: string): string | null {
	const normalized = value.normalize('NFC').trim().replace(/\s+/gu, ' ')
	if (!normalized || /[,;\n]/u.test(normalized)) return null
	const parsed = parsePantryInput(normalized)
	if (parsed.uncertain.length || PANTRY_CONVERSATIONAL_CUE.test(normalized))
		return null
	const exact = confirmedPantryName(normalized)
	if (exact) return exact
	if (parsed.names.length !== 1) return null
	return confirmedPantryName(parsed.names[0])
}
const SCREENED_PANTRY_TOFU_SOURCE =
	'https://schoolofwok.co.uk/tips-and-recipes/pak-choi-kale-dumplings'

function isFirmTofuFallback(original: string, replacement: string) {
	const source = normalizeEvidencePairName(original)
	const candidate = normalizeEvidencePairName(replacement)
	return (
		['ground pork', 'pork mince', 'minced pork'].includes(source) &&
		candidate === 'tofu'
	)
}

function ingredientIdentityFingerprint(identity?: IngredientIdentity) {
	if (!identity) return undefined
	return [
		identity.resolution,
		identity.graphCkiId,
		identity.chefkixIdentityId,
		identity.nativeGraphNodeId,
		identity.foodbFoodId,
	]
		.map(value => value ?? '')
		.join('|')
}

function hasExactResolvedIdentity(identity?: IngredientIdentity) {
	return (
		identity != null &&
		['canonical', 'graph_alias_only', 'form_variant', 'native_exact'].includes(
			identity.resolution,
		)
	)
}

interface ScopedTechniqueEvidenceChoice {
	pairKey: string
	stepNumber: number
	stepContext: string
	job: TechniqueEvidenceJobChoice | ''
}

// Match only pantry.py's whole-step egg-white guard. The reason itself
// doesn't identify the technique or which pantry item was withheld.
const peaksStep =
	/^(?:beat|whip|whisk)\s+(?:the\s+)?egg whites?\s+(?:to|until)\s+(?:soft|medium|stiff)\s+peaks(?:\s+form)?[.!]?$/i

function withheldMessage(
	reasons: string[] | undefined,
	ingredient: string,
	step: string | undefined,
	hasAllergyProfile: boolean,
) {
	if (!step || !Array.isArray(reasons) || reasons.length !== 1)
		return 'substitutionWithheld'
	switch (reasons[0]) {
		case 'current_step_grounding':
			return 'cookWithheldStep'
		case 'unsupported_quantitative_guidance':
			return 'cookWithheldAmount'
		case 'bounded_ingredient_policy':
			return hasAllergyProfile
				? 'cookWithheldAllergy'
				: 'cookWithheldIngredient'
		case 'source_defined_technique_conflict':
			if (
				/^egg whites?$/i.test(ingredient.trim()) &&
				peaksStep.test(step.trim())
			)
				return 'cookWithheldWhipping'
	}
	return 'substitutionWithheld'
}

interface CookingRequestIdentity {
	ingredientName: string
	ingredientIdentityFingerprint?: string
	recipeTitle: string
	recipeIngredients: string[]
	recipeIngredientsKey: string
	stepNumber?: number
	stepContext?: string
	stepTitle?: string
	activeStepNumber?: number
	activeStepContext?: string
	sessionId?: string
	userId?: string
	allergenFlagsKey: string
}

interface BoundTechniqueJobHypothesis {
	job: 'AROMATICS_BEFORE_TOMATO'
	supportingStepSpan: string
	candidateName: string
	requestIdentity: CookingRequestIdentity
}

function sameCookingRequestIdentity(
	left: CookingRequestIdentity,
	right: CookingRequestIdentity,
) {
	return (
		left.ingredientName === right.ingredientName &&
		left.ingredientIdentityFingerprint ===
			right.ingredientIdentityFingerprint &&
		left.recipeTitle === right.recipeTitle &&
		left.recipeIngredientsKey === right.recipeIngredientsKey &&
		left.stepNumber === right.stepNumber &&
		left.stepContext === right.stepContext &&
		left.stepTitle === right.stepTitle &&
		left.activeStepNumber === right.activeStepNumber &&
		left.activeStepContext === right.activeStepContext &&
		left.sessionId === right.sessionId &&
		left.userId === right.userId &&
		left.allergenFlagsKey === right.allergenFlagsKey
	)
}

function reviewedCandidateGuidance({
	original,
	candidate,
	step,
	recipeTitle,
	quantity,
	unit,
	locale,
}: {
	original: string
	candidate: string
	step?: string
	recipeTitle: string
	quantity?: string | number | null
	unit?: string | null
	locale: string
}) {
	if (!step?.trim()) return null
	return (
		deriveSwapGuidance({
			original,
			replacement: candidate,
			step,
			recipeTitle,
			quantity,
			unit,
			locale,
		}) ??
		swapGuidance({
			original,
			candidate,
			step,
			recipeTitle,
			amount: quantity == null ? '' : String(quantity),
			unit: unit ?? '',
			locale,
		})
	)
}

function parseTechniqueJobHypothesis(
	value: unknown,
	currentStep: string,
): Omit<
	BoundTechniqueJobHypothesis,
	'candidateName' | 'requestIdentity'
> | null {
	if (!value || typeof value !== 'object') return null
	const hypothesis = value as Record<string, unknown>
	if (
		hypothesis.job !== 'AROMATICS_BEFORE_TOMATO' ||
		hypothesis.basis !== 'MODEL_HYPOTHESIS' ||
		hypothesis.status !== 'provisional' ||
		typeof hypothesis.supportingStepSpan !== 'string' ||
		!hypothesis.supportingStepSpan.trim() ||
		hypothesis.supportingStepSpan.length > MAX_SUBSTITUTION_CONTEXT_LENGTH ||
		!currentStep.includes(hypothesis.supportingStepSpan)
	) {
		return null
	}
	return {
		job: 'AROMATICS_BEFORE_TOMATO',
		supportingStepSpan: hypothesis.supportingStepSpan,
	}
}

function hasExactSavedTechniqueEvidence(
	entry: IngredientSubstitution,
	sourceIngredient: string,
	alternative: string,
	job: TechniqueEvidenceJobChoice,
) {
	const evidence = entry.techniqueEvidence
	return (
		normalizeEvidencePairName(entry.alternative) ===
			normalizeEvidencePairName(alternative) &&
		evidence?.kind === 'SOURCE_EXAMPLE' &&
		evidence.job === job &&
		normalizeEvidencePairName(evidence.sourceIngredientCanonicalName) ===
			normalizeEvidencePairName(sourceIngredient) &&
		normalizeEvidencePairName(evidence.alternativeCanonicalName) ===
			normalizeEvidencePairName(alternative)
	)
}

function normalizeEvidencePairName(value: string) {
	return value.trim().toLowerCase()
}

// Only admit an explicit butter-and-aromatics instruction before tomato is added.
// This is intentionally narrow: a title, a model hypothesis, or a finishing step is not evidence.
function isButterAromaticsBeforeTomato(step: string | undefined) {
	if (!step) return false
	const text = step.normalize('NFKC').toLowerCase()
	const addTomato =
		/\badd\s+(?:the\s+)?tomato\b|(?:thêm|cho)\s+(?:cà chua|tương cà chua)/u.exec(
			text,
		)
	if (!addTomato) return false
	const before = text.slice(0, addTomato.index)
	return (
		!/(?:\btomato\b|cà chua|\bfinish(?:ing)?\b|hoàn thiện)/u.test(before) &&
		!/(?:\b(?:do not|don['’]t|never|without|skip|already|reserve|set aside)\b|không|đừng|bỏ qua|đã |để riêng)/u.test(
			before,
		) &&
		/(?<![\p{L}\p{M}])(?:butter|bơ)(?![\p{L}\p{M}])/u.test(before) &&
		/(?<![\p{L}\p{M}])(?:garlic|tỏi)(?![\p{L}\p{M}])/u.test(before) &&
		/(?<![\p{L}\p{M}])(?:ginger|gừng)(?![\p{L}\p{M}])/u.test(before)
	)
}

// An ingredient list identifies the technique's inputs, not their order.
function hasUnorderedButterAromatics(step: string | undefined) {
	const list = step?.normalize('NFKC').toLowerCase().split(/[.!?]/)[0]
	const items = list?.split(',').map(item => item.trim()) ?? []
	return (
		items.some(item => /^(?:butter|bơ)$/u.test(item)) &&
		items.some(item =>
			/^(?:ginger[-– ]garlic(?: paste)?|gừng[-– ]tỏi|tỏi[-– ]gừng)$/u.test(
				item,
			),
		) &&
		items.some(item =>
			/^(?:tomato(?: purée| puree| paste)?|cà chua(?: xay)?)$/u.test(item),
		) &&
		items.every(item => /^[\p{L}\p{M} -]+$/u.test(item)) &&
		!/(?:already|finish|reserve|instead|after|before|không|đã |hoàn thiện)/iu.test(
			step ?? '',
		)
	)
}

function hasGheeAndCoconutOil(candidates: readonly { name: string }[]) {
	const names = new Set(
		candidates.map(item => normalizeEvidencePairName(item.name)),
	)
	return names.has('ghee') && names.has('coconut oil')
}
/** Fetches real substitution suggestions and records the cook's explicit choice. */
export function CookingSubstitutionButton(props: CookingSubstitutionButtonProps) {
    // Keep the lead's established pantry/step workflow as the deployment default.
    // Opt into the compact context dialog only after validating that deployment's workflow.
    return process.env.NEXT_PUBLIC_COOK_CONTEXT_DIALOG_ENABLED === 'true' && props.confirmCookInputs
        ? <CookNowSubstitutionDialog {...props} />
        : <StandardCookingSubstitutionButton {...props} />
}

function StandardCookingSubstitutionButton({
	recipeId,
	ingredientName,
	ingredientIdentity,
	recipeAmount,
	recipeTitle,
	recipeDescription,
	recipeIngredients = [],
	confirmCookInputs = false,
	stepNumber,
	stepContext,
	stepTitle,
	stepQuantity,
	stepUnit,
	authoredReference,
	onReturnToStep,
	activeStepNumber,
	activeStepContext,
	sessionId,
	onChoice,
	onUserChoice,
}: CookingSubstitutionButtonProps) {
	const t = useTranslations('cooking')
	const sourceCkiId = graphCkiForLookup(ingredientIdentity)
	const getGraphSubstitutions = (name: string) => sourceCkiId
		? getSubstitutions(name, sourceCkiId)
		: getSubstitutions(name)
	const locale = useLocale()
	const decisionCopy = swapDecisionCopy(locale)
	const displayIngredient = (name: string) =>
		cookingIngredientDisplay(locale, name)
	const displayedAmount = confirmCookInputs
		? stepQuantity != null && String(stepQuantity).trim() && stepUnit?.trim()
			? `${String(stepQuantity).trim()} ${stepUnit.trim()}`
			: undefined
		: recipeAmount
	const hasIngredientLineOption = hasExplicitRecipeOption(ingredientName)
	const isActiveStep =
		stepNumber != null &&
		stepNumber === activeStepNumber &&
		stepContext === activeStepContext
	const stepChoice =
		isActiveStep &&
		recipeIngredients.some(
			name => name.trim().toLowerCase() === ingredientName.trim().toLowerCase(),
		)
			? getExplicitStepChoice(stepContext, ingredientName)
			: undefined
	const stepOption = stepChoice?.quote
	const hasAuthoredRecipeOption = hasIngredientLineOption || Boolean(stepOption)
	const { user } = useAuth()
	const allergenFlagsKey = (user?.allergenFlags ?? []).join('\u0000')
	const recipeIngredientsKey = JSON.stringify(recipeIngredients)
	const [open, setOpen] = useState(false)
	const [restrictionView, setRestrictionView] = useState(0)
	const [profileRefreshing, setProfileRefreshing] = useState(false)
	const profileValidationRef = useRef(false)
	const lastVerifiedProfileRef = useRef<string | null>(null)
	const [authoredPreferences, setAuthoredPreferences] = useState<{
		dietaryRestrictions: string[]
		allergies: string[]
	} | null>(null)
	const [loading, setLoading] = useState(false)
	const [substitutions, setSubstitutions] = useState<Substitution[]>([])
	const dialogContentRef = useRef<HTMLDivElement>(null)
	const dialogTitleRef = useRef<HTMLHeadingElement>(null)
	const revealResultsRef = useRef(false)
	const revealDialogTop = useCallback(() => {
		dialogTitleRef.current?.focus({ preventScroll: true })
		if (dialogContentRef.current) dialogContentRef.current.scrollTop = 0
	}, [])
	useLayoutEffect(() => {
		if (!revealResultsRef.current || loading || !substitutions.length || !open)
			return
		revealResultsRef.current = false
		// The dialog content is the scroll container; focusing a card can hide the title.
		revealDialogTop()
	}, [loading, substitutions, open, revealDialogTop])
	const [confirmedPantry, setConfirmedPantry] = useState<string[]>([])
	const [showSecondarySubstitutions, setShowSecondarySubstitutions] =
		useState(false)
	const [suggestionMessage, setSuggestionMessage] = useState<
		| 'substitutionContextUnsupported'
		| 'substitutionSavedDietUnverified'
		| ReturnType<typeof withheldMessage>
		| null
	>(null)
	const [techniqueJobHypothesis, setTechniqueJobHypothesis] =
		useState<BoundTechniqueJobHypothesis | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [mode, setMode] = useState<'ai' | 'saved'>('ai')
	const [savedLoading, setSavedLoading] = useState(false)
	const [savedError, setSavedError] = useState<string | null>(null)
	const [savedSubstitutions, setSavedSubstitutions] = useState<
		IngredientSubstitution[]
	>([])
	const [withheldSavedEvidence, setWithheldSavedEvidence] = useState<
		Substitution[]
	>([])
	const [selectedUse, setSelectedUse] = useState<CulinaryUse | 'OTHER' | ''>('')
	const [panStage, setPanStage] = useState('')
	const panPastFatChoice = panStage === 'tomato' || panStage === 'fried'
	const [scopedTechniqueChoice, setScopedTechniqueChoice] =
		useState<ScopedTechniqueEvidenceChoice | null>(null)
	const [customSubstitute, setCustomSubstitute] = useState('')
	const [submitting, setSubmitting] = useState(false)
	const [contextDraft, setContextDraft] = useState<string | null>(null)
	const [availableDraft, setAvailableDraft] = useState('')
	const scan = useScanIngredientDraftStore(state =>
		open && confirmCookInputs && user?.userId && user.userId === state.ownerId
			? state.confirmedScanIngredients
			: null,
	)
	const manual = useScanIngredientDraftStore(state =>
		open && confirmCookInputs && user?.userId && user.userId === state.ownerId
			? state.manualIngredients
			: null,
	)
	const [picked, setPicked] = useState<string[]>([])
	const [pantryOpen, setPantryOpen] = useState(false)
	const [bowlDraft, setBowlDraft] = useState('')
	const [confirmedReferenceOptions, setConfirmedReferenceOptions] = useState<
		string[]
	>([])
	const [cookActionState, setCookActionState] = useState<
		'unfinished' | 'finished' | 'fully_added' | 'unsure' | null
	>(null)
	const authoredOptionActive =
		hasAuthoredRecipeOption &&
		cookActionState !== 'finished' &&
		cookActionState !== 'fully_added' &&
		cookActionState !== 'unsure'
	const authoredOptionParts = stepOption
		? stepOption.replace(/\s+(?:to taste|tùy khẩu vị)\.?$/iu, '')
		: ingredientName
	const referenceOnly = Boolean(authoredReference && !hasAuthoredRecipeOption)
	const needsSavedSettings = confirmCookInputs
	const authoredFlags = [
		// The fresh consolidated read supersedes the login snapshot, including explicit removals.
		...(needsSavedSettings && authoredPreferences && !profileRefreshing
			? []
			: (user?.allergenFlags ?? [])),
		...(authoredPreferences?.allergies ?? []).flatMap(allergy =>
			allergy.startsWith('custom:')
				? [allergy]
				: [allergy, `custom:${allergy}`],
		),
	]
	const authoredSettingsUnverified =
		needsSavedSettings && (!authoredPreferences || profileRefreshing)
	const authoredOptionConflict =
		authoredOptionActive &&
		findRecipeAllergenConflicts(
			authoredOptionParts.split(/\s+(?:or|hoặc)\s+/iu),
			authoredFlags,
		).length > 0
	const showAuthoredOption =
		authoredOptionActive &&
		!authoredOptionConflict &&
		!authoredSettingsUnverified
	const showAuthoredActions =
		showAuthoredOption &&
		authoredPreferences !== null &&
		authoredPreferences.dietaryRestrictions.length === 0 &&
		authoredPreferences.allergies.length === 0
	const returnWithOption =
		confirmCookInputs && showAuthoredActions && stepOption
			? onReturnToStep
			: undefined
	const referenceConflict =
		authoredReference &&
		findRecipeAllergenConflicts(
			authoredReference.quote
				.replace(/\s+(?:to taste|tùy khẩu vị)\.?$/iu, '')
				.split(/\s+(?:or|hoặc)\s+/iu),
			authoredFlags,
		).length > 0
	const cookActionFieldName = useId()
	const pantryScopeId = useId()
	const [cookInputSubmitted, setCookInputSubmitted] = useState(false)
	const [cookInputsOpen, setCookInputsOpen] = useState(true)
	const [profileSetupDismissed, setProfileSetupDismissed] = useState(false)
	const [noAvailableMatch, setNoAvailableMatch] = useState(false)
	const [proactiveSubstitutions, setProactiveSubstitutions] = useState<
		Substitution[]
	>([])
	const [proactiveLoading, setProactiveLoading] = useState(false)
	const [proactiveSource, setProactiveSource] = useState<'ai' | 'local' | null>(
		null,
	)
	const [fallbackRevision, setFallbackRevision] = useState<string>()
	const [proactiveHasRun, setProactiveHasRun] = useState(false)
	const [confirmedProactive, setConfirmedProactive] = useState<string[]>([])
	const [proactiveDisposition, setProactiveDisposition] = useState<
		'clarify' | 'abstain' | 'excluded' | 'policy' | null
	>(null)
	const requestGenerationRef = useRef(0)
	const profileSaveRef = useRef(false)
	const savedTriggerRef = useRef<HTMLButtonElement>(null)
	const contextEditorId = useId()
	const profileAllergies = [
		...(user?.allergenFlags ?? []),
		...(authoredPreferences?.allergies ?? []),
	]
	const showCookAllergenProfileSetup =
		confirmCookInputs &&
		mode === 'ai' &&
		authoredPreferences !== null &&
		!profileSetupDismissed &&
		profileAllergies.length === 0
	const handleAllergenProfileSaved = useCallback((allergies: string[]) => {
		profileSaveRef.current = true
		requestGenerationRef.current += 1
		setLoading(false)
		setSubstitutions([])
		setWithheldSavedEvidence([])
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setError(null)
		setNoAvailableMatch(false)
		setCookInputSubmitted(false)
		setCookInputsOpen(true)
		setAuthoredPreferences(current => ({
			dietaryRestrictions: current?.dietaryRestrictions ?? [],
			allergies,
		}))
		setRestrictionView(view => view + 1)
	}, [])
	const requestContextRef = useRef<CookingRequestIdentity>({
		ingredientName,
		ingredientIdentityFingerprint:
			ingredientIdentityFingerprint(ingredientIdentity),
		recipeTitle,
		recipeIngredients,
		recipeIngredientsKey,
		stepNumber,
		stepContext,
		stepTitle,
		activeStepNumber,
		activeStepContext,
		sessionId,
		userId: user?.userId,
		allergenFlagsKey,
	})

	const [mapPick,setMapPick]=useState({scope:'',name:''})
    const closeDialog = useCallback(() => {
        setMapPick({scope:'',name:''})
		requestGenerationRef.current += 1
		setLoading(false)
		setOpen(false)
		setContextDraft(null)
		setScopedTechniqueChoice(null)
		setPanStage('')
		setTechniqueJobHypothesis(null)
		setProactiveSubstitutions([])
		setProactiveLoading(false)
		setProactiveSource(null)
		setConfirmedProactive([])
		setProactiveDisposition(null)
	}, [])

	const editCookInputs = useCallback(() => {
		requestGenerationRef.current += 1
		setLoading(false)
		setError(null)
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setSubstitutions([])
		setProactiveSubstitutions([])
		setProactiveLoading(false)
		setProactiveSource(null)
		setProactiveDisposition(null)
		// Keep the empty discovery panel visible after an edit so the cook has an
		// explicit retry path instead of losing the result behind the form.
		setProactiveHasRun(true)
		setCookInputsOpen(true)
		setNoAvailableMatch(false)
		setCookInputSubmitted(false)
		setPanStage('')
		setConfirmedProactive([])
	}, [])

	// Recheck stored restrictions on return without discarding an unchanged result.
	useLayoutEffect(() => {
		if (!open || !confirmCookInputs) return
		const refresh = () => {
			requestGenerationRef.current += 1
			setLoading(false)
			profileValidationRef.current = true
			setProfileRefreshing(true)
			setRestrictionView(view => view + 1)
		}
		window.addEventListener('focus', refresh)
		document.addEventListener('visibilitychange', refresh)
		return () => {
			window.removeEventListener('focus', refresh)
			document.removeEventListener('visibilitychange', refresh)
		}
	}, [open, confirmCookInputs])

	useLayoutEffect(() => {
		if (!open || mode !== 'ai' || !user?.userId || !needsSavedSettings) {
			profileValidationRef.current = false
			setProfileRefreshing(false)
			return
		}
		if (document.visibilityState === 'hidden') return
		let current = true
		profileValidationRef.current = true
		setProfileRefreshing(true)
		const failClosed = () => {
			if (!current) return
			setAuthoredPreferences(null)
			editCookInputs()
		}
		void Promise.resolve()
			.then(() => (current ? getCookingPreferences() : undefined))
			.then(result => {
				if (!current) return
				const data = result?.data
				if (
					!result?.success ||
					!Array.isArray(data?.dietaryRestrictions) ||
					!Array.isArray(data?.allergies) ||
					!data.dietaryRestrictions.every(
						value => typeof value === 'string' && value.trim(),
					) ||
					!data.allergies.every(
						value => typeof value === 'string' && value.trim(),
					)
				) {
					failClosed()
					return
				}
				const signature = JSON.stringify([
					user.userId,
					[
						...new Set(
							data.dietaryRestrictions.map(value => value.trim().toLowerCase()),
						),
					].sort(),
					[
						...new Set(data.allergies.map(value => value.trim().toLowerCase())),
					].sort(),
				])
				if (
					lastVerifiedProfileRef.current !== null &&
					lastVerifiedProfileRef.current !== signature
				)
					editCookInputs()
				lastVerifiedProfileRef.current = signature
				setAuthoredPreferences(data)
			})
			.catch(failClosed)
			.finally(() => {
				if (!current) return
				profileValidationRef.current = false
				setProfileRefreshing(false)
			})
		return () => {
			current = false
		}
	}, [
		open,
		mode,
		user?.userId,
		needsSavedSettings,
		stepOption,
		ingredientName,
		authoredReference?.quote,
		allergenFlagsKey,
		restrictionView,
		editCookInputs,
	])

	useLayoutEffect(() => {
		const previous = requestContextRef.current
		const next = {
			ingredientName,
			ingredientIdentityFingerprint:
				ingredientIdentityFingerprint(ingredientIdentity),
			recipeTitle,
			recipeIngredients: JSON.parse(recipeIngredientsKey) as string[],
			recipeIngredientsKey,
			stepNumber,
			stepContext,
			stepTitle,
			activeStepNumber,
			activeStepContext,
			sessionId,
			userId: user?.userId,
			allergenFlagsKey,
		}
		const changed =
			previous.ingredientName !== next.ingredientName ||
			previous.ingredientIdentityFingerprint !==
				next.ingredientIdentityFingerprint ||
			previous.recipeTitle !== next.recipeTitle ||
			previous.recipeIngredientsKey !== next.recipeIngredientsKey ||
			previous.stepNumber !== next.stepNumber ||
			previous.stepContext !== next.stepContext ||
			previous.stepTitle !== next.stepTitle ||
			previous.activeStepNumber !== next.activeStepNumber ||
			previous.activeStepContext !== next.activeStepContext ||
			previous.sessionId !== next.sessionId ||
			previous.userId !== next.userId ||
			previous.allergenFlagsKey !== next.allergenFlagsKey

		if (!changed) return

		requestContextRef.current = next
		requestGenerationRef.current += 1
		const profileOnlyChange =
			previous.allergenFlagsKey !== next.allergenFlagsKey &&
			previous.ingredientName === next.ingredientName &&
			previous.ingredientIdentityFingerprint ===
				next.ingredientIdentityFingerprint &&
			previous.recipeTitle === next.recipeTitle &&
			previous.recipeIngredientsKey === next.recipeIngredientsKey &&
			previous.stepNumber === next.stepNumber &&
			previous.stepContext === next.stepContext &&
			previous.stepTitle === next.stepTitle &&
			previous.activeStepNumber === next.activeStepNumber &&
			previous.activeStepContext === next.activeStepContext &&
			previous.sessionId === next.sessionId &&
			previous.userId === next.userId
		const keepOpenForProfileSave = profileSaveRef.current && profileOnlyChange
		profileSaveRef.current = false
		if (!keepOpenForProfileSave) setOpen(false)
		setLoading(false)
		setSubmitting(false)
		setSubstitutions([])
		setShowSecondarySubstitutions(false)
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setError(null)
		setContextDraft(null)
		setSavedSubstitutions([])
		setWithheldSavedEvidence([])
		setSavedError(null)
		setSavedLoading(false)
		setProactiveSubstitutions([])
		setProactiveLoading(false)
		setProactiveSource(null)
		setConfirmedProactive([])
		setProactiveDisposition(null)
		setScopedTechniqueChoice(null)
		setPanStage('')
		setCustomSubstitute('')
	}, [
		allergenFlagsKey,
		activeStepContext,
		activeStepNumber,
		ingredientName,
		ingredientIdentity,
		recipeTitle,
		recipeIngredientsKey,
		stepNumber,
		sessionId,
		stepContext,
		stepTitle,
		user?.userId,
	])

	const loadRecipeGroundedDiscovery = async (
		pantryContextOverride?: string,
	) => {
		const requestGeneration = ++requestGenerationRef.current
		const requestIdentity = { ...requestContextRef.current }
		setProactiveHasRun(true)
		setProactiveLoading(true)
		setProactiveDisposition(null)
		setProactiveSubstitutions([])
		setProactiveSource(null)
		setFallbackRevision(undefined)
		// Conversational requests render above the form, unlike confirmed pantry results.
		if (pantryContextOverride?.trim()) revealDialogTop()
		try {
			// The published graph is keyed by canonical English identities while
			// Cook Now renders the recipe's localized ingredient label. Resolve
			// only maintained complete aliases for lookup; keep the localized
			// original in the model contract and in the user's UI.
			const graphIngredient = graphLookupIngredient(ingredientName)
			const response = await getGraphSubstitutions(graphIngredient)
			if (requestGeneration !== requestGenerationRef.current) return
			const graphEntries =
				response.success && Array.isArray(response.data) ? response.data : []
			if (!response.success && response.statusCode !== 404) {
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition('abstain')
				return
			}
			const draft = useScanIngredientDraftStore.getState()
			const available =
				user?.userId && draft.ownerId === user.userId
					? [...draft.confirmedScanIngredients, ...draft.manualIngredients]
							.map(confirmedPantryName)
							.filter((name): name is string => Boolean(name))
					: []
			const discoveryContext = {
				stepContext: stepContext || activeStepContext,
				recipeTitle,
				pantry: available,
				locale,
				quantity: stepQuantity,
				unit: stepUnit,
			}
			const graphCandidates = recipeModelCandidates(
				graphEntries,
				discoveryContext,
			)
			const validatedCandidates = validatedSwapCandidates(
				graphIngredient,
				discoveryContext,
			)
			const unfilteredModelCandidates = [
				...graphCandidates,
				...validatedCandidates.filter(
					candidate =>
						!graphCandidates.some(
							graphCandidate =>
								ingredientIdentityKey(graphCandidate.name) ===
								ingredientIdentityKey(candidate.name),
						),
				),
			].filter(
				item =>
					ingredientIdentityKey(item.name) !==
					ingredientIdentityKey(ingredientName),
			)
			setGraphNames({scope:evidenceScope,edges:graphEntries.map(entry=>entry.alternative),names:[...graphEntries.map(entry => entry.alternative),...unfilteredModelCandidates.map(item => item.name)]})
			const modelCandidates = pantryContextOverride?.trim()
				? unfilteredModelCandidates.filter(
						item => !isExplicitlyExcluded(item.name, pantryContextOverride),
					)
				: unfilteredModelCandidates
			if (
				pantryContextOverride?.trim() &&
				unfilteredModelCandidates.length > 0 &&
				modelCandidates.length === 0
			) {
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition('excluded')
				return
			}
			const boundedModelCandidates = modelCandidates.slice(0, 24)
			if (!boundedModelCandidates.length) {
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition('abstain')
				return
			}
			const candidateSlate = boundedModelCandidates.map((item, index) => ({
				candidateId: `graph:${index}`,
				name: item.name,
			}))
			const candidateById = new Map(
				boundedModelCandidates.map((item, index) => [
					candidateSlate[index].candidateId,
					item,
				]),
			)
			const currentStep = (stepContext || activeStepContext || '').slice(0, 200)
			const recipeContext = [
				recipeTitle ? `Recipe: ${recipeTitle}` : '',
				recipeIngredients.length
					? `Recipe ingredients: ${recipeIngredients.join(', ')}`
					: '',
			]
				.filter(Boolean)
				.join('\n')
				.slice(0, 500)
			const pantryContext = (
				pantryContextOverride ?? available.join(', ')
			).slice(0, 400)
			const discovery = await discoverCookSwap({
				ingredient: ingredientName,
				reason: 'unavailable',
				recipeContext,
				currentStep,
				candidateSlate,
				...(pantryContext && { pantryContext }),
				recipeTitle,
				sessionId,
			})
			if (
				requestGeneration !== requestGenerationRef.current ||
				!sameCookingRequestIdentity(requestIdentity, requestContextRef.current)
			)
				return
			const modelData = discovery.success ? discovery.data : null
			// A graph reference is not a model rank. Bind both the ID and the name
			// to a real directed graph relation in the current step's slate.
			const graphSlate = boundedModelCandidates.filter(item =>
				item.source === 'knowledge_graph' &&
				!hasBatterLiquidConflict(ingredientName, item.name, currentStep),
			)
			if (modelData?.discoveryDisposition === 'graph_reference') {
				const allowed = new Set<string>()
				if (
					!pantryContextOverride?.trim() &&
					modelData.discoveryMode === 'recipe_grounded' &&
					modelData.discoveryProvenance === 'screened_ingredient_graph_v1' &&
					modelData.discoveryAvailability === 'not_verified' &&
					modelData.discoveryStepProvided === true &&
					modelData.originalIngredient.trim().toLowerCase() === ingredientName.trim().toLowerCase()
				) {
					for (const row of modelData.substitutions) {
						const local = row.candidateId && candidateById.get(row.candidateId)
						if (local && row.name === local.name && row.source === 'knowledge_graph' &&
							resolveAllergenSafety(row, authoredFlags).status !== 'blocked') allowed.add(local.name)
					}
				}
				setFallbackRevision(modelData.graphRevision)
				setProactiveSubstitutions(graphSlate.filter(item => allowed.has(item.name)))
				setProactiveSource('local')
				return
			}
			if (
				modelData?.discoveryMode === 'recipe_grounded' &&
				modelData.discoveryDisposition === 'ranked' &&
				modelData.discoveryAvailability === 'not_verified' &&
				modelData.discoveryStepProvided === true
			) {
				const ranked = modelData.substitutions
					.map((item): Substitution | null => {
						const local = item.candidateId
							? candidateById.get(item.candidateId)
							: undefined
						if (!local) return null
						return {
							...local,
							allergenSafe: item.allergenSafe,
							allergenSafety: item.allergenSafety,
							notes: item.notes || local.notes,
							ratio: item.ratio ?? local.ratio,
						}
					})
					.filter((item): item is Substitution => item !== null)
				if (ranked.length) {
					setRankHints({scope:evidenceScope,ranked:ranked.map(x=>x.name),items:Object.fromEntries(modelData.substitutions.flatMap(item=>{
                            const local=item.candidateId?candidateById.get(item.candidateId):null
                            const hint=item.candidateId?modelData.culinaryHints?.[item.candidateId]:null
                            return local&&hint?[[local.name,hint]]:[]
                        }))})
                        // Separately label reviewed graph alternatives. Never treat them as AI picks.
                        const otherEdges = graphSlate.filter(edge => graphEntries.some(g=>g.alternative===edge.name) &&
                            !ranked.some(r=>boundName(r.name)===boundName(edge.name)) &&
                            resolveAllergenSafety(edge,authoredFlags).status!=='blocked')
                        setProactiveSubstitutions([...ranked,...otherEdges])
					setProactiveSource('ai')
					setProactiveDisposition(null)
					return
				}
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition('abstain')
				return
			}
			if (discovery.success) {
				// A valid AI abstention/clarification is fail-closed; do not replace
				// the service's withheld decision with a locally ranked suggestion.
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition(
					modelData?.discoveryWithheldReason === 'bounded_ingredient_policy'
						? 'policy'
						: modelData?.discoveryDisposition === 'clarify' ? 'clarify' : 'abstain',
				)
				return
			}
			const failureStatus = discovery.statusCode
			const failureMessage = (discovery.message ?? '').toLowerCase()
			const isProfileOrPolicyFailure =
				/saved cooking restrictions|profile|allergen|dietary|policy|restriction/u.test(
					failureMessage,
				)
			const canUseLocalFallback =
				!isProfileOrPolicyFailure && !pantryContextOverride?.trim() &&
				currentStep.trim() && [408, 429, 503, 504].includes(failureStatus ?? -1)
			if (!canUseLocalFallback) {
				setProactiveDisposition('abstain')
				return
			}
			// A separate backend policy response is still mandatory for every row.
			setProactiveSubstitutions(graphSlate)
			setProactiveSource('local')
			setProactiveDisposition(null)
		} catch {
			if (requestGeneration === requestGenerationRef.current) {
				setProactiveSubstitutions([])
				setProactiveSource(null)
				setProactiveDisposition('abstain')
			}
		} finally {
			if (requestGeneration === requestGenerationRef.current)
				setProactiveLoading(false)
		}
	}

	useLayoutEffect(
		() => () => {
			requestGenerationRef.current += 1
		},
		[],
	)

	// The displayed step, inference context, and recorded choice must describe
	// the same step, even when the cook explicitly selects a different one.
	const cookStepContext = stepContext || activeStepContext

	const evidenceScope = JSON.stringify([user?.userId, allergenFlagsKey, restrictionView, recipeId, sessionId, stepNumber, cookStepContext, ingredientName])
	const [rankHints,setRankHints]=useState<{scope:string;items:Record<string,SwapHint>;ranked:string[]}>()
    const [graphNames,setGraphNames] = useState<{ scope: string; names: string[]; edges?: string[] }>()
	const policyNames = new Map<string,string>()
	for (const name of [...[...substitutions, ...proactiveSubstitutions].map(item => item.name), ...(graphNames?.scope === evidenceScope ? graphNames.names : [])]) {
		const key = name.trim().toLowerCase()
		if (key && !policyNames.has(key)) policyNames.set(key,name)
	}
	const candidateAllergenPolicy = useIngredientPolicies({
		recipeId,
		stepNumber,
		original: ingredientName,
		candidates: Array.from(policyNames.values()),
		step: cookStepContext,
		recipeTitle,
		quantity: stepQuantity,
		unit: stepUnit,
		profileRevision: restrictionView,
		additionalAllergens: authoredPreferences?.allergies,
		dietaryTags: authoredPreferences?.dietaryRestrictions,
	})
	const boundName = (name: string) => policyNames.get(name.trim().toLowerCase()) ?? name
	const excluded = Object.values(candidateAllergenPolicy.results ?? {})
		.filter(row => row.allergenAssessment.decision !== 'allow_bounded')
		.map(row => ({alternative:row.candidate, allergenAssessment:row.allergenAssessment}))
	const policyFor = (name: string) => ({
		setAnswers: (fields: Record<string,string> | null) => candidateAllergenPolicy.setAnswers(boundName(name),fields),
		hasAnswers: Boolean(candidateAllergenPolicy.answers[boundName(name)]),
		answerScope: candidateAllergenPolicy.scope,
		result: candidateAllergenPolicy.results?.[boundName(name)],
		loading: candidateAllergenPolicy.loading,
		unavailable: candidateAllergenPolicy.unavailable,
	})
	// A positive ingredient check cannot cancel an explicit conflict on a
	// ranked item. An empty profile here only parses the service's own verdict.
	const explicitVetoes = new Set(
			[...substitutions, ...proactiveSubstitutions].filter(
				item => resolveAllergenSafety(item, []).status === 'blocked',
			)
			.map(item => boundName(item.name)),
	)
	const vetoNotice = (name: string) => (
		<li key={name} data-testid='cook-safety-conflict' className='rounded-lg border border-warning/30 p-3'>
			<p className='font-semibold'>{displayIngredient(name)}</p>
			<p className='text-sm' role='status'>
				{locale.startsWith('vi')
					? 'Dịch vụ gợi ý báo nguy cơ dị ứng. Tạm chặn lựa chọn này dù đối chiếu nguyên liệu chưa phát hiện trùng nhóm.'
					: 'The suggestion service flagged a possible allergy conflict. This option is blocked even if the ingredient check found no match.'}
			</p>
			<button type='button' disabled>{locale.startsWith('vi') ? 'Không thể chọn' : 'Cannot select'}</button>
		</li>
	)
	const backendAllowed = (name: string) =>
		!explicitVetoes.has(boundName(name)) &&
		candidateAllergenPolicy.results?.[boundName(name)]?.allergenAssessment.decision ===
		'allow_bounded'
	const backendSafety = (name: string) => {
		const assessment =
			candidateAllergenPolicy.results?.[boundName(name)]?.allergenAssessment
		return {
			status:
				assessment?.decision === 'blocked'
					? ('blocked' as const)
					: ('check' as const),
			flaggedAllergens: assessment?.matchedAllergens ?? [],
			reason: assessment?.reason ?? 'Backend allergen evidence is pending.',
			source: 'backend' as const,
		}
	}

	const localizedCookStepContext = cookStepContext
		? localizedStepText(cookStepContext, locale, recipeTitle, recipeDescription)
		: ''

	const loadWithheldSavedEvidence = async (
		requestGeneration: number,
		requestIdentity: CookingRequestIdentity,
	) => {
		try {
			const response = await getGraphSubstitutions(
				graphLookupIngredient(requestIdentity.ingredientName),
			)
			if (
				requestGeneration !== requestGenerationRef.current ||
				!sameCookingRequestIdentity(requestIdentity, requestContextRef.current)
			)
				return
			if (!response.success || !Array.isArray(response.data)) {
				setWithheldSavedEvidence([])
				return
			}
			const seen = new Set<string>()
			const entries = response.data.filter(entry => {
				const name = entry.alternative.trim()
				const key = normalizeEvidencePairName(name)
				if (!key || seen.has(key)) return false
				seen.add(key)
				return true
			})
			if (!entries.length) {
				setWithheldSavedEvidence([])
				return
			}
			let identities: ProductGraphPairIdentity[]
			try {
				identities = await resolveProductGraphPairIdentities(
					requestIdentity.ingredientName,
					entries.map(entry => entry.alternative),
				)
			} catch {
				identities = entries.map(() => ({
					status: 'unavailable' as const,
					originalFoodId: null,
					candidateFoodId: null,
				}))
			}
			if (
				requestGeneration !== requestGenerationRef.current ||
				!sameCookingRequestIdentity(requestIdentity, requestContextRef.current)
			)
				return
			setWithheldSavedEvidence(
				entries.map((entry, index) => ({
					name: entry.alternative,
					ratio: Number.isFinite(entry.ratio) ? String(entry.ratio) : null,
					notes: entry.context,
					confidenceScore: null,
					source: 'knowledge_graph' as const,
					productGraphIdentity: identities[index] ?? {
						status: 'unavailable' as const,
						originalFoodId: null,
						candidateFoodId: null,
					},
				})),
			)
		} catch {
			if (requestGeneration === requestGenerationRef.current) {
				setWithheldSavedEvidence([])
			}
		}
	}

	const fetchSuggestions = async (
		contextOverride?: string | null,
		confirmed?: { available: string[]; bowl: string },
		rawPantryContext?: string,
	) => {
		if (confirmed) {
			// The confirmed-pantry proxy independently reads saved restrictions
			// and fails closed. The local read gates ranking and acceptance.
			const confirmedNames = confirmed.available.map(confirmedCookPantryEntry)
			if (confirmedNames.some(name => !name)) {
				if (rawPantryContext?.trim()) {
					setCookInputSubmitted(false)
					void loadRecipeGroundedDiscovery(rawPantryContext.trim())
					setError(null)
				} else {
					setError(t('cookPantryNameUnrecognized'))
				}
				return
			}
			const names = confirmedNames.filter((name): name is string =>
				Boolean(name),
			)
			confirmed = {
				...confirmed,
				available: [
					...new Set(names.filter((name): name is string => Boolean(name))),
				],
			}
		}
		revealResultsRef.current = false
		setConfirmedPantry(confirmed?.available ?? [])
		setShowSecondarySubstitutions(false)
		const requestIdentity = { ...requestContextRef.current }
		const stepText = confirmed
			? requestIdentity.stepContext || requestIdentity.activeStepContext
			: requestIdentity.stepContext
		const usesStructuredStep = contextOverride === undefined
		const currentStep =
			usesStructuredStep && stepText?.trim() ? stepText : undefined
		const recipeIngredientNames = requestIdentity.recipeIngredients
			.map(name => name.trim())
			.filter(Boolean)
		const recipeIngredientsContext = recipeIngredientNames.length
			? `Recipe ingredients: ${recipeIngredientNames.join(', ')}`
			: undefined
		const confirmedContext = confirmed
			? [
					`Recipe: ${requestIdentity.recipeTitle}`,
					`Cook-reported bowl or pan state: ${confirmed.bowl}`,
				].join('\n')
			: undefined
		const screenedAvailable = confirmed
			? confirmed.available.filter(
					value =>
						!(
							hasExactResolvedIdentity(ingredientIdentity) &&
							ingredientIdentityKey(value) ===
								ingredientIdentityKey(requestIdentity.ingredientName)
						),
				)
			: undefined
		const remaining =
			MAX_SUBSTITUTION_CONTEXT_LENGTH -
			(currentStep?.length ?? 0) -
			(confirmedContext?.length ?? 0) -
			(screenedAvailable?.join(', ').length ?? 0) -
			23
		const boundedRecipeNames = confirmed
			? recipeIngredientNames.reduce<string[]>(
					(names, name) =>
						[...names, name].join(', ').length <= remaining
							? [...names, name]
							: names,
					[],
				)
			: []
		const recipeContext = confirmedContext
			? [
					confirmedContext,
					boundedRecipeNames.length
						? `Recipe ingredients: ${boundedRecipeNames.join(', ')}`
						: '',
				]
					.filter(Boolean)
					.join('\n')
			: contextOverride === undefined
				? [
						requestIdentity.recipeTitle
							? `Recipe: ${requestIdentity.recipeTitle}`
							: undefined,
						recipeIngredientsContext,
					]
						.filter(Boolean)
						.join('\n') || undefined
				: (contextOverride ?? undefined)
		const context =
			contextOverride === undefined
				? [recipeContext, currentStep ? `Current step: ${currentStep}` : '']
						.filter(Boolean)
						.join('\n')
				: (contextOverride ?? '')
		const requestGeneration = ++requestGenerationRef.current
		setLoading(false)
		setError(null)
		setSubstitutions([])
		setWithheldSavedEvidence([])
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setContextDraft(null)
		setNoAvailableMatch(false)
		setProactiveSource(null)
		setConfirmedProactive([])
		setProactiveDisposition(null)
		setConfirmedReferenceOptions(confirmed?.available ?? [])
		if (
			(confirmed
				? (recipeContext?.length ?? 0) +
					(currentStep?.length ?? 0) +
					(screenedAvailable?.join(', ').length ?? 0)
				: context.length) > MAX_SUBSTITUTION_CONTEXT_LENGTH
		) {
			if (!confirmed) setContextDraft(context)
			setError(t('substitutionContextTooLong'))
			return
		}
		setLoading(true)
		try {
			const args = [
				ingredientName,
				'unavailable',
				recipeContext,
				undefined,
				user?.allergenFlags,
				requestIdentity.sessionId,
				currentStep,
			] as const
			const response = confirmed
				? await suggestSubstitutions(
						...args,
						screenedAvailable ?? [],
						'unfinished',
						true,
						requestIdentity.recipeTitle,
					)
				: await suggestSubstitutions(...args)
			if (
				requestGeneration !== requestGenerationRef.current ||
				!sameCookingRequestIdentity(requestIdentity, requestContextRef.current)
			)
				return
			if (response.success && response.data) {
				const claimsSavedDietAbstention =
					response.data.suggestionAbstentionReason === 'saved_diet_unverified'
				const savedDietAbstention =
					confirmed &&
					claimsSavedDietAbstention &&
					response.data.suggestionDisposition === 'abstain' &&
					response.data.currentStepGrounded === false &&
					Array.isArray(response.data.substitutions) &&
					response.data.substitutions.length === 0
				if (
					normalizeEvidencePairName(response.data.originalIngredient) !==
						normalizeEvidencePairName(requestIdentity.ingredientName) ||
					response.data.reason !== 'unavailable' ||
					(claimsSavedDietAbstention && !savedDietAbstention) ||
					(confirmed &&
						response.data.currentStepGrounded !== true &&
						!savedDietAbstention)
				) {
					setError(t('substitutionSuggestionsUnavailable'))
					return
				}
				const screenedPantryFallback =
					response.data.suggestionProvenance === 'screened_pantry_v1'
				if (screenedPantryFallback) {
					if (
						!confirmed ||
						response.data.substitutions.length !== 1 ||
						response.data.substitutions.some(
							item =>
								!item.screenedPantry ||
								item.ratio !== null ||
								item.candidateReceipt ||
								item.suggestionId ||
								!confirmed.available.some(
									name =>
										normalizeEvidencePairName(name) ===
										normalizeEvidencePairName(item.name),
								),
						)
					) {
						setError(t('substitutionSuggestionsUnavailable'))
						return
					}
				}
				const recovered =
					confirmed && currentStep
						? reviewedFillingRecovery({
								response: response.data,
								available: confirmed.available,
								emptyBowl:
									confirmed.bowl.trim().toLowerCase() ===
									t('cookBowlEmptyShortcut').trim().toLowerCase(),
								original: requestIdentity.ingredientName,
								stepTitle: requestIdentity.stepTitle,
								step: currentStep,
								recipeTitle: requestIdentity.recipeTitle,
								locale,
								allergenFlags: user?.allergenFlags,
							})
						: null
				if (recovered) {
					revealResultsRef.current = true
					setSubstitutions([recovered])
					setCookInputsOpen(false)
					return
				}
				const disposition = response.data.suggestionDisposition
				if (disposition === 'abstain' || disposition === 'withheld') {
					setSuggestionMessage(
						disposition === 'abstain'
							? savedDietAbstention
								? 'substitutionSavedDietUnverified'
								: 'substitutionContextUnsupported'
							: withheldMessage(
									response.data.suggestionWithheldReasons,
									requestIdentity.ingredientName,
									confirmed ? currentStep : undefined,
									Boolean(user?.allergenFlags?.length),
								),
					)
					setSubstitutions([])
					if (disposition === 'withheld') {
						void loadWithheldSavedEvidence(requestGeneration, requestIdentity)
					}
				} else {
					setSuggestionMessage(null)
					const originOnly =
						response.data.savedDietOriginScope === 'codex_named_oil'
					if (originOnly) {
						const exactPantry = new Set(
							confirmed?.available.map(exactNamedOilKey),
						)
						if (
							!confirmed ||
							!Array.isArray(response.data.substitutions) ||
							!response.data.substitutions.length ||
							response.data.substitutions.some(item => {
								const key = exactNamedOilKey(item?.name)
								return (
									!key ||
									!exactPantry.has(key) ||
									resolveAllergenSafety(item, user?.allergenFlags).status ===
										'blocked'
								)
							})
						) {
							setError(t('substitutionSuggestionsUnavailable'))
							return
						}
					}
					const available =
						confirmed &&
						new Map(
							confirmed.available.map((name, index) => [
								normalizeEvidencePairName(name),
								index,
							]),
						)
					const pantryCandidates = available
						? response.data.substitutions.filter(item =>
								available.has(normalizeEvidencePairName(item.name)),
							)
						: response.data.substitutions
					if (
						available &&
						pantryCandidates.length === 0 &&
						response.data.substitutions.length > 0
					) {
						setNoAvailableMatch(true)
						return
					}
					const candidates = confirmed
						? pantryCandidates.filter(
								item =>
									!hasBatterLiquidConflict(
										requestIdentity.ingredientName,
										item.name,
										currentStep,
									),
							)
						: pantryCandidates
					if (!candidates.length && pantryCandidates.length) {
						setSubstitutions([])
						setSuggestionMessage('substitutionWithheld')
						return
					}
					let pairIdentities: ProductGraphPairIdentity[]
					try {
						pairIdentities = originOnly
							? []
							: await resolveProductGraphPairIdentities(
									requestIdentity.ingredientName,
									candidates.map(item => item.name),
								)
					} catch {
						pairIdentities = candidates.map(() => ({
							status: 'unavailable',
							originalFoodId: null,
							candidateFoodId: null,
						}))
					}
					if (
						requestGeneration !== requestGenerationRef.current ||
						!sameCookingRequestIdentity(
							requestIdentity,
							requestContextRef.current,
						)
					)
						return
					const proposedSubstitutions = candidates.map((item, index) => ({
						...item,
						// Only the validated pantry response may use the compact non-AI view.
						screenedPantry:
							screenedPantryFallback && item.screenedPantry === true
								? (true as const)
								: undefined,
						...(originOnly && {
							notes: '',
							ratio: null,
							candidateReceipt: undefined,
						}),
						namedOilOriginScope: originOnly
							? ('codex_named_oil' as const)
							: undefined,
						productGraphIdentity: pairIdentities[index] ?? {
							status: 'unavailable' as const,
							originalFoodId: null,
							candidateFoodId: null,
						},
					}))
					revealResultsRef.current = Boolean(
						confirmed && proposedSubstitutions.length,
					)
					setSubstitutions(proposedSubstitutions)
					setCookInputsOpen(false)
					const hypothesis =
						currentStep && requestIdentity.stepNumber != null
							? parseTechniqueJobHypothesis(
									response.data.techniqueJobHypothesis,
									currentStep,
								)
							: null
					const wantsPantryComparison =
						confirmed &&
						normalizeEvidencePairName(requestIdentity.ingredientName) ===
							'butter' &&
						(isButterAromaticsBeforeTomato(currentStep) ||
							hasUnorderedButterAromatics(currentStep)) &&
						hasGheeAndCoconutOil(candidates)
					if ((hypothesis || wantsPantryComparison) && candidates.length > 0) {
						let savedEvidence = savedSubstitutions
						if (savedEvidence.length === 0) {
							try {
								const savedResponse = await getGraphSubstitutions(
									graphLookupIngredient(requestIdentity.ingredientName),
								)
								if (
									requestGeneration !== requestGenerationRef.current ||
									!sameCookingRequestIdentity(
										requestIdentity,
										requestContextRef.current,
									)
								)
									return
								if (savedResponse.success && savedResponse.data) {
									savedEvidence = savedResponse.data
									setSavedSubstitutions(savedEvidence)
								}
							} catch {
								// Saved-source lookup is optional and must not hide AI suggestions.
							}
						}
						const matchedCandidate =
							hypothesis &&
							candidates.find(candidate =>
								savedEvidence.some(entry =>
									hasExactSavedTechniqueEvidence(
										entry,
										requestIdentity.ingredientName,
										candidate.name,
										hypothesis.job,
									),
								),
							)
						if (hypothesis && matchedCandidate) {
							setTechniqueJobHypothesis({
								...hypothesis,
								candidateName: matchedCandidate.name,
								requestIdentity,
							})
						}
					}
				}
			} else {
				const errorKey = cookingSuggestionErrorKey(
					response.statusCode,
					response.message,
				)
				setError(
					errorKey
						? t(errorKey)
						: response.message || t('substitutionSuggestionsUnavailable'),
				)
			}
		} catch {
			if (requestGeneration !== requestGenerationRef.current) return
			setError(t('cookErrorUnavailable'))
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setLoading(false)
			}
		}
	}

	const openSuggestions = () => {
		setPantryOpen(false)
		setMode('ai')
		setOpen(true)
		setProfileSetupDismissed(false)
		setCustomSubstitute('')
		setSubstitutions([])
		setWithheldSavedEvidence([])
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setError(null)
		setContextDraft(null)
		setAvailableDraft('')
		setConfirmedReferenceOptions([])
		setPicked([])
		setBowlDraft('')
		setCookActionState(null)
		setCookInputSubmitted(false)
		setCookInputsOpen(true)
		setNoAvailableMatch(false)
		if (confirmCookInputs) void loadRecipeGroundedDiscovery()
		else if (!hasAuthoredRecipeOption) void fetchSuggestions()
	}

	const openSavedContext = async () => {
		const requestGeneration = ++requestGenerationRef.current
		setMode('saved')
		setOpen(true)
		setCustomSubstitute('')
		setSubstitutions([])
		setWithheldSavedEvidence([])
		setSuggestionMessage(null)
		setTechniqueJobHypothesis(null)
		setError(null)
		setSavedSubstitutions([])
		setSavedError(null)
		setSelectedUse('')
		setScopedTechniqueChoice(null)
		setPanStage('')
		setSavedLoading(true)
		try {
			const response = await getGraphSubstitutions(
				graphLookupIngredient(ingredientName),
			)
			if (requestGeneration !== requestGenerationRef.current) return
			if (response.success && response.data) {
				setGraphNames({scope:evidenceScope,names:response.data.map(entry => entry.alternative)})
				setSavedSubstitutions(response.data)
			} else {
				setSavedError(response.message || t('savedUsesUnavailable'))
			}
		} catch {
			if (requestGeneration !== requestGenerationRef.current) return
			setSavedError(t('savedUsesUnavailable'))
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setSavedLoading(false)
			}
		}
	}

	const recordChoice = async (
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		modelNote?: string,
		options?: { forceScreenedPantry?: boolean },
	) => {
		if (confirmCookInputs && choice === 'accept' && substituteIngredient && !backendAllowed(substituteIngredient)) return
		if (
			choice === 'accept' &&
			confirmCookInputs &&
			profileValidationRef.current
		)
			return
		const forceScreenedPantry = options?.forceScreenedPantry === true
		if (
			confirmCookInputs &&
			cookActionState !== 'unfinished' &&
			!forceScreenedPantry
		)
			return
		if (
			forceScreenedPantry &&
			cookActionState !== null &&
			cookActionState !== 'unfinished'
		)
			return
		if (
			confirmCookInputs &&
			choice === 'accept' &&
			(!authoredPreferences ||
				(substituteIngredient &&
					resolveAllergenSafety(
						{
							name: substituteIngredient,
							ratio: null,
							notes: '',
							confidenceScore: null,
						},
						authoredFlags,
					).status === 'blocked'))
		)
			return
		if (confirmCookInputs && panPastFatChoice && choice === 'accept') return
		if (
			confirmCookInputs &&
			choice === 'accept' &&
			substituteIngredient &&
			hasBatterLiquidConflict(
				ingredientName,
				substituteIngredient,
				cookStepContext,
			)
		)
			return
		const requestGeneration = requestGenerationRef.current
		const screened =
			choice === 'accept' &&
			(forceScreenedPantry ||
				substitutions.some(
					item => item.screenedPantry && item.name === substituteIngredient,
				) ||
				proactiveSubstitutions.some(
					item => item.screenedPantry && item.name === substituteIngredient,
				))
		setSubmitting(true)
		try {
			if (confirmCookInputs && choice === 'accept' && substituteIngredient &&
				(!(await candidateAllergenPolicy.recheck(boundName(substituteIngredient))) ||
				 requestGeneration !== requestGenerationRef.current)) return false
			const recorded = screened
				? await onChoice(
						choice,
						substituteIngredient,
						undefined,
						undefined,
						undefined,
						true,
					)
				: await onChoice(
						choice,
						substituteIngredient,
						candidateReceipt,
						suggestionId,
						modelNote,
					)
			if (requestGeneration !== requestGenerationRef.current) return false
			if (recorded) {
				setOpen(false)
				if (
					confirmCookInputs &&
					isActiveStep &&
					(choice === 'accept' || choice === 'skip')
				) {
					onReturnToStep?.()
				}
			}
			return recorded
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setSubmitting(false)
			}
		}
	}

	const applyRecipeGroundedChoice = async (candidateName: string) => {
		if (profileValidationRef.current) return
		if (
			!confirmCookInputs ||
			referenceOnly ||
			submitting ||
			(cookActionState !== null && cookActionState !== 'unfinished') ||
			!authoredPreferences ||
			!isActiveStep ||
			!cookStepContext
		)
			return
		const candidate = proactiveSubstitutions.find(
			item =>
				ingredientIdentityKey(item.name) ===
				ingredientIdentityKey(candidateName),
		)
		if (!candidate) return
		const guidance = reviewedCandidateGuidance({
			original: ingredientName,
			candidate: candidate.name,
			step: cookStepContext,
			recipeTitle,
			quantity: stepQuantity,
			unit: stepUnit,
			locale,
		})
		if (
			!guidance ||
			resolveAllergenSafety(candidate, authoredFlags).status === 'blocked' ||
			panPastFatChoice ||
			hasBatterLiquidConflict(ingredientName, candidate.name, cookStepContext)
		)
			return
		setCookActionState('unfinished')
		const recorded = await recordChoice(
			'accept',
			candidate.name,
			undefined,
			undefined,
			undefined,
			{ forceScreenedPantry: true },
		)
		if (recorded) {
			setPicked([candidate.name])
			setConfirmedProactive([candidate.name])
		} else {
			setCookActionState(null)
			setPicked([])
			setConfirmedProactive([])
		}
	}

	const recordCookChoice = (
		choice = customSubstitute,
		savedUseContext?: string,
	) => {
		const substitute = choice.trim()
		if (confirmCookInputs || !substitute || !onUserChoice) return
		setSubmitting(true)
		const context = savedUseContext?.trim()
		const recorded = context
			? onUserChoice(substitute, context)
			: onUserChoice(substitute)
		setSubmitting(false)
		if (recorded) setOpen(false)
	}
	const canRecordOwnChoice =
		!confirmCookInputs &&
		!loading &&
		mode === 'ai' &&
		!!onUserChoice &&
		(!!error || substitutions.length === 0)
	const savedPartition = partitionSavedSubstitutions(
		savedSubstitutions,
		selectedUse || 'OTHER',
	)
	const savedSourceNotes = [
		...savedPartition.unclassified,
		...savedPartition.taggedForOtherUses,
	]
	const activeTechniqueHypothesis =
		techniqueJobHypothesis &&
		sameCookingRequestIdentity(
			techniqueJobHypothesis.requestIdentity,
			requestContextRef.current,
		)
			? techniqueJobHypothesis
			: null
	const typed = [
		...new Set(
			availableDraft
				.split(/[,;\n]/u)
				.map(value => value.trim())
				.filter(Boolean),
		),
	]
	const targetIdentity = ingredientIdentityKey(ingredientName)
	const typedTargetIncluded = typed.some(
		name => ingredientIdentityKey(name) === targetIdentity,
	)
	const scanOptions = (scan ?? []).filter(
		name =>
			!/[,;\n]/u.test(name) &&
			ingredientIdentityKey(name) !== targetIdentity &&
			!typed.some(
				item => ingredientIdentityKey(item) === ingredientIdentityKey(name),
			),
	)
	const manualOptions = (manual ?? []).filter(
		name =>
			!/[,;\n]/u.test(name) &&
			ingredientIdentityKey(name) !== targetIdentity &&
			!scanOptions.some(
				scanned =>
					ingredientIdentityKey(scanned) === ingredientIdentityKey(name),
			) &&
			!typed.some(
				item => ingredientIdentityKey(item) === ingredientIdentityKey(name),
			),
	)
	// Filter *before* choosing the first card or counting alternatives.
	// The policy hook drops stale responses on profile, recipe or step changes.
	const discoveryPending = proactiveSubstitutions.length > 0 &&
		(candidateAllergenPolicy.loading || profileRefreshing)
	const visibleProactive = proactiveSubstitutions.filter(item => {
		if (discoveryPending || authoredSettingsUnverified || candidateAllergenPolicy.unavailable)
			return false
		const result = policyFor(item.name).result
		return backendAllowed(item.name) && (!fallbackRevision || result?.allergenAssessment.graphRevision === fallbackRevision)
	})
	const discoveryUnverified = proactiveSubstitutions.length > 0 &&
		(authoredSettingsUnverified || candidateAllergenPolicy.unavailable ||
			proactiveSubstitutions.some(item => {
				const assessment = policyFor(item.name).result?.allergenAssessment
				return !assessment || (fallbackRevision && assessment.graphRevision !== fallbackRevision)
			}))
	const pickedOptions = [
		...scanOptions,
		...manualOptions,
		...visibleProactive.map(item => item.name),
	]
	const availableValues = [
		...typed.filter(name => ingredientIdentityKey(name) !== targetIdentity),
		...picked.filter(name => pickedOptions.includes(name)),
	]
	const available = [
		...new Map(
			availableValues.map(name => [ingredientIdentityKey(name), name] as const),
		).values(),
	]
	const recipePantryAlternative =
		showAuthoredActions && cookActionState === 'unfinished' && available.length
			? stepChoice?.alternative
			: undefined
	const pantryForm = (name: string) =>
		name.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ')
	const recipeAlternativeListed =
		recipePantryAlternative !== undefined &&
		available.some(
			name => pantryForm(name) === pantryForm(recipePantryAlternative),
		)

	const previousPantrySources = useRef({ scan, manual })
	useLayoutEffect(() => {
		const previous = previousPantrySources.current
		if (
			(previous.scan !== scan || previous.manual !== manual) &&
			picked.length
		) {
			setPicked([])
			editCookInputs()
			setPantryOpen(false)
		}
		previousPantrySources.current = { scan, manual }
	}, [scan, manual, picked, editCookInputs])

	const pantryEligible =
		recipeId &&
		user?.userId &&
		stepNumber &&
		stepNumber === activeStepNumber &&
		stepContext?.trim() &&
		stepContext === activeStepContext &&
		recipeIngredients.includes(ingredientName)
			? {
					recipeId,
					stepNumber,
					userId: user.userId,
					preferences: user.preferences,
				}
			: null
	const rankedSubstitutions = rankSubstitutionsForPresentation(substitutions, {
		stepContext: stepContext || activeStepContext,
		recipeTitle,
		locale,
		pantry: confirmedPantry,
		allergenFlags: confirmCookInputs
			? undefined
			: authoredPreferences
				? authoredFlags
				: undefined,
	})
	// Keep the existing rank order, but never lead with a blocked or reference-only item.
	const firstActionable = confirmCookInputs
		? rankedSubstitutions.findIndex(
				({ item }) =>
					item.namedOilOriginScope !== 'codex_named_oil' &&
					backendAllowed(item.name),
			)
		: 0
	const presentedSubstitutions =
		firstActionable > 0
			? [
					rankedSubstitutions[firstActionable],
					...rankedSubstitutions.filter(
						(_, index) => index !== firstActionable,
					),
				]
			: rankedSubstitutions
	const hasScreenedPantryFallback = substitutions.some(
		item => item.screenedPantry === true,
	)
	const resultOptions = presentedSubstitutions.map(
		({ item: substitution, positiveTechnique, confirmedPantry }, index) => {
			const safety = confirmCookInputs
				? backendSafety(substitution.name)
				: resolveAllergenSafety(substitution, authoredFlags)
			const blocked =
				safety.status === 'blocked' ||
				(confirmCookInputs && !backendAllowed(substitution.name))
			const existingGuidance =
				confirmCookInputs && stepContext && !blocked && !referenceOnly
					? deriveSwapGuidance({
							original: ingredientName,
							replacement: substitution.name,
							step: stepContext,
							quantity: stepQuantity,
							unit: stepUnit,
							locale,
							recipeTitle,
						})
					: null
			const reviewedTofuGuidance =
				confirmCookInputs &&
				stepContext &&
				stepTitle &&
				!blocked &&
				!referenceOnly &&
				isFirmTofuFallback(ingredientName, substitution.name) &&
				confirmedPantry
					? swapGuidance({
							original: ingredientName,
							candidate: substitution.name,
							step: `${stepTitle}. ${stepContext}`,
							recipeTitle,
							amount: '',
							unit: '',
							locale,
						})
					: null
			const guidance =
				reviewedTofuGuidance ??
				(confirmCookInputs &&
				stepContext &&
				confirmedPantry === true &&
				!blocked &&
				!referenceOnly
					? swapGuidance({
							original: ingredientName,
							candidate: substitution.name,
							step: stepContext,
							recipeTitle,
							amount: String(stepQuantity ?? ''),
							unit: stepUnit ?? '',
							locale,
						})
					: null) ??
				existingGuidance
			const decision =
				index === 0 && confirmCookInputs
					? swapDecision(guidance, {
							active: Boolean(
								sessionId && isActiveStep && cookActionState === 'unfinished',
							),
							blocked:
								blocked ||
								panPastFatChoice ||
								hasBatterLiquidConflict(
									ingredientName,
									substitution.name,
									cookStepContext,
								),
							referenceOnly:
								referenceOnly ||
								substitution.namedOilOriginScope === 'codex_named_oil',
							screened: substitution.screenedPantry === true,
						})
					: null
			const pairKey = `${normalizeEvidencePairName(ingredientName)}\u0000${normalizeEvidencePairName(substitution.name)}`
			const choiceMatchesCurrentPairAndStep =
				scopedTechniqueChoice?.pairKey === pairKey &&
				scopedTechniqueChoice.stepNumber === stepNumber &&
				scopedTechniqueChoice.stepContext === (stepContext ?? '')
			const savedEvidence = savedSubstitutions.find(entry =>
				hasExactSavedTechniqueEvidence(
					entry,
					ingredientName,
					substitution.name,
					'AROMATICS_BEFORE_TOMATO',
				),
			)
			const modelSuggestedJob =
				activeTechniqueHypothesis?.job === 'AROMATICS_BEFORE_TOMATO' &&
				activeTechniqueHypothesis.candidateName === substitution.name &&
				savedEvidence &&
				!choiceMatchesCurrentPairAndStep
					? activeTechniqueHypothesis.job
					: undefined
			const selectedJob = choiceMatchesCurrentPairAndStep
				? scopedTechniqueChoice.job
				: ''
			const explicitTechnique = isButterAromaticsBeforeTomato(cookStepContext)
			const eligiblePantryFats = Boolean(
				confirmCookInputs &&
					cookActionState === 'unfinished' &&
					stepNumber != null &&
					(activeStepNumber == null || activeStepNumber === stepNumber) &&
					!blocked &&
					normalizeEvidencePairName(ingredientName) === 'butter' &&
					normalizeEvidencePairName(substitution.name) === 'ghee' &&
					hasGheeAndCoconutOil(
						substitutions.filter(
							item =>
								resolveAllergenSafety(item, user?.allergenFlags).status !==
								'blocked',
						),
					),
			)
			const asksPanStage =
				eligiblePantryFats &&
				!explicitTechnique &&
				hasUnorderedButterAromatics(cookStepContext) &&
				Boolean(savedEvidence)
			const comparePantryFats =
				eligiblePantryFats &&
				(explicitTechnique || (asksPanStage && panStage === 'before'))
			return {
				substitution,
				positiveTechnique,
				confirmedPantry,
				index,
				safety,
				blocked,
				guidance,
				decision,
				pairKey,
				savedEvidence,
				modelSuggestedJob,
				selectedJob,
				asksPanStage,
				comparePantryFats,
			}
		},
	)
	const renderResultEvidence = ({
		substitution,
		guidance,
		savedEvidence,
		asksPanStage,
		selectedJob,
		modelSuggestedJob,
		comparePantryFats,
		pairKey,
	}: (typeof resultOptions)[number]) => (
		<section key={substitution.name} className='space-y-3'>
			{confirmCookInputs && resultOptions.length > 1 && (
				<h4 className='font-semibold text-text-primary'>
					{t('cookResultEvidenceFor', {
						ingredient: displayIngredient(substitution.name),
					})}
				</h4>
			)}
			{guidance &&
				'source' in guidance &&
				typeof guidance.source === 'string' && (
					<a
						href={guidance.source}
						target='_blank'
						rel='noopener noreferrer'
						className='inline-block text-sm text-brand underline focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('cookSwapSource')}
					</a>
				)}
			{!guidance &&
				substitution.screenedPantry &&
				isFirmTofuFallback(ingredientName, substitution.name) && (
					<a
						href={SCREENED_PANTRY_TOFU_SOURCE}
						target='_blank'
						rel='noopener noreferrer'
						className='inline-block text-sm text-brand underline focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('cookSwapSource')}
					</a>
				)}
			{savedEvidence?.techniqueEvidence && (
				<>
					{asksPanStage && (
						<label className='mt-3 block text-sm text-text-primary'>
							{t('techniquePanQuestion')}
							<select
								className='mt-1 min-h-11 w-full rounded-lg border border-border-subtle bg-bg-elevated p-2'
								value={panStage}
								onChange={event => setPanStage(event.target.value)}
							>
								<option value=''>{t('techniquePanChoose')}</option>
								<option value='before'>{t('techniquePanBefore')}</option>
								<option value='fried'>{t('techniquePanFried')}</option>
								<option value='tomato'>{t('techniquePanTomato')}</option>
								<option value='unsure'>{t('techniquePanUnsure')}</option>
							</select>
						</label>
					)}
					{asksPanStage && panPastFatChoice && (
						<div className='mt-3 space-y-2 rounded-lg border border-border-subtle p-3'>
							<p role='status' className='text-sm text-text-primary'>
								{t('techniquePanPastFatChoice')}
							</p>
							<button
								type='button'
								onClick={closeDialog}
								className='min-h-11 rounded-lg px-2 text-sm font-semibold text-brand focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{t('techniquePanBackToStep')}
							</button>
						</div>
					)}
					{(!asksPanStage || panStage === 'before') && (
						<SavedTechniqueEvidenceCard
							sourceIngredientName={ingredientName}
							alternativeName={substitution.name}
							evidence={savedEvidence.techniqueEvidence}
							stepScoped
							currentStepNumber={stepNumber}
							selectedJob={
								asksPanStage ? 'AROMATICS_BEFORE_TOMATO' : selectedJob
							}
							suggestedJob={modelSuggestedJob}
							comparePantryFats={comparePantryFats}
							onJobChange={
								comparePantryFats && !asksPanStage
									? job => {
											if (stepNumber == null) return
											setScopedTechniqueChoice(
												job
													? {
															pairKey,
															stepNumber,
															stepContext: stepContext ?? '',
															job,
														}
													: null,
											)
										}
									: undefined
							}
							onConfirmSuggestedJob={job => {
								if (stepNumber == null) return
								setScopedTechniqueChoice({
									pairKey,
									stepNumber,
									stepContext: stepContext ?? '',
									job,
								})
							}}
						/>
					)}
				</>
			)}
			{!substitution.screenedPantry && (
				<details className='mt-2 rounded-lg border border-border-subtle px-2 py-1'>
					<summary className='cursor-pointer text-xs font-semibold text-text-secondary'>
						{t('compoundComparisonTitle')}
					</summary>
					<CompoundExplanation
						originalIngredient={ingredientName}
						substitution={substitution}
					/>
				</details>
			)}
			<USDAFoundationInlineDifference compact
				showFoodbEvidence={false}
				originalIngredient={ingredientName}
				candidateIngredient={substitution.name}
				context={stepContext || activeStepContext}
				ingredientAmount={displayedAmount}
			/>
		</section>
	)

	const vi=locale.startsWith('vi')
    const mapRows=[
        ...visibleProactive.map(item=>({incompatible:policyFor(item.name).result?.guidance?.amountStatus==='not_applicable',name:boundName(item.name),label:displayIngredient(item.name),assessment:policyFor(item.name).result!.allergenAssessment})),
        ...excluded.map(x=>({name:x.alternative,label:displayIngredient(x.alternative),assessment:x.allergenAssessment,disabled:explicitVetoes.has(x.alternative)}))
    ]
    const mayQueue=stepNumber!=null&&activeStepNumber!=null&&stepNumber>=activeStepNumber
    const userPick=async(name:string)=>{
        const gen=requestGenerationRef.current
        if(!onUserChoice||!mayQueue||submitting||!authoredPreferences||authoredSettingsUnverified||profileRefreshing||
           explicitVetoes.has(name)||panPastFatChoice||hasBatterLiquidConflict(ingredientName,name,cookStepContext)||
           resolveAllergenSafety({name,ratio:null,notes:'',confidenceScore:null},authoredFlags).status==='blocked'||
           !manualReview(policyFor(name).result?.allergenAssessment))return false
        setSubmitting(true)
        try{
           if(!await candidateAllergenPolicy.recheck(name,manualReview)||profileValidationRef.current||gen!==requestGenerationRef.current)return false
           const done=onUserChoice(name,vi?'Tự chọn · Chưa xác minh dị ứng':'Manual choice · Allergens unverified',candidateAllergenPolicy.manualCheckForSave(name))
           if(done)setOpen(false)
           return done
        }finally{setSubmitting(false)}
    }
    const isRanked=(name:string)=>proactiveSource==='ai'&&rankHints?.scope===evidenceScope&&rankHints.ranked.includes(name)
    const renderProactiveCandidate = (item: Substitution) => {
		const assessment = policyFor(item.name).result?.allergenAssessment
		if (assessment && assessment.decision !== 'allow_bounded') return null
		if (explicitVetoes.has(boundName(item.name))) return vetoNotice(item.name)
		const confirmed = confirmedProactive.some(
			name => ingredientIdentityKey(name) === ingredientIdentityKey(item.name),
		)
		const guidance = reviewedCandidateGuidance({
			original: ingredientName,
			candidate: item.name,
			step: cookStepContext,
			recipeTitle,
			quantity: stepQuantity,
			unit: stepUnit,
			locale,
		})
		const incompatible=policyFor(item.name).result?.guidance?.amountStatus==='not_applicable'
        const blockedBySafety = incompatible || !backendAllowed(item.name)
		const blockedByStepConflict = hasBatterLiquidConflict(
			ingredientName,
			item.name,
			cookStepContext,
		)
		const policy = policyFor(item.name).result
		const measurement = policy?.guidance
		const needsMass = measurement?.questions?.some(q => q.key === 'edibleMass')
		// A graph choice requires explicit confirmation of both the edible mass
		// and stock. Never promote a raw graph row or a pending measurement.
		const measuredPeer = item.source === 'knowledge_graph' &&
			policy?.allergenAssessment.selectionPolicy?.mode === 'eligible' &&
			measurement?.amountStatus === 'calculated_estimate' &&
			measurement.inputTrace?.confirmed.edibleMass === 'yes' &&
			measurement.methodStatus === 'sourced_safety_endpoint' &&
			!!guidance?.amount && measurement.amount?.startsWith(guidance.amount + ' ')
		const directApplyEligible = Boolean(
			(measuredPeer || (isRanked(item.name) && !needsMass)) &&
			confirmCookInputs &&
				!referenceOnly &&
				!confirmed &&
				authoredPreferences &&
				!profileRefreshing &&
				guidance &&
				isActiveStep &&
				(cookActionState === null || cookActionState === 'unfinished') &&
				cookActionState !== 'finished' &&
				cookActionState !== 'fully_added' &&
				!panPastFatChoice &&
				!blockedBySafety &&
				!blockedByStepConflict,
		)
		return (
			<li key={item.name} data-testid='cook-discovery-candidate' data-candidate={item.name}
				data-source={isRanked(item.name) ? 'ai':'knowledge_graph'}
				className='flex flex-col gap-3'>
				{proactiveSource==='ai'&&!isRanked(item.name)&&<p className="text-xs text-text-secondary">{vi?'Tham khảo từ đồ thị. AI chưa xếp hạng lựa chọn này.':'Graph alternative. Not ranked by AI.'}</p>}
                <div data-testid={guidance ? 'recipe-grounded-guidance' : undefined}>
					<CookSwapSummary
						policyState={policyFor(item.name)}
						policyInput={{
							original: ingredientName,
							candidate: item.name,
							step: cookStepContext,
							recipeTitle,
							quantity: stepQuantity,
							unit: stepUnit,
							profileRevision: restrictionView,
						}}
						original={displayIngredient(ingredientName)}
						replacement={displayIngredient(item.name)}
						amount={guidance?.amount}
						action={guidance?.action}
						change={blockedBySafety ? undefined : guidance?.change}
					/>

				</div>
				<SubstitutionNutrition
					originalIngredient={ingredientName}
					candidateIngredient={item.name}
					context={cookStepContext}
					ingredientAmount={displayedAmount}
					originalCkiId={item.productGraphIdentity?.originalChefKixIdentityId ?? undefined}
					candidateCkiId={item.productGraphIdentity?.candidateChefKixIdentityId ?? undefined}
				/>

				{directApplyEligible && (
					<p className='text-sm text-text-secondary'>
						{t(
							stepNumber == null
								? 'cookResultRecordScopeCurrent'
								: 'cookResultRecordScope',
							{
								ingredient: displayIngredient(ingredientName),
								substitute: displayIngredient(item.name),
								stepNumber: stepNumber ?? 0,
							},
						)}{' '}
						{decisionCopy.eligible}
					</p>
				)}
				<button
					type='button'
					disabled={
						blockedBySafety ||
						submitting ||
						confirmed ||
						cookActionState === 'finished' ||
						cookActionState === 'fully_added'
					}
					aria-pressed={confirmed}
					onClick={async () => {
						if (confirmed || blockedBySafety) return
						if (directApplyEligible) {
							void applyRecipeGroundedChoice(item.name)
							return
						}
						const generation = requestGenerationRef.current
						if (!(await candidateAllergenPolicy.recheck(boundName(item.name))) ||
							generation !== requestGenerationRef.current || profileValidationRef.current) return
						setCookActionState('unfinished')
						setPicked(current =>
							current.includes(item.name) ? current : [...current, item.name],
						)
						setConfirmedProactive(current =>
							current.includes(item.name) ? current : [...current, item.name],
						)
					}}
					className='min-h-10 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand disabled:opacity-60'
				>
					{incompatible?(vi?'Không phù hợp với bước này':'Unsuitable for this step'):confirmed
						? t('cookConfirmedStock')
						: directApplyEligible
							? t('cookConfirmAndApply')
							: t('cookConfirmStock')}
				</button>
			</li>
		)
	}

	return (
		<Dialog
			open={open}
			onOpenChange={nextOpen => {
				if (nextOpen) setOpen(true)
				else if (!submitting) closeDialog()
			}}
		>
			<>
				<DialogTrigger asChild>
					<button
						type='button'
						onClick={openSuggestions}
						className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-brand transition-colors hover:bg-brand/10 focus-visible:ring-2 focus-visible:ring-brand/50'
						aria-label={t('findSubstituteForIngredient', {
							ingredient: displayIngredient(ingredientName),
						})}
					>
						<ArrowLeftRight className='size-3.5' aria-hidden='true' />
						{t('findSubstitute')}
					</button>
				</DialogTrigger>
				<button
					ref={savedTriggerRef}
					type='button'
					onClick={() => void openSavedContext()}
					className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
					aria-label={t('browseSavedUsesForIngredient', {
						ingredient: displayIngredient(ingredientName),
					})}
				>
					{t('savedUses')}
				</button>
			</>
			<DialogContent
				ref={dialogContentRef}
				showClose={false}
				onCloseAutoFocus={event => {
					if (mode === 'saved') {
						event.preventDefault()
						savedTriggerRef.current?.focus()
					}
				}}
				onEscapeKeyDown={event => {
					if (submitting) event.preventDefault()
				}}
				overlayClassName='bg-black/60'
				className='max-h-[92dvh] w-[calc(100%-1rem)] sm:max-w-4xl overflow-y-auto rounded-2xl border border-border-subtle bg-bg-card p-3 sm:p-6 shadow-modal'
			>
				{profileRefreshing &&
					confirmCookInputs &&
					lastVerifiedProfileRef.current !== null && (
						<p role='status' className='mb-3 text-sm text-text-secondary'>
							{t('cookProfileRechecking')}
						</p>
					)}
				<header className='mb-4 flex items-start justify-between gap-4'>
					<div>
						<p className='text-xs font-semibold uppercase tracking-wide text-brand'>
							{mode === 'saved'
								? t('savedUses')
								: showAuthoredOption && substitutions.length === 0
									? t('recipeListedOptionLabel')
									: hasScreenedPantryFallback
										? t('screenedPantryFallbackLabel')
										: substitutions.length > 0
											? t('substitutionSuggestions')
											: t('substitutionOptionsHeader')}
						</p>
						<DialogTitle
							ref={dialogTitleRef}
							tabIndex={-1}
							className='mt-1 text-lg font-bold text-text-primary'
						>
							{mode === 'saved'
								? t('savedUseTitle', {
										ingredient: displayIngredient(ingredientName),
									})
								: referenceOnly
									? t('otherStepOptionTitle')
									: t(
											showAuthoredOption
												? 'recipeListedOptionDecisionTitle'
												: 'substitutionChoiceTitle',
											{
												ingredient: displayIngredient(ingredientName),
											},
										)}
						</DialogTitle>
						<DialogDescription className='mt-1 text-xs text-text-secondary'>
							{mode === 'saved'
								? t('savedUseDialogDescription')
								: referenceOnly
									? t('otherStepOptionScope')
									: stepNumber != null
										? t('substitutionChoiceAppliesToStep', { stepNumber })
										: t('substitutionChoiceGeneral')}
						</DialogDescription>
					</div>
					<button
						type='button'
						onClick={closeDialog}
						disabled={submitting}
						className='rounded-full p-2 text-text-muted hover:bg-bg-elevated hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
						aria-label={t('closeSubstitution')}
					>
						<X className='size-5' />
					</button>
				</header>
				{confirmCookInputs&&open&&excluded.length>0&&!proactiveHasRun&&!proactiveLoading&&<SwapMap scope={candidateAllergenPolicy.scope} original={displayIngredient(ingredientName)} rows={mapRows} render={name=>{
     const row=policyFor(name).result
     return row?<ReviewNode row={row} submit={fields=>candidateAllergenPolicy.setAnswers(name,fields)}/>:null
    }}/>}
    {confirmCookInputs && open && <CheckIngredientAllergens key={evidenceScope}
					original={ingredientName} recipeId={recipeId} stepNumber={stepNumber}
					step={cookStepContext} recipeTitle={recipeTitle} profileRevision={restrictionView}
					additionalAllergens={authoredPreferences?.allergies}
					dietaryTags={authoredPreferences?.dietaryRestrictions} />}
				{mode === 'ai' && authoredOptionConflict && (
					<p className='mb-4 text-sm text-text-secondary'>
						{t('recipeListedOptionProfileUnverified')}
					</p>
				)}
				{showCookAllergenProfileSetup && (
					<CookAllergenProfileSetup
						initialAllergies={profileAllergies}
						onSaved={handleAllergenProfileSaved}
						onDismiss={() => setProfileSetupDismissed(true)}
					/>
				)}
				{mode === 'ai' &&
					authoredOptionActive &&
					!authoredOptionConflict &&
					authoredSettingsUnverified && (
						<p className='mb-4 text-sm text-text-secondary'>
							{t('recipeStepActionsProfileUnverified')}
						</p>
					)}
				{mode === 'ai' && showAuthoredOption && (
					<section
						aria-label={t('recipeListedOptionLabel')}
						className='mb-4 space-y-1 rounded-xl border border-border-subtle bg-bg-elevated p-3'
						data-testid='recipe-listed-option'
					>
						<p className='text-sm font-semibold text-text-primary'>
							{t('recipeListedOptionLabel')}
						</p>
						<p className='text-sm text-text-primary'>
							{stepOption ??
								[recipeAmount?.trim(), displayIngredient(ingredientName.trim())]
									.filter(Boolean)
									.join(' ')}
						</p>
						{!stepOption && (
							<p className='text-xs text-text-secondary'>
								{t('recipeListedOptionFullAmount')}
							</p>
						)}
						<p className='text-xs text-text-secondary'>
							{t('recipeListedOptionNotPersonalized')}
						</p>
						{confirmCookInputs && stepOption && !showAuthoredActions && (
							<p className='text-xs text-text-secondary'>
								{t('recipeStepActionsProfileUnverified')}
							</p>
						)}
						{returnWithOption && (
							<button
								type='button'
								disabled={submitting}
								onClick={() => {
									closeDialog()
									returnWithOption()
								}}
								className='mt-2 min-h-12 w-full rounded-lg bg-text-primary px-3 py-2 text-balance text-sm font-semibold text-bg focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50'
							>
								{t('haveOtherStepOption', { stepNumber })}
							</button>
						)}
					</section>
				)}
				{mode === 'ai' &&
					hasAuthoredRecipeOption &&
					!confirmCookInputs &&
					!loading &&
					substitutions.length === 0 &&
					!error && (
						<button
							type='button'
							onClick={() => void fetchSuggestions()}
							className='mb-4 min-h-11 w-full rounded-lg border border-brand px-3 font-semibold text-brand'
						>
							{t('askAiForOtherOptions')}
						</button>
					)}
				{mode === 'ai' && referenceOnly && authoredReference && (
					<details className='rounded-xl border border-border-subtle bg-bg-elevated p-3'>
						<summary className='min-h-11 cursor-pointer py-2 font-medium'>
							{t('otherStepOptionOpen', {
								stepNumber: authoredReference.stepNumber,
							})}
						</summary>
						{referenceConflict ? (
							<p>{t('recipeListedOptionProfileUnverified')}</p>
						) : authoredSettingsUnverified ? (
							<p>{t('recipeStepActionsProfileUnverified')}</p>
						) : (
							<>
								<p>{authoredReference.quote}</p>
								<p className='mt-1 text-sm text-text-secondary'>
									{t('recipeListedOptionNotPersonalized')}
								</p>
							</>
						)}
					</details>
				)}
				<div className='flex flex-col'>
					{mode === 'ai' && confirmCookInputs && !referenceOnly && (
						<details
							className='mb-4 rounded-xl border border-border-subtle text-sm'
							style={{ order: substitutions.length > 0 ? 2 : 0 }}
							open={cookInputsOpen}
						>
							<summary
								className='flex min-h-12 cursor-pointer items-center px-3 font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand'
								onClick={event => {
									event.preventDefault()
									setCookInputsOpen(open => !open)
								}}
							>
								{returnWithOption
									? t('findOtherStepOptions')
									: t(
											substitutions.length
												? 'cookInputsEdit'
												: 'cookInputsTitle',
										)}
							</summary>
							<div className='space-y-3 px-3 pb-3'>
								{(proactiveLoading || discoveryPending ||
									proactiveHasRun ||
									proactiveDisposition) && (
									<details
										open={
											proactiveLoading || discoveryPending ||
											visibleProactive.length > 0 || excluded.length > 0 ||
											proactiveSource === 'local' ||
											proactiveDisposition === 'policy' ||
											proactiveDisposition === 'excluded' ||
											proactiveDisposition === 'clarify'
										}
										className='rounded-lg bg-bg-elevated px-3 py-2'
										data-testid='cook-recipe-options'
									>
										<summary className='cursor-pointer py-1 text-sm font-medium text-text-secondary'>
											{t('cookRecipeOptions')}
										</summary>
										{(proactiveLoading || discoveryPending) && (
											<p
												role='status'
												className='rounded-lg bg-bg-elevated p-3 text-sm text-text-secondary'
											>
												{t('cookDiscoveryLoading')}
											</p>
										)}
										{proactiveDisposition &&
											proactiveDisposition !== 'excluded' && proactiveDisposition !== 'policy' && (
												<p
													role='status'
													className='rounded-lg bg-bg-elevated p-3 text-sm text-text-secondary'
												>
													{t(
														proactiveDisposition === 'clarify'
															? 'cookDiscoveryClarify'
															: 'cookDiscoveryAbstain',
													)}
												</p>
											)}
										{proactiveHasRun && !proactiveLoading && !discoveryPending && (
											<section
												aria-label={t('cookDiscoveryLabel')}
												data-testid='recipe-grounded-preview'
												data-source={proactiveSource ?? proactiveDisposition ?? 'empty'}
												className='space-y-2 rounded-xl border border-border-subtle bg-bg-elevated p-3'
											>
												{visibleProactive.length > 0 && (
													<p className='text-xs text-text-secondary'>
														{t(
															proactiveSource === 'ai' &&
																visibleProactive.length > 1
																? 'cookDiscoveryAiLabel'
																: proactiveSource === 'ai'
																	? 'cookDiscoveryAiSingleLabel'
																	: 'cookDiscoveryLocalLabel',
														)}
													</p>
												)}
												  {proactiveDisposition==='policy'&&excluded.length>0&&<p className="text-sm">{vi?'Chưa có gợi ý qua bộ lọc. Chọn từng nút để xem lý do.':'No suggestions passed the filter. Select a node to see why.'}</p>}
    {mapRows.length > 0 && !discoveryUnverified && !authoredSettingsUnverified && !profileRefreshing ? (
    <SwapMap selection={mapPick} onPick={setMapPick} original={displayIngredient(ingredientName)} scope={candidateAllergenPolicy.scope} rows={mapRows} render={name=>{
        const row=policyFor(name).result
        const opt=visibleProactive.find(x=>boundName(x.name)===name)
        if(!row)return null
        return <>
         {opt?<><ul>{renderProactiveCandidate(opt)}</ul><Hint row={row} hint={proactiveSource==='ai'&&rankHints?.scope===evidenceScope?rankHints.items[opt.name]:undefined}/></>:
          <ReviewNode row={row} disabled={explicitVetoes.has(name)} submit={fields=>candidateAllergenPolicy.setAnswers(name,fields)}
            choose={mayQueue&&onUserChoice&&!referenceOnly&&!panPastFatChoice&&(cookActionState===null||cookActionState==='unfinished')&&
            graphNames?.scope===evidenceScope&&graphNames.edges?.includes(name)&&!isExplicitlyExcluded(name,availableDraft)&&
            (!fallbackRevision||fallbackRevision===row.allergenAssessment.graphRevision)?()=>userPick(name):undefined}/>}
         <CompoundMap original={ingredientName} name={name}/>
        </>
    }}/>
    ) : !proactiveLoading ? (
													<div className='space-y-2'>
														<p className='text-sm text-text-secondary'>
															{t(
																proactiveDisposition === 'excluded'
																	? 'cookDiscoveryExcluded'
																	: discoveryUnverified
																		? 'cookDiscoveryUnverified'
																		: proactiveDisposition === 'policy' || (proactiveSource === 'local' && excluded.length)
																			? 'cookDiscoveryPolicy'
																			: 'cookDiscoveryEmpty',
															)}
														</p>
														<button
															type='button'
															disabled={submitting}
															onClick={() =>
																void loadRecipeGroundedDiscovery(
																	availableDraft.trim() || undefined,
																)
															}
															className='min-h-10 rounded-lg border border-brand px-3 py-2 text-sm font-semibold text-brand disabled:opacity-60'
														>
															{t('cookDiscoveryRediscover')}
														</button>
													</div>
												) : null}
											</section>
										)}
										<p className='mt-2 text-xs text-text-secondary'>
											{t('cookRecipeOptionsScope')}
										</p>
									</details>
								)}
								{cookStepContext && stepOption !== cookStepContext.trim() && (
									<details className='text-text-secondary'>
										<summary className='cursor-pointer py-2 text-xs font-medium'>
											{t('cookCurrentStep')}
										</summary>
										<p className='pb-2'>{localizedCookStepContext}</p>
									</details>
								)}
								<fieldset disabled={submitting} className='space-y-1'>
									<legend className='font-medium text-text-primary'>
										{t('cookActionStateLabel')}
									</legend>
									{(['unfinished', 'fully_added', 'finished'] as const).map(
										state => (
											<label
												key={state}
												className='flex min-h-12 items-center gap-2 text-text-primary'
											>
												<input
													type='radio'
													name={cookActionFieldName}
													checked={cookActionState === state}
													onChange={() => {
														setPicked([])
														if (
															state !== 'unfinished' ||
															cookActionState !== null
														)
															editCookInputs()
														setPantryOpen(false)
														setCookActionState(state)
													}}
												/>
												{state === 'fully_added'
													? t('cookIngredientFullyAdded', {
															ingredient: displayIngredient(ingredientName),
														})
													: t(
															state === 'unfinished'
																? 'cookActionUnfinished'
																: 'cookActionFinished',
														)}
											</label>
										),
									)}
								</fieldset>
								{cookActionState === 'finished' && (
									<p role='status' className='text-text-secondary'>
										{t('cookActionFinishedHelp')}
									</p>
								)}
								{cookActionState === 'fully_added' && (
									<p role='status' className='text-text-secondary'>
										{t('cookIngredientFullyAddedHelp')}
									</p>
								)}
								{cookActionState === 'unfinished' && (
									<fieldset disabled={submitting} className='space-y-3'>
										{scanOptions.length > 0 && (
											<fieldset>
												<legend>{t('cookScanAvailable')}</legend>
												{scanOptions.map(name => (
													<label
														key={name}
														className='flex min-h-12 items-center gap-2 break-all'
													>
														<input
															type='checkbox'
															checked={picked.includes(name)}
															disabled={
																!picked.includes(name) &&
																[...available, name].join(', ').length > 120
															}
															onChange={event => {
																editCookInputs()
																setPantryOpen(false)
																setPicked(
																	event.target.checked
																		? [...picked, name]
																		: picked.filter(item => item !== name),
																)
															}}
														/>
														{displayIngredient(name)}
													</label>
												))}
											</fieldset>
										)}
										{manualOptions.length > 0 && (
											<fieldset>
												<legend>{t('cookManualAvailable')}</legend>
												{manualOptions.map(name => (
													<label
														key={`manual:${ingredientIdentityKey(name)}`}
														className='flex min-h-12 items-center gap-2 break-all'
													>
														<input
															type='checkbox'
															checked={picked.includes(name)}
															disabled={
																!picked.includes(name) &&
																[...available, name].join(', ').length > 120
															}
															onChange={event => {
																editCookInputs()
																setPantryOpen(false)
																setPicked(
																	event.target.checked
																		? [...picked, name]
																		: picked.filter(item => item !== name),
																)
															}}
														/>
														{displayIngredient(name)}
														<span className='text-xs text-text-muted'>
															{t('cookManualSource')}
														</span>
													</label>
												))}
											</fieldset>
										)}
										<label className='block text-text-primary'>
											{t('cookAvailableLabel')}
											<input
												value={availableDraft}
												aria-describedby={pantryScopeId}
												maxLength={Math.max(
													0,
													120 -
														picked.reduce(
															(sum, name) => sum + name.length + 2,
															0,
														),
												)}
												placeholder={t('cookAvailablePlaceholder')}
												onChange={event => {
													editCookInputs()
													const keys = event.target.value
														.split(/[,;\n]/u)
														.map(value => ingredientIdentityKey(value))
													setPicked(
														picked.filter(
															item =>
																!keys.includes(ingredientIdentityKey(item)),
														),
													)
													setAvailableDraft(event.target.value)
												}}
												className='mt-1 min-h-12 w-full rounded-md border border-border-subtle bg-bg-card px-3'
											/>
										</label>
										<p
											id={pantryScopeId}
											className='text-xs text-text-secondary'
										>
											{t('cookAvailableHint')}
										</p>
										{typedTargetIncluded && (
											<p role='status' className='text-text-secondary'>
												{t('cookTypedTargetNotAlternative', {
													ingredient: displayIngredient(ingredientName),
												})}
											</p>
										)}
										{recipePantryAlternative && (
											<p role='status' className='text-text-secondary'>
												{t(
													recipeAlternativeListed
														? 'recipeStepAlternativeListed'
														: 'recipeStepAlternativeNotListed',
													{
														ingredient: displayIngredient(
															recipePantryAlternative,
														),
													},
												)}
											</p>
										)}

										<>
											<label className='block text-text-primary'>
												{t('cookBowlLabel')}
												<textarea
													value={bowlDraft}
													maxLength={140}
													rows={2}
													placeholder={t('cookBowlPlaceholder')}
													onChange={event => {
														editCookInputs()
														setBowlDraft(event.target.value)
													}}
													className='mt-1 w-full rounded-md border border-border-subtle bg-bg-card px-3 py-2'
												/>
											</label>
											<button
												type='button'
												disabled={
													loading || submitting || Boolean(bowlDraft.trim())
												}
												onClick={() => {
													if (bowlDraft.trim()) return
													setBowlDraft(t('cookBowlEmptyShortcut'))
												}}
												className='min-h-10 w-full rounded-lg border border-border-subtle px-3 text-sm font-medium text-text-secondary disabled:cursor-not-allowed disabled:opacity-60'
											>
												{t('cookBowlEmptyShortcut')}
											</button>
											<button
												type='button'
												disabled={
													loading ||
													submitting ||
													!available.length ||
													!bowlDraft.trim()
												}
												onClick={() => {
													if (cookActionState !== 'unfinished') return
													setCookInputSubmitted(true)
													void fetchSuggestions(
														undefined,
														{
															available,
															bowl: bowlDraft.trim(),
														},
														availableDraft,
													)
												}}
												className='min-h-12 w-full rounded-lg bg-brand px-3 font-semibold text-white focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-50'
											>
												{t('cookFindUsingInputs')}
											</button>
											{noAvailableMatch && (
												<p role='status' className='text-text-secondary'>
													{t('cookNoAvailableMatch')}
												</p>
											)}
										</>
										{open && pantryEligible && (
											<>
												<button
													type='button'
													aria-expanded={pantryOpen}
													onClick={() => {
														setPantryOpen(!pantryOpen)
													}}
													className='flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border border-border px-3 text-left font-semibold text-text-primary focus-visible:ring-2 focus-visible:ring-brand'
												>
													{t('pantryCheck')}
													<ChevronDown
														aria-hidden='true'
														className={
															pantryOpen ? 'size-4 rotate-180' : 'size-4'
														}
													/>
												</button>
												<div hidden={!pantryOpen}>
													<PantryCheck
														key={JSON.stringify([
															pantryEligible,
															authoredPreferences
																? lastVerifiedProfileRef.current
																: 'profile-unverified',
															sessionId,
															allergenFlagsKey,
															stepContext,
															ingredientName,
														])}
														active={
															pantryOpen &&
															!profileRefreshing &&
															!!authoredPreferences
														}
														recipeId={pantryEligible.recipeId}
														stepNumber={pantryEligible.stepNumber}
														ingredient={ingredientName}
														available={available}
														guidanceContext={
															stepContext
																? {
																		step: stepContext,
																		recipeTitle,
																		amount: String(stepQuantity ?? ''),
																		unit: stepUnit ?? '',
																	}
																: undefined
														}
													/>
												</div>
											</>
										)}
									</fieldset>
								)}
							</div>
						</details>
					)}

					<div style={{ order: 1 }}>
						{mode === 'ai' &&
						confirmCookInputs &&
						(referenceOnly ||
							cookActionState !== 'unfinished' ||
							!cookInputSubmitted ||
							noAvailableMatch) ? null : mode === 'saved' ? (
							savedLoading ? (
								<div className='flex flex-col items-center gap-3 py-12 text-sm text-text-muted'>
									<Loader2 className='size-7 animate-spin text-brand' />
									{t('savedUsesLoading')}
								</div>
							) : savedError ? (
								<p className='rounded-xl bg-warning/10 p-4 text-sm text-warning'>
									{savedError}
								</p>
							) : (
								<div className='space-y-4'>
									<label className='block text-sm font-medium text-text-primary'>
										{t('chooseCulinaryUse')}
										<select
											value={selectedUse}
											onChange={event =>
												setSelectedUse(
													event.target.value as CulinaryUse | 'OTHER' | '',
												)
											}
											className='mt-1.5 min-h-10 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
										>
											<option value='' disabled>
												{t('chooseCulinaryUseOption')}
											</option>
											<option value='BAKING'>{t('culinaryUseBaking')}</option>
											<option value='SAUTEING'>
												{t('culinaryUseSauteing')}
											</option>
											<option value='ROASTING'>
												{t('culinaryUseRoasting')}
											</option>
											<option value='OTHER'>{t('culinaryUseOther')}</option>
										</select>
									</label>
									<p className='rounded-xl bg-bg-elevated p-3 text-xs text-text-secondary'>
										{t('savedUsesDisclosure')}
									</p>
									{!selectedUse ? (
										<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
											{t('chooseCulinaryUsePrompt')}
										</p>
									) : savedPartition.matching.length > 0 ? (
										<ul className='space-y-3'>
											{savedPartition.matching.map(entry => {
												const safety = resolveAllergenSafety(
													{
														name: entry.alternative,
														ratio: null,
														notes: '',
														confidenceScore: null,
													},
													user?.allergenFlags,
												)
												return (
													<li
														key={`${entry.alternative}-${entry.context}`}
														className='rounded-xl border border-border-subtle bg-bg-elevated p-3'
													>
														<SavedUseSourceText
															value={entry.alternative}
															field='alternative'
															className='font-semibold text-text-primary'
														/>
														<p className='mt-1 text-xs text-text-secondary'>
															{t('savedUseTaggedFor', {
																use: t(
																	`culinaryUse${selectedUse === 'OTHER' ? 'Other' : selectedUse[0] + selectedUse.slice(1).toLowerCase()}`,
																),
															})}
														</p>
														{entry.context?.trim() && (
															<SavedUseSourceText
																value={entry.context}
																field='context'
																className='mt-2 text-sm text-text-secondary'
															/>
														)}
														<AllergenSafetyIndicator safety={safety} />
														<button
															type='button'
															disabled={
																safety.status === 'blocked' ||
																submitting ||
																!onUserChoice ||
																confirmCookInputs
															}
															onClick={() =>
																recordCookChoice(
																	entry.alternative,
																	entry.context,
																)
															}
															className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
														>
															<Check className='size-4' aria-hidden='true' />
															{t('recordAsMyChoice')}
														</button>
													</li>
												)
											})}
										</ul>
									) : savedSubstitutions.length === 0 ? (
										<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
											{t('noSavedSubstitutionNotes')}
										</p>
									) : (
										<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
											{t('noSavedUseMatch')}
										</p>
									)}
									{selectedUse && savedSourceNotes.length > 0 && (
										<section
											aria-label={t('savedUseSourceNotes')}
											className='space-y-3 border-t border-border-subtle pt-4'
										>
											<div>
												<h3 className='text-sm font-semibold text-text-primary'>
													{t('savedUseSourceNotes')}
												</h3>
												<p className='mt-1 text-xs text-text-secondary'>
													{t('savedUseSourceNotesDisclosure')}
												</p>
											</div>
											<ul className='space-y-3'>
												{savedSourceNotes.map(entry => {
													const pairKey = `${normalizeEvidencePairName(ingredientName)}\u0000${normalizeEvidencePairName(entry.alternative)}`
													const choiceMatchesCurrentPairAndStep =
														scopedTechniqueChoice?.pairKey === pairKey &&
														scopedTechniqueChoice.stepNumber === stepNumber &&
														scopedTechniqueChoice.stepContext ===
															(stepContext ?? '')
													const safety = resolveAllergenSafety(
														{
															name: entry.alternative,
															ratio: null,
															notes: '',
															confidenceScore: null,
														},
														user?.allergenFlags,
													)
													return (
														<li
															key={`${entry.alternative}-${entry.context}`}
															className='rounded-xl border border-border-subtle bg-bg-elevated p-3'
														>
															<SavedUseSourceText
																value={entry.alternative}
																field='alternative'
																className='font-semibold text-text-primary'
															/>
															{entry.culinaryUses?.length ? (
																<div className='mt-1 space-y-1 text-xs text-text-secondary'>
																	{entry.culinaryUses.map(use => (
																		<p key={use}>
																			{t('savedUseTaggedFor', {
																				use: t(
																					`culinaryUse${use[0]}${use.slice(1).toLowerCase()}`,
																				),
																			})}
																		</p>
																	))}
																	{savedPartition.taggedForOtherUses.includes(
																		entry,
																	) && (
																		<p>
																			{t('savedUseNotClassifiedForSelectedUse')}
																		</p>
																	)}
																</div>
															) : (
																<p className='mt-1 text-xs text-text-secondary'>
																	{t('savedUseUnclassifiedForSelectedUse')}
																</p>
															)}
															{entry.context?.trim() && (
																<SavedUseSourceText
																	value={entry.context}
																	field='context'
																	className='mt-2 text-sm text-text-secondary'
																/>
															)}
															<SavedTechniqueEvidenceCard
																sourceIngredientName={ingredientName}
																alternativeName={entry.alternative}
																evidence={entry.techniqueEvidence}
																stepScoped
																currentStepNumber={stepNumber}
																selectedJob={
																	choiceMatchesCurrentPairAndStep
																		? scopedTechniqueChoice.job
																		: ''
																}
																onJobFocus={() => {
																	if (stepNumber == null) return
																	if (!choiceMatchesCurrentPairAndStep) {
																		setScopedTechniqueChoice(null)
																	}
																}}
																onJobChange={job => {
																	if (stepNumber == null) return
																	setScopedTechniqueChoice({
																		pairKey,
																		stepNumber,
																		stepContext: stepContext ?? '',
																		job,
																	})
																}}
															/>
															<AllergenSafetyIndicator safety={safety} />
															<button
																type='button'
																disabled={
																	safety.status === 'blocked' ||
																	submitting ||
																	!onUserChoice ||
																	confirmCookInputs
																}
																onClick={() =>
																	recordCookChoice(
																		entry.alternative,
																		entry.context,
																	)
																}
																className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
															>
																<Check className='size-4' aria-hidden='true' />
																{t('recordAsMyChoice')}
															</button>
														</li>
													)
												})}
											</ul>
										</section>
									)}
								</div>
							)
						) : loading ? (
							<div className='flex flex-col items-center gap-3 py-12 text-sm text-text-muted'>
								<Loader2 className='size-7 animate-spin text-brand' />
								{t('substitutionLoading')}
							</div>
						) : error ? (
							<div className='space-y-3'>
								<div
									role='alert'
									className='space-y-1 rounded-xl border border-warning/25 bg-warning/5 p-4 text-sm text-text-primary'
								>
									<p className='font-semibold'>{t('cookErrorTitle')}</p>
									<p className='leading-relaxed'>{error}</p>
								</div>
								{contextDraft !== null && (
									<div className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated p-3'>
										<label
											htmlFor={contextEditorId}
											className='block text-sm font-medium text-text-primary'
										>
											{t('substitutionContextEditorLabel')}
										</label>
										<textarea
											id={contextEditorId}
											maxLength={MAX_SUBSTITUTION_CONTEXT_LENGTH}
											rows={5}
											value={contextDraft}
											onChange={event => setContextDraft(event.target.value)}
											className='w-full resize-y rounded-lg border border-border bg-bg-card p-3 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
										/>
										<p className='text-xs text-text-muted' aria-live='polite'>
											{t('substitutionContextCharacterCount', {
												count: contextDraft.length,
												max: MAX_SUBSTITUTION_CONTEXT_LENGTH,
											})}
										</p>
										<div className='flex flex-col gap-2 sm:flex-row'>
											<button
												type='button'
												disabled={
													contextDraft.trim().length === 0 ||
													contextDraft.length > MAX_SUBSTITUTION_CONTEXT_LENGTH
												}
												onClick={() => void fetchSuggestions(contextDraft)}
												className='min-h-10 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
											>
												{t('retryWithEditedContext')}
											</button>
											<button
												type='button'
												onClick={() => void fetchSuggestions(null)}
												className='min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-secondary'
											>
												{t('retryWithoutContext')}
											</button>
										</div>
									</div>
								)}
							</div>
						) : substitutions.length > 0 ? (
							<div className='flex flex-col space-y-4'>
								{confirmCookInputs && confirmedReferenceOptions.length > 0 && (
									<p
										className='order-first text-sm text-text-secondary'
										data-testid='cook-pantry-scope'
									>
										{`${t('cookPantryScope')} ${confirmedReferenceOptions.map(displayIngredient).join(', ')}`}
									</p>
								)}
								{substitutions.some(
									item => item.namedOilOriginScope === 'codex_named_oil',
								) && (
									<p className='rounded-xl border border-border-subtle bg-bg-elevated p-3 text-sm text-text-primary'>
										{t('namedOilOriginLimit')}{' '}
										<a
											href={NAMED_OIL_ORIGIN_SOURCE}
											target='_blank'
											rel='noopener noreferrer'
											className='underline'
										>
											{t('namedOilOriginSource')}
										</a>
									</p>
								)}
								{!confirmCookInputs && !hasScreenedPantryFallback && (
									<p className='rounded-xl bg-warning/10 p-3 text-xs text-warning'>
										{t('substitutionMethodFitUnverifiedInStep')}
									</p>
								)}
								<ul className='order-first space-y-3'>
									{resultOptions.map(
										({
											substitution,
											positiveTechnique,
											confirmedPantry,
											index,
											safety,
											blocked,
											guidance,
											decision,
										}) => {
											if (confirmCookInputs && explicitVetoes.has(boundName(substitution.name))) {
												const verdict = policyFor(substitution.name).result?.allergenAssessment.decision
												return !verdict || verdict === 'allow_bounded' ? vetoNotice(substitution.name) : null
											}
											if (
												substitution.namedOilOriginScope === 'codex_named_oil'
											) {
												return (
													<li
														key={substitution.name}
														hidden={
															index > 0 &&
															confirmCookInputs &&
															!showSecondarySubstitutions
														}
														className={cn(
															'rounded-xl border border-border-subtle p-3',
															index > 0 &&
																confirmCookInputs &&
																!showSecondarySubstitutions &&
																'hidden',
														)}
													>
														<p className='font-semibold text-text-primary'>
															{displayIngredient(substitution.name)}
														</p>
													</li>
												)
											}

											return (
												<li
													key={substitution.name}
													hidden={
														index > 0 &&
														confirmCookInputs &&
														!showSecondarySubstitutions
													}
													className={cn(
														'rounded-xl border border-border-subtle bg-bg-elevated p-3',
														index > 0 &&
															confirmCookInputs &&
															!showSecondarySubstitutions &&
															'hidden',
													)}
												>
													{confirmCookInputs ? (
														<CookSwapSummary
															policyState={policyFor(substitution.name)}
															policyInput={{
																original: ingredientName,
																candidate: substitution.name,
																step: cookStepContext,
																recipeTitle,
																quantity: stepQuantity,
																unit: stepUnit,
																profileRevision: restrictionView,
															}}
															original={displayIngredient(ingredientName)}
															replacement={displayIngredient(substitution.name)}
															amount={guidance?.amount}
															change={blocked ? undefined : guidance?.change}
															action={
																guidance
																	? (stepContext &&
																			reviewedCurrentCitrusInstruction(
																				localizedStepText(
																					stepContext,
																					locale,
																					recipeTitle,
																				),
																				locale,
																				ingredientName,
																				substitution.name,
																			)) ||
																		guidance.action
																	: null
															}
														/>
													) : (
														<div className='flex items-center justify-between gap-3'>
															<div>
																<p className='font-semibold text-text-primary'>
																	{confirmCookInputs && index === 0 && guidance
																		? `${displayIngredient(ingredientName)} → ${displayIngredient(substitution.name)}`
																		: displayIngredient(substitution.name)}
																</p>
																{!confirmCookInputs &&
																!guidance &&
																positiveTechnique ? (
																	<p className='mt-1 text-xs text-text-secondary'>
																		{t('screenedOptionReasonWithTechnique', {
																			technique: t(
																				(
																					{
																						bake: 'screenedTechniqueBake',
																						fry: 'screenedTechniqueFry',
																						simmer: 'screenedTechniqueSimmer',
																						whip: 'screenedTechniqueWhip',
																						mix: 'screenedTechniqueMix',
																					} as const
																				)[positiveTechnique],
																			),
																		})}
																	</p>
																) : !guidance && confirmedPantry ? (
																	<p className='mt-1 text-xs text-text-secondary'>
																		{t('screenedOptionReasonPantry')}
																	</p>
																) : null}
																{!confirmCookInputs && substitution.ratio && (
																	<p className='text-xs text-text-muted'>
																		{substitution.ratio}
																	</p>
																)}
															</div>
														</div>
													)}
													{!confirmCookInputs &&
														(!substitution.screenedPantry || blocked ? (
															<AllergenSafetyIndicator
																safety={safety}
																labelPrefix={
																	confirmCookInputs
																		? t('cookResultAllergens')
																		: undefined
																}
															/>
														) : (
															<p
																className='mt-2 text-sm text-text-secondary'
																role='status'
															>
																{t('screenedPantrySafetyCheck')}
															</p>
														))}
													{substitution.screenedPantry &&
														!blocked &&
														!guidance &&
														isFirmTofuFallback(
															ingredientName,
															substitution.name,
														) && (
															<div className='mt-3 space-y-1 rounded-lg border border-border-subtle bg-bg-card p-3 text-sm text-text-primary'>
																<p className='font-semibold'>
																	{t('screenedPantryFallbackFirmTofu')}
																</p>
															</div>
														)}
													{decision && (
														<p className='mt-2 text-xs font-semibold text-brand'>
															{decisionCopy.recommended}
														</p>
													)}
													{!confirmCookInputs && guidance && (
														<dl className='mt-3 space-y-2 text-sm text-text-primary'>
															{guidance.amount && (
																<div>
																	<dt className='font-semibold'>
																		{t('cookSwapAmount')}
																	</dt>
																	<dd>{guidance.amount}</dd>
																</div>
															)}
															{decision && (
																<p className='mt-2 text-sm text-text-secondary'>
																	{decisionCopy[decision.scope]}
																</p>
															)}
															<div>
																<dt className='font-semibold'>
																	{t('cookSwapChange')}
																</dt>
																<dd>{guidance.change}</dd>
															</div>
															<div>
																<dt className='font-semibold'>
																	{t('cookSwapAction')}
																</dt>
																<dd>{guidance.action}</dd>
															</div>
														</dl>
													)}
													{!confirmCookInputs && substitution.notes && (
														<p className='mt-2 text-xs text-text-secondary'>
															{substitution.notes}
														</p>
													)}
													{confirmCookInputs &&
														!blocked &&
														!panPastFatChoice && (
															<div
																className='mt-3 space-y-1 text-sm text-text-secondary'
																data-testid='cook-result-record-scope'
															>
																<p>
																	{t(
																		stepNumber == null
																			? 'cookResultRecordScopeCurrent'
																			: 'cookResultRecordScope',
																		{
																			ingredient:
																				displayIngredient(ingredientName),
																			substitute: displayIngredient(
																				substitution.name,
																			),
																			stepNumber: stepNumber ?? 0,
																		},
																	)}
																</p>
																{decision && (
																	<p>{decisionCopy[decision.scope]}</p>
																)}
																{!guidance && (
																	<p>{t('cookResultRecordOnly')}</p>
																)}
															</div>
														)}
													{!panPastFatChoice && (
														<button
															type='button'
															aria-label={t(
																confirmCookInputs
																	? 'cookRecordChoice'
																	: 'useSubstitute',
															)}
															disabled={
																blocked ||
																submitting ||
																(confirmCookInputs &&
																	(profileRefreshing || !authoredPreferences))
															}
															onClick={() =>
																void recordChoice(
																	'accept',
																	substitution.name,
																	substitution.candidateReceipt,
																	substitution.suggestionId,
																	confirmCookInputs
																		? undefined
																		: substitution.notes || undefined,
																)
															}
															className='mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
														>
															<Check className='size-4' aria-hidden='true' />
															{confirmCookInputs
																? t('cookRecordChoice')
																: t('useSubstitute')}
														</button>
													)}
													{!confirmCookInputs &&
														renderResultEvidence(resultOptions[index])}
												</li>
											)
										},
									)}
								</ul>
								{confirmCookInputs && substitutions.length > 1 && (
									<button
										type='button'
										aria-expanded={showSecondarySubstitutions}
										onClick={() =>
											setShowSecondarySubstitutions(value => !value)
										}
										className='flex min-h-11 items-center justify-between rounded-lg border border-border-subtle px-3 text-left text-sm font-semibold text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
									>
										{t('substitutionAlternativesDisclosure', {
											count: substitutions.length - 1,
										})}
										<ChevronDown
											aria-hidden='true'
											className={cn(
												'size-4',
												showSecondarySubstitutions && 'rotate-180',
											)}
										/>
									</button>
								)}
								{confirmCookInputs ? (
									<details
										className='rounded-xl border border-border-subtle bg-bg-card p-3'
										data-testid='cook-result-evidence'
									>
										<summary className='min-h-10 cursor-pointer text-sm font-semibold text-text-primary'>
											{t('cookSwapDetails')}
										</summary>
										<div className='mt-3 space-y-5'>
											{resultOptions
												.filter(
													({ substitution }) =>
														substitution.namedOilOriginScope !==
														'codex_named_oil',
												)
												.map(renderResultEvidence)}
											<CompoundComparison
												originalIngredient={ingredientName}
												substitutions={presentedSubstitutions.map(
													({ item }) => item,
												)}
												allergenFlags={user?.allergenFlags}
											/>
										</div>
									</details>
								) : substitutions.length > 1 ? (
									<details className='rounded-xl border border-border-subtle bg-bg-card p-3'>
										<summary className='cursor-pointer text-sm font-semibold text-text-primary'>
											{t('substitutionEvidenceDisclosure')}
										</summary>
										<div className='mt-3'>
											<CompoundComparison
												originalIngredient={ingredientName}
												substitutions={presentedSubstitutions.map(
													({ item }) => item,
												)}
												allergenFlags={user?.allergenFlags}
											/>
										</div>
									</details>
								) : null}
							</div>
						) : suggestionMessage ? (
							<div className='space-y-4'>
								<p
									role='status'
									className='rounded-xl bg-bg-elevated p-4 text-sm text-text-secondary'
								>
									{t(suggestionMessage)}
								</p>
								{confirmCookInputs &&
									suggestionMessage === 'substitutionContextUnsupported' &&
									confirmedReferenceOptions.length > 0 && (
										<section className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated/40 p-3'>
											<div>
												<h3 className='text-sm font-semibold text-text-primary'>
													{t('cookConfirmedReferenceTitle')}
												</h3>
												<p className='mt-1 text-xs text-text-secondary'>
													{t('cookConfirmedReferenceDescription')}
												</p>
											</div>
											{[...new Set(confirmedReferenceOptions)]
												.filter(
													name =>
														ingredientIdentityKey(name) !==
														ingredientIdentityKey(ingredientName),
												)
												.map(name => (
													<div
														key={name}
														className='rounded-xl border border-border-subtle bg-bg-card p-3'
													>
														<p className='font-semibold text-text-primary'>
															{displayIngredient(name)}
														</p>
														<USDAFoundationInlineDifference compact
															showFoodbEvidence={false}
															originalIngredient={ingredientName}
															candidateIngredient={name}
															context={stepContext || activeStepContext}
															ingredientAmount={displayedAmount}
														/>
													</div>
												))}
										</section>
									)}
								{withheldSavedEvidence.length > 0 && (
									<section
										aria-label={t('withheldSavedEvidenceTitle')}
										className='space-y-3 rounded-xl border border-border-subtle bg-bg-elevated/40 p-3'
									>
										<div>
											<h3 className='text-sm font-semibold text-text-primary'>
												{t('withheldSavedEvidenceTitle')}
											</h3>
											<p className='mt-1 text-xs text-text-secondary'>
												{t('withheldSavedEvidenceDisclosure')}
											</p>
										</div>
										<ul className='space-y-3'>
											{withheldSavedEvidence.map(substitution => (
												<li
													key={substitution.name}
													className='rounded-xl border border-border-subtle bg-bg-card p-3'
												>
													<p className='font-semibold text-text-primary'>
														{displayIngredient(substitution.name)}
													</p>
													{substitution.notes && (
														<p className='mt-1 text-xs text-text-secondary'>
															{substitution.notes}
														</p>
													)}
													{!substitution.screenedPantry && (
														<details className='mt-2 rounded-lg border border-border-subtle px-2 py-1'>
															<summary className='cursor-pointer text-xs font-semibold text-text-secondary'>
																{t('compoundComparisonTitle')}
															</summary>
															<CompoundExplanation
																originalIngredient={ingredientName}
																substitution={substitution}
															/>
														</details>
													)}
													<USDAFoundationInlineDifference compact
														showFoodbEvidence={false}
														originalIngredient={ingredientName}
														candidateIngredient={substitution.name}
														context={stepContext || activeStepContext}
														ingredientAmount={displayedAmount}
													/>
												</li>
											))}
										</ul>
									</section>
								)}
							</div>
						) : (
							<p className='rounded-xl bg-bg-elevated p-4 text-sm text-text-muted'>
								{t('substitutionEmptyResponse')}
							</p>
						)}
					</div>
					<div style={{ order: 3 }}>
						{mode === 'ai' &&
							confirmCookInputs &&
							!referenceOnly &&
							!hasScreenedPantryFallback && <HistoricalPackageRecallCheck />}
					</div>
				</div>

				{canRecordOwnChoice && (
					<div className='mt-5 space-y-3 border-t border-border-subtle pt-4'>
						<p className='text-sm font-medium text-text-primary'>
							{t('yourOwnChoiceTitle')}
						</p>
						<label className='block text-sm text-text-secondary'>
							{t('usedSomethingElse')}
							<input
								type='text'
								maxLength={120}
								value={customSubstitute}
								onChange={event => setCustomSubstitute(event.target.value)}
								placeholder={t('customSubstitutePlaceholder')}
								className='mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2 text-sm text-text-primary outline-none focus:border-brand/50 focus:ring-2 focus:ring-brand/20'
							/>
						</label>
						<p className='text-xs text-text-muted'>
							{t('yourChoiceNotRecommendation')}
						</p>
						<button
							type='button'
							disabled={!customSubstitute.trim() || submitting}
							onClick={() => recordCookChoice()}
							className='min-h-10 w-full rounded-xl border border-border-medium px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
						>
							{t('saveMyStepChoice')}
						</button>
					</div>
				)}
				{mode === 'ai' &&
					!referenceOnly &&
					!pantryOpen &&
					(!confirmCookInputs || cookActionState === 'unfinished') && (
						<div className='mt-5 space-y-3 border-t border-border-subtle pt-4'>
							<button
								type='button'
								disabled={submitting}
								onClick={() => void recordChoice('skip')}
								className='min-h-10 w-full rounded-xl px-4 py-2 text-sm font-medium text-text-muted transition-colors hover:bg-bg-elevated hover:text-text-primary disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
							>
								{t('cookedWithoutSubstitute')}
							</button>
						</div>
					)}
			</DialogContent>
		</Dialog>
	)
}
