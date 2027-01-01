'use client'

import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'

type Props = {
	ingredients: readonly string[]
	stepInstruction: string
	confirmedPantry: readonly string[]
	selected: readonly string[]
	onChange: (values: string[]) => void
	locale: string
	disabled?: boolean
	report?: string
	unseasoned?: readonly string[]
	onUnseasonedChange?: (values: string[]) => void
}

const key = (value: string) =>
	value.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ')

function mentions(text: string, name: string) {
	const escaped = key(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	return (
		Boolean(escaped) &&
		new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'u').test(
			key(text),
		)
	)
}

// Only maintained complete display labels may match localized instructions.
// The selected value always remains the original recipe ingredient.
function mentionsIngredient(text: string, name: string) {
	return [
		name,
		cookingIngredientDisplay('vi', name),
		cookingIngredientDisplay('en', name),
	].some(label => mentions(text, label))
}

// Conservative: contradictory or uncertain reports cannot qualify a supply.
// The user must separately confirm its unseasoned state.
export function canConfirmUnseasoned(report: string) {
	return (
		Boolean(key(report)) &&
		!/(?:\b(?:no|not|none|without|never|maybe|perhaps|seasoned|salted|already)\b|n['’]t\b|không|hết|đã nêm|nêm rồi|có thể|nếu)/iu.test(
			key(report),
		)
	)
}

function isOversaltedFilling(report: string) {
	return (
		canConfirmUnseasoned(report) &&
		/(?:\b(?:filling|mixture)\b[^.!?\n]{0,80}\b(?:too salty|oversalted)\b|\b(?:too salty|oversalted)\b[^.!?\n]{0,80}\b(?:filling|mixture)\b|(?:nhân|hỗn hợp)[^.!?\n]{0,40}(?:quá mặn|mặn quá))/iu.test(
			report,
		)
	)
}

/** Suggestions are only candidates. A click explicitly confirms availability. */
export function RecoverySupplies({
	ingredients,
	stepInstruction,
	confirmedPantry,
	selected,
	onChange,
	locale,
	disabled,
	report = '',
	unseasoned = [],
	onUnseasonedChange,
}: Props) {
	const vi = locale.toLowerCase().split(/[-_]/)[0] === 'vi'
	const pantry = new Set(confirmedPantry.map(key))
	const chosen = new Set(selected.map(key))
	const names = [
		...new Map(ingredients.filter(n => key(n)).map(n => [key(n), n])).values(),
	]
	const relevant = names.filter(name => {
		// More salt cannot correct an oversalted filling, even if it is in the pantry.
		if (isOversaltedFilling(report) && ['salt', 'muối'].includes(key(name)))
			return false
		if (pantry.has(key(name))) return true
		if (!mentionsIngredient(stepInstruction, name)) return false
		// Do not mistake a shorter name for a longer ingredient in the step.
		return !names.some(
			other =>
				key(other) !== key(name) &&
				mentionsIngredient(other, name) &&
				mentionsIngredient(stepInstruction, other),
		)
	})
	if (!relevant.length) return null
	return (
		<fieldset disabled={disabled} className='space-y-2'>
			<legend className='text-sm font-medium text-text-primary'>
				{vi ? 'Xác nhận nguyên liệu đang có' : 'Confirm what you have'}
			</legend>
			<p className='text-sm text-text-secondary'>
				{vi
					? 'Chỉ chọn nguyên liệu bạn thực sự có.'
					: 'Select only ingredients you actually have.'}
			</p>
			<div className='flex flex-wrap gap-2'>
				{relevant.map(name => (
					<button
						key={key(name)}
						type='button'
						aria-pressed={chosen.has(key(name))}
						className='min-h-11 rounded-md border border-border px-3 text-sm aria-pressed:bg-bg-elevated aria-pressed:font-semibold'
						onClick={() => {
							if (chosen.has(key(name))) {
								onUnseasonedChange?.(
									unseasoned.filter(v => key(v) !== key(name)),
								)
								onChange(selected.filter(value => key(value) !== key(name)))
							} else onChange([...selected, name])
						}}
					>
						{cookingIngredientDisplay(locale, name)}
					</button>
				))}
			</div>
			{onUnseasonedChange &&
				relevant
					.filter(name => chosen.has(key(name)))
					.map(name => (
						<label
							key={key(name)}
							className='flex min-h-11 items-center gap-2 text-sm'
						>
							<input
								type='checkbox'
								checked={
									canConfirmUnseasoned(report) &&
									unseasoned.some(v => key(v) === key(name))
								}
								disabled={!canConfirmUnseasoned(report)}
								onChange={event =>
									onUnseasonedChange(
										event.target.checked
											? [...unseasoned.filter(v => key(v) !== key(name)), name]
											: unseasoned.filter(v => key(v) !== key(name)),
									)
								}
							/>
							{vi
								? `Tôi xác nhận ${cookingIngredientDisplay(locale, name)} chưa nêm`
								: `I confirm ${cookingIngredientDisplay(locale, name)} is unseasoned`}
						</label>
					))}
		</fieldset>
	)
}
