'use client'

import { useEffect, useRef, useState } from 'react'
import {
	loadM03ResearchPair,
	M03_SOURCE_PINS,
	type M03ResearchResult,
} from '../services/localResearchEvidence'

export function LocalM03ResearchPanel() {
	const requestGenerationRef = useRef(0)
	const [result, setResult] = useState<M03ResearchResult | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [loading, setLoading] = useState(false)

	useEffect(
		() => () => {
			requestGenerationRef.current += 1
		},
		[],
	)

	const loadPair = async (originalFoodId: string, candidateFoodId: string) => {
		const requestGeneration = ++requestGenerationRef.current
		setLoading(true)
		setError(null)
		setResult(null)
		try {
			const nextResult = await loadM03ResearchPair(
				originalFoodId,
				candidateFoodId,
			)
			if (requestGeneration === requestGenerationRef.current) {
				setResult(nextResult)
			}
		} catch (cause) {
			if (requestGeneration === requestGenerationRef.current) {
				setError(
					cause instanceof Error
						? cause.message
						: 'Pinned source evidence is unavailable.',
				)
			}
		} finally {
			if (requestGeneration === requestGenerationRef.current) {
				setLoading(false)
			}
		}
	}

	return (
		<section
			aria-label='Local M-03 research evidence'
			className='space-y-5 rounded-3xl border border-border-subtle bg-bg-card p-5 shadow-card sm:p-7'
		>
			<div>
				<p className='text-xs font-semibold uppercase tracking-[0.16em] text-brand'>
					Local team-only research panel
				</p>
				<h1 className='mt-2 text-2xl font-bold text-text-primary'>
					M-03 · Butter → Coconut oil
				</h1>
				<p className='mt-2 max-w-3xl text-sm leading-6 text-text-secondary'>
					This panel joins only the lead-approved category endpoints: FooDB 667
					↔ T395 726 and FooDB 973 ↔ T395 1351. It keeps training-set
					observation and FooDB compound presence as separate sources. These
					counts are not suitability, substitution, or safety evidence.
				</p>
			</div>

			<div className='flex flex-wrap gap-3'>
				<button
					type='button'
					onClick={() => void loadPair('667', '973')}
					disabled={loading}
					className='rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60'
				>
					{loading ? 'Loading pinned evidence…' : 'Load approved pair evidence'}
				</button>
				<button
					type='button'
					onClick={() => void loadPair('667', '941')}
					disabled={loading}
					className='rounded-xl border border-border-subtle px-4 py-2.5 text-sm font-semibold text-text-primary'
				>
					Show refused case (Butter → olive oil)
				</button>
			</div>

			{error && (
				<p
					role='alert'
					className='rounded-xl border border-danger/30 p-4 text-sm text-danger'
				>
					No joined evidence was shown. {error}
				</p>
			)}
			{result?.status === 'refused' && (
				<p
					role='status'
					data-testid='m03-refused'
					className='rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm text-text-primary'
				>
					Refused: endpoint pair is outside the two-endpoint allowlist. No
					source request was made and no graph evidence is displayed.
				</p>
			)}
			{result?.status === 'available' && (
				<div
					role='status'
					data-testid='m03-available'
					className='space-y-4 rounded-2xl border border-success/30 bg-success/5 p-4'
				>
					<h2 className='font-semibold text-text-primary'>
						Pinned observations
					</h2>
					<dl className='grid gap-3 text-sm sm:grid-cols-2'>
						<div>
							<dt className='font-medium text-text-secondary'>
								T395 directed training observation
							</dt>
							<dd className='mt-1 text-text-primary'>
								726 → 1351 · {result.trainCount} TRAIN_PAIRS
							</dd>
						</div>
						<div>
							<dt className='font-medium text-text-secondary'>
								FooDB compound presence
							</dt>
							<dd className='mt-1 text-text-primary'>
								667 → 973 · {result.sharedCompoundCount} shared listed compounds
							</dd>
						</div>
					</dl>
					<p className='text-xs leading-5 text-text-secondary'>
						FooDB graph:{' '}
						<code className='break-all'>{result.foodbGraphManifestSha256}</code>
						<br />
						T395 bundle:{' '}
						<code className='break-all'>{result.t395ManifestSha256}</code>
						<br />
						T395 snapshot: {result.t395NodeCount.toLocaleString()} nodes ·{' '}
						{result.t395EdgeCount.toLocaleString()} edges
					</p>
					<p className='text-xs leading-5 text-text-muted'>
						Identity crosswalk source: {M03_SOURCE_PINS.foodbIdentityRelease} ·
						FooDB Food.json SHA-256{' '}
						<code className='break-all'>
							{M03_SOURCE_PINS.foodbFoodJsonSha256}
						</code>
					</p>
				</div>
			)}
		</section>
	)
}
