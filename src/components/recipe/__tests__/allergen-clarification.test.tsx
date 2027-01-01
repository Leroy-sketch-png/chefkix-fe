import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { api } from '@/lib/axios'
import { assessment } from '../test-fixtures/backend-allergen-contract'
import { ExcludedIngredientOptions } from '../IngredientEvidence'
import { useIngredientPolicies } from '../BackendIngredientPolicy'
import { ScanExcludedOptions } from '../../scan/ScanExcludedOptions'
import { CheckIngredientAllergens } from '../CheckIngredientAllergens'
import type { PhotoSubstitutionResult } from '@/lib/types/photo-intelligence'

jest.mock('next-intl', () => ({ useLocale: () => 'vi' }))
jest.mock('@/lib/axios', () => ({ api: { post: jest.fn() } }))
jest.mock('@/store/authStore', () => ({
	useAuthStore: (select: (state: unknown) => unknown) =>
		select({ user: { userId: 'one', allergenFlags: ['milk'] } }),
}))

const review = {
	mode:'recipe', base:['chickpeas'], recipeComponents:['lemon juice'], recipeForm:null,
	questions:[{key:'allergyExtras',label:'Thêm gì?'},{key:'allergyList',label:'Đã đủ?',options:[{value:'complete',label:'Đủ'}]}],
	answers:{}, note:'Kiểm tra đủ thành phần', needsCrossContact:false, verifiedProduct:false as const,
	declaredComponents:[], references:[],
}
const original='butter', candidate='hummus'
const initial = {...assessment('unknown'),clarification:review}
const post = jest.mocked(api.post)
function CookFixture({stepNumber}: {stepNumber:number}) {
	const policy = useIngredientPolicies({recipeId:'r1',stepNumber,original,candidates:[candidate]})
	const rows=Object.values(policy.results??{}).map(row=>({alternative:row.candidate,allergenAssessment:row.allergenAssessment}))
	return <ExcludedIngredientOptions entries={rows} scope={policy.scope} onAnswer={policy.setAnswers}/>
}
afterEach(()=>jest.resetAllMocks())
it.each(['Scan', 'Cook'])('binds %s answers to one candidate and discards them after a step change', async flow=>{
	post.mockImplementation(async (_url, body: any) => {
		const answers=body.clarifications?.hummus
		const allergenAssessment=answers?{...assessment('blocked'),clarification:{...review,answers,questions:[]}}:initial
		return {data:{success:true,data:{results:[{original,candidate,allergenAssessment}]}}}
	})
	const result={sourceIngredient:original,allergenConstraints:['milk'],excludedCandidates:[
		{alternative:candidate,allergenAssessment:initial},
	]} as unknown as PhotoSubstitutionResult
	const entry=(stepNumber:number)=>flow==='Scan'? <ScanExcludedOptions result={result} recipeStep={{recipeId:'r1',stepNumber}}/>:
		<CookFixture stepNumber={stepNumber}/>
	const screenState=render(entry(1))
	if (flow === 'Scan') fireEvent.click(await screen.findByTestId('swap-node'))
	expect(await screen.findByTestId('allergen-recipe-source')).toHaveTextContent('lemon juice')
	expect(screen.getByTestId('allergen-recheck')).toBeDisabled()
	fireEvent.change(screen.getByLabelText('Thêm gì?'),{target:{value:'sữa'}})
	fireEvent.change(screen.getByRole('combobox'),{target:{value:'complete'}})
	fireEvent.click(screen.getByTestId('allergen-recheck'))
	await waitFor(()=>expect(screen.getByTestId('excluded-ingredient')).toHaveAttribute('data-decision','blocked'))
	expect(screen.getByText('Không thể chọn',{selector:'button'})).toBeDisabled()
	expect(post.mock.calls.at(-1)?.[1]).toMatchObject({recipeId:'r1',stepNumber:1,
		clarifications:{hummus:{allergyExtras:'sữa',allergyList:'complete'}}})
	screenState.rerender(entry(2))
	if (flow === 'Scan') fireEvent.click(await screen.findByTestId('swap-node'))
	await screen.findByTestId('allergen-recheck')
	expect(post.mock.calls.at(-1)?.[1]).toMatchObject({recipeId:'r1',stepNumber:2,clarifications:{}})
	expect(screen.getByLabelText('Thêm gì?')).toHaveValue('')
})
it('does not turn a directly blocked graph item into a question or a selectable card',()=>{
	render(<ScanExcludedOptions result={{sourceIngredient:original,excludedCandidates:[
		{alternative:'ghee',allergenAssessment:assessment('blocked')},
	]} as unknown as PhotoSubstitutionResult}/>)
	expect(screen.getByTestId('excluded-ingredient')).toHaveAttribute('data-decision','blocked')
	expect(screen.queryByTestId('allergen-recheck')).toBeNull()
	expect(post).not.toHaveBeenCalled()
})

it('checks a user-entered ingredient without adding a graph choice or using answers for the next name',async()=>{
	post.mockImplementation(async (_url,body:any)=>({data:{success:true,data:{results:[
		{original,candidate:body.candidates[0],allergenAssessment:initial},
	]}}}))
	render(<CheckIngredientAllergens original={original} recipeId='abc' stepNumber={2}
		additionalAllergens={['sesame']} requireCrossContact />)
	fireEvent.click(screen.getByText('Kiểm tra dị ứng cho nguyên liệu khác'))
	const input=screen.getByLabelText('Tên nguyên liệu cần kiểm tra')
	fireEvent.change(input,{target:{value:'hummus'}})
	fireEvent.keyDown(input,{key:'Enter'})
	await screen.findByTestId('allergen-recheck')
	expect(post.mock.calls[0][1]).toMatchObject({recipeId:'abc',stepNumber:2,additionalAllergens:['sesame'],
		requireCrossContact:true,candidates:['hummus'],clarifications:{}})
	fireEvent.change(screen.getByLabelText('Thêm gì?'),{target:{value:'sữa'}})
	fireEvent.click(screen.getByTestId('allergen-recheck'))
	await waitFor(()=>expect(post.mock.calls.at(-1)?.[1]).toMatchObject({clarifications:{hummus:{allergyExtras:'sữa'}}}))
	fireEvent.change(input,{target:{value:'đậu gà rang'}})
	expect(screen.queryByTestId('allergen-clarification')).toBeNull()
	fireEvent.click(screen.getByRole('button',{name:'Kiểm tra'}))
	await screen.findByTestId('allergen-recheck')
	expect(post.mock.calls.at(-1)?.[1]).toMatchObject({candidates:['đậu gà rang'],clarifications:{}})
	expect(screen.queryByTestId('backend-policy-amount')).toBeNull()
	expect(screen.getByText('Không thể chọn',{selector:'button'})).toBeDisabled()
})
