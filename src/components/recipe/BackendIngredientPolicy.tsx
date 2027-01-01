'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { api } from '@/lib/axios'
import { useAuthStore } from '@/store/authStore'
import {
	isBackendAllergenAssessment,
	type BackendAllergenAssessment,
	type PolicySource,
} from '@/lib/backend-allergen-assessment'
import { BackendAllergenAssessmentView } from './BackendAllergenAssessment'

import { IngredientQuestions } from './IngredientQuestions'
import { ExcludedIngredientOptions } from './IngredientEvidence'

export interface IngredientPolicyInput {
	additionalAllergens?: string[]
	dietaryTags?: string[]
	requireCrossContact?: boolean
	original: string
	candidate: string
	step?: string
	recipeTitle?: string
	quantity?: string | number | null
	unit?: string | null
	profileRevision?: number
	recipeId?: string
	stepNumber?: number
}
export interface IngredientPolicyResult {
	quantityContext?: { recipeInstruction?: string; status: string; quantity?: string | number | null; unit?: string }
	original: string
	candidate: string
	allergenAssessment: BackendAllergenAssessment
	guidance?: {
		status: string
		ratioStatus: string
		methodStatus: string
		questions?: { key: string; kind: string; label: string; options?: { value: string; label: string }[] }[]
		inputTrace?: { confirmed: Record<string, unknown> }
		evidence?: {field:string; claimId:string; sourceRef:string; url:string; locator:string; version:string; reviewedAt:string}[]
		basis?: string
		evidenceGaps?: string[]
		amountStatus: string
		amount: string | null
		method: string | null
		canAutoApply: boolean
		usesLlm?: boolean
		calculation?: {
			kind: string
			formula: string
			nutrientUnit?: string
			input: { quantity: number; unit: string; massG?: number }
			outputRangeG?: number[]
			convertedInput?: { quantity:number; unit:string }
			referenceInput?: { quantity:number; unit:string }
			scale?: number
			outputs?: { ingredient:string; quantity:number; unit:string }[]
			portionRecords?: { grams:number; unit?:string; modifier?:string; amount:number }[]
			referenceForms?: { fdcId: number; description: string; value: number }[]
		} | null
		missingInputs?: string[]
		sourceGuides?: { id: string; applicable: boolean; source: PolicySource; condition?: string; referenceAmount?: string | null; requiredOriginalTerms?: string[]; requiredCandidateTerms?: string[] }[]
		notes: string[]
		sources: PolicySource[]
	}
}
export interface IngredientPolicyState {
	setAnswers?: (answers: Record<string,string> | null) => void
	hasAnswers?: boolean
	answerScope?: string
	result?: IngredientPolicyResult
	loading: boolean
	unavailable: boolean
}
type BatchInput = Omit<IngredientPolicyInput, 'candidate'> & {
	candidates: string[]
}

async function fetchBoundPolicies(value: BatchInput, candidates: string[], locale: string,
	supplied: Record<string,Record<string,string>>, signal?: AbortSignal) {
	const rowsByName: Record<string,IngredientPolicyResult> = Object.create(null)
	const response = await api.post(
		'/api/v1/knowledge/ingredient-policy/evaluate',
		{
			original: value.original,
			clarifications: Object.fromEntries(candidates.filter(n => supplied[n]).map(n => [n,supplied[n]])),
			additionalAllergens: value.additionalAllergens,
			dietaryTags: value.dietaryTags,
			...(value.requireCrossContact ? {requireCrossContact:true} : {}),
			candidates,
			step: value.step ?? '',
			recipeTitle: value.recipeTitle ?? '',
			quantity: value.quantity ?? null,
			unit: value.unit ?? '',
			recipeId: value.recipeId,
			stepNumber: value.stepNumber,
			locale,
		},
		{ signal },
	)
	const rows = response.data?.data?.results as
		| IngredientPolicyResult[]
		| undefined
	if (
		response.data?.success !== true ||
		!Array.isArray(rows) ||
		rows.length !== candidates.length
	)
		throw new Error('Incomplete backend policy response')
	for (const row of rows) {
		if (
			row.original !== value.original ||
			!candidates.includes(row.candidate) ||
			rowsByName[row.candidate] ||
			!isBackendAllergenAssessment(row.allergenAssessment)
		)
			throw new Error('Unbound or incomplete backend allergen result')
		rowsByName[row.candidate] = { ...row, quantityContext: response.data.data.quantityContext }
	}
	return rowsByName
}

