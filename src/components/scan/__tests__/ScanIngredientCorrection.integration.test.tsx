import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ScanIngredientWorkspace } from '@/components/scan/ScanIngredientWorkspace'
import { detectIngredients } from '@/services/ingredient-detection'
import { findRecipesFromIngredients } from '@/services/photo-intelligence'
import { useScanIngredientDraftStore } from '@/store/scanIngredientDraftStore'
import { useAuthStore } from '@/store/authStore'

jest.mock('next-intl', () => {
	const dictionaries = {
		en: (
			jest.requireActual('../../../../messages/en.json') as {
				cooking: Record<string, string>
			}
		).cooking,
		vi: (
			jest.requireActual('../../../../messages/vi.json') as {
				cooking: Record<string, string>
			}
		).cooking,
	}
	const translate = (key: string, values?: Record<string, string | number>) => {
		const locale = (
			globalThis as typeof globalThis & { __scanTestLocale?: string }
		).__scanTestLocale
		const template = dictionaries[locale === 'vi' ? 'vi' : 'en'][key] ?? key
		return values
			? template.replace(/\{([^}]+)\}/g, (_, name: string) =>
					String(values[name] ?? ''),
				)
			: template
	}
	return { useTranslations: () => translate }
})

jest.mock('@/services/ingredient-detection', () => ({
	...jest.requireActual('@/services/ingredient-detection'),
	detectIngredients: jest.fn(),
}))

jest.mock('@/services/photo-intelligence', () => ({
	findRecipesFromIngredients: jest.fn().mockResolvedValue({
		matches: [],
		queryIngredients: [],
		source: 'backend',
	}),
}))

describe('scan correction through the ingredient workspace', () => {
	beforeEach(() => {
		useAuthStore.setState({
			isAuthenticated: true,
			isHydrated: true,
			isLoading: false,
		})
		Reflect.set(globalThis, '__scanTestLocale', 'en')
		jest.clearAllMocks()
		URL.createObjectURL = jest.fn(() => 'blob:scanner-correction')
		URL.revokeObjectURL = jest.fn()
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'fixture-model',
			detections: [
				{
					id: 'carrot-detection',
					name: 'carrot',
					confidence: 0.81,
					boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
				},
			],
		})
		useScanIngredientDraftStore.getState().clear()
		useScanIngredientDraftStore.getState().setOwnerId(null)
	})

	afterEach(() => {
		Reflect.set(globalThis, '__scanTestLocale', 'en')
	})

	it('sends only the cook-confirmed correction to recipe matching, not the model label', async () => {
		render(<ScanIngredientWorkspace />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})

		await screen.findByText('Model detected: carrot')
		expect(screen.getByText('Model score: 0.81')).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Correct name' }))
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Ingredient name you see' }),
			{ target: { value: '  parsnip  ' } },
		)
		fireEvent.click(screen.getByRole('button', { name: 'Use corrected name' }))

		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['parsnip'],
				expect.any(AbortSignal),
			),
		)
		expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
			['carrot'],
			expect.any(AbortSignal),
		)
		expect(
			screen.getByText('Your correction: parsnip (not model-scored)'),
		).toBeInTheDocument()
		expect(
			screen.getByRole('list', { name: 'Confirmed scan ingredients' }),
		).toHaveTextContent('parsnip')
		expect(
			screen.getByRole('list', { name: 'Ingredients sent to recipe matching' }),
		).toHaveTextContent('parsnip')
	})

	it('shows model output in Vietnamese and sends only the cook correction', async () => {
		Reflect.set(globalThis, '__scanTestLocale', 'vi')
		jest.mocked(detectIngredients).mockResolvedValue({
			source: 'backend',
			model: 'fixture-model',
			detections: [
				{
					id: 'potato-detection',
					name: 'potato',
					confidence: 0.4517,
					boundingBox: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
				},
			],
		})
		render(<ScanIngredientWorkspace />)
		fireEvent.change(screen.getByTestId('ingredient-scanner-file-input'), {
			target: {
				files: [
					new File(['fixture'], 'ingredient.jpg', { type: 'image/jpeg' }),
				],
			},
		})

		await screen.findByText('Mô hình nhận diện: potato')
		expect(screen.getByText('Điểm mô hình trả về: 0.45')).toBeInTheDocument()
		expect(screen.getByText(/Kết quả vượt ngưỡng điểm/)).toBeInTheDocument()
		expect(
			screen.getByLabelText('Lọc kết quả theo ngưỡng điểm mô hình'),
		).toBeInTheDocument()
		expect(screen.getByText('Ngưỡng phát hiện')).toBeInTheDocument()
		expect(
			screen.getByRole('link', { name: 'Xem đồ thị tri thức →' }),
		).toBeInTheDocument()
		expect(
			screen.getByText(
				'Điểm mô hình không phải độ chính xác đã được hiệu chuẩn. Hãy xác nhận nguyên liệu trước khi tìm công thức.',
			),
		).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Sửa tên' }))
		fireEvent.change(
			screen.getByRole('textbox', { name: 'Tên nguyên liệu bạn nhìn thấy' }),
			{ target: { value: 'cà rốt' } },
		)
		fireEvent.click(screen.getByRole('button', { name: 'Dùng tên đã sửa' }))

		await waitFor(() =>
			expect(findRecipesFromIngredients).toHaveBeenLastCalledWith(
				['cà rốt'],
				expect.any(AbortSignal),
			),
		)
		expect(findRecipesFromIngredients).not.toHaveBeenCalledWith(
			['potato'],
			expect.any(AbortSignal),
		)
		expect(
			screen.getByText(
				'Bạn đã sửa tên: cà rốt (không phải nhãn do mô hình chấm)',
			),
		).toBeInTheDocument()
	})
})
