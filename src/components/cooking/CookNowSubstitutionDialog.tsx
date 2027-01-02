'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowLeftRight, Loader2, Sparkles, X } from 'lucide-react'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { api } from '@/lib/axios'
import { cn } from '@/lib/utils'
import { getSubstitutions } from '@/services/search'
import { getCookingPreferences } from '@/services/settings'
import {
	suggestCookContext,
	type CookContextOption,
	type CookContextResult,
} from '@/services/cook-context'
import { recipeModelCandidates } from '@/lib/cooking/recipe-grounded-discovery'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'
import { isBackendAllergenAssessment } from '@/lib/backend-allergen-assessment'
import {
	useIngredientPolicies,
	type IngredientPolicyResult,
	type IngredientPolicyState,
} from '@/components/recipe/BackendIngredientPolicy'
import { BackendAllergenAssessmentView } from '@/components/recipe/BackendAllergenAssessment'
import { IngredientQuestions } from '@/components/recipe/IngredientQuestions'
import { SubstitutionNutrition } from '@/components/recipe/SubstitutionNutrition'
import { manualReview } from '@/components/recipe/SwapMap'
import { confirmedPantryName } from '@/lib/cooking/confirmed-pantry-names'
import { graphCkiForLookup } from '@/lib/ingredient-identity'
import { getExplicitStepChoice } from '@/lib/explicit-recipe-option'
import type { CookingSubstitutionButtonProps } from './CookingSubstitutionButton'

type Option = {
	name: string
	origin: 'graph' | 'recipe' | 'ai'
	candidateCkiId?: string
	ai?: CookContextOption
}
type Profile = { allergies: string[]; dietaryRestrictions: string[] }