export function useIngredientPolicies(input?: BatchInput) {
	const locale = useLocale()
	const owner = useAuthStore(state => state.user?.userId)
	const flags = useAuthStore(state =>
		(state.user?.allergenFlags ?? []).join('|'),
	)
	const key = input
		? JSON.stringify({
				...input,
				candidates: [...new Set(input.candidates)].sort(),
			})
		: ''
	const scope = JSON.stringify([owner,flags,locale,key])
	const [entries,setEntries] = useState<{ scope: string; byCandidate: Record<string,Record<string,string>> }>({scope:'',byCandidate:{}})
	const answers = entries.scope === scope ? entries.byCandidate : {}
	const serializedAnswers = JSON.stringify(answers)
	const requestKey = JSON.stringify([scope,serializedAnswers])
	const setAnswers = (name: string, fields: Record<string,string> | null) => {
		setEntries(prev => {
			const byCandidate = {...(prev.scope === scope ? prev.byCandidate : {})}
			if (fields) byCandidate[name] = {...byCandidate[name], ...fields}
			else delete byCandidate[name]
			return {scope,byCandidate}
		})
	}
	const [state, setState] = useState<{
		requestKey?: string
		results?: Record<string, IngredientPolicyResult>
		loading: boolean
		unavailable: boolean
	}>({ loading: false, unavailable: false })
	useEffect(() => {
		if (!key || !owner) {
			setState({ loading: false, unavailable: false })
			return
		}
		const value: BatchInput = JSON.parse(key)
		if (!value.candidates.length) {
			setState({ requestKey, results: {}, loading: false, unavailable: false })
			return
		}
		const abort = new AbortController()
		let current = true
		setState({ loading: true, unavailable: false })
		void (async () => {
			const results: Record<string, IngredientPolicyResult> = {}
			for (let offset = 0; offset < value.candidates.length; offset += 100) {
				const candidates = value.candidates.slice(offset, offset + 100)
				const supplied = JSON.parse(serializedAnswers) as Record<string,Record<string,string>>
				Object.assign(results, await fetchBoundPolicies(value,candidates,locale,supplied,abort.signal))
			}
			if (current)
				setState({ requestKey, results, loading: false, unavailable: false })
		})().catch(() => {
			if (current) setState({ requestKey, loading: false, unavailable: true })
		})
		return () => {
			current = false
			abort.abort()
		}
	}, [key, owner, flags, locale, requestKey, serializedAnswers])
	const currentKey=useRef(requestKey)
	currentKey.current=requestKey
	useEffect(() => () => { currentKey.current='' },[])
	// A pending Cook Now choice can be applied several steps later. Re-read
	// the saved profile and compare the fully bound answer again at that point.
	const manualCheckForSave = (name: string) => {
		const prior = state.results?.[name]?.allergenAssessment
		const payload: BatchInput | undefined = key ? JSON.parse(key) : undefined
		return async () => {
			if (!owner || owner !== useAuthStore.getState().user?.userId || !payload ||
				!prior?.graphRevision || prior.selectionPolicy?.mode !== 'manual_confirmation') return false
			try {
				const result = (await fetchBoundPolicies(payload,[name],locale,answers))[name]?.allergenAssessment
				return !!result && result.decision === 'unknown' &&
					result.selectionPolicy?.mode === 'manual_confirmation' &&
					JSON.stringify(prior) === JSON.stringify(result) &&
					owner === useAuthStore.getState().user?.userId
			} catch { return false }
		}
	}
	const recheck=async (name:string,confirmUnknown?: (a:BackendAllergenAssessment)=>boolean) => {
		if (!key || !owner || !state.results?.[name]) return false
		try {
			const rows=await fetchBoundPolicies(JSON.parse(key),[name],locale,answers)
			if (currentKey.current!==requestKey) return false
			setState(prev=>prev.requestKey===requestKey ? {...prev,results:{...prev.results,...rows}} : prev)
			const fresh=rows[name]?.allergenAssessment
            const old=state.results?.[name]?.allergenAssessment
            if(confirmUnknown) return Boolean(fresh && old && old.decision==='unknown' && fresh.decision==='unknown' &&
                 fresh.selectionPolicy?.mode==='manual_confirmation' && JSON.stringify(old)===JSON.stringify(fresh) && confirmUnknown(fresh))
            return fresh?.decision === 'allow_bounded' && fresh.selectionPolicy?.mode === 'eligible'
		} catch {
			if (currentKey.current===requestKey) setState({requestKey,loading:false,unavailable:true})
			return false
		}
	}
	const fresh = state.requestKey === requestKey
	return {
		answers, setAnswers, scope, recheck, manualCheckForSave,
		results: fresh ? state.results : undefined,
		loading: state.loading || Boolean(key && owner && !fresh),
		unavailable: fresh && state.unavailable,
	}
}

