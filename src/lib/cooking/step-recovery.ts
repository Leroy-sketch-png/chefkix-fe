export type RecoveryStep = { step_index: number; instruction: string }
export type RecoveryProposal = { steps: RecoveryStep[]; summary: string }

export function collectRecoveryIngredients(
	full: ReadonlyArray<{ name: string }> | undefined,
	steps: ReadonlyArray<{ ingredients?: ReadonlyArray<{ name: string }> }>,
): string[] {
	const names = new Map<string, string>()
	for (const item of [
		...(full ?? []),
		...steps.flatMap(step => step.ingredients ?? []),
	]) {
		if (typeof item.name !== 'string') return ['']
		const name = item.name.trim()
		const key = name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')
		if (!names.has(key)) names.set(key, name)
	}
	return [...names.values()]
}

// Match the strict API model without dropping or truncating recipe facts.
export function validRecoveryContext(context: {
	recipeId?: string
	sessionId?: string
	currentIndex: number
	steps: ReadonlyArray<{ step_index: number; instruction: string }>
	ingredients: string[]
	allergenFlags: string[]
}): boolean {
	const text = (value: string | undefined, max: number) =>
		typeof value === 'string' && !!value.trim() && value.length <= max
	return (
		text(context.recipeId, 200) &&
		text(context.sessionId, 200) &&
		Number.isInteger(context.currentIndex) &&
		context.currentIndex >= 0 &&
		context.currentIndex < context.steps.length &&
		context.steps.length <= 40 &&
		context.steps.every(
			(step, index) =>
				step.step_index === index && text(step.instruction, 1200),
		) &&
		context.ingredients.length > 0 &&
		context.ingredients.length <= 100 &&
		context.ingredients.every(name => text(name, 200)) &&
		context.allergenFlags.length <= 100 &&
		context.allergenFlags.every(flag => text(flag, 200))
	)
}

export function parseRecoveryPantry(value: string): string[] | null {
	const names = value
		.split(',')
		.map(name => name.trim())
		.filter(Boolean)
	if (
		names.length > 60 ||
		names.some(name => name.length > 200) ||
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
		proposal.summary.length > 300 ||
		!Array.isArray(proposal.steps) ||
		!proposal.steps.length ||
		proposal.steps.length > Math.min(stepCount, 8)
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
			instruction.length > 1200 ||
			(steps.length > 0 && index <= steps[steps.length - 1].step_index)
		)
			return null
		seen.add(index)
		steps.push({ step_index: index, instruction: instruction.trim() })
	}
	return { steps, summary: proposal.summary.trim() }
}
