'use client'

import {
	useEffect,
	useRef,
	useState,
	type ChangeEvent,
	type FormEvent,
} from 'react'
import Link from 'next/link'
import { ImagePlus, Loader2, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { retrieveRecipesFromDishPhoto } from '@/services/photo-intelligence'
import type {
	DishPhotoRetrievalResponse,
	PhotoRecipeMatch,
} from '@/lib/types/photo-intelligence'
import { useAuthStore } from '@/store/authStore'

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const SAFE_RECIPE_ID = /^[\w-]+$/
const MAX_RESULTS = 5

type SearchStatus = 'idle' | 'loading' | 'matches' | 'empty' | 'error'
type SearchError =
	| 'unsupported'
	| 'tooLarge'
	| 'unavailable'
	| 'invalidResponse'

function publicMatches(
	response: DishPhotoRetrievalResponse,
): { matches: PhotoRecipeMatch[]; invalidOnly: boolean } | null {
	if (response?.source !== 'backend' || !Array.isArray(response.matches))
		return null
	const seen = new Set<string>()
	const matches = response.matches.filter(match => {
		if (
			typeof match?.recipeId !== 'string' ||
			!SAFE_RECIPE_ID.test(match.recipeId) ||
			typeof match.recipeTitle !== 'string' ||
			!match.recipeTitle.trim() ||
			seen.has(match.recipeId)
		)
			return false
		seen.add(match.recipeId)
		return true
	})
	return {
		matches: matches.slice(0, MAX_RESULTS),
		invalidOnly: response.matches.length > 0 && matches.length === 0,
	}
}

/** A user-triggered photo search on the discovery surface, separate from scanning. */
export function DishPhotoRecipeSearch({
	onManualSearch,
}: {
	onManualSearch: (query: string) => void
}) {
	const owner = useAuthStore(state => state.user?.userId)
	return (
		<DishPhotoRecipeSearchSession
			key={owner ?? 'guest'}
			onManualSearch={onManualSearch}
		/>
	)
}

function DishPhotoRecipeSearchSession({
	onManualSearch,
}: {
	onManualSearch: (query: string) => void
}) {
	const t = useTranslations('search')
	const fileInputRef = useRef<HTMLInputElement>(null)
	const requestRef = useRef<AbortController | null>(null)
	const [file, setFile] = useState<File | null>(null)
	const [matches, setMatches] = useState<PhotoRecipeMatch[]>([])
	const [status, setStatus] = useState<SearchStatus>('idle')
	const [error, setError] = useState<SearchError | null>(null)
	const [manualVisible, setManualVisible] = useState(false)
	const [manualQuery, setManualQuery] = useState('')

	useEffect(
		() => () => {
			requestRef.current?.abort()
		},
		[],
	)

	const cancelRequest = () => {
		requestRef.current?.abort()
		requestRef.current = null
	}

	const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
		const nextFile = event.target.files?.[0] ?? null
		event.target.value = ''
		cancelRequest()
		setFile(null)
		setMatches([])
		setManualQuery('')
		setManualVisible(false)
		setError(null)
		setStatus('idle')
		if (!nextFile) return
		if (!ACCEPTED_IMAGE_TYPES.has(nextFile.type.toLowerCase())) {
			setError('unsupported')
			setStatus('error')
			setManualVisible(true)
			return
		}
		if (nextFile.size > MAX_IMAGE_BYTES) {
			setError('tooLarge')
			setStatus('error')
			setManualVisible(true)
			return
		}
		setFile(nextFile)
	}

	const searchPhoto = async () => {
		if (!file || status === 'loading') return
		cancelRequest()
		const request = new AbortController()
		requestRef.current = request
		setMatches([])
		setError(null)
		setManualVisible(false)
		setStatus('loading')
		try {
			const response = await retrieveRecipesFromDishPhoto(file, request.signal)
			if (request.signal.aborted || requestRef.current !== request) return
			const safe = publicMatches(response)
			if (!safe || safe.invalidOnly) {
				setError('invalidResponse')
				setStatus('error')
				setManualVisible(true)
				return
			}
			setMatches(safe.matches)
			setStatus(safe.matches.length ? 'matches' : 'empty')
			if (safe.matches.length === 0) setManualVisible(true)
		} catch {
			if (request.signal.aborted || requestRef.current !== request) return
			setError('unavailable')
			setStatus('error')
			setManualVisible(true)
		} finally {
			if (requestRef.current === request) requestRef.current = null
		}
	}

	const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		const query = manualQuery.trim().replace(/\s+/g, ' ')
		if (!query) return
		cancelRequest()
		setStatus('idle')
		setMatches([])
		setError(null)
		onManualSearch(query)
	}

	const errorMessage = error
		? t(
				error === 'unsupported'
					? 'dishPhotoSearchUnsupported'
					: error === 'tooLarge'
						? 'dishPhotoSearchTooLarge'
						: error === 'invalidResponse'
							? 'dishPhotoSearchInvalidResponse'
							: 'dishPhotoSearchUnavailable',
			)
		: null

	return (
		<section className='space-y-4 rounded-2xl border border-border-subtle bg-bg-card p-4 shadow-card sm:p-5'>
			<div>
				<h2 className='font-semibold text-text-primary'>
					{t('dishPhotoSearchTitle')}
				</h2>
				<p className='mt-1 text-sm leading-6 text-text-secondary'>
					{t('dishPhotoSearchDescription')}
				</p>
			</div>
			<input
				ref={fileInputRef}
				type='file'
				accept='image/jpeg,image/png,image/webp'
				className='sr-only'
				aria-label={t('dishPhotoSearchChoose')}
				onChange={handleFileChange}
			/>
			<div className='flex flex-wrap items-center gap-3'>
				<button
					type='button'
					onClick={() => fileInputRef.current?.click()}
					className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2.5 text-sm font-semibold text-text-primary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					<ImagePlus className='size-4' aria-hidden />
					{t('dishPhotoSearchChoose')}
				</button>
				{file && (
					<span className='min-w-0 break-all text-sm text-text-secondary'>
						{file.name}
					</span>
				)}
			</div>
			<button
				type='button'
				onClick={() => void searchPhoto()}
				disabled={!file || status === 'loading'}
				className='inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-brand/50'
			>
				{status === 'loading' ? (
					<Loader2 className='size-4 animate-spin' aria-hidden />
				) : (
					<Search className='size-4' aria-hidden />
				)}
				{t(
					status === 'loading'
						? 'dishPhotoSearchLoading'
						: 'dishPhotoSearchSubmit',
				)}
			</button>

			{status === 'loading' && (
				<p role='status' className='text-sm text-text-secondary'>
					{t('dishPhotoSearchLoading')}
				</p>
			)}
			{errorMessage && (
				<p role='alert' className='text-sm text-warning-vivid'>
					{errorMessage}
				</p>
			)}
			{status === 'empty' && (
				<p role='status' className='text-sm text-text-secondary'>
					{t('dishPhotoSearchEmpty')}
				</p>
			)}
			{status === 'matches' && (
				<div className='space-y-2' aria-live='polite'>
					<p className='text-sm text-text-secondary'>
						{t('dishPhotoSearchMatches')}
					</p>
					<ul className='divide-y divide-border'>
						{matches.map(match => (
							<li key={match.recipeId}>
								<Link
									href={`/recipes/${encodeURIComponent(match.recipeId)}?from=photo-search`}
									className='flex min-h-11 items-center justify-between gap-3 py-2 text-sm font-semibold text-brand [overflow-wrap:anywhere] hover:text-brand/80'
								>
									<span className='min-w-0'>{match.recipeTitle.trim()}</span>
									<span className='shrink-0'>
										{t('dishPhotoSearchOpenRecipe')}
									</span>
								</Link>
							</li>
						))}
					</ul>
				</div>
			)}

			{!manualVisible ? (
				<button
					type='button'
					onClick={() => setManualVisible(true)}
					className='min-h-11 text-sm font-semibold text-brand underline-offset-4 hover:underline'
				>
					{t('dishPhotoSearchManualToggle')}
				</button>
			) : (
				<form onSubmit={handleManualSubmit} className='space-y-2'>
					<label className='block text-sm font-medium text-text-primary'>
						{t('dishPhotoSearchManualLabel')}
						<input
							value={manualQuery}
							onChange={event => setManualQuery(event.target.value)}
							maxLength={100}
							className='mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-bg-card px-3 text-base text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
						/>
					</label>
					<button
						type='submit'
						disabled={!manualQuery.trim()}
						className='inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-bg-elevated px-4 py-2 text-sm font-semibold text-text-primary disabled:opacity-50'
					>
						<Search className='size-4' aria-hidden />
						{t('dishPhotoSearchManualSubmit')}
					</button>
				</form>
			)}
		</section>
	)
}
