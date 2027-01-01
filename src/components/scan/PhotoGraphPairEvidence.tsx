'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ProductGraphPairIdentity } from '@/services/ai'
import {
	getProductFoodPairEvidence,
	type ProductFoodPairEvidence,
} from '@/features/graph-explorer/services/productGraphService'

interface PairEvidenceState {
	key: string
	open: boolean
	loading: boolean
	evidence: ProductFoodPairEvidence | null
}

export function PhotoGraphPairEvidence({
	originalIngredient,
	candidateIngredient,
	identity,
}: {
	originalIngredient: string
	candidateIngredient: string
	identity?: ProductGraphPairIdentity
}) {
	const t = useTranslations('cooking')
	const key = JSON.stringify([
		originalIngredient,
		candidateIngredient,
		identity ?? null,
	])
	const requestRef = useRef<{
		key: string
		controller: AbortController
	} | null>(null)
	const [state, setState] = useState<PairEvidenceState>({
		key,
		open: false,
		loading: false,
		evidence: null,
	})
	const currentState =
		state.key === key
			? state
			: { key, open: false, loading: false, evidence: null }
	const isResolved = identity?.status === 'resolved'

	useEffect(
		() => () => {
			if (requestRef.current?.key === key) {
				requestRef.current.controller.abort()
				requestRef.current = null
			}
		},
		[key],
	)

	const toggleEvidence = async () => {
		if (currentState.open) {
			if (requestRef.current?.key === key) {
				requestRef.current.controller.abort()
				requestRef.current = null
			}
			setState({ ...currentState, open: false, loading: false })
			return
		}

		setState({ ...currentState, open: true })
		if (!identity || identity.status !== 'resolved' || currentState.evidence)
			return

		const controller = new AbortController()
		const request = { key, controller }
		requestRef.current = request
		setState({ ...currentState, open: true, loading: true, evidence: null })
		try {
			const evidence = await getProductFoodPairEvidence(
				identity,
				originalIngredient,
				candidateIngredient,
				controller.signal,
			)
			if (!controller.signal.aborted && requestRef.current === request) {
				setState({ key, open: true, loading: false, evidence })
			}
		} catch {
			if (!controller.signal.aborted && requestRef.current === request) {
				setState({
					key,
					open: true,
					loading: false,
					evidence: {
						status: 'unavailable',
						originalFoodId: identity.originalFoodId,
						candidateFoodId: identity.candidateFoodId,
						sharedCompounds: [],
					},
				})
			}
		} finally {
			if (requestRef.current === request) requestRef.current = null
		}
	}

	const evidence = currentState.evidence
	const evidenceUnavailable =
		evidence?.status === 'unavailable' ||
		evidence?.status === 'ambiguous' ||
		evidence?.status === 'unresolved'

	return (
		<div className='mt-2 rounded-lg border border-border-subtle bg-bg-elevated/50 p-2 text-xs text-text-secondary'>
			<p className='font-medium text-text-primary'>
				{t('scanSubstitutionPairEvidenceTitle')}
			</p>
			{isResolved ? (
				<button
					type='button'
					aria-expanded={currentState.open}
					onClick={() => void toggleEvidence()}
					className='mt-1 min-h-11 rounded-md px-2 font-semibold text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					{t(
						currentState.open
							? 'scanSubstitutionPairEvidenceHide'
							: 'scanSubstitutionPairEvidenceOpen',
					)}
				</button>
			) : (
				<p className='mt-1' role='status'>
					{t('scanSubstitutionPairEvidenceUnresolved')}
				</p>
			)}

			{currentState.open && (
				<div
					className='mt-2 space-y-2 border-t border-border-subtle pt-2'
					data-testid='photo-substitution-pair-evidence'
				>
					{currentState.loading && (
						<p role='status'>{t('scanSubstitutionPairEvidenceLoading')}</p>
					)}
					{evidence?.status === 'available' && (
						<>
							{evidence.overlapMayBeIncomplete && (
								<p role='status'>
									{t('scanSubstitutionPairEvidenceIncomplete')}
								</p>
							)}
							<p>
								{t('scanSubstitutionPairEvidenceSharedCount', {
									count: evidence.sharedCompounds.length,
								})}
							</p>
							<p>
								{t('scanSubstitutionPairEvidenceRecordCounts', {
									originalCount: evidence.originalCompoundCount,
									candidateCount: evidence.candidateCompoundCount,
								})}
							</p>
							{evidence.sharedCompounds.length > 0 ? (
								<details>
									<summary className='cursor-pointer font-medium text-text-primary'>
										{t('scanSubstitutionPairEvidenceList', {
											count: evidence.sharedCompounds.length,
										})}
									</summary>
									<ul className='mt-1 space-y-1'>
										{evidence.sharedCompounds.map(compound => (
											<li key={compound.id}>
												{compound.name} · {compound.id}
											</li>
										))}
									</ul>
								</details>
							) : (
								<p>{t('scanSubstitutionPairEvidenceNoSharedCompounds')}</p>
							)}
							<details className='break-all text-[10px] text-text-muted'>
								<summary className='cursor-pointer'>
									{t('scanSubstitutionPairEvidenceProvenance')}
								</summary>
								{t('scanSubstitutionPairEvidenceDerivedFrom', {
									source: evidence.provenance.source,
								})}{' '}
								· {evidence.provenance.releaseDate} · SHA-256{' '}
								{evidence.provenance.manifestSha256} ·{' '}
								{evidence.provenance.scope} ·{' '}
								<a
									href='https://creativecommons.org/licenses/by-nc/4.0/'
									target='_blank'
									rel='noreferrer'
									className='underline underline-offset-2'
								>
									{evidence.provenance.license}
								</a>
							</details>
							<p className='text-[11px] leading-5 text-text-muted'>
								{t('scanSubstitutionPairEvidenceCaveat')}
							</p>
						</>
					)}
					{evidenceUnavailable && (
						<p role='status'>
							{evidence?.status === 'unresolved' ||
							evidence?.status === 'ambiguous'
								? t('scanSubstitutionPairEvidenceUnresolved')
								: t('scanSubstitutionPairEvidenceUnavailable')}
						</p>
					)}
				</div>
			)}
		</div>
	)
}
