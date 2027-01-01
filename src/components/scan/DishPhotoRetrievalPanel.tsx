'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, Loader2, ScanSearch, Send } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
	analyzeDishPhoto,
	parseSubstitutionIntent,
} from '@/services/photo-intelligence'
import { findPhotoDishSubstitutions } from '@/services/photo-substitution'
import type {
	FoodImageAnalysis,
	ParsedSubstitutionIntent,
	PhotoSubstitutionResult,
} from '@/lib/types/photo-intelligence'

import { ScanExcludedOptions } from './ScanExcludedOptions'
import { ScanRecipeStep, type ScanRecipeChoice } from './ScanRecipeStep'
import { PhotoGraphSubstitutionCard } from './PhotoGraphSubstitutionCard'
import { DishRecipeLookup } from './DishRecipeLookup'
import { useAuthStore } from '@/store/authStore'
import type { ApiError } from '@/lib/error-utils'
import { scanRequestError } from '@/lib/scan/request-error'
import { ScanRequestError } from './ScanRequestError'
import { ALLERGEN_PROFILE_CHANGE_KEY } from '@/lib/allergen-profile-change'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/** Upload a finished dish photo and show its likely dish and ingredient guesses. */
export function DishPhotoRetrievalPanel() {
	const owner = useAuthStore(state => state.user?.userId)
	return <DishPhotoSession key={owner ?? 'guest'} />
}

