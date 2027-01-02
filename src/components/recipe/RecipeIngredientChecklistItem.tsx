'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { BookOpen, ChevronDown, Loader2, ShoppingCart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { IngredientCheck } from '@/components/cooking/IngredientCheck'
import { SavedUseSourceText } from '@/components/cooking/SavedUseSourceText'
import { SavedTechniqueEvidenceCard } from '@/components/cooking/SavedTechniqueEvidenceCard'
import type { Ingredient } from '@/lib/types/recipe'
import { graphCkiForLookup } from '@/lib/ingredient-identity'
import type { IngredientSubstitution } from '@/lib/types/search'
import { getSubstitutions } from '@/services/search'
import { SubstitutionButton } from './SubstitutionButton'
import { AllergenSafetyIndicator } from './AllergenSafetyIndicator'
import { resolveAllergenSafety } from '@/lib/allergen-safety'

function SavedUseChoiceActions({
	entry,
	selected,
	allergenFlags,
	onChoose,
	onClear,
}: {
	entry: IngredientSubstitution
	selected: boolean
	allergenFlags?: string[]
	onChoose: (alternative: string, context?: string) => void
	onClear?: () => void
}) {
	const t = useTranslations('cooking')
	const safety = resolveAllergenSafety(
		{
			name: entry.alternative,
			ratio: null,
			notes: '',
			confidenceScore: null,
		},
		allergenFlags,
	)

	return (
		<div className='mt-2 space-y-2'>
			<AllergenSafetyIndicator safety={safety} compact />
			<div className='flex flex-wrap items-center gap-2'>
				<button
					type='button'
					disabled={safety.status === 'blocked'}
					onClick={() => onChoose(entry.alternative, entry.context)}
					aria-pressed={selected}
					className='inline-flex min-h-10 items-center rounded-lg border border-border px-3 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					{selected
						? t('savedUseSelectedForCooking')
						: t('chooseSavedUseForCooking')}
				</button>
				{selected && onClear && (
					<button
						type='button'
						onClick={onClear}
						className='min-h-10 rounded-lg px-3 py-2 text-sm text-text-secondary underline underline-offset-2 hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('clearSavedUseChoice')}
					</button>
				)}
			</div>
		</div>
	)
}

interface RecipeIngredientChecklistItemProps {
	ingredient: Ingredient
	isChecked: boolean
	onToggle: () => void
	buyLink?: string
	recipeTitle: string
	displayName?: string
	displayUnit?: string
	recipeIngredients?: string[]
	onBuy: () => void
	selectedSavedUse?: string | null
	allergenFlags?: string[]
	onChooseSavedUse?: (alternative: string, context?: string) => void
	onClearSavedUse?: () => void
}

