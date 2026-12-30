'use client'

import { useEffect, useRef, useState } from 'react'
import { Beaker, Check, Scale, Search, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { PATHS } from '@/constants'
import type { Substitution } from '@/services/ai'
import {
	getProductFoodPairEvidence,
	type ProductFoodPairEvidence,
} from '@/features/graph-explorer/services/productGraphService'
import { AllergenSafetyIndicator } from './AllergenSafetyIndicator'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { getOptionScienceCopy } from './option-science-copy'
import {
	getCompoundExplanation,
	type NutritionProfile,
	type CompoundSource,
} from '@/lib/compound-explanation'

interface CompoundExplanationProps {
	originalIngredient: string
	substitution: Substitution
}

interface SourceBadgeProps {
	source: CompoundSource
	isGrounded: boolean
	isMock: boolean
}

const formatNutrition = (
	value: number | null | undefined,
	unavailable = 'Unavailable',
) =>
	value == null
		? unavailable
		: Number.isInteger(value)
			? String(value)
			: value.toFixed(1)

const normalizeEvidenceName = (value: string) =>
	value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

const matchesEvidencePair = (
	originalIngredient: string,
	substitution: Substitution,
) => {
	const assessment = substitution.evidenceAssessment
	return (
		assessment?.recommendationStatus === 'unverified' &&
		assessment.recipeFit === 'not_evaluated' &&
		(assessment.evidenceStatus === 'unavailable' ||
			assessment.evidenceStatus === 'compound_presence_only') &&
		normalizeEvidenceName(assessment.originalIngredient) ===
			normalizeEvidenceName(originalIngredient) &&
		normalizeEvidenceName(assessment.candidateIngredient) ===
			normalizeEvidenceName(substitution.name)
	)
}

// The source score has no verified interpretation as recipe fit or safety.
const suggestionScore = (score: number | null | undefined): string | null =>
	typeof score === 'number' &&
	Number.isFinite(score) &&
	score >= 0 &&
	score <= 1
		? String(score)
		: null

const SourceBadge = ({ source, isMock, isGrounded }: SourceBadgeProps) => {
	const t = useTranslations('graphPresence')
	const isChemistry = source === 'chemistry' || source === 'hybrid'
	const isKnowledgeGraph = source === 'knowledge_graph'
	return (
		<span
			className={cn(
				'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold',
				isChemistry || isKnowledgeGraph
					? 'border-brand/20 bg-brand/10 text-brand'
					: 'border-violet-400/20 bg-violet-400/10 text-violet-300',
			)}
		>
			{isChemistry ? (
				<Beaker className='size-3' />
			) : isKnowledgeGraph ? (
				<Search className='size-3' />
			) : (
				<Sparkles className='size-3' />
			)}
			{isGrounded
				? t('sourceCompoundPresence')
				: isKnowledgeGraph
					? t('sourceKnowledgeGraph')
					: source === 'llm'
						? t('sourceLlmSuggested')
						: t('sourceUnverified')}
			{isMock && (
				<span className='font-normal opacity-75'>· {t('demoBadge')}</span>
			)}
		</span>
	)
}

const SourcePairEvidence = ({
	originalIngredient,
	substitution,
}: CompoundExplanationProps) => {
	const t = useTranslations('graphPresence')
	const copy = getOptionScienceCopy(useLocale())
	const identity = substitution.productGraphIdentity
	const identityStatus = identity?.status
	const identityOriginalFoodId = identity?.originalFoodId
	const identityCandidateFoodId = identity?.candidateFoodId
	const identityOriginalFoodName = identity?.originalFoodName
	const identityCandidateFoodName = identity?.candidateFoodName
	const identityOriginalFoodPublicId = identity?.originalFoodPublicId
	const identityCandidateFoodPublicId = identity?.candidateFoodPublicId
	const identitySourceRelease = identity?.sourceRelease
	const identitySourceFoodJsonSha256 = identity?.sourceFoodJsonSha256
	const pairEvidenceKey = JSON.stringify([
		identityStatus,
		identityOriginalFoodId,
		identityCandidateFoodId,
		identityOriginalFoodName,
		identityCandidateFoodName,
		identityOriginalFoodPublicId,
		identityCandidateFoodPublicId,
		identitySourceRelease,
		identitySourceFoodJsonSha256,
		originalIngredient,
		substitution.name,
	])
	const [evidenceSnapshot, setEvidenceSnapshot] = useState<{
		identityKey: string
		evidence: ProductFoodPairEvidence
	} | null>(null)
	const evidence =
		evidenceSnapshot?.identityKey === pairEvidenceKey
			? evidenceSnapshot.evidence
			: null
	useEffect(() => {
		const controller = new AbortController()
		setEvidenceSnapshot(null)
		const lookupIdentity =
			identityStatus === undefined
				? undefined
				: {
						status: identityStatus,
						originalFoodId: identityOriginalFoodId ?? null,
						candidateFoodId: identityCandidateFoodId ?? null,
						...(identityOriginalFoodName !== undefined && {
							originalFoodName: identityOriginalFoodName,
						}),
						...(identityCandidateFoodName !== undefined && {
							candidateFoodName: identityCandidateFoodName,
						}),
						...(identityOriginalFoodPublicId !== undefined && {
							originalFoodPublicId: identityOriginalFoodPublicId,
						}),
						...(identityCandidateFoodPublicId !== undefined && {
							candidateFoodPublicId: identityCandidateFoodPublicId,
						}),
						...(identitySourceRelease !== undefined && {
							sourceRelease: identitySourceRelease,
						}),
						...(identitySourceFoodJsonSha256 !== undefined && {
							sourceFoodJsonSha256: identitySourceFoodJsonSha256,
						}),
					}
		void getProductFoodPairEvidence(
			lookupIdentity,
			originalIngredient,
			substitution.name,
			controller.signal,
		).then(result => {
			if (!controller.signal.aborted) {
				setEvidenceSnapshot({ identityKey: pairEvidenceKey, evidence: result })
			}
		})
		return () => controller.abort()
	}, [
		identityStatus,
		identityOriginalFoodId,
		identityCandidateFoodId,
		identityOriginalFoodName,
		identityCandidateFoodName,
		identityOriginalFoodPublicId,
		identityCandidateFoodPublicId,
		identitySourceRelease,
		identitySourceFoodJsonSha256,
		originalIngredient,
		substitution.name,
		pairEvidenceKey,
	])

	return (
		<section
			className='space-y-1 rounded-lg border border-border-subtle bg-bg-elevated/50 p-2.5 text-2xs text-text-secondary'
			data-testid='product-graph-pair-evidence'
		>
			<p className='font-semibold text-text-primary'>{t('pairCheckTitle')}</p>
			<p>{copy.intro}</p>
			{!evidence ? (
				<p>{t('pairCheckLoading')}</p>
			) : evidence.status === 'unresolved' ? (
				<>
					<p>{t('pairIdentityUnresolved')}</p>
					<p>{copy.unknown}</p>
				</>
			) : evidence.status === 'ambiguous' ? (
				<>
					<p>{t('pairIdentityAmbiguous')}</p>
					<p>{copy.unknown}</p>
				</>
			) : evidence.status === 'unavailable' ? (
				<>
					<p>{t('pairEvidenceUnavailable')}</p>
					<p>{copy.unknown}</p>
				</>
			) : evidence.status === 'available' ? (
				<>
					{evidence.overlapMayBeIncomplete && (
						<p role='status'>{t('pairOverlapIncomplete')}</p>
					)}
					<p>
						{evidence.originalName} · foodb:1.0:food-id:
						{evidence.originalFoodId}
						{substitution.productGraphIdentity?.originalFoodPublicId
							? ` (${substitution.productGraphIdentity.originalFoodPublicId})`
							: ''}
						{' → '}
						{evidence.candidateName} · foodb:1.0:food-id:
						{evidence.candidateFoodId}
						{substitution.productGraphIdentity?.candidateFoodPublicId
							? ` (${substitution.productGraphIdentity.candidateFoodPublicId})`
							: ''}
					</p>
					<p>
						{evidence.sharedCompounds.length > 0
							? t('pairSharedCount', {
									count: evidence.sharedCompounds.length,
								})
							: t('pairNoShared')}
					</p>
					<p>
						{evidence.sharedCompounds.length > 0 ? copy.presence : copy.empty}
					</p>
					{evidence.sharedCompounds.length > 0 && (
						<details>
							<summary>{t('pairSharedDetails')}</summary>
							<ul className='mt-1 list-inside list-disc'>
								{evidence.sharedCompounds.map(compound => (
									<li key={compound.id}>
										{compound.name} · {compound.id}
									</li>
								))}
							</ul>
						</details>
					)}
					<details className='break-all'>
						<summary>{t('pairProvenance')}</summary>
						<p>
							{t('identityCrosswalk')}:{' '}
							{substitution.productGraphIdentity?.sourceRelease ??
								t('unavailable')}{' '}
							· {t('sha256')}{' '}
							{substitution.productGraphIdentity?.sourceFoodJsonSha256 ??
								t('unavailable')}
						</p>
						{evidence.provenance.source} · {evidence.provenance.scope} ·{' '}
						{evidence.provenance.manifestSha256}
					</details>
					<p>{t('pairPresenceBoundary')}</p>
					<p>{copy.nutritionUnknown}</p>
				</>
			) : null}
		</section>
	)
}

// The option already lives in a native disclosure in the substitution UI.
// Observe that disclosure rather than fetching for every unopened option.
const OnDemandPairEvidence = (props: CompoundExplanationProps) => {
	const anchor = useRef<HTMLDivElement>(null)
	const [open, setOpen] = useState(false)
	useEffect(() => {
		const disclosure = anchor.current?.closest('details')
		if (!disclosure) {
			setOpen(true)
			return
		}
		const sync = () => setOpen(disclosure.open)
		sync()
		disclosure.addEventListener('toggle', sync)
		return () => disclosure.removeEventListener('toggle', sync)
	}, [])
	return <div ref={anchor}>{open && <SourcePairEvidence {...props} />}</div>
}

const SuggestionScore = ({ score }: { score: number }) => {
	const t = useTranslations('graphPresence')
	const value = suggestionScore(score)
	if (value === null) return null
	return (
		<div
			className='space-y-1 text-2xs text-text-secondary'
			data-testid='suggestion-source-score'
		>
			<p className='font-semibold'>
				{t('suggestionSourceScore')}: {value}
			</p>
			<p>{t('suggestionScoreBoundary')}</p>
		</div>
	)
}

const OverlapBar = ({ overlapPercent }: { overlapPercent: number | null }) => {
	const t = useTranslations('graphPresence')
	if (overlapPercent === null)
		return (
			<p className='text-xs text-text-muted'>
				{t('compoundOverlapUnavailable')}
			</p>
		)
	const shared = Math.round(Math.max(0, Math.min(100, overlapPercent)))
	return (
		<div className='space-y-2' data-testid='compound-overlap'>
			<div className='flex items-center justify-between text-xs'>
				<span className='font-medium text-text-secondary'>
					{t('compoundPresenceOverlap')}
				</span>
				<span className='font-bold text-brand'>
					{t('sharedPercent', { percent: shared })}
				</span>
			</div>
			<div
				className='flex h-3 overflow-hidden rounded-full bg-violet-400/25'
				aria-label={`${shared}% shared compounds`}
			>
				<div className='bg-brand' style={{ width: `${shared}%` }} />
			</div>
			<div className='flex justify-between text-2xs text-text-muted'>
				<span className='inline-flex items-center gap-1'>
					<span className='size-2 rounded-full bg-brand' />
					{t('sharedCompoundsLabel')}
				</span>
				<span className='inline-flex items-center gap-1'>
					<span className='size-2 rounded-full bg-violet-400/50' />
					{t('uniqueProfileLabel')}
				</span>
			</div>
		</div>
	)
}

const NutritionComparison = ({
	original,
	substitute,
}: {
	original: NutritionProfile
	substitute: NutritionProfile
}) => {
	const t = useTranslations('graphPresence')
	const copy = getOptionScienceCopy(useLocale())
	const rows: Array<[string, keyof NutritionProfile, string]> = [
		[t('calories'), 'calories', 'kcal'],
		[t('fat'), 'fat', 'g'],
		[t('protein'), 'protein', 'g'],
	]
	return (
		<div className='space-y-2' data-testid='nutrition-comparison'>
			<p className='text-2xs text-text-muted'>
				{rows.some(
					([, key]) => original[key] !== null || substitute[key] !== null,
				)
					? copy.nutrition
					: copy.nutritionUnknown}
			</p>
			<div className='flex items-center justify-between'>
				<span className='text-xs font-medium text-text-secondary'>
					{t('nutritionPer100g')}
				</span>
				<span className='text-2xs text-text-muted'>
					{t('originalToSubstitute')}
				</span>
			</div>
			<div className='grid grid-cols-3 gap-1.5'>
				{rows.map(([label, key, unit]) => (
					<div
						key={key}
						className='rounded-lg border border-border-subtle bg-bg-elevated/60 p-2'
					>
						<div className='text-2xs text-text-muted'>{label}</div>
						<div className='mt-1 text-xs font-semibold text-text-primary'>
							{formatNutrition(original[key], t('unavailable'))} →{' '}
							{formatNutrition(substitute[key], t('unavailable'))}
						</div>
						<div className='text-2xs text-text-muted'>{unit}</div>
					</div>
				))}
			</div>
		</div>
	)
}

// Exact IDs enable a lookup, not a claim that the lookup succeeded.
function hasPairLookup({ productGraphIdentity: identity }: Substitution) {
	return (
		identity?.status === 'resolved' &&
		Boolean(identity.originalFoodId && identity.candidateFoodId)
	)
}

// Legacy compound figures are not independently grounded when the newer
// exact-pair contract is present. Do not present them as suitability evidence.
const usesExactPairContract = (substitution: Substitution) =>
	Boolean(substitution.productGraphIdentity || substitution.evidenceAssessment)

export const CompoundExplanation = ({
	originalIngredient,
	substitution,
}: CompoundExplanationProps) => {
	const t = useTranslations('graphPresence')
	const copy = getOptionScienceCopy(useLocale())
	const unavailable = t('unavailable')
	const exactPairContract = usesExactPairContract(substitution)
	const insight = exactPairContract
		? null
		: getCompoundExplanation(originalIngredient, substitution)
	const assessment = matchesEvidencePair(originalIngredient, substitution)
		? substitution.evidenceAssessment
		: undefined
	const hasExactFoodPair = hasPairLookup(substitution)
	return (
		<div
			className='mt-3 space-y-3 rounded-xl border border-brand/15 bg-brand/[0.035] p-3'
			data-testid='compound-explanation'
		>
			<div className='flex items-start justify-between gap-2'>
				<div className='flex items-center gap-2'>
					<div className='grid size-7 place-items-center rounded-lg bg-brand/10 text-brand'>
						<Beaker className='size-3.5' />
					</div>
					<div>
						<p className='text-xs font-semibold text-text-primary'>
							{t('substitutionEvidenceTitle')}
						</p>
						<p className='text-2xs text-text-muted'>
							{t('evidenceBehindSuggestion')}
						</p>
					</div>
				</div>
				<SourceBadge
					source={insight?.source ?? substitution.source ?? 'llm'}
					isMock={insight?.isMock ?? false}
					isGrounded={insight?.isGrounded ?? false}
				/>
			</div>

			{assessment && (
				<div
					className='space-y-1 rounded-lg border border-border-subtle bg-bg-elevated/50 p-2.5 text-2xs text-text-secondary'
					data-testid='recommendation-evidence-assessment'
				>
					<p className='font-semibold text-text-primary'>
						{t('pairLabel', {
							original: originalIngredient,
							candidate: substitution.name,
						})}
					</p>
					<p>{t('recommendationUnverified')}</p>
					<p>
						{hasExactFoodPair
							? t('pinnedCompositionStatus')
							: `Compound evidence: ${
									assessment.evidenceStatus === 'compound_presence_only'
										? t('compoundPresenceOnly')
										: t('compoundPairUnavailable')
								}`}
					</p>
					<p>
						{t('recipeFitLabel')}{' '}
						{assessment.contextProvided
							? t('recipeFitWithContext')
							: t('recipeFitWithoutContext')}
					</p>
					{assessment.sourceAuthority && (
						<p>
							{t('compoundDataSource', { source: assessment.sourceAuthority })}
						</p>
					)}
				</div>
			)}
			<OnDemandPairEvidence
				originalIngredient={originalIngredient}
				substitution={substitution}
			/>

			{substitution.confidenceScore != null && (
				<SuggestionScore score={substitution.confidenceScore} />
			)}

			{hasExactFoodPair ? null : exactPairContract ? (
				<p className='text-2xs text-text-muted'>
					{t('pairUnverifiedMetricsHidden')}
				</p>
			) : insight ? (
				<>
					<p className='text-xs leading-relaxed text-text-secondary'>
						{copy.boundary}
					</p>
					{insight.sourceAuthority && (
						<p className='text-2xs text-text-muted'>
							{t('sourceLabel', { source: insight.sourceAuthority })}
						</p>
					)}
					{insight.sourceSha256 && (
						<details className='break-all text-2xs text-text-muted'>
							<summary>{t('evidenceFingerprint')}</summary>
							{insight.sourceSha256}
						</details>
					)}
					<OverlapBar overlapPercent={insight.overlapPercent} />
					<div className='space-y-2'>
						<p className='text-xs font-medium text-text-secondary'>
							{t('sharedCompoundsLabel')}
						</p>
						<div className='flex flex-wrap gap-1.5'>
							{insight.sharedCompounds.length > 0 ? (
								insight.sharedCompounds.map(compound => (
									<span
										key={compound.name}
										className='inline-flex items-center gap-1 rounded-full bg-bg-elevated px-2 py-1 text-2xs text-text-secondary'
									>
										<Check className='size-3 text-brand' />
										{compound.name}
									</span>
								))
							) : (
								<span className='text-2xs text-text-muted'>
									{t('namedCompoundsPending')}
								</span>
							)}
						</div>
					</div>
					<NutritionComparison
						original={insight.originalNutrition}
						substitute={insight.substituteNutrition}
					/>
					<p className='text-2xs text-text-muted'>
						{t('presenceBoundaryShort')}
					</p>
				</>
			) : (
				<div className='rounded-lg border border-dashed border-border-subtle bg-bg-elevated/40 p-2.5 text-2xs leading-relaxed text-text-muted'>
					{(insight?.source ?? substitution.source) === 'knowledge_graph'
						? t('graphEdgeCaveat')
						: t('chemistryPending')}
				</div>
			)}
			<Link
				href={
					PATHS.EXPLORE_GRAPH +
					'?original=' +
					encodeURIComponent(originalIngredient) +
					'&candidate=' +
					encodeURIComponent(substitution.name)
				}
				className='inline-flex min-h-10 items-center gap-2 rounded-lg text-xs font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
			>
				<Search aria-hidden='true' className='size-3.5' />
				{t('findNamesInFooDB')}
			</Link>
		</div>
	)
}

interface CompoundComparisonProps {
	originalIngredient: string
	substitutions: Substitution[]
	allergenFlags?: string[]
}

const ComparisonMetric = ({
	label,
	value,
	unit = '%',
	unavailableLabel = 'Unavailable',
}: {
	label: string
	value: string
	unit?: string
	unavailableLabel?: string
}) => (
	<div className='min-w-0 rounded-lg bg-bg-elevated/60 p-2'>
		<div className='text-2xs text-text-muted'>{label}</div>
		<div className='mt-1 break-words text-xs font-bold text-text-primary'>
			{value}
			{value === unavailableLabel ? '' : unit}
		</div>
	</div>
)

export const CompoundComparison = ({
	originalIngredient,
	substitutions,
	allergenFlags,
}: CompoundComparisonProps) => {
	const t = useTranslations('recipe')
	const graphT = useTranslations('graphPresence')
	const rows = substitutions.map(substitution => ({
		substitution,
		insight: usesExactPairContract(substitution)
			? null
			: getCompoundExplanation(originalIngredient, substitution),
	}))
	if (rows.length < 2) return null
	const hasSuggestionMetrics = rows.some(
		({ insight }) =>
			insight !== null &&
			[
				insight.overlapPercent,
				insight.substituteNutrition.calories,
				insight.substituteNutrition.protein,
			].some(value => value !== null),
	)

	return (
		<div
			className='space-y-2 rounded-xl border border-border-subtle bg-bg-elevated/35 p-3'
			data-testid='compound-comparison'
		>
			<div className='flex items-center justify-between gap-3'>
				<div>
					<p className='text-xs font-semibold text-text-primary'>
						{t('compoundComparisonTitle')}
					</p>
					{hasSuggestionMetrics && (
						<p className='text-2xs text-text-muted'>
							{t('compoundComparisonMetrics')}
						</p>
					)}
				</div>
				<ScaleIcon />
			</div>
			{hasSuggestionMetrics ? (
				<div className='grid gap-2 sm:grid-cols-2'>
					{rows.map(({ substitution, insight }) => (
						<div
							key={substitution.name}
							className='min-w-0 space-y-2 rounded-lg border border-border-subtle bg-bg-card p-2.5'
						>
							<div className='flex items-center justify-between gap-2'>
								<span className='truncate text-xs font-semibold text-text-primary'>
									{substitution.name}
								</span>
								{suggestionScore(substitution.confidenceScore) !== null && (
									<span className='text-2xs text-text-secondary'>
										{graphT('suggestionSourceScore')}:{' '}
										{suggestionScore(substitution.confidenceScore)}
									</span>
								)}
							</div>
							<div className='grid grid-cols-1 gap-1 sm:grid-cols-3'>
								<ComparisonMetric
									label={graphT('compoundPresenceOverlap')}
									value={formatNutrition(
										insight?.overlapPercent,
										graphT('unavailable'),
									)}
									unavailableLabel={graphT('unavailable')}
								/>
								<ComparisonMetric
									label={graphT('calories')}
									value={formatNutrition(
										insight?.substituteNutrition.calories,
										graphT('unavailable'),
									)}
									unit=''
									unavailableLabel={graphT('unavailable')}
								/>
								<ComparisonMetric
									label={graphT('protein')}
									value={
										insight
											? formatNutrition(
													insight.substituteNutrition.protein,
													graphT('unavailable'),
												)
											: '—'
									}
									unit='g'
									unavailableLabel={graphT('unavailable')}
								/>
							</div>
							<AllergenSafetyIndicator
								safety={resolveAllergenSafety(substitution, allergenFlags)}
								compact
							/>
						</div>
					))}
				</div>
			) : (
				<p
					role='status'
					data-testid='compound-comparison-empty'
					className='rounded-lg border border-dashed border-border-subtle bg-bg-elevated/40 p-2.5 text-xs text-text-muted'
				>
					{substitutions.some(usesExactPairContract)
						? t('compoundComparisonPairChecks')
						: t('compoundComparisonUnavailable')}
				</p>
			)}
		</div>
	)
}

const ScaleIcon = () => (
	<span className='grid size-7 place-items-center rounded-lg bg-brand/10 text-brand'>
		<Scale className='size-3.5' />
	</span>
)