export function useIngredientPolicy(
	input?: IngredientPolicyInput,
): IngredientPolicyState {
	const batch = useIngredientPolicies(
		input ? { ...input, candidates: [input.candidate] } : undefined,
	)
	return {
		setAnswers: input ? fields => batch.setAnswers(input.candidate,fields) : undefined,
		answerScope: batch.scope,
		hasAnswers: Boolean(input && batch.answers[input.candidate]),
		result: input ? batch.results?.[input.candidate] : undefined,
		loading: batch.loading,
		unavailable: batch.unavailable,
	}
}

export function PolicyAttribution({
	result,
	loading,
	unavailable,
}: IngredientPolicyState) {
	const vi = useLocale().startsWith('vi')
	const guide = result?.guidance
	return (
		<div
			className='mt-3 space-y-2 text-xs text-text-secondary'
			data-testid='backend-ingredient-policy'
			data-allergen-decision={result?.allergenAssessment.decision ?? 'unknown'}
			data-guidance-status={guide?.status ?? 'unavailable'}
		>
			<BackendAllergenAssessmentView
				assessment={result?.allergenAssessment}
				loading={loading}
				unavailable={unavailable}
			/>
			{guide && (
				<>
					<p>
						{[
							'legacy_ratio_unverified',
							'system_heuristic_unverified',
						].includes(guide.ratioStatus)
							? vi
								? 'Tỷ lệ mặc định của hệ thống — chưa được nguồn xác minh, không tự áp dụng.'
								: 'System fallback ratio — not source-verified; not applied automatically.'
							: guide.ratioStatus === 'verified_reference'
								? vi
									? 'Tỷ lệ có nguồn; chỉ áp dụng khi khớp dạng, bước nấu và đơn vị.'
									: 'Sourced ratio; applies only to matching forms, cooking jobs and units.'
								: guide.ratioStatus === 'composition_estimate'
									? vi
										? 'Ước tính backend từ thành phần USDA; chưa phải tỷ lệ nấu được kiểm chứng.'
										: 'Backend estimate from USDA composition; not a tested cooking conversion.'
									: guide.ratioStatus === 'portion_estimate'
										? vi
											? 'Ước tính giữ khối lượng phần ăn được; chưa xác minh vị, dinh dưỡng hay thời gian nấu tương đương.'
											: 'Edible-portion mass estimate; flavour, nutrition and cooking time are not established as equivalent.'
										: vi
									? 'Nguồn hiện có chưa xác minh tỷ lệ cho cặp này.'
									: 'Available sources do not establish a conversion for this pair.'}
					</p>
					{guide.methodStatus === 'system_procedure' && (
						<p>{vi ? 'Cách dùng là hướng dẫn dự phòng của hệ thống, chưa phải thao tác thay thế được nguồn kiểm chứng cho món này.' : 'Method is a system fallback procedure, not a source-tested replacement operation for this recipe.'}</p>
					)}
					{guide.calculation && (
						<details className='rounded-lg border border-border-subtle p-2' data-testid='backend-amount-calculation'>
							<summary className='cursor-pointer font-medium'>{vi ? 'Lượng này được tính thế nào?' : 'How was this amount calculated?'}</summary>
							<p className='mt-2'>{guide.calculation.input.quantity} {guide.calculation.input.unit}</p>
							<p>{guide.calculation.kind === 'melted_butter_volume' ? (vi?'113 g bơ = 8 thìa canh. Lượng dầu bằng ¾ thể tích bơ đã đun chảy.':'113 g butter = 8 tbsp. Use ¾ of the melted butter volume.')
                            : guide.calculation.kind==='product_volume' ? (vi?'Cùng thể tích cho đúng loại si rô đã chọn.':'Same volume for the selected syrup only.')
                            : guide.calculation.kind === 'source_recipe_scale'
								? vi ? 'Nhân công thức có nguồn theo lượng đầu vào đã xác định.' : 'Scale the sourced recipe by the measured input.'
								: guide.calculation.kind === 'edible_portion_mass'
									? vi ? 'Giữ khối lượng phần ăn được ở cùng trạng thái.' : 'Maintain edible mass in the same state.'
									: vi ? 'Lượng thay thế = gram nguyên liệu gốc × hàm lượng gốc ÷ hàm lượng thay thế.' : 'Replacement = original grams × original constituent ÷ replacement constituent.'}</p>
							{guide.calculation.convertedInput && guide.calculation.referenceInput && <p>
								{guide.calculation.convertedInput.quantity.toLocaleString(vi ? 'vi-VN' : 'en-US', {maximumFractionDigits:4})} {guide.calculation.convertedInput.unit} ÷ {guide.calculation.referenceInput.quantity} {guide.calculation.referenceInput.unit} = {guide.calculation.scale?.toLocaleString(vi ? 'vi-VN' : 'en-US', {maximumFractionDigits:4})} ×
							</p>}
							{guide.calculation.portionRecords?.map((r,i)=><p key={i}>{r.amount} {r.unit ?? r.modifier} = {r.grams} g</p>)}
							{guide.calculation.referenceForms?.map(row => <p key={row.fdcId}>{row.description}: {row.value} {guide.calculation?.nutrientUnit ?? (guide.calculation?.kind === 'sodium_balance' ? 'mg' : 'g')} / 100 g (FDC {row.fdcId})</p>)}
						</details>
					)}
					{guide.notes?.filter(Boolean).map((note, index) => (
						<p key={index}>{note}</p>
					))}
					{guide.sources?.length > 0 && (
						<details className='rounded-lg border border-border-subtle p-2'>
							<summary className='cursor-pointer font-medium'>
								{vi
									? 'Nguồn và giới hạn áp dụng'
									: 'Sources and applicability limits'}
							</summary>
							{guide.evidence?.map(fact => <p key={fact.claimId} className='mt-2' data-testid='rule-source-locator'>
								{fact.field==='amount' ? (vi?'Lượng dùng':'Amount') : (vi?'Cách dùng':'Method')} ·
								{' '}{fact.url.startsWith('https://') && <a className='text-brand underline' href={fact.url} target='_blank' rel='noopener noreferrer'>{fact.locator}</a>}
								{' · '}{fact.version} · {fact.reviewedAt}
							</p>)}
							<ul className='mt-2 space-y-1'>
								{guide.sources.map(
									source =>
										/^https:\/\//.test(source.url) && (
											<li key={source.url}>
												<a
													className='text-brand underline'
													href={source.url}
													target='_blank'
													rel='noopener noreferrer'
												>
													{source.title}
												</a>
											</li>
										),
								)}
							</ul>
						</details>
					)}
					{guide.sourceGuides?.some(row => !row.applicable) && (
						<details className='rounded-lg border border-border-subtle p-2'>
							<summary className='cursor-pointer font-medium'>{vi ? 'Tham chiếu cần khớp thêm điều kiện' : 'References needing further conditions'}</summary>
							{guide.sourceGuides.filter(row => !row.applicable).map(row => (
								<div key={row.id} className='mt-2 space-y-1'>
									{/^https:\/\//.test(row.source.url) && <a className='text-brand underline' href={row.source.url} target='_blank' rel='noopener noreferrer'>{row.source.title}</a>}
									{row.referenceAmount && <p>{row.referenceAmount}</p>}
									{row.condition && <p>{row.condition}</p>}
									{[...(row.requiredOriginalTerms ?? []), ...(row.requiredCandidateTerms ?? [])].length > 0 && <p>{vi ? 'Dạng/sản phẩm cần đối chiếu: ' : 'Form/product to verify: '}{[...(row.requiredOriginalTerms ?? []), ...(row.requiredCandidateTerms ?? [])].join(', ')}</p>}
								</div>
							))}
						</details>
					)}
				</>
			)}
		</div>
	)
}

