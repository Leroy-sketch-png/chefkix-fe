import { fireEvent, render, screen } from '@testing-library/react'
import { RecipeStepVariationsEditor } from '../RecipeStepVariationsEditor'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

describe('RecipeStepVariationsEditor', () => {
	it('lets the creator enter, revise, and remove an explicitly authored step variation', () => {
		const onChange = jest.fn()
		const { rerender } = render(
			<RecipeStepVariationsEditor onChange={onChange} />,
		)

		fireEvent.click(screen.getByRole('button', { name: 'addStepVariation' }))
		const createdVariations = onChange.mock.calls[0][0]
		expect(createdVariations).toHaveLength(1)
		const variation = createdVariations[0]
		expect(variation.id).toMatch(/^variation-/)

		rerender(
			<RecipeStepVariationsEditor
				variations={[
					{
						...variation,
						originalForm: 'nấm hương tươi',
						alternativeForm: 'nấm hương khô',
						instruction: '',
					},
				]}
				onChange={onChange}
			/>,
		)
		fireEvent.change(screen.getByLabelText('variationInstruction'), {
			target: {
				value:
					'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
			},
		})
		expect(onChange.mock.calls.at(-1)?.[0]).toEqual([
			{
				...variation,
				originalForm: 'nấm hương tươi',
				alternativeForm: 'nấm hương khô',
				instruction:
					'Ngâm theo hướng dẫn trên bao bì, để ráo kỹ rồi thái lát trước khi xào.',
			},
		])

		fireEvent.click(screen.getByRole('button', { name: 'removeStepVariation' }))
		expect(onChange.mock.calls.at(-1)?.[0]).toEqual([])
	})

	it('caps each step at five variations', () => {
		render(
			<RecipeStepVariationsEditor
				variations={Array.from({ length: 5 }, (_, index) => ({
					id: `variation-${index}`,
					originalForm: 'fresh',
					alternativeForm: 'dried',
					instruction: 'Use the authored preparation.',
				}))}
				onChange={jest.fn()}
			/>,
		)

		expect(
			screen.queryByRole('button', { name: 'addStepVariation' }),
		).not.toBeInTheDocument()
	})

	it('treats an explicit null from an older saved response as no variations', () => {
		render(
			<RecipeStepVariationsEditor
				variations={null as never}
				onChange={jest.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'addStepVariation' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'removeStepVariation' }),
		).toBeNull()
	})
})
