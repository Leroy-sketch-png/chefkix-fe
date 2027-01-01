'use client'
import { useState, useEffect, type ReactNode } from 'react'
import { useLocale } from 'next-intl'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import {
	Check,
	ChevronRight,
	Info,
	Lock,
	Network,
	TriangleAlert,
} from 'lucide-react'
import {
	resolveProductGraphPairIdentities,
	getProductFoodPairEvidence,
} from '@/features/graph-explorer/services/productGraphService'
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogDescription,
	DialogTrigger,
} from '@/components/ui/dialog'
import type { BackendAllergenAssessment as A } from '@/lib/backend-allergen-assessment'
import { EvidenceDetails } from './IngredientEvidence'
import { AllergenQuestions } from './AllergenQuestions'
import type { IngredientPolicyResult } from './BackendIngredientPolicy'
import type { SwapHint } from '@/services/cook-discovery'

export function manualReview(a?: A) {
	return (
		!!a &&
		a.decision === 'unknown' &&
		!!a.graphRevision &&
		a.selectionPolicy?.mode === 'manual_confirmation' &&
		!a.clarification?.needsCrossContact &&
		!a.matchedAllergens.length &&
		!a.matchedCustomTerms.length &&
		!a.groupEvidence.some(g => g.matched) &&
		a.profileMatchStatus !== 'conflict'
	)
}

type NodeRow = {
	name: string
	label: string
	assessment: A
	disabled?: boolean
	incompatible?: boolean
}
export function SwapMap({
	original,
	rows,
	render,
	scope,
	selection,
	onPick,
}: {
	selection?: { scope: string; name: string }
	onPick?: (p: { scope: string; name: string }) => void
	original: string
	rows: NodeRow[]
	scope: string
	render: (name: string) => ReactNode
}) {
	const vi = useLocale().startsWith('vi')
	const [localPick, setLocalPick] = useState({ scope: '', name: '' })
	const pick = selection ?? localPick
	const setPick = onPick ?? setLocalPick
	const selected = rows.find(x => pick.scope === scope && pick.name === x.name)
	if (!rows.length) return null
	return (
		<div className='space-y-4' data-testid='swap-map'>
			<div className='flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-text-secondary'>
				{[
					[vi ? 'Có thể chọn' : 'Selectable', 'bg-emerald-600'],
					[vi ? 'Cần kiểm tra' : 'Check first', 'bg-amber-400'],
					[vi ? 'Chờ xác minh · khóa' : 'Review required · locked', 'bg-amber-600'],
					[vi ? 'Bị chặn' : 'Blocked', 'bg-rose-600'],
				].map(([s, c]) => (
					<span key={s} className='flex items-center gap-1.5'>
						<i className={'size-2.5 rounded-full ' + c} />
						{s}
					</span>
				))}
			</div>
			<div className='flex items-center py-1'>
				<div className='w-[28%] break-words rounded-2xl border border-border-medium bg-bg-card px-2 py-4 text-center text-sm font-bold text-text-primary'>
					{original}
				</div>
				<span className='h-px w-[6%] bg-zinc-400' />
				<div className='flex min-w-0 flex-1 flex-col'>
					{rows.map(
						({ name, label, assessment: a, disabled, incompatible }, i) => {
							const stop = disabled || a.decision === 'blocked',
								ok = !stop && !incompatible && a.decision === 'allow_bounded'
							const locked = !ok && !stop && !incompatible && !manualReview(a)
							const Icon = locked ? Lock : incompatible
								? Info
								: stop
									? Lock
									: ok
										? Check
										: TriangleAlert
							const status = locked ? (vi ? 'Chờ xác minh · khóa' : 'Review required · locked') : incompatible
								? vi
									? 'Không hợp bước này'
									: 'Wrong cooking role'
								: stop
									? vi
										? 'Chặn'
										: 'Blocked'
									: ok
										? vi
											? 'Có thể chọn'
											: 'Selectable'
										: vi
											? 'Chưa rõ'
											: 'Unverified'
							return (
								<div key={name} className='relative flex items-center py-1.5'>
									{i > 0 && (
										<span className='absolute top-0 left-0 h-1/2 border-l border-zinc-400' />
									)}
									{i < rows.length - 1 && (
										<span className='absolute bottom-0 left-0 h-1/2 border-l border-zinc-400' />
									)}
									<span className='h-px w-[10%] bg-zinc-400' />
									<button
										type='button'
										aria-expanded={selected?.name === name}
										data-testid='swap-node'
										data-candidate={name}
										data-selection={a.selectionPolicy?.mode ?? 'locked'}
										data-decision={stop ? 'blocked' : a.decision}
										onClick={() =>
											setPick({
												scope,
												name: selected?.name === name ? '' : name,
											})
										}
										className={
											'flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition hover:shadow-sm focus-visible:ring-2 aria-expanded:ring-2 aria-expanded:ring-current ' +
											(incompatible
												? 'border-zinc-300 bg-zinc-100 text-zinc-800'
												: stop
													? 'border-rose-300 bg-rose-50 text-rose-900'
													: ok
														? 'border-emerald-300 bg-emerald-50 text-emerald-900'
														: locked ? 'border-amber-600 bg-amber-100 text-amber-950'
														: 'border-amber-300 bg-amber-50 text-amber-950')
										}
									>
										<Icon className='size-4 shrink-0' />
										<span className='min-w-0 flex-1 break-words'>
											{label}
											<span
												className={incompatible || locked ? 'block text-xs' : 'sr-only'}
											>
												{' '}
												· {status}
											</span>
										</span>
										<ChevronRight
											className={
												'size-4 shrink-0 ' +
												(selected?.name === name ? 'rotate-90' : '')
											}
										/>
									</button>
								</div>
							)
						},
					)}
				</div>
			</div>
			{selected ? (
				<div
					key={selected.name}
					className='space-y-3 rounded-2xl border border-border-medium bg-bg-card p-4'
					data-testid='swap-selection'
				>
					{render(selected.name)}
				</div>
			) : (
				<p className='text-center text-xs text-text-secondary'>
					{vi
						? 'Chạm vào nguyên liệu để xem lượng, cách dùng và dị ứng.'
						: 'Select an ingredient to see amounts, directions and allergens.'}
				</p>
			)}
		</div>
	)
}

