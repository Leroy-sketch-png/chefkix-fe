import { fireEvent, render, screen } from '@testing-library/react'
import { isKnownAuthor, RecipeAuthorByline } from '../RecipeAuthorByline'

jest.mock('next/image', () => ({
	__esModule: true,
	default: ({
		src,
		alt,
		onError,
	}: {
		src: string
		alt: string
		onError: () => void
	}) => (
		// eslint-disable-next-line @next/next/no-img-element
		<img src={src} alt={alt} onError={onError} />
	),
}))

describe('recipe attribution', () => {
	it('never treats a guest or missing author as the owner', () => {
		expect(isKnownAuthor(undefined, undefined)).toBe(false)
		expect(isKnownAuthor('', '')).toBe(false)
		expect(isKnownAuthor('viewer', undefined)).toBe(false)
		expect(isKnownAuthor('viewer', 'viewer')).toBe(true)
	})
	it('links a real account without inventing a handle for a display name', () => {
		render(
			<RecipeAuthorByline
				author={{ userId: 'author-123', displayName: 'ChefKix' }}
				fallbackName='Unknown chef'
			/>,
		)
		expect(screen.getByRole('link', { name: 'ChefKix' })).toHaveAttribute(
			'href',
			'/author-123',
		)
		expect(screen.queryByText(/@/)).not.toBeInTheDocument()
	})

	it('keeps incomplete attribution readable without a broken profile link', () => {
		render(
			<RecipeAuthorByline
				author={{ displayName: 'ChefKix' }}
				fallbackName='Unknown chef'
			/>,
		)
		expect(screen.getByText('ChefKix')).toBeInTheDocument()
		expect(screen.queryByRole('link')).not.toBeInTheDocument()
	})

	it('falls back when an avatar fails and never links a path-like identifier', () => {
		const { container } = render(
			<RecipeAuthorByline
				author={{
					userId: '../other',
					username: 'cook',
					avatarUrl: '/missing.png',
				}}
				fallbackName='Unknown chef'
			/>,
		)
		fireEvent.error(container.querySelector('img')!)
		fireEvent.error(container.querySelector('img')!)
		expect(container.querySelector('img')).toBeNull()
		expect(screen.getByText('@cook')).toBeInTheDocument()
		expect(screen.queryByRole('link')).not.toBeInTheDocument()
	})
})
