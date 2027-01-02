'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import dynamic from 'next/dynamic'

const NutritionComparison = dynamic(
	() => import('./USDAFoundationInlineDifference').then(module => module.USDAFoundationInlineDifference),
	{ ssr: false },
)

export function SubstitutionNutrition(props: {
	originalIngredient: string
	candidateIngredient: string
	context?: string
	ingredientAmount?: string
	originalCkiId?: string
	candidateCkiId?: string
}) {
	const vi = useLocale().startsWith('vi')
	const [open, setOpen] = useState(false)
	return (
		<details
			className='rounded-lg border border-border-subtle px-3 py-2 text-sm'
			onToggle={event => setOpen(event.currentTarget.open)}
		>
			<summary className='cursor-pointer font-medium'>
				{vi ? 'So sánh dinh dưỡng · USDA' : 'Compare nutrition · USDA'}
			</summary>
			{open && (
				<div className='mt-3 space-y-3'>
					<p className='text-xs text-text-secondary'>
						{vi
							? 'So sánh trên 100 g thực phẩm tham chiếu, không phải khẩu phần thay thế. Nếu chưa khớp đúng loại hoặc dạng, hãy chọn lại hồ sơ USDA. Dữ liệu thiếu không được tính là 0.'
							: 'Compare per 100 g of reference food, not the replacement serving. Choose the matching USDA food and form when needed. Missing data is not zero.'}
					</p>
					<NutritionComparison {...props} showFoodbEvidence={false} />
				</div>
			)}
		</details>
	)
}
