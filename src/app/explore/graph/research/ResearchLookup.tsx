'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { useAuthStore } from '@/store/authStore'
import {
	fetchResearchSubstitutionEvidence,
	type ResearchSubstitutionResponse,
} from '@/services/ai'
import { parseResearchSubstitutionResponse } from '@/components/recipe/research-substitution-contract'
import { SubstitutionEvidencePanel } from '@/components/recipe/SubstitutionEvidencePanel'

export default function ResearchLookup() {
	const owner = useAuthStore(s => s.user?.userId)
	const vi = useLocale() === 'vi'
	if (!owner)
		return (
			<p role='status' className='p-6'>
				{vi
					? 'Vui lòng đăng nhập để tra cứu.'
					: 'Sign in to view research evidence.'}
			</p>
		)
	return <Lookup key={owner} vi={vi} />
}

function Lookup({ vi }: { vi: boolean }) {
	const [value, setValue] = useState('')
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	const [result, setResult] = useState<ResearchSubstitutionResponse | null>(
		null,
	)
	return (
		<main className='mx-auto max-w-2xl space-y-5 p-6 text-text-primary'>
			<h1 className='text-xl font-bold'>
				{vi ? 'Tra cứu đồ thị nghiên cứu' : 'Research graph lookup'}
			</h1>
			<form
				className='space-y-3'
				onSubmit={async e => {
					e.preventDefault()
					if (busy || !value.trim()) return
					setResult(null)
					setBusy(true)
					setFailed(false)
					try {
						const data = parseResearchSubstitutionResponse(
							await fetchResearchSubstitutionEvidence(value.trim()),
						)
						if (!data) throw new Error('Invalid response')
						setResult(data)
					} catch {
						setFailed(true)
					} finally {
						setBusy(false)
					}
				}}
			>
				<label className='block'>
					{vi ? 'Mã nguyên liệu M-A' : 'M-A ingredient ID'}
					<input
						className='mt-2 block w-full rounded border border-border bg-bg-card p-3'
						required
						maxLength={64}
						disabled={busy}
						value={value}
						onChange={e => {
							setResult(null)
							setFailed(false)
							setValue(e.target.value)
						}}
					/>
				</label>
				<button
					type='submit'
					className='rounded bg-primary px-4 py-2 font-semibold text-white disabled:opacity-60'
					disabled={busy || !value.trim()}
				>
					{busy ? '…' : vi ? 'Tra cứu' : 'Look up'}
				</button>
			</form>
			{failed && (
				<p role='alert'>
					{vi
						? 'Không thể tải dữ liệu nghiên cứu.'
						: 'Could not load research data.'}
				</p>
			)}
			{result && <SubstitutionEvidencePanel evidence={result} />}
		</main>
	)
}
