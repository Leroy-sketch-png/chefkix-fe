import { useLayoutEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ExternalLink } from 'lucide-react'
import {
	checkPantry,
	type PantryDiet,
	type PantryRequest,
	type PantryResult,
} from '@/services/pantryMatch'
import { cookingIngredientDisplay } from '@/lib/cooking/ingredient-display'
import { swapGuidance } from '@/lib/cooking/swap-guidance'
import { resolveAllergenSafety } from '@/lib/allergen-safety'
import { useAuthStore } from '@/store/authStore'

type GuidanceContext = {
	step: string
	recipeTitle: string
	amount: string
	unit: string
}
type Props = Omit<PantryRequest, 'diet' | 'actionState'> & {
	guidanceContext?: GuidanceContext
	active?: boolean
}

export function PantryCheck({
	guidanceContext,
	active = true,
	...inputs
}: Props) {
	const [diet, setDiet] = useState<PantryDiet | ''>('')
	const t = useTranslations('cooking')
	return (
		<div className='space-y-2 border-y border-border-subtle py-3'>
			<label className='block font-semibold'>
				{t('pantryWho')}
				<select
					aria-label={t('pantryWho')}
					className='mt-1 min-h-12 w-full rounded-md border border-border bg-bg-card px-2 font-normal'
					value={diet}
					disabled={!active}
					onChange={e => setDiet(e.target.value as PantryDiet | '')}
				>
					<option value=''>{t('pantrySkip')}</option>
					<option value='none'>{t('pantryNoAdditional')}</option>
					<option value='vegetarian'>{t('pantryVegetarian')}</option>
					<option value='vegan'>{t('pantryVegan')}</option>
					<option value='no_pork'>{t('pantryAvoidPork')}</option>
					<option value='pork_allowed'>{t('pantryPorkAllowed')}</option>
				</select>
			</label>
			<p className='text-xs text-text-secondary'>{t('pantryScope')}</p>
			{diet && (
				<PantryAction
					key={JSON.stringify([diet, inputs.available])}
					request={{ ...inputs, diet, actionState: 'unfinished' }}
					guidanceContext={guidanceContext}
					active={active}
				/>
			)}
		</div>
	)
}

// A change of request identity unmounts the action, including its pending result.
function PantryAction({
	request,
	guidanceContext,
	active,
}: {
	request: PantryRequest
	guidanceContext?: GuidanceContext
	active: boolean
}) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const flags = useAuthStore(state => state.user?.allergenFlags)
	const [result, setResult] = useState<PantryResult | 'pending' | null>(null)
	const blocked =
		result &&
		result !== 'pending' &&
		result.status === 'matched' &&
		resolveAllergenSafety(
			{ name: result.candidate, ratio: null, notes: '', confidenceScore: null },
			flags,
		).status === 'blocked'
	const guidance =
		!blocked &&
		result &&
		result !== 'pending' &&
		result.status === 'matched' &&
		guidanceContext
			? swapGuidance({
					original: request.ingredient,
					candidate: result.candidate,
					...guidanceContext,
					locale,
				})
			: null
	const pending = useRef<AbortController | null>(null)
	useLayoutEffect(() => () => pending.current?.abort(), [])
	useLayoutEffect(() => {
		if (!active) {
			pending.current?.abort()
			pending.current = null
			setResult(current => (current === 'pending' ? null : current))
		}
	}, [active])
	async function run() {
		if (!active || !request.available.length || pending.current) return
		const controller = new AbortController()
		pending.current = controller
		setResult('pending')
		try {
			const response = await checkPantry(request, controller.signal)
			if (!controller.signal.aborted) setResult(response)
		} catch {
			if (!controller.signal.aborted) setResult({ status: 'unavailable' })
		} finally {
			if (pending.current === controller) pending.current = null
		}
	}
	return (
		<>
			<button
				type='button'
				disabled={
					!active ||
					!request.available.length ||
					request.available.length > 30 ||
					result === 'pending'
				}
				onClick={run}
				className='min-h-12 w-full rounded-lg bg-text-primary px-3 py-2 font-semibold text-bg focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50'
			>
				{t('pantrySubmit')}
			</button>
			<div role='status' className='space-y-1 text-sm text-text-primary'>
				{result === 'pending' ? (
					t('pantryChecking')
				) : blocked ? (
					t('pantryWithheld')
				) : result?.status === 'matched' ? (
					<>
						<p className='font-semibold'>
							{t('pantryListed', {
								ingredient: cookingIngredientDisplay(
									locale,
									request.ingredient,
								),
								candidate: cookingIngredientDisplay(locale, result.candidate),
							})}
						</p>
						{result.changesVegetarian && (
							<p className='font-medium'>{t('pantryChangesVegetarian')}</p>
						)}
						{result.context && <SourceContext text={result.context} />}
						{guidance && (
							<dl className='space-y-2 text-sm'>
								{(['amount', 'change', 'action'] as const).map(field => (
									<div key={field}>
										<dt className='font-semibold'>
											{t(
												field === 'amount'
													? 'cookSwapAmount'
													: field === 'change'
														? 'cookSwapChange'
														: 'cookSwapAction',
											)}
										</dt>
										<dd>{guidance[field]}</dd>
									</div>
								))}
							</dl>
						)}
						<p className='text-xs text-text-secondary'>{t('pantryLimits')}</p>
						{result.sourceUrl && (
							<a
								href={result.sourceUrl}
								target='_blank'
								rel='noopener noreferrer'
								className='inline-flex min-h-11 items-center gap-1 underline'
							>
								{t('pantrySource')}
								<ExternalLink aria-hidden='true' className='size-4' />
							</a>
						)}
					</>
				) : result?.status === 'withheld' ? (
					t('pantryWithheld')
				) : result?.status === 'no_match' ? (
					t('pantryNone')
				) : result ? (
					t('pantryUnavailable')
				) : null}
			</div>
		</>
	)
}

function SourceContext({ text }: { text: string }) {
	const t = useTranslations('cooking')
	const boundary = text.search(/(?<=[.!?])\s+/u)
	return (
		<div className='text-sm text-text-secondary'>
			<p>
				{t('pantryContext', {
					context: boundary < 0 ? text : text.slice(0, boundary),
				})}
			</p>
			{boundary >= 0 && (
				<details>
					<summary className='cursor-pointer py-2 font-medium text-text-primary'>
						{t('pantryMore')}
					</summary>
					<p>{text.slice(boundary).trim()}</p>
				</details>
			)}
		</div>
	)
}
