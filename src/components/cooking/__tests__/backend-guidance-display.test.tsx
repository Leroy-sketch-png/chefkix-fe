import { render, screen } from '@testing-library/react'
import { CookSwapSummary } from '../CookSwapSummary'
import { assessment } from '../../recipe/test-fixtures/backend-allergen-contract'
jest.mock('next-intl', () => ({ useLocale: () => 'vi', useTranslations: () => (key: string) => key }))
jest.mock('@/store/authStore', () => ({ useAuthStore: (select: (s: unknown) => unknown) => select({user:{userId:'fixture',allergenFlags:[]}}) }))
jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))

it('does not display old frontend or model amounts while backend evidence is pending', () => {
    render(<CookSwapSummary original='butter' replacement='ghee' amount='FAKE 1:1' action='MODEL METHOD'
        policyState={{loading:true,unavailable:false}} />)
    expect(screen.getByTestId('cook-result-amount')).not.toHaveTextContent('FAKE')
    expect(screen.getByTestId('cook-result-method')).not.toHaveTextContent('MODEL')
})

it('presents the backend estimate and exposes its constituent evidence separately from a tested recipe', () => {
    render(<CookSwapSummary original='butter' replacement='ghee' amount='OLD FIXED VALUE' policyState={{loading:false,unavailable:false,result:{
        original:'butter',candidate:'ghee',allergenAssessment:assessment(),guidance:{
            status:'system_fallback',ratioStatus:'composition_estimate',methodStatus:'system_procedure',amountStatus:'calculated_estimate',
            amount:'Khoảng 93.3 g',method:'Hướng dẫn hệ thống: dùng cho phần chất béo lỏng.',canAutoApply:false,notes:[],sources:[],
            calculation:{kind:'fat_balance',formula:'mass balance',input:{quantity:115,unit:'g'},referenceForms:[{fdcId:173430,description:'Butter, without salt',value:81.11}]}
        }
    }}} />)
    expect(screen.getByTestId('cook-result-amount')).toHaveTextContent('93.3 g')
    expect(screen.getByText(/Ước tính backend từ thành phần USDA/)).toBeInTheDocument()
    expect(screen.getByTestId('backend-amount-calculation')).toHaveTextContent('81.11 g / 100 g')
    expect(screen.queryByText('OLD FIXED VALUE')).not.toBeInTheDocument()
})
