'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Search, ArrowRight } from 'lucide-react'
import { getAllRecipes } from '@/services/recipe'
import type { Recipe } from '@/lib/types/recipe'

function titleKey(text: string) {
	return text.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function DishRecipeLookup({
	initialName,
	onMatches,
}: {
	initialName: string | null
	onMatches?: (matches: {recipeId:string;recipeTitle:string}[]) => void
}) {
	const t = useTranslations('cooking')
	const [name, setName] = useState(initialName?.trim().slice(0, 100) ?? '')
	const [results, setResults] = useState<Recipe[]>([])
	const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>(
		'idle',
	)
	const active = useRef<AbortController | null>(null)
	useEffect(() => () => active.current?.abort(), [])

	async function search(event: FormEvent) {
		event.preventDefault()
		const query = name.trim().replace(/\s+/g, ' ')
		if (!query || active.current) return
		const request = new AbortController()
		active.current = request
		onMatches?.([])
		setStatus('loading')
		try {
			const response = await getAllRecipes(
				{ query, page: 0, size: 20 },
				{ signal: request.signal },
			)
			if (request.signal.aborted) return
			if (!response.success || !Array.isArray(response.data)) {
				setStatus('error')
				return
			}
			// Catalog queries also match descriptions and ingredients.
			const key = titleKey(query)
			const found = new Map<string, Recipe>()
			for (const item of response.data) {
				if (
					item?.recipeStatus !== 'PUBLISHED' ||
					typeof item.id !== 'string' ||
					!/^[\w-]+$/.test(item.id) ||
					typeof item.title !== 'string'
				)
					continue
				if (titleKey(item.title).includes(key)) found.set(item.id, item)
			}
			const visible=[...found.values()]
					.sort(
						(a, b) =>
							Number(titleKey(b.title) === key) -
							Number(titleKey(a.title) === key),
					)
					.slice(0, 5)
			setResults(visible)
			onMatches?.(visible.map(r=>({recipeId:r.id,recipeTitle:r.title})))
			setStatus('done')
		} catch {
			if (!request.signal.aborted) setStatus('error')
		} finally {
			if (active.current === request) active.current = null
		}
	}

	return (
		<div className='space-y-2'>
			<form onSubmit={search} className='flex flex-wrap items-end gap-2'>
				<label className='min-w-0 flex-1 basis-44 text-sm font-medium text-text-secondary'>
					{t('dishLookupName')}
					<input
						className='mt-1 block min-h-11 w-full rounded-lg border border-border bg-bg-card px-3 text-base text-text-primary focus-visible:ring-2 focus-visible:ring-brand'
						maxLength={100}
						value={name}
						onChange={event => {
							active.current?.abort()
							active.current = null
							onMatches?.([])
							setResults([])
							setStatus('idle')
							setName(event.target.value)
						}}
					/>
				</label>
				<button
					type='submit'
					disabled={!name.trim() || status === 'loading'}
					className='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-sm font-semibold text-white disabled:opacity-60'
				>
					<Search size={16} aria-hidden />
					{t('dishLookupSubmit')}
				</button>
			</form>
			{status === 'loading' && <p role='status'>{t('scanFindingRecipes')}</p>}
			{status === 'error' && <p role='alert'>{t('dishLookupError')}</p>}
			{status === 'done' &&
				(results.length ? (
					<ul className='divide-y divide-border'>
						{results.map(recipe => (
							<li key={recipe.id}>
								<Link
									className='flex min-h-11 items-center justify-between gap-2 py-2 text-sm font-semibold text-brand [overflow-wrap:anywhere]'
									href={`/recipes/${recipe.id}?from=scan`}
								>
									{recipe.title}
									<ArrowRight size={16} className='shrink-0' aria-hidden />
								</Link>
							</li>
						))}
					</ul>
				) : (
					<p role='status'>{t('dishLookupEmpty')}</p>
				))}
		</div>
	)
}