function DishPhotoSession() {
	const t = useTranslations('cooking')
	const authProfile = useAuthStore(state =>
		JSON.stringify([
			state.user?.userId,
			state.user?.allergenFlags ?? null,
			state.isAuthenticated,
			state.isLoggingOut,
		]),
	)
	const [profileRevision, setProfileRevision] = useState(0)
	const profileKey = JSON.stringify([authProfile, profileRevision])
	const currentProfileRef = useRef(profileKey)
	currentProfileRef.current = profileKey
	const requestProfileRef = useRef(profileKey)
	const hasCurrentProfile = requestProfileRef.current === profileKey
	const fileInputRef = useRef<HTMLInputElement>(null)
	const analysisAbortRef = useRef<AbortController | null>(null)
	const substitutionAbortRef = useRef<AbortController | null>(null)
	const [recipeMatches,setRecipeMatches]=useState<ScanRecipeChoice[]>([])
	const [analysis, setAnalysis] = useState<FoodImageAnalysis | null>(null)
	const [loading, setLoading] = useState(false)
	const [dishContext, setDishContext] = useState('')
	const [error, setError] = useState<string | null>(null)
	const [substitutionPrompt, setSubstitutionPrompt] = useState('')
	const [substitutionLoading, setSubstitutionLoading] = useState(false)
	const [substitutionError, setSubstitutionError] = useState<ApiError | null>(
		null,
	)
	const [substitutionIntent, setSubstitutionIntent] =
		useState<ParsedSubstitutionIntent | null>(null)
	const [substitutionResult, setSubstitutionResult] =
		useState<PhotoSubstitutionResult | null>(null)

	useEffect(
		() => () => {
			analysisAbortRef.current?.abort()
			substitutionAbortRef.current?.abort()
		},
		[],
	)
	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			if (event.key === ALLERGEN_PROFILE_CHANGE_KEY)
				setProfileRevision(revision => revision + 1)
		}
		window.addEventListener('storage', onStorage)
		return () => window.removeEventListener('storage', onStorage)
	}, [])
	useEffect(() => {
		if (requestProfileRef.current === profileKey) return
		substitutionAbortRef.current?.abort()
		substitutionAbortRef.current = null
		requestProfileRef.current = profileKey
		setSubstitutionLoading(false)
		setSubstitutionError(null)
		setSubstitutionIntent(null)
		setSubstitutionResult(null)
	}, [profileKey])

	const handlePhoto = async (file: File) => {
		analysisAbortRef.current?.abort()
		substitutionAbortRef.current?.abort()
		substitutionAbortRef.current = null
		setSubstitutionLoading(false)
		setRecipeMatches([])
		setAnalysis(null)
		setError(null)
		setSubstitutionPrompt('')
		setSubstitutionError(null)
		setSubstitutionIntent(null)
		setSubstitutionResult(null)
		if (file.size > MAX_IMAGE_BYTES) {
			setError(t('scanFoodPhotoTooLarge'))
			return
		}

		const controller = new AbortController()
		analysisAbortRef.current = controller
		setLoading(true)
		try {
			const result = await analyzeDishPhoto(
				file,
				controller.signal,
				dishContext,
			)
			if (!controller.signal.aborted) setAnalysis(result)
		} catch (analysisError) {
			if (!controller.signal.aborted) {
				setError(
					analysisError instanceof Error
						? analysisError.message
						: t('scanDishRetrievalUnavailable'),
				)
			}
		} finally {
			if (analysisAbortRef.current === controller) {
				analysisAbortRef.current = null
				if (!controller.signal.aborted) setLoading(false)
			}
		}
	}

	const handleSubstitutionRequest = async (
		event: FormEvent<HTMLFormElement>,
	) => {
		event.preventDefault()
		if (!analysis || analysis.status !== 'identified') return
		const prompt = substitutionPrompt.trim()
		if (!prompt) return

		substitutionAbortRef.current?.abort()
		const controller = new AbortController()
		substitutionAbortRef.current = controller
		const requestProfile = profileKey
		requestProfileRef.current = requestProfile
		setSubstitutionLoading(true)
		setSubstitutionError(null)
		setSubstitutionIntent(null)
		setSubstitutionResult(null)
		try {
			const intent = await parseSubstitutionIntent(prompt, controller.signal)
			if (
				controller.signal.aborted ||
				currentProfileRef.current !== requestProfile
			)
				return
			setSubstitutionIntent(intent)
			if (intent.needsClarification || !intent.ingredientToReplace) return

			const result = await findPhotoDishSubstitutions(
				analysis,
				intent,
				controller.signal,
			)
			if (
				!controller.signal.aborted &&
				currentProfileRef.current === requestProfile
			)
				setSubstitutionResult(result)
		} catch (requestError) {
			if (
				!controller.signal.aborted &&
				currentProfileRef.current === requestProfile
			) {
				setSubstitutionError(scanRequestError(requestError))
			}
		} finally {
			if (substitutionAbortRef.current === controller) {
				substitutionAbortRef.current = null
				if (!controller.signal.aborted) setSubstitutionLoading(false)
			}
		}
	}

	// Retry only the read-only graph lookup with the already parsed intent.
	// Do not upload the photo or ask the intent model again.
	const retrySubstitutionLookup = async () => {
		if (
			!analysis ||
			analysis.status !== 'identified' ||
			!substitutionIntent?.ingredientToReplace ||
			substitutionIntent.needsClarification ||
			substitutionAbortRef.current
		)
			return
		const controller = new AbortController()
		substitutionAbortRef.current = controller
		const requestProfile = profileKey
		requestProfileRef.current = requestProfile
		setSubstitutionLoading(true)
		setSubstitutionError(null)
		setSubstitutionResult(null)
		try {
			const result = await findPhotoDishSubstitutions(
				analysis,
				substitutionIntent,
				controller.signal,
			)
			if (
				!controller.signal.aborted &&
				currentProfileRef.current === requestProfile
			)
				setSubstitutionResult(result)
		} catch (error) {
			if (
				!controller.signal.aborted &&
				currentProfileRef.current === requestProfile
			)
				setSubstitutionError(scanRequestError(error))
		} finally {
			if (substitutionAbortRef.current === controller) {
				substitutionAbortRef.current = null
				if (!controller.signal.aborted) setSubstitutionLoading(false)
			}
		}
	}

	const substitutionStatusMessage = (
		result: PhotoSubstitutionResult,
	): string | null => {
		switch (result.status) {
			case 'ingredient_not_in_dish':
				return t('scanSubstitutionIngredientNotInDish', {
					ingredient: result.sourceIngredient,
					dish: result.dishName || t('scanSubstitutionThisDish'),
				})
			case 'ambiguous_source':
				return t('scanSubstitutionAmbiguous')
			case 'source_not_in_graph':
				return t('scanSubstitutionSourceMissing')
			case 'no_graph_edges':
				return t('scanSubstitutionNoEdges')
			case 'constraint_evidence_incomplete':
				return t('scanSubstitutionAllergenEvidenceMissing', {
					count: result.withheldCount,
				})
			case 'allergen_profile_unavailable':
				return t('scanSubstitutionAllergenProfileUnavailable')
			case 'no_candidates_after_filter':
				return t('scanSubstitutionNoCandidatesAfterFilter')
			case 'recommendations':
				return null
		}
	}

	return (
		<section className='space-y-4 rounded-3xl border border-border-subtle bg-bg-card p-5 shadow-card sm:p-6'>
			<div className='flex items-start gap-3'>
				<div className='flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand'>
					<ScanSearch className='size-5' />
				</div>
				<div>
					<h2 className='font-semibold text-text-primary'>
						{t('scanDishRetrievalTitle')}
					</h2>
					<p className='mt-1 text-sm leading-6 text-text-secondary'>
						{t('scanDishRetrievalDescription')}
					</p>
				</div>
			</div>
			<input
				ref={fileInputRef}
				type='file'
				accept='image/jpeg,image/png,image/webp'
				className='hidden'
				onChange={event => {
					const file = event.target.files?.[0]
					if (file) void handlePhoto(file)
					event.target.value = ''
				}}
			/>
			<div className='space-y-2'>
				<label
					htmlFor='dish-photo-context'
					className='text-sm font-medium text-text-primary'
				>
					{t('scanDishContextLabel')}
				</label>
				<input
					id='dish-photo-context'
					value={dishContext}
					onChange={event => setDishContext(event.target.value)}
					disabled={loading}
					maxLength={500}
					placeholder={t('scanDishContextPlaceholder')}
					aria-describedby='dish-photo-context-help'
					className='w-full rounded-xl border border-border-subtle bg-bg-card px-3 py-2.5 text-sm text-text-primary'
				/>
				<p id='dish-photo-context-help' className='text-xs text-text-secondary'>
					{t('scanDishContextHelp')}
				</p>
			</div>
			<button
				type='button'
				onClick={() => fileInputRef.current?.click()}
				disabled={loading}
				className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-card disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-brand/50'
			>
				{loading ? (
					<Loader2 className='size-4 animate-spin' />
				) : (
					<ImagePlus className='size-4' />
				)}
				{loading ? t('scanRetrievingMatches') : t('scanUploadDishPhoto')}
			</button>

			{loading && (
				<div
					className='rounded-2xl border border-border-subtle bg-bg-elevated p-4 text-sm text-text-secondary'
					role='status'
				>
					{t('scanRetrievingMatches')}
				</div>
			)}
			{error && !loading && (
				<div
					className='min-w-0 rounded-2xl border border-warning/20 bg-warning/8 p-4 text-sm text-warning-vivid [overflow-wrap:anywhere]'
					role='alert'
				>
					{error}
				</div>
			)}
			{analysis && !loading && (
				<div
					className='space-y-4 rounded-2xl border border-border-subtle bg-bg-elevated p-4'
					aria-live='polite'
				>
					<div>
						<p className='text-xs font-semibold uppercase tracking-wide text-text-muted'>
							{analysis.status === 'identified'
								? t('scanFoodAnalysisIdentified')
								: analysis.status === 'uncertain'
									? t('scanFoodAnalysisUncertain')
									: t('scanFoodAnalysisNotFood')}
						</p>
						{analysis.dishName && (
							<h3 className='mt-1 text-lg font-semibold text-text-primary'>
								{analysis.dishName}
							</h3>
						)}
						{analysis.possibleDishes.length > 0 && (
							<p className='mt-1 text-sm text-text-secondary'>
								{t('scanFoodPossibleDishes')}:{' '}
								{analysis.possibleDishes.join(', ')}
							</p>
						)}
					</div>

					{analysis.status !== 'not_food' && (
						<DishRecipeLookup onMatches={setRecipeMatches}
							initialName={
								analysis.status === 'identified' ? analysis.dishName : null
							}
						/>
					)}

					{analysis.ingredients.length > 0 ? (
						<div>
							<h4 className='mb-2 font-semibold text-text-primary'>
								{t('scanFoodIngredients')}
							</h4>
							<ul className='flex flex-wrap gap-2'>
								{analysis.ingredients.map((ingredient, index) => (
									<li
										key={`${ingredient.name}-${index}`}
										className='inline-flex items-center gap-2 rounded-full border border-border-subtle bg-bg-card px-3 py-1.5 text-sm text-text-primary'
									>
										<span>
											{ingredient.name}
											{ingredient.evidence && (
												<span className='block text-xs font-normal text-text-secondary'>
													{ingredient.evidence}
												</span>
											)}
										</span>
										<span className='text-xs text-text-muted'>
											{ingredient.basis === 'visible'
												? t('scanFoodVisible')
												: t('scanFoodInferred')}
										</span>
									</li>
								))}
							</ul>
						</div>
					) : (
						<p className='text-sm text-text-secondary'>
							{t('scanFoodIngredientsUnknown')}
						</p>
					)}
					{analysis.scanMetadata?.lowResolution && (
						<p className='text-sm text-text-secondary' role='status'>
							{t('scanDishLowResolution')}
						</p>
					)}
					{analysis.scanMetadata?.reviewStatus === 'unavailable' && (
						<p className='text-sm text-text-secondary' role='status'>
							{t('scanDishReviewUnavailable')}
						</p>
					)}
					{!!analysis.uncertainIngredients?.length && (
						<div className='rounded-xl border border-border-subtle p-3'>
							<h4 className='text-sm font-semibold'>
								{t('scanDishUncertainIngredients')}
							</h4>
							<ul className='mt-2 space-y-2 text-sm text-text-secondary'>
								{analysis.uncertainIngredients.map((ingredient, index) => (
									<li key={`${ingredient.name}-${index}`}>
										{ingredient.name} —{' '}
										{ingredient.basis === 'inferred'
											? t('scanFoodInferred')
											: t('scanDishNeedsReview')}
										{ingredient.evidence && (
											<p className='text-xs'>{ingredient.evidence}</p>
										)}
									</li>
								))}
							</ul>
						</div>
					)}
					<p className='text-xs leading-5 text-text-muted'>
						{t('scanFoodAnalysisCaveat')}
					</p>

					<div className='border-t border-border-subtle pt-4'>
						<h4 className='font-semibold text-text-primary'>
							{t('scanSubstitutionTitle')}
						</h4>
						<p className='mt-1 text-sm leading-6 text-text-secondary'>
							{t('scanSubstitutionDescription')}
						</p>
						{analysis.status !== 'identified' ? (
							<p
								className='mt-3 rounded-xl border border-border-subtle bg-bg-card p-3 text-sm text-text-secondary'
								role='status'
							>
								{t('scanSubstitutionIdentifiedDishRequired')}
							</p>
						) : analysis.ingredients.length === 0 ? (
							<p
								className='mt-3 rounded-xl border border-border-subtle bg-bg-card p-3 text-sm text-text-secondary'
								role='status'
							>
								{t('scanSubstitutionIngredientsRequired')}
							</p>
						) : (
							<form
								className='mt-3 space-y-3'
								onSubmit={handleSubstitutionRequest}
							>
								<label className='sr-only' htmlFor='dish-substitution-prompt'>
									{t('scanSubstitutionPromptLabel')}
								</label>
								<textarea
									id='dish-substitution-prompt'
									value={substitutionPrompt}
									onChange={event => {
										substitutionAbortRef.current?.abort()
										substitutionAbortRef.current = null
										setSubstitutionLoading(false)
										setSubstitutionPrompt(event.target.value)
										setSubstitutionError(null)
										setSubstitutionIntent(null)
										setSubstitutionResult(null)
									}}
									maxLength={500}
									placeholder={t('scanSubstitutionPromptPlaceholder')}
									rows={3}
									className='w-full resize-y rounded-xl border border-border-subtle bg-bg-card px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
								/>
								<button
									type='submit'
									disabled={substitutionLoading || !substitutionPrompt.trim()}
									className='inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
								>
									{substitutionLoading ? (
										<Loader2 className='size-4 animate-spin' />
									) : (
										<Send className='size-4' />
									)}
									{substitutionLoading
										? t('scanSubstitutionWorking')
										: t('scanSubstitutionSubmit')}
								</button>
							</form>
						)}

						{hasCurrentProfile && substitutionError && (
							<ScanRequestError
								error={substitutionError}
								onRetry={
									substitutionIntent?.ingredientToReplace
										? () => void retrySubstitutionLookup()
										: undefined
								}
							/>
						)}
						{hasCurrentProfile && substitutionIntent?.needsClarification && (
							<p
								className='mt-3 rounded-xl border border-border-subtle bg-bg-card p-3 text-sm text-text-secondary'
								role='status'
							>
								{t('scanSubstitutionAskIngredient')}
							</p>
						)}
						{hasCurrentProfile && substitutionResult && (
							<div className='mt-3 space-y-3' aria-live='polite'>
								{substitutionStatusMessage(substitutionResult) && (
									<p
										className='rounded-xl border border-border-subtle bg-bg-card p-3 text-sm text-text-secondary'
										role='status'
									>
										{substitutionStatusMessage(substitutionResult)}
									</p>
								)}
								<ScanRecipeStep key={substitutionResult.sourceIngredient} original={substitutionResult.sourceIngredient} matches={recipeMatches}>{recipeStep => (<>
								<ScanExcludedOptions result={substitutionResult} recipeStep={recipeStep} additionalAllergens={substitutionIntent?.allergenConstraints} dietaryTags={substitutionIntent?.dietaryConstraints} />
								{substitutionResult.status === 'recommendations' && (
									<>
										<p className='text-sm font-medium text-text-primary'>
											{t('scanSubstitutionGraphMatches', {
												ingredient: substitutionResult.sourceIngredient,
											})}
										</p>
										<ul className='space-y-2'>
											{substitutionResult.candidates.map((candidate, index) => (
												<PhotoGraphSubstitutionCard
													key={`${candidate.alternative}-${index}`}
													sourceIngredient={substitutionResult.sourceIngredient}
													candidate={candidate}
													recipeStep={recipeStep}
													additionalAllergens={substitutionIntent?.allergenConstraints}
													dietaryTags={substitutionIntent?.dietaryConstraints}
												/>
											))}
										</ul>

									</>
								)}
								</>)}</ScanRecipeStep>
								<p className='text-xs leading-5 text-text-muted'>
									{t('scanSubstitutionGraphCaveat')}
								</p>
							</div>
						)}
					</div>
				</div>
			)}
		</section>
	)
}
