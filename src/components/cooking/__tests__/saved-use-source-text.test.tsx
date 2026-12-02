import { fireEvent, render, screen } from '@testing-library/react'
import { SavedUseSourceText } from '../SavedUseSourceText'

let mockLocale = 'vi'

jest.mock('next-intl', () => {
	const dictionaries = {
		en: require('../../../../messages/en.json'),
		vi: require('../../../../messages/vi.json'),
	}

	return {
		useLocale: () => mockLocale,
		useTranslations:
			(namespace: string) => (key: string, values?: Record<string, string>) => {
				const template =
					dictionaries[mockLocale as keyof typeof dictionaries][namespace][
						key
					] ?? key
				return template.replace(
					/\{([^}]+)\}/g,
					(_match: string, name: string) => values?.[name] ?? `{${name}}`,
				)
			},
	}
})

describe('SavedUseSourceText', () => {
	it('shows reviewed Vietnamese for the two saved notes and alternatives, with source text on demand', () => {
		render(
			<div>
				<SavedUseSourceText field='context' value='for higher heat' />
				<SavedUseSourceText field='context' value='For vegan baking' />
				<SavedUseSourceText field='alternative' value='Ghee' />
				<SavedUseSourceText field='alternative' value='Coconut oil' />
				<SavedUseSourceText field='alternative' value='butter' />
				<SavedUseSourceText
					field='alternative'
					value='a new source ingredient'
				/>
				<SavedUseSourceText field='context' value='A new source note' />
			</div>,
		)

		expect(
			screen.getByText('Ghi chú đã lưu: Dùng ở nhiệt độ cao hơn'),
		).toBeTruthy()
		expect(
			screen.getByText('Ghi chú đã lưu: Dành cho làm bánh thuần chay'),
		).toBeTruthy()
		expect(screen.getByText('Bơ ghee')).toBeTruthy()
		expect(screen.getByText('Dầu dừa')).toBeTruthy()
		expect(screen.getByText('bơ')).toBeTruthy()
		expect(screen.getByText('a new source ingredient')).toBeTruthy()
		expect(screen.getByText('Ghi chú đã lưu: A new source note')).toBeTruthy()
		expect(
			screen.getAllByText(
				'Bản dịch từ ghi chú nguồn đã lưu · không phải suy luận AI',
			),
		).toHaveLength(5)
		expect(screen.getAllByText('Xem nguyên văn nguồn')).toHaveLength(5)

		const originalDisclosure = screen
			.getAllByText('Xem nguyên văn nguồn')[0]
			.closest('details')
		expect(originalDisclosure?.open).toBe(false)
		fireEvent.click(screen.getAllByText('Xem nguyên văn nguồn')[0])
		expect(originalDisclosure?.open).toBe(true)
		expect(
			screen.getByText('Nguyên văn từ nguồn: for higher heat'),
		).toBeTruthy()
	})

	it('leaves the English saved-note display unchanged', () => {
		mockLocale = 'en'
		render(<SavedUseSourceText field='context' value='for higher heat' />)

		expect(screen.getByText('Saved note: for higher heat')).toBeTruthy()
		expect(screen.queryByText('Show original wording')).toBeNull()
	})
})
