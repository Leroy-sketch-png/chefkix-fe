'use client'
import { useState } from 'react'
import { useLocale } from 'next-intl'
import { CheckIngredientAllergens } from '../recipe/CheckIngredientAllergens'
import { useIngredientPolicies } from '../recipe/BackendIngredientPolicy'
import { ExcludedIngredientOptions } from '../recipe/IngredientEvidence'
import { CookSwapSummary } from '../cooking/CookSwapSummary'
import {
	CompoundMap,
	SwapMap,
	ReviewNode,
	manualReview,
	Hint,
} from '../recipe/SwapMap'
import { USDAFoundationInlineDifference } from '../recipe/USDAFoundationInlineDifference'
import { isBackendAllergenAssessment } from '@/lib/backend-allergen-assessment'
import type {
	PhotoSubstitutionResult,
	PhotoGraphSubstitution,
} from '@/lib/types/photo-intelligence'
import type { ScanStepContext } from './ScanRecipeStep'
import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import { discoverCookSwap, type SwapHint } from '@/services/cook-discovery'
import { PhotoSubstitutionContextSources } from './PhotoSubstitutionContextSources'

export function ScanExcludedOptions({
	result,
	recipeStep,
	additionalAllergens = [],
	dietaryTags,
	candidates = [],
}: {
	result: PhotoSubstitutionResult
	recipeStep?: ScanStepContext
	additionalAllergens?: string[]
	dietaryTags?: string[]
	candidates?: PhotoGraphSubstitution[]
}) {
	const locale = useLocale(),
		vi = locale.startsWith('vi')
	const original = result.sourceIngredient
	const display = (name: string) => scanIngredientDisplay(locale, name)
	const excluded = result.excludedCandidates ?? []
	const before = excluded.flatMap(e =>
		isBackendAllergenAssessment(e.allergenAssessment)
			? [e.allergenAssessment]
			: [],
	)
	const requireCrossContact = before.some(
		a => a.clarification?.needsCrossContact,
	)
	const flags = Array.from(
		new Set([
			...additionalAllergens,
			...(result.allergenConstraints ?? []),
			...before.flatMap(a => a.profileAllergenFlags),
		]),
	)
	const blocked = excluded.filter(e =>
		isBackendAllergenAssessment(e.allergenAssessment) && e.allergenAssessment.decision === 'blocked',
	)
	const names = Array.from(
		new Set([...candidates, ...excluded].map(e => e.alternative)),
	).filter(name => !blocked.some(e => e.alternative.trim().toLowerCase() === name.trim().toLowerCase()))
	const batch = useIngredientPolicies({
		...recipeStep,
		original,
		candidates: names,
		dietaryTags,
		additionalAllergens: flags,
		requireCrossContact,
	})
	const [selection, select] = useState<{
		scope: string
		name: string
		manual: boolean
	}>()
	const [ranking, setRanking] = useState<{
		scope: string
		ranked: string[]
		busy: boolean
		hints: Record<string, SwapHint>
	}>()
	const scope = JSON.stringify([batch.scope, batch.answers])
	const rank = ranking?.scope === scope ? ranking : undefined
	const rows = names
		.flatMap(name => {
			const assessment = batch.results?.[name]?.allergenAssessment
			const prior = excluded.find(x => x.alternative === name)
			if (!assessment) return []
			const old = prior?.allergenAssessment
			const disabled =
				!!prior &&
				(!isBackendAllergenAssessment(old) ||
					old.decision === 'blocked' ||
					(old.graphRevision && old.graphRevision !== assessment.graphRevision))
			return [
				{
					name,
					label: display(name),
					assessment,
					disabled: !!disabled,
					incompatible:
						batch.results?.[name].guidance?.amountStatus === 'not_applicable',
				},
			]
		})
		.sort(
			(a, b) =>
				(rank?.ranked.includes(a.name) ? rank.ranked.indexOf(a.name) : 100) -
				(rank?.ranked.includes(b.name) ? rank.ranked.indexOf(b.name) : 100),
		)
	const approved = rows.filter(
		x =>
			!x.disabled &&
			!x.incompatible &&
			x.assessment.decision === 'allow_bounded',
	)
	const step = batch.results?.[names[0]]?.quantityContext?.recipeInstruction
	async function requestRank() {
		if (!step || !approved.length) return
		const slate = approved
			.slice(0, 20)
			.map((x, i) => ({ candidateId: 'graph:' + i, name: x.name }))
		setRanking({ scope, ranked: [], busy: true, hints: {} })
		const r = await discoverCookSwap({
			ingredient: original,
			reason: 'unavailable',
			currentStep: step.slice(0, 200),
			recipeContext: step.slice(0, 500),
			candidateSlate: slate,
			dietaryTags,
		})
		const ranked: string[] = [],
			hints: Record<string, SwapHint> = {}
		if (r.success && r.data?.discoveryDisposition === 'ranked') {
			for (const item of r.data.substitutions) {
				const hit = slate.find(
					x => x.candidateId === item.candidateId && x.name === item.name,
				)
				if (!hit) continue
				ranked.push(hit.name)
				const hint = r.data.culinaryHints?.[hit.candidateId]
				if (hint) hints[hit.name] = hint
			}
		}
		setRanking({ scope, busy: false, ranked, hints })
	}
	const chosen =
		selection?.scope === scope &&
		rows.find(
			x =>
				!x.disabled &&
				x.name === selection.name &&
				(selection.manual
					? manualReview(x.assessment)
					: x.assessment.decision === 'allow_bounded'),
		)
	return (
		<div className='space-y-4'>
			<ExcludedIngredientOptions entries={blocked} />
			{batch.loading && (
				<p role='status'>{vi ? 'Đang đối chiếu…' : 'Checking…'}</p>
			)}
			{batch.unavailable && (
				<p role='alert'>
					{vi
						? 'Chưa đọc được hồ sơ. Tạm khóa lựa chọn.'
						: 'Cannot verify profile. Selection paused.'}
				</p>
			)}
			{step && approved.length > 0 && (
				<button
					type='button'
					disabled={rank?.busy}
					className='rounded-xl border border-border-medium px-3 py-2 text-sm'
					onClick={requestRank}
				>
					{rank?.busy
						? '…'
						: vi
							? 'Xếp hạng theo bước nấu'
							: 'Rank for this step'}
				</button>
			)}
			{rank && !rank.busy && (
				<p role='status'>
					{rank.ranked.length
						? (vi ? 'AI ưu tiên ' : 'AI prefers ') + display(rank.ranked[0])
						: vi
							? 'AI chưa xếp hạng. Đang xem đồ thị.'
							: 'No AI ranking. Showing graph.'}
				</p>
			)}
			{chosen && (
				<p role='status' className='rounded-xl border p-3'>
					{vi ? 'Đã chọn trong lần quét này' : 'Selected for this scan'} ·{' '}
					{display(original)} → {chosen.label}{' '}
					{selection?.manual
						? vi
							? ' · Chưa xác minh dị ứng'
							: ' · Allergens unverified'
						: ''}{' '}
					<button
						type='button'
						className='underline'
						onClick={() => select(undefined)}
					>
						{vi ? 'Bỏ chọn' : 'Clear'}
					</button>
				</p>
			)}
			<SwapMap
				rows={rows}
				scope={batch.scope}
				original={display(original)}
				render={name => {
					const row = batch.results?.[name],
						node = rows.find(x => x.name === name)
					if (!row || !node) return null
					const card = candidates.find(x => x.alternative === name)
					const submit = (a: Record<string, string> | null) =>
						{ select(undefined); batch.setAnswers(name, a) }
					const choose = async (manual: boolean) => {
						if (
							node.disabled ||
							node.incompatible ||
							!(await batch.recheck(name, manual ? manualReview : undefined))
						)
							return false
						select({ scope, name, manual })
						return true
					}
					return (
						<>
							{node.disabled ||
							row.allergenAssessment.decision !== 'allow_bounded' ? (
								<ReviewNode
									row={row}
									submit={submit}
									disabled={node.disabled}
									choose={() => choose(true)}
								/>
							) : (
								<>
									<CookSwapSummary
										policyState={{
											result: row,
											answerScope: scope,
											setAnswers: submit,
											hasAnswers: !!batch.answers[name],
											loading: false,
											unavailable: false,
										}}
										original={display(original)}
										replacement={node.label}
									/>
									<Hint row={row} hint={rank?.hints[name]} />
									<button
										type='button'
										className='w-full rounded-xl bg-brand p-3 text-white'
										disabled={node.incompatible}
										onClick={() => void choose(false)}
									>
										{vi ? 'Chọn thay thế' : 'Choose substitute'}
									</button>
									<details className='text-sm'>
										<summary className='cursor-pointer'>
											{vi ? 'Ngữ cảnh và dinh dưỡng' : 'Context and nutrition'}
										</summary>
										{card?.productGraphIdentity && (
											<details
												className='my-3 break-words text-xs'
												data-testid='photo-substitution-foodb-crosswalk'
											>
												<summary>
													{vi ? 'Bản ghi FooDB' : 'FooDB records'}
												</summary>
												{[
													{
														label:
															card.productGraphIdentity.originalFoodName ??
															original,
														id: card.productGraphIdentity.originalFoodId,
													},
													{
														label:
															card.productGraphIdentity.candidateFoodName ??
															name,
														id: card.productGraphIdentity.candidateFoodId,
													},
												]
													.map(
														i =>
															i.label +
															' · ' +
															(i.id
																? 'foodb:1.0:food-id:' + i.id
																: vi
																	? 'Chưa ghép'
																	: 'Unmapped'),
													)
													.join(' → ')}
											</details>
										)}
										{card?.context}
										<PhotoSubstitutionContextSources
											sources={card?.contextSources ?? []}
										/>
										<USDAFoundationInlineDifference
											compact
											originalIngredient={original}
											candidateIngredient={name}
											context={card?.context ?? undefined}
											originalCkiId={card?.productGraphIdentity?.originalChefKixIdentityId ?? undefined}
											candidateCkiId={card?.productGraphIdentity?.candidateChefKixIdentityId ?? undefined}
										/>
									</details>
								</>
							)}
							<CompoundMap original={original} name={name} />
						</>
					)
				}}
			/>
			<CheckIngredientAllergens
				original={original}
				{...recipeStep}
				additionalAllergens={flags}
				dietaryTags={dietaryTags}
				requireCrossContact={requireCrossContact}
			/>
		</div>
	)
}
