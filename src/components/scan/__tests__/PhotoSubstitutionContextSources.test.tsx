import { render, screen } from '@testing-library/react'
import { PhotoSubstitutionContextSources } from '../PhotoSubstitutionContextSources'

let mockLocale = 'en'
jest.mock('next-intl', () => ({
	useLocale: () => mockLocale,
	useTranslations: () => (key: string) => key,
}))

const sources = [
	{
		kind: 'SUBSTITUTION_GUIDE' as const,
		title: 'NDSU guide',
		url: 'https://www.ndsu.edu/guide',
		description: 'Small clove guide',
		descriptionVi: 'Hướng dẫn tép nhỏ',
	},
	{
		kind: 'RECIPE_EXAMPLE' as const,
		title: 'Dry rub example',
		url: 'https://www.ncsu.edu/example',
		description: 'Separate recipe',
		descriptionVi: 'Công thức khác',
	},
]

it('separates guide and recipe sources and chooses the display language', () => {
	mockLocale = 'vi'
	const { rerender } = render(
		<PhotoSubstitutionContextSources sources={sources} />,
	)
	expect(screen.getByText('Hướng dẫn tép nhỏ')).toBeInTheDocument()
	expect(screen.getByText('Công thức khác')).toBeInTheDocument()
	expect(screen.getByRole('link', { name: 'NDSU guide' })).toHaveAttribute(
		'href',
		sources[0].url,
	)
	expect(screen.getByRole('link', { name: 'Dry rub example' })).toHaveAttribute(
		'rel',
		'noopener noreferrer',
	)
	mockLocale = 'en'
	rerender(<PhotoSubstitutionContextSources sources={sources} />)
	expect(screen.getByText('Small clove guide')).toBeInTheDocument()
})

it('does not render unsafe or malformed source links', () => {
	const { container } = render(
		<PhotoSubstitutionContextSources
			sources={[
				{ ...sources[0], url: 'javascript:alert(1)' },
				{ ...sources[1], url: 'not a URL' },
			]}
		/>,
	)
	expect(screen.getByRole('note')).toHaveTextContent(
		'scanSubstitutionSourceUnavailable',
	)
	expect(container.querySelector('a')).toBeNull()
})

it('explains when no pair-specific source is available', () => {
	render(<PhotoSubstitutionContextSources sources={[]} />)
	expect(screen.getByRole('note')).toHaveTextContent(
		'scanSubstitutionSourceUnavailable',
	)
	expect(screen.queryByRole('link')).not.toBeInTheDocument()
})
