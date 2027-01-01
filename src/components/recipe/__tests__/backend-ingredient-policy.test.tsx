import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BackendIngredientPolicy } from '../BackendIngredientPolicy'
import { api } from '@/lib/axios'
import { assessment } from '../test-fixtures/backend-allergen-contract'

jest.mock('next-intl', () => ({ useLocale: () => 'vi' }))
jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))
jest.mock('@/store/authStore', () => ({
	useAuthStore: (selector: (state: unknown) => unknown) =>
		selector({ user: { userId: 'fixture', allergenFlags: ['milk'] } }),
}))

const row = (original = 'honey', candidate = 'Agave nectar') => ({
	original,
	candidate,
	allergenAssessment: assessment(),
	guidance: {
		status: 'system_fallback',
		ratioStatus: 'legacy_ratio_unverified',
		methodStatus: 'not_established',
		amountStatus: 'unverified_estimate',
		amount: '2 tbsp — chưa xác minh',
		method: 'Cần xác nhận cách chuẩn bị.',
		canAutoApply: false,
		notes: [],
		sources: [],
	},
})

afterEach(() => jest.clearAllMocks())

it('uses the authenticated backend result and labels a fallback as unverified', async () => {
	jest
		.mocked(api.post)
		.mockResolvedValue({ data: { success: true, data: { results: [row()] } } })
	render(
		<BackendIngredientPolicy
			original='honey'
			candidate='Agave nectar'
			quantity={2}
			unit='tbsp'
		/>,
	)
	expect(await screen.findByTestId('backend-policy-amount')).toHaveTextContent(
		'2 tbsp — chưa xác minh',
	)
	expect(screen.getByTestId('backend-ingredient-policy')).toHaveAttribute(
		'data-guidance-status',
		'system_fallback',
	)
	expect(screen.getByText(/Tỷ lệ mặc định của hệ thống/)).toBeInTheDocument()
	expect(screen.getByTestId('allergen-present-groups')).toHaveTextContent('Sữa')
	expect(screen.getByTestId('allergen-profile-match')).toHaveTextContent(
		'Chưa thấy trùng nhóm đã lưu',
	)
	expect(api.post).toHaveBeenCalledWith(
		'/api/v1/knowledge/ingredient-policy/evaluate',
		expect.objectContaining({
			original: 'honey',
			candidates: ['Agave nectar'],
		}),
		expect.anything(),
	)
})

it('rejects a response for a different candidate', async () => {
	jest
		.mocked(api.post)
		.mockResolvedValue({
			data: {
				success: true,
				data: { results: [row('honey', 'wrong candidate')] },
			},
		})
	render(<BackendIngredientPolicy original='honey' candidate='Agave nectar' />)
	expect(
		await screen.findByText(/Chưa đọc được kết quả dị ứng backend/),
	).toBeInTheDocument()
	expect(screen.queryByTestId('backend-policy-amount')).not.toBeInTheDocument()
})

it('shows the exact milk conflict and its source from the backend', async () => {
	jest
		.mocked(api.post)
		.mockResolvedValue({
			data: {
				success: true,
				data: {
					results: [
						{
							...row('butter', 'ghee'),
							allergenAssessment: assessment('blocked'),
						},
					],
				},
			},
		})
	render(<BackendIngredientPolicy original='butter' candidate='ghee' />)
	expect(await screen.findByTestId('allergen-profile-match')).toHaveTextContent(
		'Trùng nhóm cần tránh (Sữa)',
	)
	expect(screen.getByTestId('allergen-present-groups')).toHaveTextContent('Sữa')
	expect(
		screen.getByTestId('allergen-evidence-sources').querySelector('a'),
	).toHaveAttribute('href', expect.stringContaining('foodallergy.org'))
	expect(screen.queryByText(/Không tìm thấy tên khớp/)).not.toBeInTheDocument()
})

it('withholds an old response without the sourced group contract', async () => {
	jest
		.mocked(api.post)
		.mockResolvedValue({
			data: {
				success: true,
				data: {
					results: [
						{ ...row(), allergenAssessment: { decision: 'allow_bounded' } },
					],
				},
			},
		})
	render(<BackendIngredientPolicy original='honey' candidate='Agave nectar' />)
	expect(
		await screen.findByText(/Chưa đọc được kết quả dị ứng backend/),
	).toBeInTheDocument()
	expect(screen.queryByTestId('backend-policy-amount')).not.toBeInTheDocument()
})

it('clears old-pair evidence while a new pair is loading', async () => {
	jest
		.mocked(api.post)
		.mockResolvedValueOnce({
			data: { success: true, data: { results: [row()] } },
		})
	const view = render(
		<BackendIngredientPolicy original='honey' candidate='Agave nectar' />,
	)
	await screen.findByTestId('backend-policy-amount')
	jest.mocked(api.post).mockImplementationOnce(() => new Promise(() => {}))
	view.rerender(<BackendIngredientPolicy original='butter' candidate='ghee' />)
	await waitFor(() =>
		expect(
			screen.queryByText('2 tbsp — chưa xác minh'),
		).not.toBeInTheDocument(),
	)
})

it('asks only for the missing product on the card and sends its answer with the selected recipe step', async () => {
    const guide = row('garlic','garlic powder')
    const q = {key:'candidateForm',label:'Bạn dùng bột tỏi nào?',kind:'select',
        options:[{value:'specific',label:'Sản phẩm đã xác minh'}]}
    const response = (complete:boolean) => ({data:{success:true,data:{
        quantityContext:{status:'authored_step_ingredient',quantity:2,unit:'medium cloves'},
        results:[{...guide,guidance:{...guide.guidance,questions:complete?[]:[q],amount:complete?'0.5 tsp':'Cần biết loại bột tỏi.'}}]
    }}})
    jest.mocked(api.post).mockResolvedValueOnce(response(false)).mockResolvedValueOnce(response(true))
    render(<BackendIngredientPolicy original='garlic' candidate='garlic powder' recipeId='recipe-a' stepNumber={3}/>)
    const field=await screen.findByLabelText('Bạn dùng bột tỏi nào?')
    expect(screen.getByTestId('recipe-measure-source')).toHaveTextContent('2 medium cloves')
    expect(screen.getByTestId('ingredient-clarification').querySelectorAll('[data-field]')).toHaveLength(1)
    fireEvent.change(field,{target:{value:'specific'}})
    fireEvent.click(screen.getByRole('button',{name:'Tính lại'}))
    await waitFor(()=>expect(screen.getByTestId('backend-policy-amount')).toHaveTextContent('0.5 tsp'))
    expect(api.post).toHaveBeenLastCalledWith('/api/v1/knowledge/ingredient-policy/evaluate',
        expect.objectContaining({recipeId:'recipe-a',stepNumber:3,clarifications:{'garlic powder':{candidateForm:'specific'}}}),expect.anything())
    expect(screen.queryByLabelText('Bạn dùng bột tỏi nào?')).toBeNull()
})
