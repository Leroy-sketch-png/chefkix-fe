'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import type { BackendAllergenAssessment } from '@/lib/backend-allergen-assessment'

type Review = NonNullable<BackendAllergenAssessment['clarification']>

export function AllergenQuestions({ review, submit }: {
	review: Review
	submit: (answers: Record<string,string> | null) => void
}) {
	const vi = useLocale().startsWith('vi')
	const [draft,setDraft] = useState<Record<string,string>>({})
	const fromRecipe = [review.recipeForm, ...review.recipeComponents].filter(Boolean)
	const fields = review.questions
	const changed = fields.some(q => draft[q.key]?.trim())
	return <div className='mt-3 space-y-2 rounded-lg border border-border-subtle bg-bg-card p-3'
		data-testid='allergen-clarification'>
		{review.base.length > 0 && <p><strong>{vi?'Thành phần đã biết':'Known ingredients'}</strong> · {review.base.join(', ')}</p>}
		{fromRecipe.length > 0 && <p data-testid='allergen-recipe-source'><strong>{vi?'Từ bước nấu':'From recipe step'}</strong> · {fromRecipe.join(', ')}</p>}
		{review.declaredComponents.length > 0 && <p><strong>{vi?'Bạn đã bổ sung':'You added'}</strong> · {review.declaredComponents.join(', ')}</p>}
		{fields.map(q => <label key={q.key} className='block font-medium'>
			{q.label}
			{q.options ? <select data-field={q.key} className='mt-1 min-h-10 w-full rounded-md border border-border-subtle bg-bg-card p-2'
				value={draft[q.key] ?? ''} onChange={e => setDraft({...draft,[q.key]: e.target.value})}>
				<option value=''>{vi?'Chọn':'Choose'}</option>
				{q.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
			</select> : <textarea rows={2} maxLength={500} data-field={q.key}
				placeholder={vi?'Cách nhau bằng dấu phẩy. Ví dụ: tỏi, mè, dầu ô liu':'Separate with commas, e.g. garlic, sesame, olive oil'}
				className='mt-1 w-full rounded-md border border-border-subtle bg-bg-card p-2'
				value={draft[q.key] ?? review.answers[q.key] ?? ''}
				onChange={e => setDraft({...draft,[q.key]:e.target.value})}/>}
		</label>)}
		<p className='text-text-secondary'>{review.note}</p>
		{review.references?.length>0 && <details>
			<summary className='cursor-pointer text-text-secondary'>{vi?'Sản phẩm ví dụ · cần kiểm tra đúng nhãn của bạn':'Examples · check your own label'}</summary>
			{review.references.map(r => r.url.startsWith('https://') &&
				<a key={r.url} href={r.url} target='_blank' rel='noopener noreferrer' className='block py-1 text-brand underline'>{r.title}</a>)}
		</details>}
		<div className='flex flex-wrap items-center gap-3'>
			{fields.length>0 && <button type='button' data-testid='allergen-recheck' disabled={!changed}
				className='min-h-9 rounded-md bg-brand px-3 py-2 font-semibold text-white disabled:opacity-50'
				onClick={() => {
					const answers: Record<string,string> = {}
					for (const q of fields) {
						if (q.key in draft) answers[q.key] = draft[q.key].trim()
					}
					// A change to an ingredient list requires a new confirmation.
					if ('allergyExtras' in answers && !answers.allergyList && review.mode !== 'label')
						answers.allergyList = 'unknown'
					submit(answers)
				}}>{vi?'Đối chiếu lại':'Check again'}</button>}
			{Object.keys(review.answers).length>0 && <button type='button'
				className='font-medium text-brand underline' onClick={() => submit(null)}>
				{vi?'Nhập lại thông tin':'Reset details'}
			</button>}
		</div>
	</div>
}

