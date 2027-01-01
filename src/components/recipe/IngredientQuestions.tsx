'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import type { IngredientPolicyState } from './BackendIngredientPolicy'

export function IngredientQuestions({
	state,
}: {
	state: IngredientPolicyState
}) {
	const vi = useLocale().startsWith('vi')
	const [draft, setDraft] = useState<Record<string, string>>({})
	const questions = state.result?.guidance?.questions ?? []
	const confirmed = state.result?.guidance?.inputTrace?.confirmed ?? {}
	if (
		!state.setAnswers ||
		!state.result ||
		state.result.allergenAssessment.decision !== 'allow_bounded'
	)
		return null
	const source = state.result.quantityContext
	const fromRecipe =
		source?.status?.startsWith('authored_') ||
		source?.status === 'recipe_total_unique_step_use'
	const editable = Object.keys(confirmed).length > 0 || state.hasAnswers
	return (
		<div className='space-y-2 text-sm' data-testid='ingredient-clarification'>
			{source?.recipeInstruction && (
				<details>
					<summary className='cursor-pointer text-sm text-text-secondary'>
						{vi ? 'Xem bước nấu gốc' : 'View original step'}
					</summary>
					<p
						className='text-xs text-text-secondary'
						data-testid='recipe-method-source'
					>
						<strong>
							{vi
								? 'Cách nấu ghi trong bước gốc'
								: 'Original recipe instruction'}
						</strong>{' '}
						· {source.recipeInstruction}
					</p>
				</details>
			)}
			{fromRecipe && source?.quantity != null && (
				<p
					data-testid='recipe-measure-source'
					className='text-xs text-text-secondary'
				>
					{vi ? 'Lượng của bước trong công thức' : 'Recipe step amount'} ·{' '}
					{String(source.quantity)} {source.unit}
				</p>
			)}
			{questions.length > 0 && (
				<div className='rounded-lg border border-border-subtle p-3'>
					<div className='grid gap-2 sm:grid-cols-2'>
						{questions.map(q => (
							<label key={q.key} className='text-xs font-medium'>
								{q.label}
								{q.options ? (
									<select
										data-field={q.key}
										className='mt-1 w-full rounded border border-border-subtle bg-bg-card p-2'
										value={draft[q.key] ?? ''}
										onChange={e =>
											setDraft({ ...draft, [q.key]: e.target.value })
										}
									>
										<option value=''>{vi ? 'Chọn' : 'Choose'}</option>
										{q.options.map(o => (
											<option key={o.value} value={o.value}>
												{o.label}
											</option>
										))}
									</select>
								) : (
									<input
										data-field={q.key}
										inputMode='decimal'
										maxLength={30}
										className='mt-1 w-full rounded border border-border-subtle bg-bg-card p-2'
										value={draft[q.key] ?? ''}
										onChange={e =>
											setDraft({ ...draft, [q.key]: e.target.value })
										}
									/>
								)}
							</label>
						))}
					</div>
					<button
						type='button'
						className='mt-2 rounded-md bg-brand px-3 py-2 font-medium text-white disabled:opacity-50'
						disabled={!questions.some(q => draft[q.key]?.trim())}
						onClick={() => {
							state.setAnswers?.(
								Object.fromEntries(
									questions
										.filter(q => draft[q.key]?.trim())
										.map(q => [q.key, draft[q.key].trim()]),
								),
							)
							setDraft({})
						}}
					>
						{vi ? 'Tính lại' : 'Recalculate'}
					</button>
				</div>
			)}
			{editable && (
				<button
					className='text-xs text-brand underline'
					type='button'
					onClick={() => {
						setDraft({})
						state.setAnswers?.(null)
					}}
				>
					{vi ? 'Sửa thông tin đã bổ sung' : 'Edit supplied information'}
				</button>
			)}
		</div>
	)
}
