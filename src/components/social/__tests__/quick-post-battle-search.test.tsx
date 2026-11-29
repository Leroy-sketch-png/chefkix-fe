import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QuickPostFAB } from '@/components/social/QuickPostFAB'
import { autocompleteSearch } from '@/services/search'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('framer-motion', () => ({
	motion: (() => {
		const components = new Map<string, React.ComponentType<Record<string, unknown>>>()
		return new Proxy(
			{},
			{
				get: (_target, tag: string) => {
					if (!components.has(tag)) {
						components.set(tag, ({ children, ...props }) => {
							const {
								initial: _initial,
								animate: _animate,
								exit: _exit,
								transition: _transition,
								whileHover: _whileHover,
								whileTap: _whileTap,
								...domProps
							} = props as Record<string, unknown>
							return React.createElement(tag, domProps, children as React.ReactNode)
						})
					}
					return components.get(tag)
				},
			},
		)
	})(),
	AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

jest.mock('@/hooks/useEscapeKey', () => ({ useEscapeKey: jest.fn() }))
jest.mock('@/services/post', () => ({ createPost: jest.fn() }))
jest.mock('@/services/ai', () => ({ moderateContent: jest.fn() }))
jest.mock('@/services/search', () => ({ autocompleteSearch: jest.fn() }))
jest.mock('@/components/ui/portal', () => ({
	Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
jest.mock('@/components/shared/MentionInput', () => ({
	MentionInput: () => <textarea aria-label='Caption' />,
}))
jest.mock('@/store/authStore', () => ({
	useAuthStore: () => ({ user: { userId: 'fixture-user' } }),
}))
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }))
jest.mock('@/lib/confetti', () => ({ triggerSuccessConfetti: jest.fn() }))
jest.mock('next/image', () => ({
	__esModule: true,
	default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} />,
}))

const mockedAutocompleteSearch = jest.mocked(autocompleteSearch)

function deferred<T>() {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(done => {
		resolve = done
	})
	return { promise, resolve }
}

describe('QuickPostFAB battle recipe search', () => {
	afterEach(() => jest.clearAllMocks())

	it('keeps late recipe results from replacing the current search', async () => {
		const older = deferred<Awaited<ReturnType<typeof autocompleteSearch>>>()
		const newer = deferred<Awaited<ReturnType<typeof autocompleteSearch>>>()
		mockedAutocompleteSearch.mockImplementation(query =>
			query === 'rice' ? older.promise : newer.promise,
		)

		render(<QuickPostFAB />)
		fireEvent.click(screen.getByRole('button', { name: 'fabAriaLabel' }))
		fireEvent.click(screen.getByRole('button', { name: 'fabModeBattle' }))
		fireEvent.click(screen.getAllByRole('button', { name: 'fabBattleSearchRecipes' })[0])
		const search = screen.getByRole('textbox', { name: 'fabBattleSearchPlaceholder' })

		fireEvent.change(search, { target: { value: 'rice' } })
		await waitFor(() =>
			expect(mockedAutocompleteSearch).toHaveBeenCalledWith('rice', 'recipes', 6),
		)
		fireEvent.change(search, { target: { value: 'risotto' } })
		expect(search).toHaveValue('risotto')
		await waitFor(() =>
			expect(mockedAutocompleteSearch).toHaveBeenCalledWith('risotto', 'recipes', 6),
		)

		await act(async () => {
			newer.resolve({
				success: true,
				data: {
					recipes: {
						hits: [{ document: { id: 'recipe-new', title: 'Mushroom risotto' } }],
					},
				},
			} as never)
		})
		await screen.findByRole('button', { name: 'Mushroom risotto' })

		await act(async () => {
			older.resolve({
				success: true,
				data: {
					recipes: {
						hits: [{ document: { id: 'recipe-old', title: 'Rice pudding' } }],
					},
				},
			} as never)
		})

		expect(screen.getByRole('button', { name: 'Mushroom risotto' })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Rice pudding' })).toBeNull()
	})
})
