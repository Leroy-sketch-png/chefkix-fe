import type { Recipe } from '@/lib/types/recipe'
import type {
	CookingRecoveryDecision,
	CookingRecoveryIntent,
} from '@/services/cookingSession'
import {
	confirmedUnseasonedSupplies,
	acceptedSimulation,
	recoveryProposalFromSimulation,
	type DeterministicRecoveryContext,
	type RecoveryProposal,
} from './step-recovery'

type Choice = Pick<
	CookingRecoveryDecision,
	'currentStep' | 'intent' | 'supplyIndexes' | 'supplyQualifiers'
>

// Same length-prefixed source fields as RecoveryRecipe.from. Never hash translated or adjusted text.
export async function recoveryRecipeRevision(recipe: Recipe) {
	const fields = [recipe.id]
	for (const ingredient of recipe.fullIngredientList ?? [])
		fields.push('ingredient', ingredient.name)
	for (const step of recipe.steps ?? []) {
		fields.push('step', String(step.stepNumber), step.description)
		for (const ingredient of step.ingredients ?? [])
			fields.push('ingredient', ingredient.name)
	}
	const bytes = new TextEncoder().encode(
		fields.map(value => value.length + ':' + value).join(''),
	)
	return Array.from(
		new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
		n => n.toString(16).padStart(2, '0'),
	).join('')
}

const intents: CookingRecoveryIntent[] = [
	'oversalted',
	'liquid_thin',
	'liquid_thick',
	'dry_dough',
	'early_grainy_cream',
]

export function replayChoice(
	context: DeterministicRecoveryContext,
	choice: Choice,
) {
	const {
		currentStep,
		intent,
		supplyIndexes: indexes,
		supplyQualifiers: qualifiers,
	} = choice
	const currentIndex = currentStep - 1
	if (
		!Number.isInteger(currentStep) ||
		currentStep < 1 ||
		currentStep > context.steps.length ||
		context.protectedIndices?.size ||
		context.allergenFlags.length ||
		intent === 're_emulsify_dressing' || // Reviewed actions replay only through their server-bound offer.
		!intents.includes(intent) ||
		!Array.isArray(indexes) ||
		!Array.isArray(qualifiers) ||
		indexes.length !== qualifiers.length ||
		!indexes.length ||
		indexes.length > 10 ||
		new Set(indexes).size !== indexes.length ||
		indexes.some(
			i => !Number.isInteger(i) || i < 0 || i > 100 || !context.ingredients[i],
		)
	)
		return null
	const filling = qualifiers.every(q => q === 'unseasoned')
	if (filling ? intent !== 'oversalted' : !qualifiers.every(q => q === 'exact'))
		return null
	const confirmedAvailable = indexes.map(
		i => (filling ? 'unseasoned ' : '') + context.ingredients[i],
	)
	const simulation = acceptedSimulation(
		{ ...context, currentIndex, confirmedAvailable },
		intent,
		filling,
	)
	if (
		!simulation ||
		!simulation.actions.some(a =>
			filling ? a.kind === 'gradual_combine' : a.kind === 'job_guidance',
		)
	)
		return null
	if (
		filling &&
		confirmedUnseasonedSupplies(
			{ ...context, currentIndex, confirmedAvailable },
			context.steps[currentIndex].instruction,
		).length !== indexes.length
	)
		return null
	return recoveryProposalFromSimulation(simulation)
}

// Match the complete accepted action and all edits, not its summary or a guess from keywords.
export function identifyChoice(
	context: DeterministicRecoveryContext,
	proposal: RecoveryProposal,
) {
	const key = (s: string) =>
		s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
	const plan = (p: RecoveryProposal) =>
		JSON.stringify([
			key(p.immediate),
			p.steps.map(s => [s.step_index, key(s.instruction)]),
		])
	const inputs = context.confirmedAvailable ?? []
	const bases = confirmedUnseasonedSupplies(
		context,
		context.steps[context.currentIndex]?.instruction,
	)
	for (const filling of [true, false]) {
		const supplies = filling ? bases : inputs
		if (!supplies.length) continue
		const indexes = supplies.map(name =>
			context.ingredients.findIndex(i => key(i) === key(name)),
		)
		for (const intent of intents) {
			const choice: Choice = {
				currentStep: context.currentIndex + 1,
				intent,
				supplyIndexes: indexes,
				supplyQualifiers: indexes.map(() => (filling ? 'unseasoned' : 'exact')),
			}
			const en = replayChoice({ ...context, locale: 'en' }, choice)
			const vi = replayChoice({ ...context, locale: 'vi' }, choice)
			if (
				en &&
				vi &&
				(plan(en) === plan(proposal) || plan(vi) === plan(proposal))
			)
				return { choice, variants: { en, vi } }
		}
	}
	return null
}
