import type { Recipe } from '@/lib/types/recipe'
import type { ReviewedRecoveryOffer } from '@/services/cookingSession'
import { localizedRecipeStep } from '@/lib/recipe-localization'
import type { RecoveryProposal } from './step-recovery'

export const reviewedDressingReport = (report: string) =>
	/^(?:(?:(?:nước )?[sx]ốt(?: trộn)?) (?:bị )?tách lớp(?: rồi)?|(?:the )?dressing (?:has )?separated)[.!]?$/iu.test(
		report.normalize('NFC').trim().replace(/\s+/gu, ' '),
	)

export function reviewedRecoveryVariants(
	recipe: Recipe,
	offer: ReviewedRecoveryOffer,
): Record<'en' | 'vi', RecoveryProposal> | null {
	const { currentStep, futureStep } = offer
	if (
		offer.intent !== 're_emulsify_dressing' ||
		!Number.isInteger(currentStep) ||
		currentStep < 1 ||
		futureStep !== currentStep + 1
	)
		return null
	const next = recipe.steps[futureStep - 1]
	if (
		recipe.steps[currentStep - 1]?.stepNumber !== currentStep ||
		next?.stepNumber !== futureStep ||
		!next.description?.trim()
	)
		return null
	const render = (locale: 'en' | 'vi'): RecoveryProposal => {
		const vi = locale === 'vi'
		const immediate = vi
			? 'Khuấy lại nước sốt trong cùng cốc, dùng lại dụng cụ vừa khuấy. Khi sốt hòa đều thì dừng, không thêm nguyên liệu.'
			: 'Whisk the dressing again in the same cup with the same utensil until evenly blended. Do not add ingredients.'
		const before = vi
			? 'Trước khi trộn, kiểm tra nước sốt còn hòa đều. Nếu lại tách lớp, khuấy lại trong cùng cốc.'
			: 'Check that the dressing is still blended. If it has separated again, re-whisk it in the same cup.'
		return {
			immediate,
			summary: vi
				? 'Chỉ điều chỉnh cách khuấy. Nếu chưa rõ về dị ứng hoặc tiếp xúc chéo, hãy dừng lại để kiểm tra.'
				: 'Whisking technique only. If an allergen or cross-contact is uncertain, stop and verify before continuing.',
			steps: [
				{ step_index: currentStep - 1, instruction: immediate },
				{
					step_index: futureStep - 1,
					instruction: `${before} ${localizedRecipeStep(recipe.title, recipe.description ?? '', next.description, locale)}`,
				},
			],
		}
	}
	return { en: render('en'), vi: render('vi') }
}
