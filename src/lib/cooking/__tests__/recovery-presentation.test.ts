import { recoveryDisplaySummary } from '../recovery-presentation'
import type { RecoveryProposal } from '../step-recovery'

const proposal = (summary: string, edited = true): RecoveryProposal => ({
	immediate: 'Keep the safety warning.',
	summary,
	steps: edited ? [{ step_index: 0, instruction: 'Adjusted instruction.' }] : [],
})

it.each([
	['The current and completed steps are unchanged.', 'Check the seal.'],
	['Các bước hiện tại và đã hoàn thành được giữ nguyên.', 'Không nếm nhân sống.'],
])('hides only the contradictory generic sentence %s for an edited plan', (generic, safety) => {
	const original = proposal(generic + ' ' + safety)
	expect(recoveryDisplaySummary(original, true)).toBe(safety)
	expect(original.summary).toBe(generic + ' ' + safety)
	expect(recoveryDisplaySummary(proposal(generic, false), true)).toBe('')
	expect(recoveryDisplaySummary(proposal(generic, false), false)).toBe(generic)
})

it('retains specific scope and safety advice for edited plans', () => {
	const summary = 'Only the later salt addition is omitted; completed steps are unchanged.'
	expect(recoveryDisplaySummary(proposal(summary), true)).toBe(summary)
})