export function ReviewNode({
	row,
	submit,
	choose,
	disabled,
}: {
	row: IngredientPolicyResult
	submit: (fields: Record<string, string> | null) => void
	choose?: () => Promise<boolean>
	disabled?: boolean
}) {
	const vi = useLocale().startsWith('vi')
	const a = row.allergenAssessment
	const [checked, setChecked] = useState(false)
	const [dirty, setDirty] = useState(false)

	useEffect(() => {
		setChecked(false)
		setDirty(false)
		setFailed(false)
	}, [a])
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	const blocked = a.decision === 'blocked' || disabled
	const labels = a.groupEvidence
		.filter(x => x.matched)
		.map(x => (vi ? x.labelVi : x.labelEn))
	const manual = !blocked && manualReview(a) && choose
	const why = a.selectionPolicy?.reason
	const lockedMessage = why === 'cross_contact'
		? (vi ? 'Có cảnh báo hoặc yêu cầu kiểm tra tiếp xúc chéo. Tạm khóa lựa chọn.' : 'Cross-contact needs verification. Selection locked.')
		: why === 'conflicting_identity'
			? (vi ? 'Tên hoặc công thức có dấu hiệu trùng nhóm cần tránh. Chưa đủ căn cứ để chọn.' : 'Possible conflict with your restrictions. Selection locked.')
			: (vi ? 'Chưa đủ căn cứ về thành phần để chọn. Hãy kiểm tra đúng sản phẩm hoặc chọn nguyên liệu khác.' : 'Insufficient ingredient evidence. Check the product or use a different option.')
	return (
		<div
			data-testid='excluded-ingredient'
			data-decision={a.decision}
			data-candidate={row.candidate}
			className='space-y-4 text-sm leading-relaxed'
		>
			<strong className='block text-lg'>{cookingIngredientDisplay(vi ? 'vi' : 'en', row.candidate)}</strong>
			<p
				role='status'
				className={
					blocked
						? 'rounded-xl bg-rose-50 p-3 text-rose-950'
						: 'rounded-xl bg-amber-50 p-3 text-amber-950'
				}
				data-testid='allergen-profile-match'
			>
				{blocked
					? (vi ? 'Không thể chọn. ' : 'Blocked. ') +
						(labels.length
							? (vi
									? 'Trùng hồ sơ dị ứng của bạn. '
									: 'Matches your allergy profile. ') + labels.join(', ')
							: (vi ? a.explanation?.summaryVi : a.explanation?.summaryEn) ||
								a.reasonCode)
					: !manual ? lockedMessage : vi
						? 'Hệ thống chưa xác định được đầy đủ thành phần gây dị ứng. Hãy xem kỹ nhãn và nguy cơ tiếp xúc chéo trước khi dùng. Nếu chưa chắc, hãy chọn nguyên liệu khác.'
						: 'Allergens are not fully known. Check the label and cross-contact risks before use. Choose another ingredient if unsure.'}
			</p>
			{!!a.requestedGroups.length && (
				<p>
					{vi ? 'Nhóm bạn cần tránh' : 'Your restrictions'} ·{' '}
					{a.groupEvidence
						.filter(g => g.requested)
						.map(g => (vi ? g.labelVi : g.labelEn))
						.join(', ')}
				</p>
			)}
			{a.clarification && (
				<details className='rounded-xl border border-border-subtle p-3'
					onChangeCapture={() => { setDirty(true); setChecked(false) }}>
					<summary className='cursor-pointer font-medium'>
						{vi ? 'Kiểm tra thành phần trên nhãn' : 'Check label ingredients'}
					</summary>
					<fieldset disabled={busy}><AllergenQuestions review={a.clarification} submit={fields => { setChecked(false); submit(fields) }} /></fieldset>
				</details>
			)}
			<EvidenceDetails assessment={a} />
			{dirty && <p role="status">{vi ? 'Bấm “Đối chiếu lại” để kiểm tra nội dung vừa nhập.' : 'Recheck your edits before selecting.'}</p>}
			{manual ? (
				<>
					<label className='flex items-start gap-3'>
						<input
							className='mt-1 size-4 shrink-0'
							type='checkbox'
							checked={checked}
							disabled={dirty || busy}
							onChange={e => setChecked(e.target.checked)}
						/>
						{vi
							? 'Tôi đã kiểm tra sản phẩm và hiểu rằng ứng dụng chưa xác minh dị ứng.'
							: 'I checked the product and understand its allergens are unverified.'}
					</label>
					<button
						data-testid='manual-swap'
						className='min-h-11 w-full rounded-xl bg-amber-400 p-2 font-semibold text-amber-950 disabled:opacity-50'
						type='button'
						disabled={!checked || busy || dirty}
						onClick={async () => {
							setBusy(true)
							try {
								if (!(await manual())) {
									setFailed(true)
									setChecked(false)
								}
							} catch {
								setFailed(true)
							} finally {
								setBusy(false)
							}
						}}
					>
						{vi ? 'Tự chọn thay thế' : 'Choose manually'}
					</button>
					{failed && (
						<p role='alert'>
							{vi
								? 'Chưa lưu được. Vui lòng kiểm tra lại.'
								: 'Not saved. Check again.'}
						</p>
					)}
				</>
			) : (
				<button
					type='button'
					className='w-full rounded-xl bg-bg-elevated p-3'
					disabled
				>
					{vi ? 'Không thể chọn' : 'Cannot select'}
				</button>
			)}
		</div>
	)
}

