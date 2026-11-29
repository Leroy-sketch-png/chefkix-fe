import { act, render, screen, waitFor } from '@testing-library/react'
import { ResumeCookingBanner } from '../ResumeCookingBanner'
import { getCurrentSession } from '@/services/cookingSession'
import { getRecipeById } from '@/services/recipe'
import { useAuthStore } from '@/store/authStore'
import { useCookingStore } from '@/store/cookingStore'
import { useUiStore } from '@/store/uiStore'

jest.mock('next-intl', () => {
	const translate = (key: string) => key
	return { useTranslations: () => translate }
})
jest.mock('@/services/cookingSession', () => ({ getCurrentSession: jest.fn() }))
jest.mock('@/services/recipe', () => ({ getRecipeById: jest.fn() }))
jest.mock('@/store/cookingStore', () => ({ useCookingStore: jest.fn() }))
jest.mock('@/store/uiStore', () => ({ useUiStore: jest.fn() }))
jest.mock('@/components/ui/button', () => ({
	Button: ({
		children,
		...props
	}: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button {...props}>{children}</button>
	),
}))
jest.mock('next/image', () => ({
	__esModule: true,
	default: ({ alt, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) => (
		<img alt={alt} {...props} />
	),
}))
jest.mock('framer-motion', () => {
	const React = require('react')
	return {
		motion: {
			div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) =>
				React.createElement('div', props, children),
		},
		AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
	}
})
jest.mock('@/lib/dev-log', () => ({ logDevError: jest.fn() }))

const mockCurrentSession = getCurrentSession as jest.Mock
const mockRecipe = getRecipeById as jest.Mock
const mockUseCookingStore = useCookingStore as unknown as jest.Mock
const mockUseUiStore = useUiStore as unknown as jest.Mock

function deferred<T>() {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(res => {
		resolve = res
	})
	return { promise, resolve }
}

describe('ResumeCookingBanner owner boundary', () => {
	beforeEach(() => {
		jest.clearAllMocks()
		useAuthStore.setState({ user: { userId: 'owner-a' } as never })
		mockUseCookingStore.mockReturnValue({
			session: null,
			resumeExistingSession: jest.fn(),
		})
		mockUseUiStore.mockReturnValue({
			expandCookingPanel: jest.fn(),
			cookingMode: 'hidden',
		})
	})

	it('discards an old owner’s delayed recipe and checks the new owner independently', async () => {
		const ownerACurrent = deferred<{ success: boolean; data: object }>()
		const ownerARecipe = deferred<{ success: boolean; data: object }>()
		const ownerBCurrent = deferred<{ success: boolean; data: null }>()
		mockCurrentSession
			.mockReturnValueOnce(ownerACurrent.promise)
			.mockReturnValueOnce(ownerBCurrent.promise)
		mockRecipe.mockReturnValue(ownerARecipe.promise)

		render(<ResumeCookingBanner />)
		await waitFor(() => expect(mockCurrentSession).toHaveBeenCalledTimes(1))
		ownerACurrent.resolve({
			success: true,
			data: {
				sessionId: 'owner-a-session',
				recipeId: 'owner-a-recipe',
				status: 'in_progress',
				currentStep: 1,
				totalSteps: 4,
				completedSteps: [],
			},
		})
		await waitFor(() => expect(mockRecipe).toHaveBeenCalledTimes(1))

		act(() => {
			useAuthStore.setState({ user: { userId: 'owner-b' } as never })
		})
		await waitFor(() => expect(mockCurrentSession).toHaveBeenCalledTimes(2))
		ownerARecipe.resolve({
			success: true,
			data: { id: 'owner-a-recipe', title: 'Owner A private recipe' },
		})
		ownerBCurrent.resolve({ success: true, data: null })

		await waitFor(() =>
			expect(
				screen.queryByText('Owner A private recipe'),
			).not.toBeInTheDocument(),
		)
		expect(screen.queryByText('resumeCooking')).not.toBeInTheDocument()
	})
})