export function RecipeIngredientChecklistItem({
	ingredient,
	isChecked,
	onToggle,
	buyLink,
	recipeTitle,
	displayName,
	displayUnit,
	recipeIngredients,
	onBuy,
	selectedSavedUse = null,
	allergenFlags,
	onChooseSavedUse,
	onClearSavedUse,
}: RecipeIngredientChecklistItemProps) {
	const t = useTranslations('recipeDetail')
	const tc = useTranslations('cooking')
	const notesId = useId()
	const ingredientNameRef = useRef(ingredient.name)
	const requestGeneration = useRef(0)
	const [savedNotesOpen, setSavedNotesOpen] = useState(false)
	const [savedNotesLoading, setSavedNotesLoading] = useState(false)
	const [savedNotesError, setSavedNotesError] = useState(false)
	const [savedNotes, setSavedNotes] = useState<IngredientSubstitution[] | null>(
		null,
	)

	useEffect(
		() => () => {
			requestGeneration.current += 1
		},
		[],
	)
	useEffect(() => {
		if (ingredientNameRef.current === ingredient.name) return
		ingredientNameRef.current = ingredient.name
		requestGeneration.current += 1
		setSavedNotesOpen(false)
		setSavedNotesLoading(false)
		setSavedNotesError(false)
		setSavedNotes(null)
	}, [ingredient.name])

	const toggleSavedNotes = () => {
		if (savedNotesOpen) {
			setSavedNotesOpen(false)
			return
		}

		setSavedNotesOpen(true)
		if (savedNotes !== null || savedNotesLoading) return

		const generation = ++requestGeneration.current
		setSavedNotesLoading(true)
		setSavedNotesError(false)
		const ckiId = graphCkiForLookup(ingredient.identity)
		void (ckiId ? getSubstitutions(ingredient.name, ckiId) : getSubstitutions(ingredient.name))
			.then(response => {
				if (generation !== requestGeneration.current) return
				if (response.success && Array.isArray(response.data)) {
					setSavedNotes(response.data)
				} else {
					setSavedNotesError(true)
				}
			})
			.catch(() => {
				if (generation === requestGeneration.current) {
					setSavedNotesError(true)
				}
			})
			.finally(() => {
				if (generation === requestGeneration.current) {
					setSavedNotesLoading(false)
				}
			})
	}

	return (
		<li className='group rounded-xl transition-colors hover:bg-bg-elevated'>
			<div
				data-testid='ingredient-row-layout'
				className='flex items-start gap-1 lg:flex-col'
			>
				<IngredientCheck
					ingredient={ingredient}
					displayName={displayName}
					displayUnit={displayUnit}
					isChecked={isChecked}
					onToggle={onToggle}
					className='min-w-0 flex-1 items-start bg-transparent hover:bg-transparent lg:w-full lg:flex-none'
				>
					<span className='min-w-0 break-words text-text-secondary'>
						<span
							data-testid='ingredient-amount'
							className='inline-block whitespace-nowrap font-semibold text-text-primary'
						>
							{ingredient.quantity} {displayUnit ?? ingredient.unit}
						</span>{' '}
						{displayName ?? ingredient.name}
					</span>
				</IngredientCheck>

				<div
					data-testid='ingredient-actions'
					className='flex flex-shrink-0 items-center gap-1 pr-2 pt-1 lg:self-end'
				>
					{buyLink && (
						<a
							href={buyLink}
							target='_blank'
							rel='noopener noreferrer'
							className='grid size-10 place-items-center rounded-lg text-text-muted opacity-70 transition-all hover:bg-brand/10 hover:text-brand md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100'
							title={t('buyIngredient', { name: ingredient.name })}
							aria-label={t('buyIngredient', { name: ingredient.name })}
							onClick={onBuy}
						>
							<ShoppingCart className='size-4' />
						</a>
					)}
					<button
						type='button'
						onClick={toggleSavedNotes}
						aria-label={tc('browseSavedUsesForIngredient', {
							ingredient: ingredient.name,
						})}
						aria-expanded={savedNotesOpen}
						aria-controls={savedNotesOpen ? notesId : undefined}
						className='inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-medium text-text-secondary transition-colors hover:bg-bg-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						<BookOpen className='size-3.5' aria-hidden='true' />
						<span>{tc('savedUseShortLabel')}</span>
						<ChevronDown
							className={`size-3 transition-transform ${savedNotesOpen ? 'rotate-180' : ''}`}
							aria-hidden='true'
						/>
					</button>
					<SubstitutionButton
						ingredientName={ingredient.name}
						recipeTitle={recipeTitle}
						recipeIngredients={recipeIngredients}
						ingredientAmount={`${ingredient.quantity} ${ingredient.unit}`.trim()}
					/>
				</div>
			</div>

			{savedNotesOpen && (
				<div
					id={notesId}
					role='region'
					aria-label={tc('savedUseTitle', { ingredient: ingredient.name })}
					className='mx-2 mb-3 mt-2 space-y-2 rounded-lg border border-border-subtle bg-bg-card p-3'
				>
					<p className='text-xs text-text-secondary'>
						{tc('savedUseRecipeDisclosure')}
					</p>
					{savedNotesLoading ? (
						<p
							role='status'
							className='flex items-center gap-2 text-sm text-text-muted'
						>
							<Loader2 className='size-4 animate-spin' aria-hidden='true' />
							{tc('savedUsesLoading')}
						</p>
					) : savedNotesError ? (
						<p role='status' className='text-sm text-warning'>
							{tc('savedUsesUnavailable')}
						</p>
					) : savedNotes?.length ? (
						<ul className='space-y-2'>
							{savedNotes.map((entry, index) => (
								<li
									key={`${entry.alternative}-${index}`}
									className='rounded-md bg-bg-elevated px-3 py-2'
								>
									<SavedUseSourceText
										value={entry.alternative}
										field='alternative'
										entryLabel
										className='text-sm font-semibold text-text-primary'
									/>
									{entry.culinaryUses?.length ? (
										<p className='mt-1 text-xs text-text-secondary'>
											{entry.culinaryUses
												.map(use =>
													tc('savedUseTaggedFor', {
														use: tc(
															`culinaryUse${use[0]}${use.slice(1).toLowerCase()}`,
														),
													}),
												)
												.join(' · ')}
										</p>
									) : (
										<p className='mt-1 text-xs text-text-secondary'>
											{tc('savedUseUnclassifiedPublic')}
										</p>
									)}
									{entry.context?.trim() && (
										<SavedUseSourceText
											value={entry.context}
											field='context'
											className='mt-1 text-sm text-text-secondary'
										/>
									)}
									<SavedTechniqueEvidenceCard
										sourceIngredientName={ingredient.name}
										alternativeName={entry.alternative}
										evidence={entry.techniqueEvidence}
									/>
									{onChooseSavedUse && (
										<SavedUseChoiceActions
											entry={entry}
											selected={selectedSavedUse === entry.alternative}
											allergenFlags={allergenFlags}
											onChoose={onChooseSavedUse}
											onClear={onClearSavedUse}
										/>
									)}
								</li>
							))}
						</ul>
					) : (
						<p className='text-sm text-text-muted'>
							{tc('noSavedSubstitutionNotes')}
						</p>
					)}
				</div>
			)}
		</li>
	)
}
