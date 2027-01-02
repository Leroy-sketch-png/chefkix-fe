'use client'

import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Wrench } from 'lucide-react'
import { isAxiosError } from 'axios'
import { useTranslations } from 'next-intl'
import { recoverCookStep, type CookStepRecoveryRequest } from '@/services/ai'
import {
	parseRecoveryPantry,
	parseRecoveryProposal,
	recoveryProposalFromSimulation,
	simulateRecovery,
	type RecoveryProposal,
} from '@/lib/cooking/step-recovery'
import { localizedRecoveryInstruction } from '@/lib/cooking/localized-step'
import { recoveryDisplaySummary } from '@/lib/cooking/recovery-presentation'
import { recoveryDisplayCopy } from '@/lib/cooking/recovery-copy'
import { processNotice, qualifyPantry } from '@/lib/cooking/recovery-process'
import { findRecipeAllergenConflicts } from '@/lib/allergen-safety'
import { instructionPrecaution } from '@/lib/cooking/instruction-precaution'
import { operationVariants } from '@/lib/cooking/recovery-operations'
import { conflictingUnseasonedSupply } from '@/lib/cooking/recovery-supply-guard'
import { canConfirmUnseasoned, RecoverySupplies } from './RecoverySupplies'

type Props = {
	request: Omit<CookStepRecoveryRequest, 'mistake'>
	snapshotRequest: () => Omit<CookStepRecoveryRequest, 'mistake'> | null
	protectedIndices: ReadonlySet<number>
	isCurrent: () => boolean
	verifyProfile?: () => Promise<boolean>
	prepareReviewedTechnique?: (
		report: string,
		supplies: string[],
	) => Promise<RecoveryProposal | null>
	onApply: (
		proposal: RecoveryProposal,
		localizedProposals?: Partial<Record<string, RecoveryProposal>>,
		confirmedAvailable?: string[],
	) => boolean | Promise<boolean>
	onRevert: () => void
	hasRecovery: boolean
	canRequest: boolean
	profileBlocked?: boolean
	locale: string
}

function localeKey(locale: string) {
	return locale.trim().toLowerCase().split(/[-_]/)[0] || 'en'
}

// A provider response has no structured intent field. Keep deterministic
// translations only when they affect exactly the same steps as the accepted
// response; otherwise the accepted provider plan must remain untouched.

