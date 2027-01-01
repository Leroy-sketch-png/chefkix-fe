'use client'

import { BackendIngredientPolicy } from '@/components/recipe/BackendIngredientPolicy'
import { CheckIngredientAllergens } from '@/components/recipe/CheckIngredientAllergens'
import { ExcludedIngredientOptions } from '@/components/recipe/IngredientEvidence'
import { isBackendAllergenAssessment } from '@/lib/backend-allergen-assessment'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'
import type { ScanStepContext } from './ScanRecipeStep'

/** Re-evaluate only graph rows with a backend question. Direct conflicts stay locked. */
export function ScanExcludedOptions({result, recipeStep, additionalAllergens = [], dietaryTags}: {
	result: PhotoSubstitutionResult
	recipeStep?: ScanStepContext
	additionalAllergens?: string[]
	dietaryTags?: string[]
}) {
	const fixed = []
	const interactive = []
	let requireCrossContact = false
	for (const row of result.excludedCandidates ?? []) {
		const assessment = row.allergenAssessment
		if (isBackendAllergenAssessment(assessment) && assessment.clarification?.needsCrossContact)
			requireCrossContact = true
		if (isBackendAllergenAssessment(assessment) && assessment.decision === 'unknown' && assessment.clarification) {
			interactive.push(<BackendIngredientPolicy key={row.alternative} original={result.sourceIngredient}
				candidate={row.alternative} {...recipeStep} dietaryTags={dietaryTags}
				requireCrossContact={assessment.clarification.needsCrossContact}
				additionalAllergens={Array.from(new Set([...additionalAllergens, ...(result.allergenConstraints ?? []),
					...assessment.profileAllergenFlags]))} />)
		} else fixed.push(row)
	}
	return <>
		<ExcludedIngredientOptions entries={fixed} />
		{interactive}
		<CheckIngredientAllergens original={result.sourceIngredient} {...recipeStep}
			additionalAllergens={Array.from(new Set([...additionalAllergens, ...(result.allergenConstraints ?? [])]))}
			dietaryTags={dietaryTags} requireCrossContact={requireCrossContact} />
	</>
}

