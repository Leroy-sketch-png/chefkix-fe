'use client'

import { hasBatterLiquidConflict } from '@/lib/cooking/batter-liquid-conflict'

import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import type { Ingredient, Step } from '@/lib/types/recipe'
import type { CookChoiceNote } from '@/store/cookingStore'
import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import type { SubstitutionFeedbackChoice } from '@/services/cookingSession'
import { CookingSubstitutionButton } from './CookingSubstitutionButton'
import { stepIngredientMeasure } from '@/lib/cooking/step-ingredient-measure'
import { getExplicitStepOption } from '@/lib/explicit-recipe-option'
import { CookChoiceAdjustmentSummary } from './CookChoiceAdjustmentSummary'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import { localizedStepText } from '@/lib/cooking/localized-step'
import {
	localizedRecipeIngredient,
	localizedRecipeTitle,
	localizedRecipeUnit,
} from '@/lib/recipe-localization'
import { getSavedUseIngredientDisplay } from '@/lib/saved-use-source-translation'
import { SavedUseSourceText } from './SavedUseSourceText'

interface FullIngredientListDialogProps {
	recipeId?: string
	open: boolean
	onOpenChange: (open: boolean) => void
	ingredients: Ingredient[]
	recipeTitle: string
	recipeDescription?: string
	sessionId?: string
	stepNumber?: number
	steps?: Step[]
	cookChoiceNotes?: CookChoiceNote[]
	onSubstitutionChoice?: (
		ingredientName: string,
		choice: SubstitutionFeedbackChoice,
		substituteIngredient?: string,
		candidateReceipt?: string,
		suggestionId?: string,
		modelNote?: string,
		stepNumber?: number,
		screenedPantry?: true,
	) => Promise<boolean>
	onUserChoice?: (
		ingredientName: string,
		substituteIngredient: string,
		stepNumber: number,
		savedUseContext?: string,
		verifySelection?: () => Promise<boolean>,
	) => boolean
}

