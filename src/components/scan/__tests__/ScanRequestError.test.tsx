import { fireEvent, render, screen } from '@testing-library/react'
import { ApiError } from '@/lib/error-utils'
import { ScanRequestError } from '../ScanRequestError'

jest.mock('next-intl', () => ({
	useTranslations: () => (key: string) => key,
}))

it.each<[number, string, boolean]>([
	[0, 'network', true],
	[408, 'timeout', true],
	[504, 'timeout', true],
	[429, 'rateLimited', true],
	[503, 'unavailable', true],
	[401, 'signIn', false],
	[403, 'denied', false],
	[422, 'invalid', false],
])(
	'maps status %s to %s without displaying backend details',
	(status, kind, retryable) => {
		const retry = jest.fn()
		render(
			<ScanRequestError
				error={new ApiError('private backend detail', status)}
				onRetry={retry}
			/>,
		)
		expect(screen.getByRole('alert')).toHaveTextContent(
			`scanRequestError_${kind}`,
		)
		expect(screen.queryByText('private backend detail')).not.toBeInTheDocument()
		const button = screen.queryByRole('button', { name: 'scanRequestRetry' })
		if (retryable) {
			expect(button).toBeInTheDocument()
			fireEvent.click(button!)
			expect(retry).toHaveBeenCalledTimes(1)
		} else {
			expect(button).not.toBeInTheDocument()
		}
		expect(
			Boolean(screen.queryByRole('link', { name: 'scanRequestSignIn' })),
		).toBe(status === 401)
	},
)
