'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { motion, AnimatePresence } from 'framer-motion'
import { COMMANDS, type VoiceAction } from '@/lib/voice'
import { Portal } from '@/components/ui/portal'
import { useFocusTrap } from '@/hooks/useFocusTrap'

/**
 * Voice command reference sheet.
 * Shows available commands and their aliases.
 *
 * Spec: vision_and_spec/22-voice-mode.txt Section 2
 */
export function VoiceHelpOverlay({
	show,
	onClose,
}: {
	show: boolean
	onClose: () => void
}) {
	const t = useTranslations('cooking')
	const locale = useLocale()
	const focusTrapRef = useFocusTrap<HTMLDivElement>(show)

	const commandLabels: Record<string, string> = {
		MUTE_GUIDANCE: t('cmdMuteGuidance'),
		RESUME_GUIDANCE: t('cmdResumeGuidance'),
		NEXT_STEP: t('cmdNextStep'),
		PREV_STEP: t('cmdPrevStep'),
		START_TIMER: t('cmdStartTimer'),
		STOP_TIMER: t('cmdStopTimer'),
		READ_STEP: t('cmdReadStep'),
		TIME_LEFT: t('cmdTimeLeft'),
		COMPLETE_STEP: t('cmdCompleteStep'),
		SHOW_HELP: t('cmdShowHelp'),
		TOGGLE_MESSY_HANDS: t('cmdToggleMessyHands'),
	}
	const vietnamesePhrases: Partial<Record<VoiceAction, string>> = {
		NEXT_STEP: t('voicePhraseNextStep'),
		PREV_STEP: t('voicePhrasePreviousStep'),
		READ_STEP: t('voicePhraseReadStep'),
		START_TIMER: t('voicePhraseStartTimer'),
		STOP_TIMER: t('voicePhraseStopTimer'),
	}

	useEffect(() => {
		if (!show) return
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onClose()
		}
		window.addEventListener('keydown', handleKeyDown)
		return () => window.removeEventListener('keydown', handleKeyDown)
	}, [show, onClose])
	return (
		<AnimatePresence>
			{show && (
				<Portal>
					<motion.div
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						ref={focusTrapRef}
						role='dialog'
						aria-modal='true'
						aria-labelledby='voice-help-title'
						className='fixed inset-0 z-modal flex items-center justify-center bg-black/40 backdrop-blur-sm'
						onClick={onClose}
					>
						<motion.div
							initial={{ scale: 0.9, opacity: 0 }}
							animate={{ scale: 1, opacity: 1 }}
							exit={{ scale: 0.9, opacity: 0 }}
							onClick={e => e.stopPropagation()}
							className='mx-4 w-full max-w-sm rounded-2xl bg-gradient-to-br from-bg-card via-bg-card to-bg-elevated/60 p-6 shadow-warm border border-border-subtle/80 ring-1 ring-white/8'
						>
							<div className='mb-4 flex items-center justify-between'>
								<h3
									id='voice-help-title'
									className='text-lg font-bold text-text-primary'
								>
									{t('voiceCommands')}
								</h3>
								<button
									type='button'
									onClick={onClose}
									aria-label={t('closeVoiceHelp')}
									className='flex size-10 items-center justify-center rounded-full text-text-muted hover:bg-bg-elevated focus-visible:ring-2 focus-visible:ring-brand/50'
								>
									<X className='size-4' />
								</button>
							</div>

							<div className='space-y-3'>
								{COMMANDS.map(cmd => (
									<div key={cmd.action} className='flex items-start gap-3'>
										<span className='mt-0.5 text-lg'>{cmd.icon}</span>
										<div>
											<p className='text-sm font-semibold text-text-primary'>
												{commandLabels[cmd.action]}
											</p>
											<p className='text-xs text-text-muted'>
												{t('voiceSay', {
													keywords: (locale === 'vi'
														? vietnamesePhrases[cmd.action]
															? [vietnamesePhrases[cmd.action]]
															: cmd.keywords
														: cmd.keywords
													)
														.map(k => `"${k}"`)
														.join(', '),
												})}
											</p>
										</div>
									</div>
								))}
							</div>

							<p className='mt-4 text-center text-xs text-text-muted'>
								{t('voiceTip')}
							</p>
							{locale === 'vi' && (
								<p className='mt-2 text-center text-xs text-text-secondary'>
									{t('voiceVietnameseCommandsPartial')}
								</p>
							)}
						</motion.div>
					</motion.div>
				</Portal>
			)}
		</AnimatePresence>
	)
}