export function BackendIngredientPolicy(input: IngredientPolicyInput) {
	const vi = useLocale().startsWith('vi')
	const state = useIngredientPolicy(input)
	const { result, loading, unavailable } = state
	if (result && result.allergenAssessment.decision !== 'allow_bounded')
		return <ExcludedIngredientOptions entries={[{ alternative: input.candidate, allergenAssessment: result.allergenAssessment }]}
			scope={state.answerScope} onAnswer={(_, fields) => state.setAnswers?.(fields)} />
	return (
		<section className='mt-3 space-y-2 rounded-lg border border-border-subtle p-3'>
			<IngredientQuestions key={state.answerScope} state={state} />
			{loading && (
				<p role='status' className='text-xs text-text-secondary'>
					{vi
						? 'Đang đối chiếu quy tắc backend…'
						: 'Checking backend ingredient rules…'}
				</p>
			)}
			{result?.guidance && (
				<dl className='grid gap-2 sm:grid-cols-2'>
					<div>
						<dt className='text-xs font-semibold'>
							{vi ? 'Lượng dùng' : 'Amount'}
						</dt>
						<dd className='mt-1 text-sm' data-testid='backend-policy-amount'>
							{result.guidance.amount ?? result.guidance.evidenceGaps?.[0]}
						</dd>
					</div>
					<div>
						<dt className='text-xs font-semibold'>
							{vi ? 'Cách dùng' : 'Method'}
						</dt>
						<dd className='mt-1 text-sm' data-testid='backend-policy-method'>
							{result.guidance.method}
						</dd>
					</div>
				</dl>
			)}
			<PolicyAttribution
				result={result}
				loading={loading}
				unavailable={unavailable}
			/>
		</section>
	)
}