export function CompoundMap({
	original,
	name,
}: {
	original: string
	name: string
}) {
	const vi = useLocale().startsWith('vi')
	const [open, toggle] = useState(false)
	const [result, setResult] = useState<Awaited<
		ReturnType<typeof getProductFoodPairEvidence>
	> | null>()
	const [page, setPage] = useState(0)
	useEffect(() => {
		if (!open) return
		const abort = new AbortController()
		setPage(0)
		setResult(undefined)
		resolveProductGraphPairIdentities(original, [name])
			.then(([id]) =>
				getProductFoodPairEvidence(id, original, name, abort.signal),
			)
			.then(x => {
				if (!abort.signal.aborted) setResult(x)
			})
			.catch(() => {
				if (!abort.signal.aborted) setResult(null)
			})
		return () => abort.abort()
	}, [open, name, original])
	const list = result?.sharedCompounds ?? []
	return (
		<Dialog open={open} onOpenChange={toggle}>
			<DialogTrigger asChild>
				<button
					className='flex min-h-10 items-center gap-2 text-sm font-semibold text-brand'
					type='button'
				>
					<Network className='size-4' />
					{vi ? 'Xem đồ thị hợp chất' : 'View compound graph'}
				</button>
			</DialogTrigger>
			<DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-3xl'>
				<DialogTitle>
					{vi ? 'Hợp chất chung theo FooDB' : 'Shared FooDB compounds'}
				</DialogTitle>
				<DialogDescription>
					{vi
						? 'Các đường nối cho biết hai nguyên liệu có chung hợp chất. Không dùng để kết luận về dị ứng hay hàm lượng.'
						: 'Connections show shared compounds only, not allergen or quantity evidence.'}
				</DialogDescription>
				{result === undefined ? (
					<p>…</p>
				) : !list.length ? (
					<p>
						{vi
							? 'Chưa có dữ liệu hợp chất chung cho cặp này.'
							: 'No shared compound data available for this pair.'}
					</p>
				) : (
					<>
						<div className='grid grid-cols-[23%_54%_23%] items-center py-3 text-center text-sm'>
							{[original, name].map((item, i) => (
								<strong
									key={i}
									style={{ gridRow: 1, gridColumn: i ? 3 : 1 }}
									className='break-words rounded-xl border border-brand/40 bg-bg-elevated px-1 py-3'
								>
									{item}
								</strong>
							))}
							<div className='relative col-start-2 row-start-1'>
								<span className='absolute left-0 top-1/2 h-px w-[6%] bg-sky-400' />
								<span className='absolute right-0 top-1/2 h-px w-[6%] bg-sky-400' />
								{list
									.slice(page * 6, page * 6 + 6)
									.map(({ name: n, id }, i, xs) => (
										<div key={id} className='relative flex items-center py-1.5'>
											{i > 0 && (
												<span className='absolute inset-x-[6%] top-0 h-1/2 border-x border-sky-400' />
											)}
											{i < xs.length - 1 && (
												<span className='absolute inset-x-[6%] bottom-0 h-1/2 border-x border-sky-400' />
											)}
											<span className='absolute inset-x-[6%] top-1/2 h-px bg-sky-400' />
											<details className='relative mx-auto w-[72%] rounded-xl border border-sky-300 bg-sky-50 px-2 py-2 text-xs break-words text-sky-950'>
												<summary className='cursor-pointer'>{n}</summary>
												{id}
											</details>
										</div>
									))}
							</div>
						</div>
						<div className='flex justify-between'>
							<button
								type='button'
								disabled={!page}
								onClick={() => setPage(page - 1)}
							>
								←
							</button>
							<span>
								{page * 6 + 1}–{Math.min(list.length, page * 6 + 6)} /{' '}
								{list.length}
							</span>
							<button
								type='button'
								disabled={(page + 1) * 6 >= list.length}
								onClick={() => setPage(page + 1)}
							>
								→
							</button>
						</div>
					</>
				)}
			</DialogContent>
		</Dialog>
	)
}