/** One graph lookup and one batched policy check. Typing context stays in its own component. */
export function CookNowSubstitutionDialog(
	props: CookingSubstitutionButtonProps,
) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const vi = locale.startsWith('vi')
	const { user } = useAuth()
	const display = (name: string) => cookingIngredientDisplay(locale, name)
	const [open, setOpen] = useState(false)
	const [revision, setRevision] = useState(0)
	const [profile, setProfile] = useState<Profile | null>(null)
	const [graph, setGraph] = useState<Option[]>([])
	const [graphState, setGraphState] = useState<'loading' | 'ready' | 'error'>(
		'loading',
	)
	const [contextOpen, setContextOpen] = useState(false)
	const [aiResult, setAIResult] = useState<CookContextResult | null>(null)
	const [aiLoading, setAILoading] = useState(false)
	const [selected, setSelected] = useState<string | null>(null)
	const [saving, setSaving] = useState(false)
	const [rechecked, setRechecked] = useState<
		Record<string, IngredientPolicyResult>
	>({})
	const [error, setError] = useState('')
	const sequence = useRef(0)
	const pendingAI = useRef<AbortController | null>(null)
	const step = props.stepContext || props.activeStepContext || ''
	const sourceCkiId = graphCkiForLookup(props.ingredientIdentity)
	const scope = JSON.stringify([
		user?.userId,
		user?.allergenFlags,
		props.recipeId,
		props.sessionId,
		props.stepNumber,
		step,
		props.ingredientName,
		locale,
	])
	const canChoose =
		props.stepNumber != null &&
		props.stepNumber === props.activeStepNumber &&
		step === props.activeStepContext

	useEffect(() => {
		if (!open) return
		const generation = ++sequence.current
		let current = true
		setGraphState('loading')
		setGraph([])
		setProfile(null)
		setAIResult(null)
		setAILoading(false)
		setContextOpen(false)
		setSelected(null)
		setRechecked({})
		setSaving(false)
		setError('')
		void Promise.all([
			(sourceCkiId
				? getSubstitutions(confirmedPantryName(props.ingredientName) ?? cookingIngredientDisplay('en', props.ingredientName), sourceCkiId)
				: getSubstitutions(confirmedPantryName(props.ingredientName) ?? cookingIngredientDisplay('en', props.ingredientName))),
			getCookingPreferences(),
		])
			.then(([response, preferences]) => {
				if (!current || generation !== sequence.current) return
				if (
					!preferences.success ||
					!Array.isArray(preferences.data?.allergies) ||
					!Array.isArray(preferences.data?.dietaryRestrictions)
				)
					throw new Error('profile')
				setProfile(preferences.data)
				if (!response.success && response.statusCode !== 404)
					throw new Error('graph')
				const candidates = recipeModelCandidates(
					response.success && Array.isArray(response.data) ? response.data : [],
					{
						stepContext: step,
						recipeTitle: props.recipeTitle,
						locale,
						quantity: props.stepQuantity,
						unit: props.stepUnit,
					},
				)
				const options: Option[] = candidates
					.filter(
						item =>
							item.name.toLowerCase() !== props.ingredientName.toLowerCase(),
					)
					.map(item => ({
						name: item.name, origin: 'graph',
						candidateCkiId: response.data?.find(edge => edge.alternative.trim().toLowerCase() === item.name.toLowerCase())?.alternativeCkiId ?? undefined,
					}))
				const authored = getExplicitStepChoice(
					step,
					props.ingredientName,
				)?.alternative
				if (
					authored &&
					!options.some(
						item => item.name.toLowerCase() === authored.toLowerCase(),
					)
				)
					options.unshift({ name: authored, origin: 'recipe' })
				setGraph(options)
				setGraphState('ready')
			})
			.catch(() => {
				if (current && generation === sequence.current) setGraphState('error')
			})
		return () => {
			current = false
			sequence.current += 1
			pendingAI.current?.abort()
		}
	}, [open, scope, revision]) // scope binds pending work to the account, recipe and step

	const options: Option[] = aiResult
		? aiResult.substitutions
				.slice(0, 3)
				.map(ai => ({ name: ai.name, origin: 'ai', ai }))
		: graph
	const policyNames = [
		...new Set([
			props.ingredientName,
			...graph.map(item => item.name),
			...options.map(item => item.name),
		]),
	]
	const policyInput = {
		original: props.ingredientName,
		candidates: policyNames,
		recipeId: props.recipeId,
		stepNumber: props.stepNumber,
		step,
		recipeTitle: props.recipeTitle,
		quantity: props.stepQuantity,
		unit: props.stepUnit,
		profileRevision: revision,
		additionalAllergens: profile?.allergies,
		dietaryTags: profile?.dietaryRestrictions,
	}
	const policies = useIngredientPolicies(
		open && profile && graphState === 'ready' ? policyInput : undefined,
	)
	const currentPolicies = { ...policies.results, ...rechecked }
	const recipeMeasure = currentPolicies[props.ingredientName]?.quantityContext
	const hasRecipeMeasure =
		recipeMeasure?.status?.startsWith('authored_') ||
		recipeMeasure?.status === 'recipe_total_unique_step_use'
	const inputQuantity =
		props.stepQuantity ?? (hasRecipeMeasure ? recipeMeasure?.quantity : null)
	const inputUnit =
		props.stepUnit || (hasRecipeMeasure ? recipeMeasure?.unit : '')
	const policyFor = (name: string): IngredientPolicyState => ({
		result: currentPolicies[name],
		loading: policies.loading,
		unavailable: policies.unavailable,
		setAnswers: answers => policies.setAnswers(name, answers),
		hasAnswers: Boolean(policies.answers[name]),
		answerScope: policies.scope,
	})
	const validForStep = (name: string) =>
		!hasBatterLiquidConflict(props.ingredientName, name, step)
	const graphUsable = graph.some(
		item =>
			currentPolicies[item.name]?.allergenAssessment.decision ===
				'allow_bounded' &&
            currentPolicies[item.name]?.allergenAssessment.selectionPolicy?.mode === 'eligible' && validForStep(item.name),
	)
	const checking = graphState === 'loading' || policies.loading
	const aiDisabled =
		checking ||
		graphState !== 'ready' ||
		!profile ||
		policies.unavailable ||
		graphUsable ||
		aiLoading ||
		saving ||
		!canChoose

	async function askAI(
		pantry: string,
		state: string,
		measure?: { quantity: string; unit: string },
	) {
		if (aiDisabled) return
		const generation = sequence.current
		const controller = new AbortController()
		pendingAI.current?.abort()
		pendingAI.current = controller
		setAILoading(true)
		setError('')
		try {
			const result = await suggestCookContext(
				{
					ingredient: props.ingredientName,
					recipeTitle: props.recipeTitle,
					currentStep: step,
					pantryContext: pantry,
					cookState: state,
					quantity: inputQuantity ?? measure?.quantity,
					unit: inputUnit || measure?.unit,
					sessionId: props.sessionId,
					locale,
				},
				controller.signal,
			)
			if (controller.signal.aborted || generation !== sequence.current) return
			setAIResult(result)
			setSelected(null)
			setContextOpen(false)
		} catch {
			if (!controller.signal.aborted && generation === sequence.current)
				setError(
					vi
						? 'AI chưa trả được gợi ý. Bạn có thể thử lại; các kết quả từ đồ thị vẫn được giữ.'
						: 'AI is unavailable. You can retry; saved graph results are retained.',
				)
		} finally {
			if (generation === sequence.current) setAILoading(false)
		}
	}

	async function choose(option: Option) {
		const known = currentPolicies[option.name]?.allergenAssessment
		if (
			saving ||
			!canChoose ||
			!known ||
			known.selectionPolicy?.mode === 'locked' ||
            (known.decision === 'unknown' && (!manualReview(known) || !props.onUserChoice)) ||
            known.decision === 'blocked' ||
			option.ai?.policy.allergenAssessment.selectionPolicy?.mode === 'locked' ||
            option.ai?.policy.allergenAssessment.decision === 'blocked' ||
			!validForStep(option.name)
		)
			return
		const generation = sequence.current
		setSaving(true)
		setError('')
		try {
            if (known.decision === 'unknown') {
                // Only a backend-bound manual choice may be queued; revalidate again when applied.
                // An AI mixture needs full component evidence, not a manual check of its title alone.
                if (option.ai || !props.onUserChoice || !await policies.recheck(option.name, manualReview)) return
                if (generation !== sequence.current) return
                const recorded = props.onUserChoice(option.name,
                    vi ? 'Tự chọn · Chưa xác minh dị ứng' : 'Manual choice · Allergens unverified',
                    policies.manualCheckForSave(option.name))
                if (recorded) { setOpen(false); props.onReturnToStep?.() }
                return
            }
			// Read the saved profile again immediately before accepting, including every AI mixture component.
			const candidates = [
				...new Set([option.name, ...(option.ai?.aiGuidance.components ?? [])]),
			]
			const response = await api.post(
				'/api/v1/knowledge/ingredient-policy/evaluate',
				{
					...policyInput,
					candidates,
					locale,
					clarifications: policies.answers,
				},
			)
			if (generation !== sequence.current) return
			const rows = response.data?.data?.results as
				| IngredientPolicyResult[]
				| undefined
			if (
				!response.data?.success ||
				!Array.isArray(rows) ||
				rows.length !== candidates.length ||
				!candidates.every(
					name =>
						rows.filter(
							row =>
								row.original === props.ingredientName &&
								row.candidate === name &&
								isBackendAllergenAssessment(row.allergenAssessment),
						).length === 1,
				) ||
				rows.some(row => row.allergenAssessment.decision !== 'allow_bounded' || row.allergenAssessment.selectionPolicy?.mode !== 'eligible')
			) {
				setError(
					vi
						? 'Không thể chọn. Kết quả dị ứng đã thay đổi hoặc chưa đối chiếu được hồ sơ. Hãy kiểm tra lại.'
						: 'Cannot select. The allergy check changed or the profile could not be verified. Please review it.',
				)
				const blockedRow = rows?.find(
					row => row.allergenAssessment?.decision === 'blocked',
				)
				if (blockedRow && rows?.[0])
					setRechecked(previous => ({
						...previous,
						[option.name]: {
							...rows[0],
							allergenAssessment: blockedRow.allergenAssessment,
						},
					}))
				return
			}
			// Keep the existing feedback and current-step persistence contract.
			const recorded = await props.onChoice(
				'accept',
				option.name,
				option.ai?.candidateReceipt,
				option.ai?.suggestionId,
				undefined,
			)
			if (generation !== sequence.current) return
			if (recorded) {
				setOpen(false)
				props.onReturnToStep?.()
			} else
				setError(
					vi
						? 'Chưa lưu được lựa chọn. Hãy thử lại.'
						: 'Could not save your choice. Please retry.',
				)
		} catch {
			if (generation === sequence.current)
				setError(
					vi
						? 'Chưa đối chiếu được hồ sơ dị ứng. Hãy thử lại trước khi chọn.'
						: 'Could not recheck the saved allergy profile. Retry before choosing.',
				)
		} finally {
			if (generation === sequence.current) setSaving(false)
		}
	}

	return (
		<Dialog
			open={open}
			onOpenChange={value => {
				if (saving) return
				if (value) {
					setGraphState('loading')
					setProfile(null)
					setGraph([])
					setAIResult(null)
				}
				setOpen(value)
			}}
		>
			<DialogTrigger asChild>
				<button
					type='button'
					aria-label={t('findSubstituteForIngredient', {
						ingredient: display(props.ingredientName),
					})}
					className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand/10 focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<ArrowLeftRight className='size-3.5' aria-hidden='true' />
					{t('findSubstitute')}
				</button>
			</DialogTrigger>
			<DialogContent
				showClose={false}
				overlayClassName='bg-black/60'
				className='flex h-[min(84dvh,46rem)] w-[calc(100%-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border-border-subtle bg-bg-card p-0 shadow-modal data-[state=open]:animate-none data-[state=closed]:animate-none'
			>
				<header className='flex shrink-0 items-start justify-between gap-4 border-b border-border-subtle px-5 py-4'>
					<div>
						<DialogTitle className='text-lg font-bold'>
							{vi
								? `Thay ${display(props.ingredientName)}`
								: `Replace ${display(props.ingredientName)}`}
						</DialogTitle>
						<DialogDescription className='mt-1'>
							{props.recipeTitle} · {vi ? 'Bước' : 'Step'} {props.stepNumber}
						</DialogDescription>
					</div>
					<button
						type='button'
						aria-label={vi ? 'Đóng' : 'Close'}
						disabled={saving}
						onClick={() => setOpen(false)}
						className='flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-bg-elevated'
					>
						<X className='size-5' />
					</button>
				</header>
				<div
					className='min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 [scrollbar-gutter:stable]'
					data-testid='cook-swap-scroll'
				>
					{checking && (
						<p
							role='status'
							className='flex items-center gap-2 py-3 text-sm text-text-secondary'
						>
							<Loader2 className='size-4 animate-spin' />
							{vi
								? 'Đang tra đồ thị và đối chiếu dị ứng…'
								: 'Checking the graph and allergy profile…'}
						</p>
					)}
					{(graphState === 'error' || policies.unavailable) && (
						<div
							role='alert'
							className='space-y-2 rounded-xl border border-warning/40 p-3 text-sm'
						>
							<p>
								{vi
									? 'Chưa đọc được đồ thị hoặc hồ sơ dị ứng. Thử lại để đối chiếu trước khi chọn.'
									: 'Could not read the graph or allergy profile. Retry before choosing.'}
							</p>
							<button
								type='button'
								onClick={() => setRevision(value => value + 1)}
								className='font-semibold text-brand'
							>
								{vi ? 'Thử lại' : 'Retry'}
							</button>
						</div>
					)}
					{!canChoose && (
						<p className='rounded-lg bg-warning/10 p-3 text-sm'>
							{vi
								? 'Chuyển đến bước này trong trình nấu để chọn nguyên liệu thay thế.'
								: 'Go to this step in the cooking player before selecting a replacement.'}
						</p>
					)}
					{aiResult?.pantryAssessment.map((item, index) => (
						<p
							key={index}
							className={cn(
								'rounded-xl border p-3 text-sm',
								item.suitable ? 'border-border-subtle' : 'border-warning/40',
							)}
						>
							<strong>{display(item.name)}</strong> · {item.reason}
						</p>
					))}
					{!checking && graphState === 'ready' && !options.length && (
						<p className='text-sm text-text-secondary'>
							{aiResult?.message ||
								(vi
									? 'Chưa có lựa chọn phù hợp trong dữ liệu đã lưu. Bạn có thể nhờ AI xem thêm theo ngữ cảnh.'
									: 'No suitable saved options. You can ask AI to consider your cooking context.')}
						</p>
					)}
					<div className='space-y-3'>
						{options.map(option => {
							const state = policyFor(option.name)
							const assessment = state.result?.allergenAssessment
							const blocked =
								assessment?.decision === 'blocked' ||
								option.ai?.policy.allergenAssessment.decision === 'blocked' ||
								!validForStep(option.name)
							const unknown =
								!assessment ||
								assessment.decision === 'unknown' ||
								option.ai?.policy.allergenAssessment.decision === 'unknown'
                            const selectionLocked = !assessment ||
                                (assessment.decision === 'allow_bounded'
                                    ? assessment.selectionPolicy?.mode !== 'eligible'
                                    : !manualReview(assessment) || !props.onUserChoice || !!option.ai) ||
                                option.ai?.policy.allergenAssessment.selectionPolicy?.mode === 'locked'
                            const expanded = selected === option.name
							return (
								<article
									key={option.name}
									className={cn(
										'overflow-hidden rounded-xl border',
										blocked
											? 'border-error/40'
											: unknown
												? 'border-warning/40'
												: 'border-success/40',
									)}
									data-testid='cook-swap-option'
									data-origin={option.origin}
									data-decision={
										blocked ? 'blocked' : unknown ? 'unknown' : 'allow_bounded'
									}
								>
									<button
										type='button'
										aria-expanded={expanded}
										className='flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left'
										onClick={() => setSelected(expanded ? null : option.name)}
									>
										<span>
											<strong className='block text-base'>
												{display(option.name)}
											</strong>
											<span className='text-xs text-text-secondary'>
												{option.origin === 'ai'
													? vi
														? 'AI đề xuất'
														: 'AI suggestion'
													: option.origin === 'recipe'
														? vi
															? 'Ghi trong công thức'
															: 'Listed in the recipe'
														: vi
															? 'Từ đồ thị nguyên liệu'
															: 'From the ingredient graph'}
											</span>
										</span>
										<span
											className={cn(
												'shrink-0 rounded-full px-2 py-1 text-xs font-medium',
												blocked
													? 'bg-error/10 text-error'
													: unknown
														? 'bg-warning/10 text-warning'
														: 'bg-success/10 text-success',
											)}
										>
											{blocked
												? vi
													? 'Bị chặn'
													: 'Blocked'
												: unknown
													? vi
														? 'Cần kiểm tra'
														: 'Needs review'
													: vi
														? 'Chưa thấy trùng dị ứng'
														: 'No recorded allergy match'}
										</span>
									</button>
									{expanded && (
										<div className='space-y-3 border-t border-border-subtle px-4 py-4'>
											{option.ai?.reason && (
												<p className='text-sm'>{option.ai.reason}</p>
											)}
											{!validForStep(option.name) && (
												<p role='status' className='text-sm text-error'>
													{vi
														? 'Chưa phù hợp với thao tác hoặc dạng nguyên liệu trong bước này.'
														: 'Does not match the cooking action or ingredient form in this step.'}
												</p>
											)}
											{blocked ? (
												<BackendAllergenAssessmentView
													assessment={assessment}
													loading={state.loading}
													unavailable={state.unavailable}
												/>
											) : (
												<SwapDetails option={option} state={state} vi={vi} />
											)}
											<SubstitutionNutrition
												originalIngredient={props.ingredientName}
												candidateIngredient={option.name}
									originalCkiId={sourceCkiId}
						candidateCkiId={option.candidateCkiId}
												context={step}
												ingredientAmount={inputQuantity != null ? `${inputQuantity} ${inputUnit || ''}`.trim() : undefined}
											/>
											{unknown && !blocked && (
												<p className='rounded-lg bg-warning/10 p-3 text-sm'>
													{vi
														? 'Hệ thống chưa rõ đầy đủ thành phần dị ứng. Bạn nên tìm hiểu kỹ và kiểm tra nhãn trước khi dùng.'
														: 'The full allergen composition is uncertain. Review the ingredient and package label before using it.'}
												</p>
											)}
											<button
												type='button'
												disabled={
													blocked || selectionLocked ||
													!assessment ||
													state.loading ||
													state.unavailable ||
													saving ||
													!canChoose
												}
												onClick={() => void choose(option)}
												className='min-h-11 w-full rounded-lg bg-brand px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:bg-bg-elevated disabled:text-text-muted'
											>
												{saving
													? vi
														? 'Đang kiểm tra và lưu…'
														: 'Checking and saving…'
													: blocked || selectionLocked
														? vi
															? 'Không thể chọn'
															: 'Cannot select'
														: vi
															? `Dùng ${display(option.name)}`
															: `Use ${display(option.name)}`}
											</button>
										</div>
									)}
								</article>
							)
						})}
					</div>
					{error && (
						<p
							role='alert'
							className='rounded-lg border border-warning/40 p-3 text-sm'
						>
							{error}
						</p>
					)}
				</div>
				<footer className='shrink-0 space-y-2 border-t border-border-subtle px-5 py-3'>
					<button
						type='button'
						disabled={aiDisabled}
						onClick={() => setContextOpen(value => !value)}
						aria-expanded={contextOpen && !graphUsable}
						data-testid='cook-ai-button'
						className='flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 font-semibold text-white disabled:cursor-not-allowed disabled:bg-bg-elevated disabled:text-text-muted'
					>
						<Sparkles className='size-4' />
						{aiLoading
							? vi
								? 'AI đang xem ngữ cảnh…'
								: 'AI is considering the context…'
							: vi
								? 'Nhờ AI gợi ý'
								: 'Ask AI for suggestions'}
					</button>
					<p className='text-center text-xs text-text-secondary'>
						{graphUsable
							? vi
								? 'Đã có lựa chọn từ dữ liệu đã lưu. Chọn ở trên để xem lượng và cách dùng.'
								: 'Saved options are available above with amounts and methods.'
							: vi
								? 'AI chỉ bổ sung khi dữ liệu đã lưu chưa có lựa chọn dùng được.'
								: 'AI helps when saved data has no usable option.'}
					</p>
					{contextOpen && !graphUsable && (
						<AIContextForm
							key={scope}
							busy={aiLoading}
							vi={vi}
							needsQuantity={inputQuantity == null || !inputUnit?.trim()}
							measureLabel={
								inputQuantity != null && inputUnit
									? `${inputQuantity} ${inputUnit}`
									: undefined
							}
							onSubmit={askAI}
						/>
					)}
				</footer>
			</DialogContent>
		</Dialog>
	)
}