function normalizedPlanText(value: string) {
	return value
		.normalize('NFC')
		.toLocaleLowerCase()
		.replace(/[’']/gu, "'")
		.replace(/[^\p{L}\p{N}']+/gu, ' ')
		.trim()
}

export function recoveryPlansShareCanonicalText(
	a: RecoveryProposal,
	b: RecoveryProposal,
) {
	const aSteps = [...a.steps].sort((x, y) => x.step_index - y.step_index)
	const bSteps = [...b.steps].sort((x, y) => x.step_index - y.step_index)
	return (
		aSteps.length === bSteps.length &&
		normalizedPlanText(a.immediate) === normalizedPlanText(b.immediate) &&
		aSteps.every(
			(step, index) =>
				step.step_index === bSteps[index].step_index &&
				normalizedPlanText(step.instruction) ===
					normalizedPlanText(bSteps[index].instruction),
		)
	)
}

export function CookStepRecoveryPanel({
	request,
	snapshotRequest,
	protectedIndices,
	isCurrent,
	verifyProfile,
	prepareReviewedTechnique,
	onApply,
	onRevert,
	hasRecovery,
	canRequest,
	profileBlocked,
	locale,
}: Props) {
	const t = useTranslations('cooking')
	const [open, setOpen] = useState(false)
	const [mistake, setMistake] = useState('')
	const [pantry, setPantry] = useState('')
	const [selectedSupplies, setSelectedSupplies] = useState<string[]>([])
	const [unseasoned, setUnseasoned] = useState<string[]>([])
	const [pantryError, setPantryError] = useState(false)
	const [supplyConflict, setSupplyConflict] = useState(false)
	const [state, setState] = useState<
		'idle' | 'loading' | 'abstain' | 'error' | 'unavailable'
	>('idle')
	const [proposal, setProposal] = useState<RecoveryProposal | null>(null)
	const localizedProposalsRef = useRef<
		Partial<Record<string, RecoveryProposal>> | undefined
	>(undefined)
	const proposalLocaleRef = useRef<string | null>(null)
	const [safetyOnly, setSafetyOnly] = useState(false)
	const [notice, setNotice] = useState<{
		text: string
		conflict?: boolean
	} | null>(null)
	const mounted = useRef(false)
	const reviewedGeneration = useRef(0)
	useEffect(() => {
		mounted.current = true
		return () => {
			mounted.current = false
		}
	}, [])

	// The parent keys this panel by the owner/session/recipe scope and step.
	// Only an explicit selection can qualify a recipe ingredient as unseasoned.
	function confirmedPantry() {
		const entries = parseRecoveryPantry(pantry)
		if (!entries) return null
		const key = (value: string) => value.normalize('NFC').trim().toLowerCase()
		const selected = selectedSupplies.filter(name =>
			request.ingredients.some(ingredient => key(ingredient) === key(name)),
		)
		const selectedKeys = new Set(selected.map(key))
		const qualified = qualifyPantry(
			entries.filter(entry => !selectedKeys.has(key(entry))),
			mistake,
		)
		const confirmedKeys = new Set(unseasoned.map(key))
		const result = [
			...qualified,
			...selected.map(name =>
				canConfirmUnseasoned(mistake) && confirmedKeys.has(key(name))
					? 'unseasoned ' + name
					: name,
			),
		]
		return result.length <= 60 && result.every(name => name.length <= 200)
			? result
			: null
	}

	function clearProposal() {
		reviewedGeneration.current++
		setNotice(null)
		setSupplyConflict(false)
		setProposal(null)
		setSafetyOnly(false)
		setState('idle')
		localizedProposalsRef.current = undefined
		proposalLocaleRef.current = null
	}

	async function propose(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (
			!mistake.trim() ||
			mistake.trim().length > 1200 ||
			state === 'loading' ||
			!isCurrent()
		)
			return
		const generation = ++reviewedGeneration.current
		if (verifyProfile) {
			setState('loading')
			const verified = await verifyProfile()
			if (!mounted.current || generation !== reviewedGeneration.current) return
			if (!verified || !isCurrent()) {
				setState('error')
				return
			}
		}
		if (conflictingUnseasonedSupply(mistake, selectedSupplies)) {
			clearProposal()
			setSupplyConflict(true)
			return
		}
		const confirmed = confirmedPantry()
		setPantryError(confirmed === null)
		if (!confirmed) return
		setNotice(null)
		const snapshot = snapshotRequest()
		if (!snapshot) {
			setState('error')
			return
		}
		setProposal(null)
		localizedProposalsRef.current = undefined
		proposalLocaleRef.current = null
		setSafetyOnly(false)
		const mention = snapshot.allergen_flags.length
			? instructionPrecaution(
					snapshot.steps,
					snapshot.current_step_index,
					snapshot.allergen_flags,
					locale,
					protectedIndices,
				)
			: null
		if (mention) {
			setNotice({
				text: t('recoveryInstructionConflict', mention),
				conflict: true,
			})
			setState('idle')
			return
		}
		if (
			snapshot.allergen_flags.length &&
			findRecipeAllergenConflicts(snapshot.ingredients, snapshot.allergen_flags)
				.length
		) {
			setNotice({ text: t('recoveryRecipeConflict'), conflict: true })
			setState('idle')
			return
		}
		if (
			snapshot.allergen_flags.length &&
			prepareReviewedTechnique &&
			!confirmed.length
		) {
			setState('loading')
			const reviewed = await prepareReviewedTechnique(mistake, confirmed)
			if (
				!mounted.current ||
				generation !== reviewedGeneration.current ||
				!isCurrent()
			)
				return
			setState('idle')
			if (reviewed) {
				proposalLocaleRef.current = localeKey(locale)
				setProposal(reviewed)
				return
			}
		}
		const localSimulation = simulateRecovery(
			{
				currentIndex: snapshot.current_step_index,
				steps: snapshot.steps,
				ingredients: snapshot.ingredients,
				allergenFlags: snapshot.allergen_flags,
				confirmedAvailable: confirmed,
				protectedIndices,
				locale,
			},
			mistake.trim(),
		)
		const localProposal = localSimulation
			? recoveryProposalFromSimulation(localSimulation)
			: null
		proposalLocaleRef.current = localProposal ? localeKey(locale) : null
		const localProposals = localProposal
			? Object.fromEntries(
					(['en', 'vi'] as const).flatMap(variantLocale => {
						const simulation = simulateRecovery(
							{
								currentIndex: snapshot.current_step_index,
								steps: snapshot.steps,
								ingredients: snapshot.ingredients,
								allergenFlags: snapshot.allergen_flags,
								confirmedAvailable: confirmed,
								protectedIndices,
								locale: variantLocale,
							},
							mistake.trim(),
						)
						const variant = simulation
							? recoveryProposalFromSimulation(simulation)
							: null
						return variant ? [[variantLocale, variant]] : []
					}),
				)
			: undefined
		localizedProposalsRef.current = localProposals
		// Future-step edits require the intent-only provider path so the model can
		// interpret the cook's report before the deterministic executor applies it.
		const localNeedsInterpretation = Boolean(
			localProposal?.steps.some(
				step => step.step_index > snapshot.current_step_index,
			),
		)
		if (localProposal && !localNeedsInterpretation) {
			setProposal(localProposal)
			setSafetyOnly(snapshot.allergen_flags.length > 0)
			setState('idle')
			return
		}
		// A restricted profile must fail closed locally. Never send a recovery
		// report to the provider when the local safety-only path abstains.
		const advice =
			!snapshot.applied_swaps?.length &&
			!snapshot.dietary_restrictions?.length &&
			!snapshot.completed_step_indices?.includes(snapshot.current_step_index) &&
			processNotice(
				{
					currentIndex: snapshot.current_step_index,
					steps: snapshot.steps,
					ingredients: snapshot.ingredients,
					allergenFlags: snapshot.allergen_flags,
					protectedIndices,
					locale,
				},
				mistake,
			)
		if (advice) {
			setNotice({ text: advice })
			setState('idle')
			return
		}
		if (snapshot.allergen_flags.length > 0) {
			setState('abstain')
			return
		}
		setState('loading')
		try {
			const submission: CookStepRecoveryRequest = {
				...snapshot,
				confirmed_available: confirmed,
				mistake: mistake.trim(),
				intent_only: true,
				...(!localProposal &&
				!hasRecovery &&
				!protectedIndices.size &&
				!snapshot.applied_swaps?.length
					? { action_mode: true }
					: {}),
			}
			const response = await recoverCookStep(submission)
			if (!mounted.current || !isCurrent()) return
			if (
				response &&
				typeof response === 'object' &&
				'status' in response &&
				response.status === 'operation'
			) {
				const variants =
					'operation' in response
						? operationVariants(
								response.operation,
								submission,
								protectedIndices,
							)
						: null
				if (!variants) {
					setState('error')
					return
				}
				localizedProposalsRef.current = variants
				const key = localeKey(locale) === 'vi' ? 'vi' : 'en'
				proposalLocaleRef.current = key
				setProposal(variants[key])
				setState('idle')
				return
			}
			if (
				submission.action_mode &&
				!(
					response &&
					typeof response === 'object' &&
					'status' in response &&
					response.status === 'abstain'
				)
			) {
				setState('error')
				return
			}
			const parsed = parseRecoveryProposal(
				response,
				request.current_step_index,
				request.steps.length,
				protectedIndices,
			)
			if (parsed === 'abstain') setState('abstain')
			else if (!parsed) setState('error')
			else {
				setProposal(parsed)
				const variants = localizedProposalsRef.current ?? {}
				const hasCanonicalMatch = Object.values(variants).some(variant =>
					recoveryPlansShareCanonicalText(parsed, variant),
				)
				// A matching source-language template proves that all locale variants
				// came from the same typed simulation. Keep the complete set only then;
				// same step indexes with different action text are not equivalent.
				localizedProposalsRef.current = hasCanonicalMatch ? variants : undefined
				setSafetyOnly(false)
				setState('idle')
			}
		} catch (error) {
			if (mounted.current && isCurrent()) {
				const providerFailure =
					!isAxiosError(error) ||
					[502, 503, 504].includes(error.response?.status ?? 0)
				const localSimulation = providerFailure
					? simulateRecovery(
							{
								currentIndex: snapshot.current_step_index,
								steps: snapshot.steps,
								ingredients: snapshot.ingredients,
								allergenFlags: snapshot.allergen_flags,
								confirmedAvailable: confirmed,
								protectedIndices,
								locale,
							},
							mistake.trim(),
						)
					: null
				const localProposal = localSimulation
					? recoveryProposalFromSimulation(localSimulation)
					: null
				if (localProposal) {
					setProposal(localProposal)
					localizedProposalsRef.current = localProposals
					setSafetyOnly(snapshot.allergen_flags.length > 0)
					setState('idle')
				} else {
					setState(
						isAxiosError(error) && error.response?.status === 422
							? 'error'
							: 'unavailable',
					)
				}
			}
		}
	}

	const displayedProposal =
		(localeKey(locale) !== proposalLocaleRef.current
			? localizedProposalsRef.current?.[localeKey(locale)]
			: undefined) ?? proposal

	return (
		<section className='mx-auto mb-4 max-w-2xl space-y-3 rounded-lg border border-border-subtle bg-bg-card p-3 text-left'>
			{profileBlocked && (
				<p role='status' className='text-sm text-text-secondary'>
					{localeKey(locale) === 'vi'
						? 'Chưa thể gợi ý điều chỉnh khi chưa xác minh được tùy chọn ăn uống đã lưu hoặc khi có chế độ ăn cần kiểm tra.'
						: 'Recovery suggestions are unavailable until saved food preferences can be verified and dietary restrictions reviewed.'}
				</p>
			)}
			<div className='flex flex-wrap items-center gap-3'>
				{canRequest && (
					<button
						type='button'
						aria-expanded={open}
						onClick={() => setOpen(value => !value)}
						className='inline-flex min-h-11 items-center gap-2 font-semibold text-brand'
					>
						<Wrench className='size-4' aria-hidden />
						{t('recoveryOpen')}
					</button>
				)}
				{hasRecovery && (
					<button
						type='button'
						onClick={onRevert}
						className='inline-flex min-h-11 items-center gap-2 text-sm font-medium text-text-secondary'
					>
						<RotateCcw className='size-4' aria-hidden />
						{t('recoveryRevert')}
					</button>
				)}
			</div>
			{canRequest && open && (
				<form onSubmit={propose} className='space-y-3'>
					<label className='block space-y-1 text-sm font-medium text-text-primary'>
						<span>{t('recoveryMistake')}</span>
						<textarea
							value={mistake}
							aria-invalid={mistake.trim().length > 1200}
							rows={2}
							disabled={state === 'loading'}
							onChange={event => {
								setMistake(event.target.value)
								setSelectedSupplies([])
								setUnseasoned([])
								clearProposal()
							}}
							placeholder={t('recoveryPlaceholder')}
							className='block w-full rounded-md border border-border bg-bg p-2 text-text-primary'
						/>
					</label>
					{mistake.trim().length > 1200 && (
						<p role='alert' className='text-sm text-text-secondary'>
							{t('recoveryMistakeError')}
						</p>
					)}
					<label className='block space-y-1 text-sm font-medium text-text-primary'>
						<span>{t('recoveryPantry')}</span>
						<input
							value={pantry}
							disabled={state === 'loading'}
							onChange={event => {
								setPantry(event.target.value)
								setPantryError(false)
								clearProposal()
							}}
							placeholder={t('recoveryPantryPlaceholder')}
							className='block w-full rounded-md border border-border bg-bg p-2 text-text-primary'
						/>
					</label>
					{!request.allergen_flags.length && (
						<RecoverySupplies
							ingredients={request.ingredients}
							stepInstruction={
								request.steps[request.current_step_index]?.instruction ?? ''
							}
							confirmedPantry={parseRecoveryPantry(pantry) ?? []}
							selected={selectedSupplies}
							onChange={values => {
								setSelectedSupplies(values)
								setPantryError(false)
								clearProposal()
							}}
							report={mistake}
							unseasoned={unseasoned}
							onUnseasonedChange={values => {
								setUnseasoned(values)
								clearProposal()
							}}
							locale={locale}
							disabled={state === 'loading'}
						/>
					)}
					{pantryError && (
						<p role='alert' className='text-sm text-text-secondary'>
							{t('recoveryPantryError')}
						</p>
					)}
					{supplyConflict && (
						<p role='alert' className='text-sm text-text-secondary'>
							{localeKey(locale) === 'vi'
								? 'Thông tin bạn nhập mâu thuẫn với nguyên liệu đã xác nhận. Hãy kiểm tra lại.'
								: 'Your report conflicts with a confirmed supply. Check your selection.'}
						</p>
					)}
					<button
						type='submit'
						disabled={
							!mistake.trim() ||
							mistake.trim().length > 1200 ||
							state === 'loading'
						}
						className='min-h-11 rounded-md bg-brand px-4 font-semibold text-white disabled:opacity-50'
					>
						{t(state === 'loading' ? 'recoveryLoading' : 'recoveryAsk')}
					</button>
					{(state === 'abstain' ||
						state === 'error' ||
						state === 'unavailable') && (
						<p role='status' className='text-sm text-text-secondary'>
							{t(
								state === 'abstain'
									? request.allergen_flags.length
										? 'recoveryAllergyStop'
										: 'recoveryAbstain'
									: state === 'unavailable'
										? 'recoveryUnavailable'
										: 'recoveryError',
							)}
						</p>
					)}
					{notice && (
						<div role='status'>
							{!notice.conflict && request.allergen_flags.length > 0 && (
								<p>{t('recoveryAllergyStop')}</p>
							)}
							<p>{notice.text}</p>
						</div>
					)}
					{displayedProposal && (
						<div className='space-y-2 rounded-md border border-border-subtle p-3'>
							<p className='font-semibold text-text-primary'>
								{t('recoveryProposal')}
							</p>
							<p className='font-medium text-text-primary'>
								{safetyOnly && (
									<span className='block'>{t('recoveryAllergyStop')}</span>
								)}
								{recoveryDisplayCopy(displayedProposal.immediate)}
							</p>
							{recoveryDisplaySummary(displayedProposal, !safetyOnly) && (
								<p>{recoveryDisplaySummary(displayedProposal, !safetyOnly)}</p>
							)}
							{displayedProposal.steps.length > 0 && (
								<details className='text-sm text-text-secondary'>
									<summary className='cursor-pointer font-medium text-brand'>
										{t('recoveryReviewSteps')}
									</summary>
									<ul className='mt-2 space-y-1'>
										{displayedProposal.steps.map(item => (
											<li key={item.step_index}>
												{t('recoveryStep', { number: item.step_index + 1 })}:{' '}
												{localizedRecoveryInstruction(
													item.instruction,
													request.steps[item.step_index]?.instruction ?? '',
													locale,
												)}
											</li>
										))}
									</ul>
								</details>
							)}
							{!safetyOnly && (
								<>
									<p className='text-sm text-text-secondary'>
										{t('recoveryApplyNote')}
									</p>
									<button
										type='button'
										onClick={async () => {
											if (
												!isCurrent() ||
												conflictingUnseasonedSupply(mistake, selectedSupplies)
											)
												return
											const confirmed = confirmedPantry()
											if (!confirmed) {
												setPantryError(true)
												return
											}
											setProposal(null)
											setState('loading')
											const applied = await onApply(
												displayedProposal,
												localizedProposalsRef.current,
												confirmed,
											)
											if (!mounted.current) return
											localizedProposalsRef.current = undefined
											setState(applied ? 'idle' : 'error')
											if (applied) {
												setMistake('')
												setPantry('')
												setSelectedSupplies([])
												setUnseasoned([])
												setOpen(false)
											}
										}}
										className='min-h-11 rounded-md bg-brand px-4 font-semibold text-white'
									>
										{t('recoveryApply')}
									</button>
								</>
							)}
						</div>
					)}
				</form>
			)}
		</section>
	)
}
