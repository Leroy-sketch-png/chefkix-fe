export type RecoveryStep = { step_index: number; instruction: string }
export type RecoveryProposal = {
	immediate: string
	steps: RecoveryStep[]
	summary: string
}

// Keep exact accepted identities visible to the planner. Ambiguous mentions stay
// annotated rather than being rewritten by a partial or repeated match.
export function effectiveRecoveryInstruction(
	description: string,
	choices: ReadonlyArray<{ original: string; substitute: string }>,
): string {
	const key = (text: string) => text.normalize('NFC').trim().toLowerCase()
	const pattern = (text: string) =>
		new RegExp(
			`(?<![\\p{L}\\p{N}_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`,
			'giu',
		)
	let instruction = description
	for (const choice of choices) {
		if (!choice.original.trim() || !choice.substitute.trim()) continue
		if (
			choices.filter(other => key(other.original) === key(choice.original))
				.length !== 1
		)
			continue
		const original = pattern(choice.original)
		if (
			[...instruction.matchAll(original)].length === 1 &&
			!pattern(choice.substitute).test(instruction)
		)
			instruction = instruction.replace(original, () => choice.substitute)
	}
	return [
		instruction,
		...choices.map(
			choice =>
				`Existing cook choice: use ${choice.substitute} instead of ${choice.original}.`,
		),
	].join('\n')
}

export function recoverySessionFacts(
	completedSteps: number[] | undefined,
	currentIndex: number,
	remaining: number | undefined,
) {
	const completed = [
		...new Set(
			(completedSteps ?? []).filter(
				step => Number.isInteger(step) && step >= 1 && step <= currentIndex,
			),
		),
	]
		.sort((a, b) => a - b)
		.map(step => step - 1)
	return {
		...(completed.length ? { completed_step_indices: completed } : {}),
		timer_remaining_seconds:
			typeof remaining === 'number' &&
			Number.isFinite(remaining) &&
			remaining > 0 &&
			remaining <= 86400
				? Math.floor(remaining)
				: null,
	}
}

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

// The current cue is separate from the recipe. Only future, unprotected
// instructions may be replaced by the same accepted proposal.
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
	const proposal = result.proposal as {
		immediate?: unknown
		steps?: unknown
		summary?: unknown
	}
	if (
		typeof proposal.immediate !== 'string' ||
		!proposal.immediate.trim() ||
		proposal.immediate.length > 1200 ||
		typeof proposal.summary !== 'string' ||
		!proposal.summary.trim() ||
		proposal.summary.length > 400 ||
		!Array.isArray(proposal.steps) ||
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
	return {
		immediate: proposal.immediate.trim(),
		steps,
		summary: proposal.summary.trim(),
	}
}
