import type { SwapGuidance } from './swap-guidance'

// Only reviewed guidance can supply a quantity or impact for an executable choice.
export function swapDecision(
	guidance: Pick<SwapGuidance, 'amount' | 'change' | 'action'> | null,
	state: { active: boolean; blocked: boolean; referenceOnly: boolean; screened: boolean },
) {
	if (!guidance || !state.active || state.blocked || state.referenceOnly) return null
	return {
		amount: guidance.amount,
		impact: guidance.change,
		action: guidance.action,
		// The existing screened acceptance path can propagate to eligible later steps.
		scope: state.screened ? 'eligible' as const : 'current' as const,
	}
}

export function swapDecisionCopy(locale: string) {
	return locale.toLowerCase().startsWith('vi')
		? {
			recommended: 'Gợi ý cho bước này',
			eligible: 'Áp dụng cho các bước còn lại phù hợp; có thể hoàn tác trong trình nấu.',
			current: 'Áp dụng cho bước hiện tại.',
		}
		: {
			recommended: 'Suggested for this step',
			eligible: 'Apply to eligible remaining steps. Undo is available in the cooking player.',
			current: 'Apply to this step.',
		}
}
