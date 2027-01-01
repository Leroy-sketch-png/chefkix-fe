'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ingredientIdentityKey } from '@/lib/ingredient-identity'
import { scanIngredientDisplay } from '@/lib/scan/ingredient-display'
import type { ApiError } from '@/lib/error-utils'
import { scanRequestError } from '@/lib/scan/request-error'
import type { PhotoRecipeMatch } from '@/lib/types/photo-intelligence'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { ALLERGEN_PROFILE_CHANGE_KEY } from '@/lib/allergen-profile-change'
import { useAuthStore } from '@/store/authStore'
import { PhotoIngredientGraphSubstitution } from './PhotoIngredientGraphSubstitution'
import { PhotoRecipeMatches } from './PhotoRecipeMatches'

interface PhotoIntelligencePanelProps {
	graphRequest?: string | null
	onGraphRequestConsumed?: () => void
	ingredients: string[]
	confirmedScanIngredients?: string[]
	inputSource: 'scan' | 'manual' | 'mixed'
}

/** Sends only the ingredient list the user confirmed or entered to HGAT matching. */
export function PhotoIntelligencePanel({
	graphRequest,
	onGraphRequestConsumed,
	ingredients,
	confirmedScanIngredients = [],
	inputSource,
}: PhotoIntelligencePanelProps) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const [matches, setMatches] = useState<PhotoRecipeMatch[]>([])
	const [matchSource, setMatchSource] = useState<
		'backend' | 'stored-overlap' | null
	>(null)
	const [withheldRecipeCount, setWithheldRecipeCount] = useState(0)
	const [searchTruncated, setSearchTruncated] = useState(false)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<ApiError | null>(null)
	const [retryKey, setRetryKey] = useState(0)
	const [resultContextKey, setResultContextKey] = useState<string | null>(null)
	const [graphRequestPendingKey, setGraphRequestPendingKey] = useState<
		string | null
	>(null)
	const settleGraphRequest = useCallback((requestKey: string) => {
		setGraphRequestPendingKey(current =>
			current === requestKey ? null : current,
		)
	}, [])
	const loadingRef = useRef(false)
	const [profileRevision, setProfileRevision] = useState(0)
	const profileOwner = useAuthStore(state => state.user?.userId ?? null)
	const profileFlags = useAuthStore(state =>
		JSON.stringify(state.user?.allergenFlags ?? null),
	)
	const authenticated = useAuthStore(state => state.isAuthenticated)
	const loggingOut = useAuthStore(state => state.isLoggingOut)
	// Invalidate graph results when the current session or its safety profile changes.
	const profileContext = JSON.stringify([
		profileOwner,
		profileFlags,
		authenticated,
		loggingOut,
		profileRevision,
	])
	const prioritizeGraph = Boolean(
		graphRequest &&
			onGraphRequestConsumed &&
			ingredients.includes(graphRequest) &&
			confirmedScanIngredients.includes(graphRequest),
	)
	const blockBackgroundMatching =
		prioritizeGraph || graphRequestPendingKey !== null
	const matchContextKey = JSON.stringify([
		ingredients,
		profileContext,
		blockBackgroundMatching,
		retryKey,
	])
	const hasCurrentResult = resultContextKey === matchContextKey
	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			if (event.key === ALLERGEN_PROFILE_CHANGE_KEY)
				setProfileRevision(revision => revision + 1)
		}
		window.addEventListener('storage', onStorage)
		return () => window.removeEventListener('storage', onStorage)
	}, [])

	useEffect(() => {
		// The explicit graph request takes priority over background recipe matching.
		if (blockBackgroundMatching) {
			loadingRef.current = false
			setMatches([])
			setMatchSource(null)
			setWithheldRecipeCount(0)
			setSearchTruncated(false)
			setError(null)
			setLoading(true)
			return
		}
		if (ingredients.length === 0) {
			loadingRef.current = false
			setMatches([])
			setMatchSource(null)
			setWithheldRecipeCount(0)
			setSearchTruncated(false)
			setError(null)
			setLoading(false)
			return
		}

		let active = true
		const controller = new AbortController()
		loadingRef.current = true
		setLoading(true)
		setMatchSource(null)
		setWithheldRecipeCount(0)
		setSearchTruncated(false)
		setError(null)
		void findRecipesFromIngredients(ingredients, controller.signal)
			.then(response => {
				if (active) setResultContextKey(matchContextKey)
				if (active) setMatches(response.matches)
				if (active) setMatchSource(response.source)
				if (active) setWithheldRecipeCount(response.withheldRecipeCount ?? 0)
				if (active) setSearchTruncated(response.searchTruncated ?? false)
			})
			.catch(matchError => {
				if (active && !controller.signal.aborted) {
					setResultContextKey(matchContextKey)
					setMatches([])
					setMatchSource(null)
					setWithheldRecipeCount(0)
					setSearchTruncated(false)
					setError(scanRequestError(matchError))
				}
			})
			.finally(() => {
				if (active) {
					loadingRef.current = false
					setLoading(false)
				}
			})
		return () => {
			active = false
			controller.abort()
			loadingRef.current = false
		}
	}, [blockBackgroundMatching, ingredients, matchContextKey, retryKey, t])

	const retryMatching = () => {
		if (loadingRef.current) return
		loadingRef.current = true
		setError(null)
		setLoading(true)
		setRetryKey(key => key + 1)
	}
	const photoIngredientKeys = new Set(
		confirmedScanIngredients.map(ingredientIdentityKey),
	)

	if (ingredients.length === 0) return null
	return (
		<div
			id='ingredient-match-results'
			tabIndex={-1}
			className='mt-6 scroll-mt-6 border-t border-border-subtle pt-6'
		>
			<div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
				<div>
					<h2 className='font-semibold text-text-primary'>
						{t('scanIngredientIntelligenceTitle')}
					</h2>
					<p className='mt-1 text-sm text-text-secondary'>
						{t('scanIngredientIntelligenceDescription')}
					</p>
					<ul
						className='mt-2 flex flex-wrap gap-1.5'
						aria-label={t('scanIngredientsSentToMatching')}
					>
						{ingredients.map(ingredient => (
							<li
								key={ingredientIdentityKey(ingredient)}
								className='rounded-full border border-border-subtle bg-bg-card px-2.5 py-1 text-xs text-text-primary'
							>
								{scanIngredientDisplay(locale, ingredient)}
							</li>
						))}
					</ul>
					{ingredients.length > 0 && (
						<section className='mt-4 rounded-xl border border-border-subtle bg-bg-elevated p-3'>
							<h3 className='text-sm font-semibold text-text-primary'>
								{t('scanSelectedIngredientSubstitutionsTitle')}
							</h3>
							<p className='mt-1 text-xs text-text-secondary'>
								{t('scanSelectedIngredientSubstitutionsDescription')}
							</p>
							<ul className='mt-2 space-y-1'>
								{ingredients.map(ingredient => (
									<li
										key={ingredientIdentityKey(ingredient)}
										className='flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-card px-3 py-2 text-sm text-text-primary'
									>
										<span className='flex min-w-0 flex-col [overflow-wrap:anywhere]'>
											<span>{scanIngredientDisplay(locale, ingredient)}</span>
											<span className='text-[11px] text-text-muted'>
												{photoIngredientKeys.has(
													ingredientIdentityKey(ingredient),
												)
													? t('scanSubstitutionSourcePhoto')
													: t('scanSubstitutionSourceManual')}
											</span>
										</span>
										<PhotoIngredientGraphSubstitution
											recipeMatches={hasCurrentResult ? matches : []}
											key={
												photoIngredientKeys.has(
													ingredientIdentityKey(ingredient),
												)
													? 'photo'
													: 'manual'
											}
											consumeRequest={
												ingredient === graphRequest &&
												confirmedScanIngredients.includes(ingredient)
													? (requestKey: string) => {
															setGraphRequestPendingKey(requestKey)
															onGraphRequestConsumed?.()
														}
													: undefined
											}
											onRequestSettled={settleGraphRequest}
											profileContext={profileContext}
											fromPhoto={photoIngredientKeys.has(
												ingredientIdentityKey(ingredient),
											)}
											ingredientName={ingredient}
											ingredients={ingredients}
											profileRevision={profileRevision}
										/>
									</li>
								))}
							</ul>
						</section>
					)}
					{hasCurrentResult && !loading && !error && (
						<p className='mt-1 text-sm font-medium text-brand'>
							{matchSource === 'stored-overlap'
								? t('scanStoredOverlapResultsCount', {
										count: matches.length,
									})
								: t('scanYouHaveIngredientsFor', {
										count: matches.length,
									})}
						</p>
					)}
				</div>
				<span className='rounded-full bg-bg-elevated px-3 py-1 text-xs font-medium text-text-muted'>
					{t(`scanRecipeInputSource${inputSource}`)}
				</span>
			</div>
			{hasCurrentResult &&
				matchSource === 'stored-overlap' &&
				(matches.length > 0 || withheldRecipeCount > 0 || searchTruncated) && (
					<div className='mb-3 rounded-xl border border-border-subtle bg-bg-elevated p-3 text-xs text-text-secondary'>
						{matches.length > 0 && <p>{t('scanStoredOverlapSummary')}</p>}
						{withheldRecipeCount > 0 && (
							<p className='mt-1'>
								{t('scanStoredOverlapExcluded', { count: withheldRecipeCount })}
							</p>
						)}
						{searchTruncated && (
							<p className='mt-1 font-medium'>
								{t('scanStoredOverlapTruncated')}
							</p>
						)}
						<details className='mt-2'>
							<summary className='cursor-pointer font-medium text-text-primary'>
								{t('scanStoredOverlapMethod')}
							</summary>
							<p className='mt-1'>
								{t('scanStoredOverlapDisclosure', {
									withheld: withheldRecipeCount,
								})}
							</p>
						</details>
					</div>
				)}
			<PhotoRecipeMatches
				matches={hasCurrentResult ? matches : []}
				loading={loading || !hasCurrentResult}
				error={hasCurrentResult ? error : null}
				mode='ingredients'
				source={matchSource ?? 'backend'}
				searchTruncated={searchTruncated}
				onRetry={retryMatching}
			/>
		</div>
	)
}
