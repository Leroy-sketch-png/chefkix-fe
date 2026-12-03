'use client'

import { useLayoutEffect, useState } from 'react'
import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import type { Step } from '@/lib/types/recipe'
import type { PendingCookChoice } from '@/store/cookingStore'

/**
 * Binds a detail-page choice to the first step where it is offered in a cook.
 * Navigation must never silently change that destination.
 */
export function usePendingCookChoiceTargetStep(
	choice: PendingCookChoice | null,
	sessionId: string | undefined,
	currentStepNumber: number,
	recipeSteps: Step[] | undefined,
): number | null {
	const [target, setTarget] = useState<{
		identity: string
		stepNumber: number
	} | null>(null)
	const identity =
		choice && sessionId
			? JSON.stringify([
					sessionId,
					choice.recipeId,
					choice.ownerId,
					choice.originalIngredient,
					choice.substituteIngredient,
					choice.targetStepNumber ?? null,
					choice.context ?? '',
					choice.authoredVariation?.id ?? '',
				])
			: null

	useLayoutEffect(() => {
		setTarget(current => {
			if (!identity) return null
			if (current?.identity === identity) return current
			if (choice!.targetStepNumber != null) {
				const explicitlySelectedStep = recipeSteps?.find(
					step => step.stepNumber === choice!.targetStepNumber,
				)
				return {
					identity,
					stepNumber: explicitlySelectedStep?.stepNumber ?? null,
				}
			}
			const matchingSteps = recipeSteps?.filter(step =>
				step.ingredients?.some(
					ingredient =>
						ingredientIdentityKey(ingredient.name) ===
						ingredientIdentityKey(choice!.originalIngredient),
				),
			)
			return {
				identity,
				stepNumber:
					matchingSteps?.length === 1
						? matchingSteps[0].stepNumber
						: currentStepNumber,
			}
		})
	}, [identity, currentStepNumber, recipeSteps, choice])

	return target?.identity === identity ? target.stepNumber : null
}