function AIContextForm({
	busy,
	vi,
	needsQuantity,
	measureLabel,
	onSubmit,
}: {
	busy: boolean
	vi: boolean
	needsQuantity: boolean
	measureLabel?: string
	onSubmit: (
		pantry: string,
		state: string,
		measure?: { quantity: string; unit: string },
	) => Promise<void>
}) {
	const [pantry, setPantry] = useState('')
	const [state, setState] = useState('')
	const [quantity, setQuantity] = useState('')
	const [unit, setUnit] = useState('')
	return (
		<form
			className='max-h-[36dvh] space-y-2 overflow-y-auto pt-2 text-sm'
			onSubmit={event => {
				event.preventDefault()
				if (pantry.trim() && state.trim() && !busy)
					void onSubmit(pantry.trim(), state.trim(), {
						quantity: quantity.trim(),
						unit: unit.trim(),
					})
			}}
		>
			{measureLabel && (
				<p className='text-xs text-text-secondary'>
					{vi ? 'Lượng lấy từ công thức' : 'Amount from the recipe'} ·{' '}
					{measureLabel}
				</p>
			)}
			<label className='block'>
				{vi ? 'Bạn đang có gì để thay?' : 'What ingredients do you have?'}
				<textarea
					value={pantry}
					onChange={event => setPantry(event.target.value)}
					maxLength={400}
					rows={2}
					required
					disabled={busy}
					className='mt-1 w-full rounded-lg border border-border-subtle bg-bg-card p-2'
					placeholder={
						vi
							? 'Ví dụ tôi có tỏi, hành tím; không còn gừng.'
							: 'For example, garlic and shallots; no ginger left.'
					}
				/>
			</label>
			<label className='block'>
				{vi ? 'Bạn đã làm đến đâu?' : 'What have you done so far?'}
				<textarea
					value={state}
					onChange={event => setState(event.target.value)}
					maxLength={300}
					rows={2}
					required
					disabled={busy}
					className='mt-1 w-full rounded-lg border border-border-subtle bg-bg-card p-2'
				/>
			</label>
			{needsQuantity && (
				<div className='grid grid-cols-2 gap-2'>
					<label>
						{vi
							? 'Lượng nguyên liệu gốc (nếu biết)'
							: 'Original amount (if known)'}
						<input
							inputMode='decimal'
							value={quantity}
							maxLength={50}
							disabled={busy}
							onChange={event => setQuantity(event.target.value)}
							className='mt-1 w-full rounded-lg border border-border-subtle bg-bg-card p-2'
						/>
					</label>
					<label>
						{vi ? 'Đơn vị' : 'Unit'}
						<input
							value={unit}
							maxLength={40}
							disabled={busy}
							onChange={event => setUnit(event.target.value)}
							placeholder={vi ? 'g, ml, tép…' : 'g, ml, cloves…'}
							className='mt-1 w-full rounded-lg border border-border-subtle bg-bg-card p-2'
						/>
					</label>
				</div>
			)}
			<div className='flex gap-2'>
				<button
					type='button'
					disabled={busy}
					onClick={() =>
						setState(
							vi
								? 'Chưa trộn hay cho nguyên liệu vào.'
								: 'Nothing mixed or added yet.',
						)
					}
					className='min-h-10 flex-1 rounded-lg border border-border-subtle px-2'
				>
					{vi ? 'Chưa trộn gì' : 'Nothing mixed yet'}
				</button>
				<button
					type='submit'
					disabled={busy || !pantry.trim() || !state.trim()}
					className='min-h-10 flex-1 rounded-lg bg-brand px-2 font-semibold text-white disabled:bg-bg-elevated disabled:text-text-muted'
				>
					{vi ? 'Xem gợi ý AI' : 'Get AI suggestions'}
				</button>
			</div>
		</form>
	)
}

