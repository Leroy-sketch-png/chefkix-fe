import { act, render } from '@testing-library/react'
import { toast } from 'sonner'
import { NetworkStatusProvider } from '../NetworkStatusProvider'
import { useUiStore } from '@/store/uiStore'
import { syncQueuedRequests } from '@/lib/offline/syncService'

jest.mock('sonner', () => ({
	toast: {
		warning: jest.fn(() => 'network-offline'),
		dismiss: jest.fn(),
		success: jest.fn(),
		loading: jest.fn(),
	},
}))
jest.mock('@/i18n/hooks', () => ({ useTranslations: () => (k: string) => k }))
jest.mock('@/lib/offline/offlineInterceptor', () => ({
	installOfflineInterceptor: jest.fn(),
}))
jest.mock('@/lib/offline/syncService', () => ({
	hasPendingSync: async () => true,
	syncQueuedRequests: jest.fn(async () => ({ success: 1 })),
}))

it.each(['mini', 'docked', 'expanded'] as const)(
	'keeps global feedback outside cooking, suppresses duplicate toasts in %s without stopping sync',
	async cookingMode => {
		jest.clearAllMocks()
		useUiStore.setState({ cookingMode: 'hidden' })
		render(<NetworkStatusProvider />)
		act(() => {
			window.dispatchEvent(new Event('offline'))
		})
		expect(toast.warning).toHaveBeenCalledTimes(1)
		act(() => useUiStore.setState({ cookingMode }))
		expect(toast.dismiss).toHaveBeenCalledWith('network-offline')
		await act(async () => {
			window.dispatchEvent(new Event('offline'))
			window.dispatchEvent(new Event('online'))
		})
		expect(toast.warning).toHaveBeenCalledTimes(1)
		expect(toast.success).not.toHaveBeenCalled()
		expect(toast.loading).not.toHaveBeenCalled()
		expect(syncQueuedRequests).toHaveBeenCalledTimes(1)
	},
)