export function Hint({
	row,
	hint,
}: {
	row?: IngredientPolicyResult
	hint?: SwapHint
}) {
	const vi = useLocale().startsWith('vi')
	if (
		!row ||
		!hint ||
		row.allergenAssessment.decision !== 'allow_bounded' ||
		row.original.toLowerCase() !== 'garlic' ||
		row.candidate.toLowerCase() !== 'shallot' ||
		row.guidance?.methodStatus !== 'not_established' ||
		hint.role !== 'aromatic'
	)
		return null
	const q = row.quantityContext,
		n = Number(q?.quantity)
	const amt =
		q?.unit?.match(/^cloves?$/i) &&
		Number.isFinite(n) &&
		n > 0 &&
		n <= 12 &&
		typeof hint.tspPerClove === 'number' &&
		hint.tspPerClove > 0 &&
		hint.tspPerClove <= 1 &&
		!row.guidance.calculation
			? Math.round(n * hint.tspPerClove * 100) / 100
			: null
	return (
		<p className='rounded-xl bg-sky-50 p-3 text-sm text-sky-950'>
			<Info className='mr-1 inline size-4' />
			{vi
				? 'AI gợi ý thử, chưa xác minh. Xay hành tím cùng sốt, thêm từng ít.'
				: 'Unverified AI suggestion. Blend shallot into the sauce a little at a time.'}
			{amt ? ' ' + (vi ? 'Ước tính ' : 'Estimate ') + amt + ' tsp.' : null}
		</p>
	)
}
