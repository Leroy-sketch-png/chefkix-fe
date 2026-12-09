'use client'

import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from '@/components/ui/dialog'

const stages = ['Wet', 'Flour', 'Fat', 'Unsure'] as const
type Stage = (typeof stages)[number]
const oils = ['Neutral', 'Coconut', 'Unknown'] as const

export function BananaBatterRescue({
	ingredientName,
}: {
	ingredientName: string
}) {
	const t = useTranslations('cooking')
	const [stage, setStage] = useState<Stage>()
	const [oil, setOil] = useState<(typeof oils)[number]>()
	const reset = () => {
		setStage(undefined)
		setOil(undefined)
	}
	return (
		<Dialog
			onOpenChange={open => {
				if (!open) reset()
			}}
		>
			<DialogTrigger asChild>
				<button
					type='button'
					className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand/10 focus-visible:ring-2 focus-visible:ring-brand/50'
					aria-label={t('findSubstituteForIngredient', {
						ingredient: ingredientName,
					})}
				>
					<ArrowLeftRight className='size-3.5' aria-hidden='true' />
					{t('findSubstitute')}
				</button>
			</DialogTrigger>
			<DialogContent className='max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto border-border-subtle bg-bg-card p-5'>
				<DialogTitle className='pr-6 text-lg font-bold text-text-primary'>
					{t('batterRescueTitle')}
				</DialogTitle>
				<DialogDescription className='text-sm text-text-secondary'>
					{t(
						stage === 'Flour'
							? 'bananaBatterAdviceFlour'
							: 'bananaBatterQuestion',
					)}
				</DialogDescription>
				{stage === 'Flour' ? (
					<div role='status' className='space-y-3 text-sm text-text-primary'>
						<section className='space-y-1'>
							<h3 className='font-bold'>{t('batterOilTitle')}</h3>
							<div className='grid gap-2'>
								{oils.map(kind => (
									<button
										key={kind}
										type='button'
										aria-pressed={oil === kind}
										className='min-h-12 rounded-lg border border-border-subtle px-3 py-2 text-left hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50 aria-pressed:border-brand aria-pressed:bg-brand/10'
										onClick={() => setOil(kind)}
									>
										{t(`batterOil${kind}`)}
									</button>
								))}
							</div>
							{oil && <p>{t(`batterOilAdvice${oil}`)}</p>}
							{(oil === 'Neutral' || oil === 'Coconut') && (
								<a
									className='text-brand underline'
									href='https://www.kingarthurbaking.com/recipes/whole-grain-banana-bread-recipe'
									target='_blank'
									rel='noopener noreferrer'
								>
									{t('batterOilSource')}
								</a>
							)}
						</section>
						<section className='space-y-1'>
							<h3 className='font-bold'>{t('bananaBatterButterAvailable')}</h3>
							<p>{t('bananaBatterFoldButter')}</p>
							<p>{t('bananaBatterMethodLimit')}</p>
						</section>
						<section className='space-y-1'>
							<h3 className='font-bold'>
								{t('bananaBatterButterUnavailable')}
							</h3>
							<p>{t('bananaBatterBakeAsIs')}</p>
						</section>
						<button
							type='button'
							className='min-h-12 text-left font-semibold text-brand underline'
							onClick={reset}
						>
							{t('bananaBatterChangeStage')}
						</button>
					</div>
				) : (
					<div className='grid gap-2'>
						{stages.map(option => (
							<button
								key={option}
								type='button'
								aria-pressed={stage === option}
								onClick={() => setStage(option)}
								className='min-h-12 rounded-lg border border-border-subtle px-3 py-2 text-left text-sm text-text-primary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50 aria-pressed:border-brand aria-pressed:bg-brand/10'
							>
								{t(`bananaBatterStage${option}`)}
							</button>
						))}
					</div>
				)}
				{stage && stage !== 'Flour' && (
					<div
						role='status'
						className='space-y-2 rounded-lg border border-border-subtle bg-bg-elevated p-3 text-sm text-text-primary'
					>
						<p>{t(`bananaBatterAdvice${stage}`)}</p>
						<p className='text-text-secondary'>{t('bananaBatterLimit')}</p>
					</div>
				)}
				<DialogClose asChild>
					<button
						type='button'
						className='min-h-12 rounded-lg border border-border-subtle px-3 py-2 text-sm font-semibold text-text-primary hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
					>
						{t('bananaBatterBack')}
					</button>
				</DialogClose>
			</DialogContent>
		</Dialog>
	)
}
