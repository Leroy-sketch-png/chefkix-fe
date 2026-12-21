export type RecoveryStep = { step_index: number; instruction: string }
export type RecoveryProposal = { steps: RecoveryStep[]; summary: string }

export function parseRecoveryPantry(value: string): string[] | null {
	const names = value
		.split(',')
		.map(name => name.trim())
		.filter(Boolean)
	if (
		names.length > 20 ||
		names.some(name => name.length > 100) ||
		new Set(names.map(name => name.toLocaleLowerCase())).size !== names.length
	)
		return null
	return names
}

// Only future, unambiguous edits may be presented for acceptance. Existing
// cook choices own their steps and must be changed through their own controls.
export function parseRecoveryProposal(
	value: unknown,
	currentIndex: number,
	stepCount: number,
	protectedIndices: ReadonlySet<number>,
): RecoveryProposal | 'abstain' | null {
	if (!value || typeof value !== 'object') return null
	const result = value as { status?: unknown; proposal?: unknown }
	if (result.status === 'abstain') return 'abstain'
	if (
		result.status !== 'proposed' ||
		!result.proposal ||
		typeof result.proposal !== 'object'
	)
		return null
	const proposal = result.proposal as { steps?: unknown; summary?: unknown }
	if (
		typeof proposal.summary !== 'string' ||
		!proposal.summary.trim() ||
		proposal.summary.length > 500 ||
		!Array.isArray(proposal.steps) ||
		!proposal.steps.length ||
		proposal.steps.length > stepCount
	)
		return null
	const seen = new Set<number>()
	const steps: RecoveryStep[] = []
	for (const item of proposal.steps) {
		if (!item || typeof item !== 'object') return null
		const { step_index: index, instruction } = item as Partial<RecoveryStep>
		if (
			typeof index !== 'number' ||
			!Number.isInteger(index) ||
			index <= currentIndex ||
			index >= stepCount ||
			seen.has(index) ||
			protectedIndices.has(index) ||
			typeof instruction !== 'string' ||
			!instruction.trim() ||
			instruction.length > 2000
		)
			return null
		seen.add(index)
		steps.push({ step_index: index, instruction: instruction.trim() })
	}
	return { steps, summary: proposal.summary.trim() }
}
