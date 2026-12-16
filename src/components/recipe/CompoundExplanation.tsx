'use client'

import { useEffect, useState } from 'react'
import { Beaker, Check, Scale, Search, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { PATHS } from '@/constants'
import type { Substitution } from '@/services/ai'
import {
	getProductFoodPairEvidence,
	type ProductFoodPairEvidence,
} from '@/features/graph-explorer/services/productGraphService'
import { AllergenSafetyIndicator } from './AllergenSafetyIndicator'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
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

const formatNutrition = (value: number | null | undefined) =>
	value == null
		? 'Unavailable'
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
	typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1
		? String(score)
		: null

const SourceBadge = ({ source, isMock, isGrounded }: SourceBadgeProps) => {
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
				? 'Compound presence evidence'
				: isKnowledgeGraph
					? 'Knowledge graph'
					: source === 'llm'
						? 'LLM-suggested'
						: 'Source unverified'}
			{isMock && <span className='font-normal opacity-75'>· demo</span>}
		</span>
	)
}

const SourcePairEvidence = ({
	originalIngredient,
	substitution,
}: CompoundExplanationProps) => {
	const t = useTranslations('graphPresence')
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
			{!evidence ? (
				<p>{t('pairCheckLoading')}</p>
			) : evidence.status === 'unresolved' ? (
				<p>{t('pairIdentityUnresolved')}</p>
			) : evidence.status === 'ambiguous' ? (
				<p>{t('pairIdentityAmbiguous')}</p>
			) : evidence.status === 'unavailable' ? (
				<p>{t('pairEvidenceUnavailable')}</p>
			) : evidence.status === 'available' ? (
				<>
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
							Identity crosswalk:{' '}
							{substitution.productGraphIdentity?.sourceRelease ??
								'unavailable'}{' '}
							· SHA-256{' '}
							{substitution.productGraphIdentity?.sourceFoodJsonSha256 ??
								'unavailable'}
						</p>
						{evidence.provenance.source} · {evidence.provenance.scope} ·{' '}
						{evidence.provenance.manifestSha256}
					</details>
					<p>{t('pairPresenceBoundary')}</p>
				</>
			) : null}
		</section>
	)
}

const SuggestionScore = ({ score }: { score: number }) => {
	const t = useTranslations('graphPresence')
	const value = suggestionScore(score)
	if (value === null) return null
	return (
		<div className='space-y-1 text-2xs text-text-secondary' data-testid='suggestion-source-score'>
			<p className='font-semibold'>{t('suggestionSourceScore')}: {value}</p>
			<p>{t('suggestionScoreBoundary')}</p>
		</div>
	)
}

