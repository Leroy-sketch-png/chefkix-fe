import { render, screen } from '@testing-library/react'
import { PhotoGraphSubstitutionCard } from '../PhotoGraphSubstitutionCard'
import type { PhotoGraphSubstitution } from '@/lib/types/photo-intelligence'

jest.mock('next-intl', () => ({ useLocale: () => 'en', useTranslations: () => (key: string) => key }))
jest.mock('@/components/recipe/BackendIngredientPolicy', () => ({ BackendIngredientPolicy: (props: Record<string, unknown>) => <pre data-testid='policy-input'>{JSON.stringify(props)}</pre> }))
jest.mock('@/components/recipe/USDAFoundationInlineDifference', () => ({ USDAFoundationInlineDifference: () => null }))
jest.mock('../PhotoGraphPairEvidence', () => ({ PhotoGraphPairEvidence: () => null }))
jest.mock('../PhotoSubstitutionContextSources', () => ({ PhotoSubstitutionContextSources: () => null }))

it('does not treat a stored graph reference as the cooking step confirmed by the user', () => {
    render(<PhotoGraphSubstitutionCard sourceIngredient='butter' candidate={{alternative:'ghee',context:'Suitable for baking and frying',targetResolved:true,ratio:1} as PhotoGraphSubstitution} />)
    const value=JSON.parse(screen.getByTestId('policy-input').textContent ?? '{}')
    expect(value).toMatchObject({original:'butter',candidate:'ghee'})
    expect(value).not.toHaveProperty('step')
    expect(screen.getByText('Suitable for baking and frying')).toBeInTheDocument()
})
