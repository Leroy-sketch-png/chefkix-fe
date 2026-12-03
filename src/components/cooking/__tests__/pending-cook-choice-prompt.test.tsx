import { render, screen } from '@testing-library/react'
import { PendingCookChoicePrompt } from '../PendingCookChoicePrompt'

let mockLocale: 'en' | 'vi' = 'vi'

jest.mock('next-intl', () => {
	const dictionaries = {
		en: require('../../../../messages/en.json'),
		vi: require('../../../../messages/vi.json'),
	}

	return {
		useLocale: () => mockLocale,
		useTranslations:
			(namespace: string) =>
			(key: string, values?: Record<string, string | number>) => {
				const template = dictionaries[mockLocale][namespace][key] ?? key
				return String(template).replace(
					/\{([^}]+)\}/g,
					(_match: string, name: string) =>
						String(values?.[name] ?? `{${name}}`),
				)
			},
	}
})

describe('PendingCookChoicePrompt', () => {
	it('shows reviewed Vietnamese terms while preserving the source context note', () => {
		render(
			<PendingCookChoicePrompt
				choice={{
					ownerId: 'cook-1',
					recipeId: 'recipe-1',
					originalIngredient: 'butter',
					substituteIngredient: 'Ghee',
					context: 'for higher heat',
				}}
				stepNumber={2}
				currentStepNumber={2}
				onApply={jest.fn()}
				onCancel={jest.fn()}
				safety={{
					status: 'check',
					flaggedAllergens: [],
					reason: 'No check available',
					source: 'profile',
				}}
			/>,
		)

		expect(
			screen.getByRole('heading', { name: 'Dùng Bơ ghee thay cho bơ?' }),
		).toBeTruthy()
		expect(
			screen.getByText('Ghi chú đã lưu: Dùng ở nhiệt độ cao hơn'),
		).toBeTruthy()
		expect(
			screen.getByRole('button', { name: 'Thêm lựa chọn của tôi vào bước 2' }),
		).toBeTruthy()
	})

	it('leaves unreviewed terms in their source wording', () => {
		render(
			<PendingCookChoicePrompt
				choice={{
					ownerId: 'cook-1',
					recipeId: 'recipe-1',
					originalIngredient: 'butter',
					substituteIngredient: 'margarine blend',
					context: 'A new source note',
				}}
				stepNumber={1}
				currentStepNumber={1}
				onApply={jest.fn()}
				onCancel={jest.fn()}
				safety={{
					status: 'check',
					flaggedAllergens: [],
					reason: 'No check available',
					source: 'profile',
				}}
			/>,
		)

		expect(
			screen.getByRole('heading', {
				name: 'Dùng margarine blend thay cho bơ?',
			}),
		).toBeTruthy()
	})

	it('keeps the add action disabled away from its bound step', () => {
		render(
			<PendingCookChoicePrompt
				choice={{
					ownerId: 'cook-1',
					recipeId: 'recipe-1',
					originalIngredient: 'butter',
					substituteIngredient: 'Ghee',
				}}
				stepNumber={2}
				currentStepNumber={1}
				onApply={jest.fn()}
				onCancel={jest.fn()}
				safety={{
					status: 'check',
					flaggedAllergens: [],
					reason: 'No check available',
					source: 'profile',
				}}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Thêm lựa chọn của tôi vào bước 2' }),
		).toBeDisabled()
		expect(
			screen.getByText(
				'Lựa chọn này dành cho bước 2. Hãy quay lại bước đó để thêm, hoặc hủy lựa chọn.',
			),
		).toBeTruthy()
	})
})
