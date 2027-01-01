import type { RecoveryProposal } from './step-recovery'

// Display only: never alter the proposal used for identity, saving or replay.
// Providers sometimes append this generic invariant even when a step is edited.
const unchangedOnly = /^(?:the current and (?:the )?completed steps (?:are|remain) unchanged|current and completed steps (?:are|remain) unchanged|các bước hiện tại và (?:các bước )?đã hoàn thành (?:được giữ nguyên|không thay đổi)|bước hiện tại và (?:các bước )?đã hoàn thành (?:được giữ nguyên|không thay đổi))[.!。]?$/iu

export function recoveryDisplaySummary(
	proposal: RecoveryProposal,
	applicable: boolean,
): string {
	if (!applicable) return proposal.summary
	return proposal.summary
		.split(/(?<=[.!。])\s+/u)
		.filter(sentence => !unchangedOnly.test(sentence.trim()))
		.join(' ')
		.trim()
}
