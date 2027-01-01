'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { useIngredientPolicy, type IngredientPolicyInput } from './BackendIngredientPolicy'
import { BackendAllergenAssessmentView } from './BackendAllergenAssessment'
import { ExcludedIngredientOptions } from './IngredientEvidence'
import { AllergenQuestions } from './AllergenQuestions'

type CheckContext = Omit<IngredientPolicyInput, 'candidate'>

/** A read-only check for the cook's own ingredient. Never adds a graph edge or a selectable substitute. */
export function CheckIngredientAllergens(context: CheckContext) {
	const vi = useLocale().startsWith('vi')
	const [draft, setDraft] = useState('')
	const [candidate, setCandidate] = useState('')
	const name = draft.trim().normalize('NFC')
	const policy = useIngredientPolicy(candidate ? { ...context, candidate } : undefined)
	const assessment = policy.result?.allergenAssessment
	const review = assessment?.clarification
	const canSubmit = name.length > 0 && name.length <= 200 && !policy.loading
	function check() {
		if (canSubmit) setCandidate(name)
	}
	return (
		<details className='my-2 rounded-lg border border-border-subtle p-3 text-sm' data-testid='check-own-ingredient'>
			<summary className='cursor-pointer font-medium'>
				{vi ? 'Kiểm tra dị ứng cho nguyên liệu khác' : 'Check another ingredient for allergens'}
			</summary>
			<p className='mt-2 text-xs text-text-secondary'>
				{vi ? 'Chỉ đối chiếu dị ứng. Công thức và danh sách gợi ý vẫn giữ nguyên.'
					: 'This only checks allergens. Your recipe and suggestions stay unchanged.'}
			</p>
			<div className='my-2 flex flex-wrap gap-2'>
				<input
					className='min-h-10 min-w-0 flex-1 rounded-md border border-border-subtle bg-bg-card px-3'
					aria-label={vi ? 'Tên nguyên liệu cần kiểm tra' : 'Ingredient to check'}
					placeholder={vi ? 'Ví dụ như hummus, đậu gà rang' : 'e.g. hummus, roasted chickpeas'}
					maxLength={200}
					value={draft}
					onChange={event => {
						setDraft(event.target.value)
						setCandidate('')
					}}
					onKeyDown={event => {
						if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
							event.preventDefault()
							event.stopPropagation()
							check()
						}
					}}
				/>
				<button type='button' className='min-h-10 rounded-md bg-brand px-3 font-semibold text-white disabled:opacity-50'
					disabled={!canSubmit || Boolean(candidate)} onClick={check}>
					{vi ? 'Kiểm tra' : 'Check'}
				</button>
			</div>
			{candidate && (assessment && assessment.decision !== 'allow_bounded' ? (
				<ExcludedIngredientOptions entries={[{alternative: candidate, allergenAssessment: assessment}]}
					scope={policy.answerScope} onAnswer={(_, fields) => policy.setAnswers?.(fields)} />
			) : (
				<div className='space-y-2'>
					{review && policy.setAnswers && <AllergenQuestions key={policy.answerScope}
						review={review} submit={policy.setAnswers} />}
					<BackendAllergenAssessmentView assessment={assessment} loading={policy.loading} unavailable={policy.unavailable} />
				</div>
			))}
		</details>
	)
}

