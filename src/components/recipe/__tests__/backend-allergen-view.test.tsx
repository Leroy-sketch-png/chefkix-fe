import { render, screen, within } from '@testing-library/react'
import { BackendAllergenAssessmentView } from '../BackendAllergenAssessment'
import { assessment } from '../test-fixtures/backend-allergen-contract'
jest.mock('next-intl', () => ({ useLocale: () => 'vi' }))

it('discloses milk without falsely treating an unrelated profile as a milk conflict', () => {
	render(<BackendAllergenAssessmentView assessment={assessment()} />)
	expect(screen.getByTestId('allergen-present-groups')).toHaveTextContent('Sữa')
	expect(screen.getByTestId('allergen-profile-groups')).toHaveTextContent(
		'Trứng',
	)
	expect(screen.getByTestId('allergen-profile-match')).toHaveTextContent(
		'Chưa thấy trùng nhóm đã lưu',
	)
	expect(screen.queryByText('An toàn')).not.toBeInTheDocument()
})
it('states that all source-group rows have references without calling unlisted groups absent', () => {
	render(<BackendAllergenAssessmentView assessment={assessment()} />)
	const coverage = screen.getByTestId('allergen-group-coverage')
	expect(coverage.querySelectorAll('li[data-group-id]')).toHaveLength(15)
	expect(coverage).toHaveTextContent(
		'không có nghĩa sản phẩm không chứa dị nguyên',
	)
	expect(within(coverage).getAllByRole('link', { hidden: true })).toHaveLength(
		15,
	)
})
it('distinguishes an empty saved profile from an unavailable result', () => {
	const row = assessment()
	row.profileAllergenFlags = []
	row.requestedGroups = []
	row.profileMatchStatus = 'no_active_constraints'
	const view = render(<BackendAllergenAssessmentView assessment={row} />)
	expect(screen.getByTestId('allergen-profile-match')).toHaveTextContent(
		'Hồ sơ đang để trống',
	)
	view.rerender(<BackendAllergenAssessmentView unavailable />)
	expect(screen.getByRole('status')).toHaveTextContent('chưa thể xác nhận')
})
it('keeps product evidence and cross-contact unknown explicit', () => {
	render(<BackendAllergenAssessmentView assessment={assessment('unknown')} />)
	expect(screen.getByTestId('allergen-profile-match')).toHaveTextContent(
		'Chưa đủ bằng chứng',
	)
	expect(screen.getByRole('status')).toHaveTextContent(
		'Chưa xác minh; vẫn cần kiểm nhãn',
	)
})