export function FullIngredientListDialog({
	recipeId,
	open,
	onOpenChange,
	ingredients,
	recipeTitle,
	recipeDescription,
	sessionId,
	stepNumber,
	steps = [],
	cookChoiceNotes = [],
	onSubstitutionChoice,
	onUserChoice,
}: FullIngredientListDialogProps) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const [explicitStepTargets, setExplicitStepTargets] = useState<
		Record<string, number>
	>({})
	const recipeIngredientNames = ingredients.map(ingredient => ingredient.name)

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				overlayClassName='bg-black/55'
				className='flex max-h-[min(42rem,calc(100dvh-2rem))] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden bg-bg-card p-0 sm:max-w-xl'
			>
				<DialogHeader className='shrink-0 border-b border-border-subtle px-5 py-4 pr-16 text-left'>
					<div className='flex items-center gap-3'>
						<div className='grid size-10 shrink-0 place-items-center rounded-lg bg-bg-elevated text-text-secondary'>
							<ListChecks className='size-5' />
						</div>
						<div className='min-w-0'>
							<DialogTitle className='text-xl font-bold text-text-primary'>
								{t('allIngredients')}
							</DialogTitle>
							<DialogDescription className='mt-1'>
								{t('allIngredientsFor', {
									count: ingredients.length,
									recipe: localizedRecipeTitle(
										recipeTitle,
										locale,
										recipeDescription,
									),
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

				<div
					role='region'
					aria-label={t('allIngredients')}
					tabIndex={0}
					className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40'
				>
					{cookChoiceNotes.length > 0 && (
						<section
							aria-labelledby='cook-choice-session-list-title'
							className='my-4 space-y-3 rounded-lg border border-border-subtle bg-bg-elevated p-3'
							data-testid='cook-choice-session-list'
						>
							<div>
								<h3
									id='cook-choice-session-list-title'
									className='font-semibold text-text-primary'
								>
									{t('cookChoiceSessionListTitle')}
								</h3>
								<p className='mt-1 text-xs text-text-secondary'>
									{t('cookChoiceSessionListDisclosure')}
								</p>
							</div>
							{cookChoiceNotes.map(note => {
								const targetStep = steps.find(
									step => step.stepNumber === note.stepNumber,
								)
								const historyOnly = hasBatterLiquidConflict(
									note.originalIngredient,
									note.substituteIngredient,
									targetStep?.description,
								)
								return (
									<div
										key={`${note.stepNumber}:${note.originalIngredient}`}
										className='border-t border-border-subtle pt-2'
									>
										<p className='text-sm font-medium text-text-primary'>
											{t('stepLabel', { stepNumber: note.stepNumber })}
											{targetStep?.title ? ` · ${localizedStepText(targetStep.title, locale)}` : ''}
										</p>
										<p className='text-sm text-text-secondary'>
											{t(
												historyOnly
													? 'recordedBatterChoiceTitle'
													: 'cookChoiceActionInstruction',
												{
													substitute: getSavedUseIngredientDisplay(
														locale,
														note.substituteIngredient,
														key => t(key),
													),
													original: getSavedUseIngredientDisplay(
														locale,
														note.originalIngredient,
														key => t(key),
													),
												},
											)}
										</p>
										{historyOnly && (
											<p className='text-xs text-text-secondary'>
												{t('batterChoiceConflict')}
											</p>
										)}
										{!historyOnly && note.savedUseContext && (
											<div className='mt-2 rounded-lg border border-border-subtle bg-bg-card/60 p-3'>
												<p className='text-xs font-semibold text-text-secondary'>
													{t('savedUseContextLabel')}
												</p>
												<SavedUseSourceText
													value={note.savedUseContext}
													field='context'
													className='mt-1 text-sm text-text-secondary'
												/>
												<p className='mt-1 text-xs text-text-muted'>
													{t('savedUseContextDisclosure')}
												</p>
											</div>
										)}
										{!historyOnly && note.adjustment && (
											<CookChoiceAdjustmentSummary
												adjustment={note.adjustment}
												showTimerDisclosure
											/>
										)}
									</div>
								)
							})}
						</section>
					)}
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
								? (explicitStepTargets[ingredientKey] ??
									(matchingSteps.length === 0 ? stepNumber : undefined))
								: matchingSteps[0].stepNumber
							const targetStep = steps.find(
								candidate => candidate.stepNumber === targetStepNumber,
							)
							const authoredSteps =
								matchingSteps.length === 0 &&
								explicitStepTargets[ingredientKey] == null &&
								targetStep &&
								targetStep.stepNumber === stepNumber
									? steps.flatMap(step => {
											const quote = getExplicitStepOption(
												step.description,
												ingredient.name,
											)
											return quote
												? [{ stepNumber: step.stepNumber, quote }]
												: []
										})
									: []
							const authoredReference =
								authoredSteps.length === 1 &&
								authoredSteps[0].stepNumber !== targetStepNumber
									? authoredSteps[0]
									: undefined
							const amount = [
								ingredient.quantity,
								localizedRecipeUnit(ingredient.unit, locale, ingredient.name),
							]
								.map(value => value?.trim())
								.filter(Boolean)
								.join(' ')

							return (
								<li
									key={`${ingredient.name}-${index}`}
									className='grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-3'
								>
									<span className='min-w-0 font-medium text-text-primary'>
										{recipeDescription != null
											? localizedRecipeIngredient(
													recipeTitle,
													recipeDescription,
													ingredient.name,
													locale,
												)
											: cookingIngredientDisplay(locale, ingredient.name)}
									</span>
									<span className='text-right text-sm tabular-nums text-text-secondary'>
										{amount || t('quantityAsNeeded')}
									</span>
									<div className='col-span-2 flex min-w-0 flex-wrap items-center gap-2 [&>button]:text-text-secondary [&>button]:hover:bg-bg-hover'>
										{onSubstitutionChoice && requiresExplicitTarget && (
											<label className='min-w-0 text-xs text-text-secondary'>
												<span className='sr-only'>
													{t('chooseIngredientChoiceStep')}
												</span>
												<select
													aria-label={t('chooseIngredientChoiceStepFor', {
														ingredient: cookingIngredientDisplay(
															locale,
															ingredient.name,
														),
													})}
													className='min-h-9 max-w-full rounded-md border border-border-subtle bg-bg-card px-2 text-sm text-text-secondary'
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
															{candidate.title?.trim()
																? `: ${localizedStepText(candidate.title, locale)}`
																: ''}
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
														title: localizedStepText(targetStep.title ?? '', locale),
													})}
												</p>
											)}
										{onSubstitutionChoice && targetStep && (
											<CookingSubstitutionButton
												recipeId={recipeId}
												ingredientName={ingredient.name}
												ingredientIdentity={ingredient.identity}
												recipeAmount={amount || undefined}
												recipeQuantity={ingredient.quantity}
												recipeUnit={ingredient.unit}
												recipeTitle={recipeTitle}
												recipeDescription={recipeDescription}
												recipeIngredients={recipeIngredientNames}
												confirmCookInputs
												stepNumber={targetStep.stepNumber}
												stepContext={targetStep.description}
												stepTitle={targetStep.title}
												stepQuantity={
													stepIngredientMeasure(
														ingredient,
														steps,
														targetStep.stepNumber,
													)?.quantity
												}
												stepUnit={
													stepIngredientMeasure(
														ingredient,
														steps,
														targetStep.stepNumber,
													)?.unit
												}
												authoredReference={authoredReference}
												onReturnToStep={() => onOpenChange(false)}
												activeStepNumber={stepNumber}
												activeStepContext={
													steps.find(step => step.stepNumber === stepNumber)
														?.description
												}
												sessionId={sessionId}
												onChoice={(
													choice,
													substitute,
													candidateReceipt,
													suggestionId,
													modelNote,
													screenedPantry,
												) =>
													onSubstitutionChoice(
														ingredient.name,
														choice,
														substitute,
														candidateReceipt,
														suggestionId,
														modelNote,
														targetStep.stepNumber,
														screenedPantry,
													)
												}
												onUserChoice={
													onUserChoice
														? (substitute, savedUseContext, verifySelection) => {
																const queued = savedUseContext
																	? onUserChoice(
																			ingredient.name,
																			substitute,
																			targetStep.stepNumber,
																			savedUseContext,
																			...(verifySelection ? [verifySelection] as const : []),
																		)
																	: onUserChoice(
																			ingredient.name,
																			substitute,
																			targetStep.stepNumber,
																		)
																if (queued) onOpenChange(false)
																return queued
															}
														: undefined
												}
											/>
										)}
									</div>
								</li>
							)
						})}
					</ul>
				</div>
			</DialogContent>
		</Dialog>
	)
}
