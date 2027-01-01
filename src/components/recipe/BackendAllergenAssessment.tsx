'use client'

import { useLocale } from 'next-intl'
import { EvidenceDetails } from './IngredientEvidence'
import type { BackendAllergenAssessment } from '@/lib/backend-allergen-assessment'

export function BackendAllergenAssessmentView({
	assessment,
	loading,
	unavailable,
}: {
	assessment?: BackendAllergenAssessment
	loading?: boolean
	unavailable?: boolean
}) {
	const vi = useLocale().startsWith('vi')
	if (!assessment)
		return (
			<div
				role='status'
				data-testid='backend-allergen-assessment'
				data-decision='unknown'
				className='rounded-lg border border-border-subtle p-3 text-xs text-warning-vivid'
			>
				{loading
					? vi
						? 'Đang đối chiếu nhóm dị ứng với hồ sơ đã lưu…'
						: 'Checking allergen groups against your saved profile…'
					: vi
						? 'Chưa đọc được kết quả dị ứng backend; chưa thể xác nhận lựa chọn này.'
						: 'Backend allergen result unavailable; this option cannot be confirmed yet.'}
				{unavailable && (
					<p>
						{vi
							? 'Thử lại để đọc đúng hồ sơ và dữ liệu thành phần.'
							: 'Retry to verify the saved profile and ingredient evidence.'}
					</p>
				)}
			</div>
		)
	const a = assessment
	const label = (id: string) => {
		const group = a.groupEvidence.find(group => group.id === id)
		return group ? (vi ? group.labelVi : group.labelEn) : id
	}
	const joined = (ids: string[]) => ids.map(label).join(', ')
	const matches = [
		...a.matchedAllergens.map(label),
		...a.matchedCustomTerms,
	].join(', ')
	const profile = [
		...a.requestedGroups.map(label),
		...a.profileCustomTerms,
	].join(', ')
	const sources = [
		...new Map(a.sources.map(source => [source.url, source])).values(),
	]
	return (
		<section
			role='status'
			data-testid='backend-allergen-assessment'
			data-decision={a.decision}
			className={`space-y-4 rounded-xl border p-4 text-sm leading-6 ${a.decision === 'blocked' ? 'border-error/40 text-error' : 'border-border-subtle text-text-secondary'}`}
		>
			<EvidenceDetails assessment={a} />
			<dl className='space-y-4'>
				<div>
					<dt className='font-semibold'>
						{vi ? 'Nhóm nguồn dị ứng' : 'Allergen source groups'}
					</dt>
					<dd data-testid='allergen-present-groups'>
						{a.presentGroups.length
							? joined(a.presentGroups)
							: a.evidenceRecognized
								? vi
									? 'Chưa ghi nhận nhóm trong thành phần đã rà; không xác nhận sản phẩm không có dị nguyên.'
									: 'No group indicated in reviewed ingredients; this is not an allergen-free product claim.'
								: vi
									? 'Chưa xác định đầy đủ thành phần hoặc sản phẩm.'
									: 'Ingredient or product composition is not fully identified.'}
					</dd>
				</div>
				<div>
					<dt className='font-semibold'>
						{vi ? 'Đối chiếu hồ sơ đã lưu' : 'Saved-profile comparison'}
					</dt>
					<dd data-testid='allergen-profile-match'>
						{a.decision === 'blocked'
							? matches
								? vi
									? `Trùng: ${matches}. Đã chặn lựa chọn này.`
									: `Conflict: ${matches}. This option is blocked.`
								: vi
									? 'Đã bị backend chặn; cần rà điều kiện hoặc nhóm xung đột cụ thể.'
									: 'Blocked by backend policy; review the specific constraint or source conflict.'
							: a.profileMatchStatus === 'no_active_constraints'
								? vi
									? 'Hồ sơ đang để trống; chưa có nhóm dị ứng để đối chiếu cá nhân.'
									: 'The saved profile is empty; no personal allergen constraints are set.'
								: a.decision === 'unknown'
									? vi
										? 'Chưa đủ bằng chứng để kết luận có trùng hồ sơ hay không.'
										: 'More evidence is needed to determine whether this conflicts with your profile.'
									: vi
										? 'Chưa thấy trùng nhóm đã lưu trong phạm vi nguồn thành phần được rà.'
										: 'No conflict with saved groups in the reviewed ingredient-source scope.'}
					</dd>
					{profile && (
						<dd className='mt-1' data-testid='allergen-profile-groups'>
							{vi ? 'Nhóm cần tránh: ' : 'Avoiding: '}
							{profile}
						</dd>
					)}
				</div>
				<div>
					<dt className='font-semibold'>
						{vi ? 'Tiếp xúc chéo' : 'Cross-contact'}
					</dt>
					<dd>
						{vi
							? 'Chưa xác minh; vẫn cần kiểm nhãn và thông tin sản phẩm.'
							: 'Not verified; still check product labels and cross-contact information.'}
					</dd>
				</div>
			</dl>
			{sources.length > 0 && (
				<div className='space-y-3 break-words' data-testid='allergen-evidence-sources'>
					<p className='font-semibold'>
						{vi ? 'Nguồn đối chiếu thành phần' : 'Ingredient-source references'}
					</p>
					<ul className="space-y-2 py-1">
						{sources.map(
							source =>
								/^https:\/\//.test(source.url) && (
									<li key={source.url}>
										<a
											className='text-brand underline'
											href={source.url}
											target='_blank'
											rel='noopener noreferrer'
										>
											{source.title}
										</a>
									</li>
								),
						)}
					</ul>
				</div>
			)}
			<details
				className='rounded border border-border-subtle p-2'
				data-testid='allergen-group-coverage'
			>
				<summary className='cursor-pointer font-medium'>
					{vi
						? 'Chi tiết các nhóm và nguồn phân loại'
						: 'Group details and classification references'}
				</summary>
				<p className='mt-2'>
					{vi
						? '14 nhóm theo FSA; lúa mì được tách riêng theo FDA. Dị ứng khác vẫn cần đối chiếu riêng. “Chưa ghi nhận” không có nghĩa sản phẩm không chứa dị nguyên.'
						: 'FSA’s 14 categories, with wheat separately tracked for FDA requirements. Other allergies need separate evidence. “Not indicated” does not prove product absence.'}
				</p>
				<ul className='mt-2 space-y-2'>
					{a.groupEvidence.map(group => (
						<li
							key={group.id}
							data-group-id={group.id}
							data-group-status={group.status}
						>
							<span className='font-semibold'>
								{vi ? group.labelVi : group.labelEn}
							</span>
							{': '}
							{group.status === 'present'
								? vi
									? 'Có nguồn thành phần thuộc nhóm này'
									: 'Ingredient source in this group'
								: group.status === 'unknown'
									? vi
										? 'Cần xác minh thành phần / dạng sản phẩm'
										: 'Composition or product-form evidence needed'
									: vi
										? 'Chưa ghi nhận trong nguồn thành phần đã rà'
										: 'Not indicated in reviewed ingredient sources'}
							{group.requested && (
								<span>
									{vi
										? ' · Có trong yêu cầu cần tránh'
										: ' · Requested avoidance'}
								</span>
							)}
							<div>
								{group.sources.map((source, index) => (
									<a
										key={source.url}
										className='mr-2 text-brand underline'
										href={source.url}
										target='_blank'
										rel='noopener noreferrer'
									>
										{source.title}
										{index < group.sources.length - 1 ? ';' : ''}
									</a>
								))}
							</div>
							{(vi ? group.noteVi : group.noteEn) && (
								<p>{vi ? group.noteVi : group.noteEn}</p>
							)}
						</li>
					))}
				</ul>
			</details>
		</section>
	)
}
