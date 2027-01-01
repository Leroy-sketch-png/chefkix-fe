'use client'

import { useLocale } from 'next-intl'
import { AllergenQuestions } from './AllergenQuestions'
import {
	isBackendAllergenAssessment,
	type BackendAllergenAssessment,
} from '@/lib/backend-allergen-assessment'

export function EvidenceDetails({
	assessment,
}: {
	assessment: BackendAllergenAssessment
}) {
	const vi = useLocale().startsWith('vi')
	const evidence = assessment.explanation
	if (!evidence?.claims?.length) return null
	return (
		<details
			className='mt-4 rounded-xl border border-border-subtle p-4 text-sm leading-6'
			data-testid='ingredient-claim-evidence'
		>
			<summary className='cursor-pointer font-medium'>
				{vi ? 'Xem căn cứ và nguồn' : 'See the evidence and sources'}
			</summary>
			<ul className='mt-3 space-y-4'>
				{evidence.claims.map(claim => (
					<li key={claim.id + claim.path.join('/')}>
						{claim.path.length > 1 && <p>{claim.path.join(' → ')}</p>}
						<p>
							{(vi ? claim.statementVi : claim.statementEn) ?? claim.statement}
						</p>
						{claim.source.url.startsWith('https://') && (
							<a
								href={claim.source.url}
								target='_blank'
								rel='noopener noreferrer'
								className='block break-words py-2 text-brand underline'
							>
								{claim.source.title} · {claim.source.locator}
							</a>
						)}
					</li>
				))}
			</ul>
		</details>
	)
}

export function ExcludedIngredientOptions({
	entries,
	scope,
	onAnswer,
}: {
	entries?: { alternative: string; allergenAssessment: unknown }[]
	scope?: string
	onAnswer?: (name: string, answers: Record<string, string> | null) => void
}) {
	const vi = useLocale().startsWith('vi')
	const rows = entries?.filter(
		item =>
			!isBackendAllergenAssessment(item.allergenAssessment) ||
			item.allergenAssessment.decision !== 'allow_bounded',
	)
	if (!rows?.length) return null
	return (
		<section className='space-y-2' data-testid='excluded-ingredient-options'>
			<h4 className='text-sm font-semibold'>
				{vi ? 'Không thể chọn' : 'Unavailable options'}
			</h4>
			<ul className='space-y-2'>
				{rows.map(({ alternative, allergenAssessment }) => {
					const a = isBackendAllergenAssessment(allergenAssessment)
						? allergenAssessment
						: undefined
					const labels =
						a?.groupEvidence
							.filter(g => g.matched)
							.map(g => (vi ? g.labelVi : g.labelEn)) ?? []
					const cause =
						(vi ? a?.explanation?.summaryVi : a?.explanation?.summaryEn) ??
						a?.explanation?.summary ??
						(labels.length
							? (vi ? 'Trùng nhóm cần tránh' : 'Matches your restrictions') +
								' (' +
								labels.join(', ') +
								').'
							: vi
								? 'Chưa đủ dữ kiện đối chiếu.'
								: 'More ingredient evidence is needed.')
					return (
						<li
							key={alternative}
							data-testid='excluded-ingredient'
							data-candidate={alternative}
							data-decision={a?.decision ?? 'unknown'}
							className='rounded-lg border border-warning/30 p-3 text-xs'
						>
							<p className='font-semibold text-sm'>
								{alternative} ·{' '}
								{a?.decision === 'blocked'
									? vi
										? 'Bị chặn'
										: 'Blocked'
									: vi
										? 'Cần kiểm tra'
										: 'Needs checking'}
							</p>
							<p className='mt-1' data-testid='allergen-profile-match'>
								{cause}
							</p>
							{labels.length > 0 && (
								<span data-testid='allergen-present-groups' className='sr-only'>
									{labels.join(', ')}
								</span>
							)}
							{a && <EvidenceDetails assessment={a} />}
							{a?.clarification && onAnswer && (
								<AllergenQuestions
									key={JSON.stringify([
										alternative,
										scope,
										a.clarification.answers,
									])}
									review={a.clarification}
									submit={fields => onAnswer(alternative, fields)}
								/>
							)}
							{a && !a.explanation?.claims?.length && a.sources.length > 0 && (
								<details
									className='mt-2'
									data-testid='allergen-evidence-sources'
								>
									<summary>
										{vi ? 'Nguồn phân loại' : 'Classification sources'}
									</summary>
									{a.sources
										.filter(s => s.url.startsWith('https://'))
										.map(s => (
											<a className='mr-2 underline' key={s.url} href={s.url}>
												{s.title}
											</a>
										))}
								</details>
							)}
							<button
								type='button'
								disabled
								className='mt-2 cursor-not-allowed opacity-70'
							>
								{vi ? 'Không thể chọn' : 'Cannot select'}
							</button>
						</li>
					)
				})}
			</ul>
		</section>
	)
}
