import { useSyncExternalStore } from 'react'
import { RotateCcw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import {
	isPendingUndo,
	pendingSnapshot,
	subscribePending,
	RETRY_RECOVERY_EVENT,
} from '@/lib/cooking/pending-recovery'
import { OfflineBanner } from './OfflineBanner'

export function CookConnectionStatus({
	pending,
	undo,
	retry,
}: {
	pending: boolean
	undo: boolean
	retry: () => void
}) {
	const { isOffline } = useOnlineStatus()
	const t = useTranslations('cooking')
	if (!pending) return <OfflineBanner isOffline={isOffline} variant='subtle' />
	return (
		<div
			role='status'
			className='flex shrink-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 border-b border-warning/30 bg-warning/10 px-3 py-1 text-sm leading-snug text-text-primary sm:gap-x-4'
		>
			<span className='min-w-0'>
				{undo
					? t(isOffline ? 'recoveryUndoOffline' : 'recoveryUndoPending')
					: t(isOffline ? 'recoveryPendingOffline' : 'recoveryPending')}
			</span>
			<button
				type='button'
				className='inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2 font-semibold underline underline-offset-4 hover:bg-warning/15 focus-visible:ring-2 focus-visible:ring-brand'
				onClick={retry}
			>
				<RotateCcw className='size-4' aria-hidden='true' />
				{t('checkRecovery')}
			</button>
		</div>
	)
}

export function DockedConnectionStatus() {
	const raw = useSyncExternalStore(
		subscribePending,
		pendingSnapshot,
		() => null,
	)
	return (
		<CookConnectionStatus
			pending={!!raw}
			undo={isPendingUndo(raw)}
			retry={() => window.dispatchEvent(new Event(RETRY_RECOVERY_EVENT))}
		/>
	)
}
