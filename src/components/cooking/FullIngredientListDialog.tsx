'use client'

import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import type { Ingredient, Step } from '@/lib/types/recipe'
import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import type { SubstitutionFeedbackChoice } from '@/services/cookingSession'
import { CookingSubstitutionButton } from './CookingSubstitutionButton'

interface FullIngredientListDialogProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	ingredients: Ingredient[]
	recipeTitle: string
	sessionId?: string
	stepNumber?: number
	steps?: Step[]
	onSubstitutionChoice?: (
		ingredientName: string,
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		stepNumber?: number,
	) => Promise<boolean>
	onUserChoice?: (
		ingredientName: string,
		substituteIngredient: string,
		stepNumber: number,
	) => boolean
}

export function FullIngredientListDialog({
	open,
	onOpenChange,
	ingredients,
	recipeTitle,
	sessionId,
	stepNumber,
	steps = [],
	onSubstitutionChoice,
	onUserChoice,
}: FullIngredientListDialogProps) {
	const t = useTranslations('cooking')
	const [explicitStepTargets, setExplicitStepTargets] = useState<
		Record<string, number>
	>({})

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className='max-h-[min(42rem,calc(100vh-2rem))] overflow-hidden bg-bg-card p-0 sm:max-w-lg'>
				<DialogHeader className='border-b border-border-subtle px-6 py-5 pr-16 text-left'>
					<div className='flex items-center gap-3'>
						<div className='grid size-11 shrink-0 place-items-center rounded-lg border border-brand/20 bg-brand/10 text-brand'>
							<ListChecks className='size-5' />
						</div>
						<div className='min-w-0'>
							<DialogTitle className='text-xl font-bold text-text-primary'>
								{t('allIngredients')}
							</DialogTitle>
							<DialogDescription className='mt-1'>
								{t('allIngredientsFor', {
									count: ingredients.length,
									recipe: recipeTitle,
								})}
							</DialogDescription>
							{stepNumber != null && (
								<p className='mt-1 text-xs text-text-secondary'>
									{t('ingredientChoiceTargetDisclosure')}
								</p>
							)}
						</div>
					</div>
				</DialogHeader>

				<div className='overflow-y-auto px-6 pb-6'>
					<ul className='divide-y divide-border-subtle' role='list'>
						{ingredients.map((ingredient, index) => {
							const ingredientKey = `${ingredientIdentityKey(ingredient.name)}:${index}`
							const matchingSteps = steps.filter(step =>
								step.ingredients?.some(
									stepIngredient =>
										ingredientIdentityKey(stepIngredient.name) ===
										ingredientIdentityKey(ingredient.name),
								),
							)
							const requiresExplicitTarget = matchingSteps.length !== 1
							const targetStepNumber = requiresExplicitTarget
								? explicitStepTargets[ingredientKey]
								: matchingSteps[0].stepNumber
							const targetStep = steps.find(
								candidate => candidate.stepNumber === targetStepNumber,
							)
							const amount = [ingredient.quantity, ingredient.unit]
								.map(value => value?.trim())
								.filter(Boolean)
								.join(' ')

							return (
								<li
									key={`${ingredient.name}-${index}`}
									className='flex min-h-14 items-center justify-between gap-4 py-3'
								>
									<div className='flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3'>
										<span className='min-w-0 font-medium text-text-primary'>
											{ingredient.name}
										</span>
										{onSubstitutionChoice && requiresExplicitTarget && (
											<label className='flex min-w-0 flex-col gap-1 text-xs text-text-secondary'>
												<span>{t('chooseIngredientChoiceStep')}</span>
												<select
													aria-label={t('chooseIngredientChoiceStepFor', {
														ingredient: ingredient.name,
													})}
													className='min-h-10 rounded-lg border border-border bg-bg-card px-3 text-sm text-text-primary'
													value={targetStepNumber ?? ''}
													onChange={event =>
														setExplicitStepTargets(current => ({
															...current,
															[ingredientKey]: Number(event.target.value),
														}))
													}
												>
													<option value=''>
														{t('chooseIngredientChoiceStepPlaceholder')}
													</option>
													{steps.map(candidate => (
														<option
															key={candidate.stepNumber}
															value={candidate.stepNumber}
														>
															{t('stepLabel', {
																stepNumber: candidate.stepNumber,
															})}
															: {candidate.title}
														</option>
													))}
												</select>
											</label>
										)}
										{onSubstitutionChoice &&
											targetStep &&
											!requiresExplicitTarget && (
												<p className='text-xs text-text-secondary'>
													{t('ingredientChoiceMappedStep', {
														stepNumber: targetStep.stepNumber,
														title: targetStep.title,
													})}
												</p>
											)}
										{onSubstitutionChoice && targetStep && (
											<CookingSubstitutionButton
												ingredientName={ingredient.name}
												recipeTitle={recipeTitle}
												stepNumber={targetStep.stepNumber}
												stepContext={targetStep.description}
												sessionId={sessionId}
												onChoice={(
													choice,
													substitute,
													candidateReceipt,
													suggestionId,
												) =>
													onSubstitutionChoice(
														ingredient.name,
														choice,
														substitute,
														candidateReceipt,
														suggestionId,
														targetStep.stepNumber,
													)
												}
												onUserChoice={
													onUserChoice
														? substitute =>
																onUserChoice(
																	ingredient.name,
																	substitute,
																	targetStep.stepNumber,
																)
														: undefined
												}
											/>
										)}
									</div>
									<span className='shrink-0 text-right text-sm font-semibold tabular-nums text-text-secondary'>
										{amount || t('quantityAsNeeded')}
									</span>
								</li>
							)
						})}
					</ul>
				</div>
			</DialogContent>
		</Dialog>
	)
}
