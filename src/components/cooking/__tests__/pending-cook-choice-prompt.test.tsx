import { fireEvent, render, screen } from '@testing-library/react'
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
	it('cannot apply a previously saved extract choice on the current milk step', () => {
		const onApply = jest.fn()
		const onCancel = jest.fn()
		render(
			<PendingCookChoicePrompt
				choice={{
					ownerId: 'cook-1',
					recipeId: 'recipe-1',
					originalIngredient: 'sữa tươi',
					substituteIngredient: 'chiết xuất vani nguyên chất',
				}}
				stepNumber={2}
				currentStepNumber={2}
				stepDescription='Rây bột. Cho 125 ml sữa tươi vào tô bột, khuấy đều.'
				safety={{
					status: 'check',
					flaggedAllergens: [],
					reason: '',
					source: 'profile',
				}}
				onApply={onApply}
				onCancel={onCancel}
			/>,
		)
		const apply = screen.getByRole('button', {
			name: 'Thêm lựa chọn của tôi vào bước 2',
		})
		expect(apply).toBeDisabled()
		fireEvent.click(apply)
		expect(onApply).not.toHaveBeenCalled()
		expect(screen.getByText(/^Chiết xuất này chỉ tạo hương/)).toBeVisible()
		expect(onCancel).not.toHaveBeenCalled()
	})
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

	it('shows a Vietnamese creator-written variation before the cook accepts it', () => {
		mockLocale = 'vi'
		render(
			<PendingCookChoicePrompt
				choice={{
					ownerId: 'cook-1',
					recipeId: 'recipe-1',
					originalIngredient: 'nấm hương tươi',
					substituteIngredient: 'nấm hương khô',
					authoredVariation: {
						id: 'shiitake-form-1',
						originalForm: 'nấm hương tươi',
						alternativeForm: 'nấm hương khô',
						instruction:
							'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
						authorName: 'Minh',
					},
				}}
				stepNumber={1}
				stepTitle='Sơ chế nấm'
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

		expect(screen.getByText('Biến thể do tác giả công thức viết')).toBeTruthy()
		expect(screen.getByText('Tác giả: Minh')).toBeTruthy()
		expect(
			screen.getByText(
				'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
			),
		).toBeTruthy()
		expect(
			screen.getByText(
				'Đây là nội dung công thức, không phải gợi ý từ mô hình hay xác nhận an toàn. Lựa chọn chỉ áp dụng cho bước này; hướng dẫn gốc vẫn được giữ nguyên.',
			),
		).toBeTruthy()
	})
})
