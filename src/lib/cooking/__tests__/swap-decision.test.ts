import { swapDecision, swapDecisionCopy } from '../swap-decision'

const guidance = {
	amount: '2 tablespoons',
	change: 'Softer texture',
	action: 'Mix gently',
	source: 'https://example.com',
}
const active = { active: true, blocked: false, referenceOnly: false, screened: true }

describe('swap decision', () => {
	it('uses only reviewed guidance and distinguishes propagation scope', () => {
		expect(swapDecision(guidance, active)).toEqual({
			amount: guidance.amount,
			impact: guidance.change,
			action: guidance.action,
			scope: 'eligible',
		})
		expect(swapDecision({ ...guidance, amount: null }, { ...active, screened: false }))
			.toMatchObject({ amount: null, scope: 'current' })
	})
	it('never recommends blocked, stale, reference-only or unsupported choices', () => {
		expect(swapDecision(null, active)).toBeNull()
		for (const state of [
			{ ...active, active: false },
			{ ...active, blocked: true },
			{ ...active, referenceOnly: true },
		]) expect(swapDecision(guidance, state)).toBeNull()
	})
	it('provides Vietnamese and English scope copy', () => {
		expect(swapDecisionCopy('vi-VN').eligible).toContain('hoàn tác')
		expect(swapDecisionCopy('en').eligible).toContain('eligible')
	})
})