const OverlapBar = ({ overlapPercent }: { overlapPercent: number | null }) => {
	if (overlapPercent === null)
		return (
			<p className='text-xs text-text-muted'>Compound overlap unavailable</p>
		)
	const shared = Math.round(Math.max(0, Math.min(100, overlapPercent)))
	return (
		<div className='space-y-2' data-testid='compound-overlap'>
			<div className='flex items-center justify-between text-xs'>
				<span className='font-medium text-text-secondary'>
					Compound presence overlap
				</span>
				<span className='font-bold text-brand'>{shared}% shared</span>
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
					Shared compounds
				</span>
				<span className='inline-flex items-center gap-1'>
					<span className='size-2 rounded-full bg-violet-400/50' />
					Unique profile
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
	const rows: Array<[string, keyof NutritionProfile, string]> = [
		['Calories', 'calories', 'kcal'],
		['Fat', 'fat', 'g'],
		['Protein', 'protein', 'g'],
	]
	return (
		<div className='space-y-2' data-testid='nutrition-comparison'>
			<div className='flex items-center justify-between'>
				<span className='text-xs font-medium text-text-secondary'>
					Nutrition per 100g
				</span>
				<span className='text-2xs text-text-muted'>original → substitute</span>
			</div>
			<div className='grid grid-cols-3 gap-1.5'>
				{rows.map(([label, key, unit]) => (
					<div
						key={key}
						className='rounded-lg border border-border-subtle bg-bg-elevated/60 p-2'
					>
						<div className='text-2xs text-text-muted'>{label}</div>
						<div className='mt-1 text-xs font-semibold text-text-primary'>
							{formatNutrition(original[key])} →{' '}
							{formatNutrition(substitute[key])}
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

// The proposal payload can contain legacy compound figures. Once the
// exact-pair contract is present, only the independently fetched pair check
// may present compound evidence for this proposal.
const usesExactPairContract = (substitution: Substitution) =>
	Boolean(substitution.productGraphIdentity || substitution.evidenceAssessment)

export const CompoundExplanation = ({
	originalIngredient,
	substitution,
}: CompoundExplanationProps) => {
	const t = useTranslations('graphPresence')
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
							Substitution evidence
						</p>
						<p className='text-2xs text-text-muted'>
							Evidence behind this suggestion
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
						Pair: {originalIngredient} → {substitution.name}
					</p>
					<p>Recommendation: not independently verified.</p>
					<p>
						{hasExactFoodPair
							? 'Pinned FooDB composition status is shown in the exact-pair check below.'
							: `Compound evidence: ${
									assessment.evidenceStatus === 'compound_presence_only'
										? 'presence only; it does not prove this is a suitable replacement.'
										: 'unavailable for this exact pair.'
								}`}
					</p>
					<p>
						Recipe or step fit:{' '}
						{assessment.contextProvided
							? 'not evaluated, even though context was provided.'
							: 'not evaluated; no recipe context was provided.'}
					</p>
					{assessment.sourceAuthority && (
						<p>Compound data source: {assessment.sourceAuthority}</p>
					)}
				</div>
			)}
			<SourcePairEvidence
				originalIngredient={originalIngredient}
				substitution={substitution}
			/>

			{substitution.confidenceScore != null && (
				<SuggestionScore score={substitution.confidenceScore} />
			)}

			{hasExactFoodPair ? null : exactPairContract ? (
				<p className='text-2xs text-text-muted'>{t('pairUnverifiedMetricsHidden')}</p>
			) : insight ? (
				<>
					<p className='text-xs leading-relaxed text-text-secondary'>
						{insight.explanation}
					</p>
					{insight.sourceAuthority && (
						<p className='text-2xs text-text-muted'>
							Source: {insight.sourceAuthority}
						</p>
					)}
					{insight.sourceSha256 && (
						<details className='break-all text-2xs text-text-muted'>
							<summary>Evidence fingerprint</summary>
							{insight.sourceSha256}
						</details>
					)}
					<OverlapBar overlapPercent={insight.overlapPercent} />
					<div className='space-y-2'>
						<p className='text-xs font-medium text-text-secondary'>
							Shared compounds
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
									Named compounds will appear with the Lead export.
								</span>
							)}
						</div>
					</div>
					<NutritionComparison
						original={insight.originalNutrition}
						substitute={insight.substituteNutrition}
					/>
					<p className='text-2xs text-text-muted'>
						Presence overlap does not establish cooking suitability or allergen
						safety.
					</p>
				</>
			) : (
				<div className='rounded-lg border border-dashed border-border-subtle bg-bg-elevated/40 p-2.5 text-2xs leading-relaxed text-text-muted'>
					{(insight?.source ?? substitution.source) === 'knowledge_graph'
						? 'This option is an ingredient-level knowledge-graph edge. FooDB compound evidence appears above only when both exact food IDs are mapped and present in the pinned export. Neither source establishes recipe fit or safety.'
						: 'Compound overlap and nutrition evidence will appear when the chemistry service publishes data. The substitution remains available as an LLM suggestion.'}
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
}: {
	label: string
	value: string
	unit?: string
}) => (
	<div className='min-w-0 rounded-lg bg-bg-elevated/60 p-2'>
		<div className='text-2xs text-text-muted'>{label}</div>
		<div className='mt-1 break-words text-xs font-bold text-text-primary'>
			{value}
			{value === 'Unavailable' ? '' : unit}
		</div>
	</div>
)

export const CompoundComparison = ({
	originalIngredient,
	substitutions,
	allergenFlags,
}: CompoundComparisonProps) => {
	const t = useTranslations('recipe')
	const evidenceText = useTranslations('graphPresence')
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
										{evidenceText('suggestionSourceScore')}: {suggestionScore(substitution.confidenceScore)}
									</span>
								)}
							</div>
							<div className='grid grid-cols-1 gap-1 sm:grid-cols-3'>
								<ComparisonMetric
									label='Overlap'
									value={formatNutrition(insight?.overlapPercent)}
								/>
								<ComparisonMetric
									label='Calories'
									value={formatNutrition(insight?.substituteNutrition.calories)}
									unit=''
								/>
								<ComparisonMetric
									label='Protein'
									value={
										insight
											? formatNutrition(insight.substituteNutrition.protein)
											: '—'
									}
									unit='g'
								/>
							</div>
							{suggestionScore(substitution.confidenceScore) !== null && (
								<p className='text-2xs text-text-muted'>{evidenceText('suggestionScoreBoundary')}</p>
							)}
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
