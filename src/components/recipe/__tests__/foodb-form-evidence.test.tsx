import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FoodbFormEvidence } from '../FoodbFormEvidence'
import {
	foodbFormChoices,
	type FoodbFormEvidence as Evidence,
} from '@/lib/foodb-form-reference'
import { getFoodbFormEvidence } from '@/features/graph-explorer/services/foodbFormService'
import source from '../../../../../chefkix-monolith/culinary/src/main/resources/knowledge/foodb-form-evidence-v1.json'

jest.mock('@/features/graph-explorer/services/foodbFormService', () => ({
	getFoodbFormEvidence: jest.fn(),
}))
jest.mock('next-intl', () => ({
	useTranslations: () => (key: string, values?: Record<string, unknown>) =>
		values ? `${key} ${JSON.stringify(values)}` : key,
}))

const getForm = jest.mocked(getFoodbFormEvidence)
beforeEach(() => {
	getForm.mockReset()
	getForm.mockImplementation(
		async id => source.forms.find(row => row.formId === id) as Evidence,
	)
})

it('requires the user to distinguish Key lime before choosing Food 53', () => {
	render(
		<FoodbFormEvidence originalIngredient='lime' candidateIngredient='lemon' />,
	)
	expect(screen.getByText('foodbLimeCondition')).toBeInTheDocument()
	expect(getForm).not.toHaveBeenCalled()
})

it('loads only explicitly selected forms and clears a comparison when the ingredient changes', async () => {
	const first = foodbFormChoices('garlic powder').find(
		row => row.status === 'available',
	)!
	const second = foodbFormChoices('tamari').find(
		row => row.status === 'available',
	)!
	const { rerender } = render(
		<FoodbFormEvidence
			originalIngredient='garlic powder'
			candidateIngredient='tamari'
		/>,
	)
	expect(getForm).not.toHaveBeenCalled()
	fireEvent.change(
		screen.getByRole('combobox', { name: 'foodbFormsTitle garlic powder' }),
		{ target: { value: first.formId } },
	)
	fireEvent.change(
		screen.getByRole('combobox', { name: 'foodbFormsTitle tamari' }),
		{ target: { value: second.formId } },
	)
	expect(await screen.findByText(/foodbSharedCount/)).toBeInTheDocument()
	expect(getForm).toHaveBeenCalledWith(first.formId)
	expect(getForm).toHaveBeenCalledWith(second.formId)
	rerender(
		<FoodbFormEvidence
			originalIngredient='garlic'
			candidateIngredient='tamari'
		/>,
	)
	await waitFor(() =>
		expect(screen.queryByText(/foodbSharedCount/)).not.toBeInTheDocument(),
	)
})

it('explains an export-excluded form without requesting parent-food compounds', async () => {
	const form = foodbFormChoices('white pepper').find(
		row => row.status === 'excluded_by_export_policy',
	)!
	render(
		<FoodbFormEvidence
			originalIngredient='white pepper'
			candidateIngredient='black pepper'
		/>,
	)
	fireEvent.change(
		screen.getByRole('combobox', { name: 'foodbFormsTitle white pepper' }),
		{ target: { value: form.formId } },
	)
	expect(
		await screen.findByText('foodbStates.excluded_by_export_policy'),
	).toBeInTheDocument()
	expect(getForm).not.toHaveBeenCalled()
	expect(screen.queryByText(/foodbSharedCount/)).not.toBeInTheDocument()
})

it('shows an unavailable state when the source response cannot be verified', async () => {
	getForm.mockRejectedValue(new Error('Source checksum mismatch'))
	const form = foodbFormChoices('garlic powder').find(
		row => row.status === 'available',
	)!
	render(
		<FoodbFormEvidence
			originalIngredient='garlic powder'
			candidateIngredient='ghee'
		/>,
	)
	fireEvent.change(
		screen.getByRole('combobox', { name: 'foodbFormsTitle garlic powder' }),
		{ target: { value: form.formId } },
	)
	expect(await screen.findByText('loadFailed')).toBeInTheDocument()
	expect(screen.queryByText(/foodbCompoundCount/)).not.toBeInTheDocument()
})
