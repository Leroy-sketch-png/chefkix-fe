import React, { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MentionInput } from '@/components/shared/MentionInput'
import { getFollowing } from '@/services/social'
import { autocompleteSearch } from '@/services/search'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/services/social', () => ({
	getFollowing: jest.fn(),
}))

jest.mock('@/services/search', () => ({
	autocompleteSearch: jest
		.fn()
		.mockResolvedValue({ success: true, data: null }),
}))

jest.mock('@/components/ui/portal', () => ({
	Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

jest.mock('framer-motion', () => ({
	motion: new Proxy(
		{},
		{
			get:
				(_target, tag: string) =>
				({ children, ...props }: React.HTMLAttributes<HTMLElement>) =>
					React.createElement(tag, props, children),
		},
	),
	AnimatePresence: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}))

const mockedGetFollowing = jest.mocked(getFollowing)
const mockedAutocompleteSearch = jest.mocked(autocompleteSearch)

function deferred<T>() {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(done => {
		resolve = done
	})
	return { promise, resolve }
}

function Harness({ onTags }: { onTags: (ids: string[]) => void }) {
	const [value, setValue] = useState('')
	return (
		<>
			<MentionInput
				value={value}
				onChange={setValue}
				onTaggedUsersChange={onTags}
				placeholder='Write a caption'
			/>
			<button type='button' onClick={() => setValue('')}>
				Reset
			</button>
		</>
	)
}

describe('MentionInput identity lifecycle', () => {
	beforeEach(() => {
		mockedGetFollowing.mockResolvedValue({
			success: true,
			statusCode: 200,
			message: 'ok',
			data: [
				{
					userId: 'user-1',
					profileId: 'profile-1',
					username: 'linhnguyen',
					displayName: 'Linh Nguyen',
					firstName: 'Linh',
					lastName: 'Nguyen',
					avatarUrl: '',
				} as never,
			],
		})
	})

	it('inserts the canonical username and removes its identity after deletion', async () => {
		const onTags = jest.fn()
		render(<Harness onTags={onTags} />)
		const input = screen.getByPlaceholderText('Write a caption')

		fireEvent.change(input, {
			target: { value: '@lin', selectionStart: 4 },
		})
		fireEvent.click(await screen.findByRole('button', { name: /Linh Nguyen/ }))

		expect((input as HTMLInputElement).value).toBe('@linhnguyen ')
		expect(onTags).toHaveBeenLastCalledWith(['user-1'])

		fireEvent.change(input, {
			target: { value: 'Dinner is ready', selectionStart: 15 },
		})
		expect(onTags).toHaveBeenLastCalledWith([])
	})

	it('reconciles identities when the controlled value is reset externally', async () => {
		const onTags = jest.fn()
		render(<Harness onTags={onTags} />)
		const input = screen.getByPlaceholderText('Write a caption')

		fireEvent.change(input, {
			target: { value: '@lin', selectionStart: 4 },
		})
		fireEvent.click(await screen.findByRole('button', { name: /Linh Nguyen/ }))
		fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

		await waitFor(() => expect(onTags).toHaveBeenLastCalledWith([]))
	})

	it('does not show older remote matches after the mention query changes', async () => {
		const older = deferred<Awaited<ReturnType<typeof autocompleteSearch>>>()
		const newer = deferred<Awaited<ReturnType<typeof autocompleteSearch>>>()
		mockedAutocompleteSearch.mockImplementation(query =>
			query === 'li' ? older.promise : newer.promise,
		)
		const onTags = jest.fn()
		render(<Harness onTags={onTags} />)
		const input = screen.getByPlaceholderText('Write a caption')

		fireEvent.change(input, { target: { value: '@li', selectionStart: 3 } })
		await waitFor(() =>
			expect(mockedAutocompleteSearch).toHaveBeenCalledWith('li', 'users', 5),
		)

		fireEvent.change(input, { target: { value: '@lin', selectionStart: 4 } })
		await waitFor(() =>
			expect(mockedAutocompleteSearch).toHaveBeenCalledWith('lin', 'users', 5),
		)

		await act(async () => {
			newer.resolve({
				success: true,
				data: {
					users: {
						hits: [
							{
								document: {
								id: 'new-user',
								username: 'linhnew',
								displayName: 'Newer match',
								},
							},
						],
					},
				},
			} as never)
		})
		await screen.findByRole('button', { name: /Newer match/ })

		await act(async () => {
			older.resolve({
				success: true,
				data: {
					users: {
						hits: [
							{
								document: {
								id: 'old-user',
								username: 'lisaolder',
								 displayName: 'Older match',
								},
							},
						],
					},
				},
			} as never)
		})

		expect(screen.getByRole('button', { name: /Newer match/ })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: /Older match/ })).toBeNull()
	})
})