function SwapDetails({
	option,
	state,
	vi,
}: {
	option: Option
	state: IngredientPolicyState
	vi: boolean
}) {
	const guidance = state.result?.guidance
	const amountFromSource = Boolean(
		guidance?.amount &&
			[
				'verified_reference',
				'source_recipe_scale',
				'composition_estimate',
				'portion_estimate',
			].includes(guidance.ratioStatus),
	)
	const methodFromSource = Boolean(
		guidance?.method &&
			[
				'verified_reference',
				'scoped_recipe_example',
				'sourced_safety_endpoint',
				'source_limit',
			].includes(guidance.methodStatus) &&
			guidance.status !== 'withheld_by_allergen_policy',
	)
	const ai = option.ai?.aiGuidance
	const amount = amountFromSource ? guidance?.amount : ai?.amount
	const method = methodFromSource ? guidance?.method : ai?.method
	const links = (guidance?.sources ?? []).filter(source =>
		/^https:\/\//u.test(source.url),
	)
	return (
		<>
			<dl className='grid gap-3 sm:grid-cols-2'>
				<div className='rounded-lg bg-bg-elevated p-3'>
					<dt className='text-xs font-semibold text-text-secondary'>
						{vi ? 'Lượng dùng' : 'Amount'}
					</dt>
					<dd className='mt-1 text-sm leading-relaxed'>
						{amount ||
							ai?.amountReason ||
							(vi
								? 'Chưa đủ căn cứ tính lượng cho bước này.'
								: 'Insufficient evidence to calculate an amount for this step.')}
					</dd>
					{amount && (
						<p className='mt-2 text-xs text-text-secondary'>
							{amountFromSource
								? guidance?.ratioStatus === 'composition_estimate' ||
									guidance?.ratioStatus === 'portion_estimate'
									? vi
										? 'Ước tính backend từ dữ liệu có nguồn'
										: 'Backend estimate from sourced data'
									: vi
										? 'Theo nguồn đã đối chiếu'
										: 'From reviewed sources'
								: vi
									? 'AI ước tính, chưa được kiểm chứng'
									: 'AI estimate, not independently verified'}
						</p>
					)}
				</div>
				<div className='rounded-lg bg-bg-elevated p-3'>
					<dt className='text-xs font-semibold text-text-secondary'>
						{vi ? 'Cách dùng' : 'Method'}
					</dt>
					<dd className='mt-1 text-sm leading-relaxed'>
						{method ||
							(vi
								? 'Chưa có cách dùng được xác minh cho bước này.'
								: 'No verified method for this step.')}
					</dd>
					{method && (
						<p className='mt-2 text-xs text-text-secondary'>
							{methodFromSource
								? vi
									? 'Theo nguồn đã đối chiếu'
									: 'From reviewed sources'
								: vi
									? 'AI đề xuất, chưa được kiểm chứng'
									: 'AI suggestion, not independently verified'}
						</p>
					)}
				</div>
			</dl>
			<IngredientQuestions state={state} />
			<details className='rounded-lg border border-border-subtle px-3 py-2 text-sm'>
				<summary className='cursor-pointer font-medium'>
					{vi ? 'Dị ứng và nguồn' : 'Allergy checks and sources'}
				</summary>
				<div className='mt-3 space-y-2'>
					<BackendAllergenAssessmentView
						assessment={state.result?.allergenAssessment}
						loading={state.loading}
						unavailable={state.unavailable}
					/>
					{links.map(source => (
						<a
							key={source.url}
							href={source.url}
							target='_blank'
							rel='noopener noreferrer'
							className='block text-xs text-brand underline'
						>
							{source.title}
						</a>
					))}
					{option.origin === 'ai' && (
						<p className='text-xs text-text-secondary'>
							{vi
								? 'Lượng và cách dùng do AI đề xuất chưa được kiểm chứng. Bạn có thể mở so sánh dinh dưỡng USDA riêng bên dưới; đối chiếu này không xác minh gợi ý AI hay độ an toàn dị ứng.'
								: 'AI amounts and methods are unverified. USDA nutrition comparison is available separately below; it does not verify the AI suggestion or allergy safety.'}
						</p>
					)}
				</div>
			</details>
		</>
	)
}
