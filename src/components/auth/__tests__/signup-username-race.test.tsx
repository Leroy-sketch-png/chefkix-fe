import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SignUpForm } from '@/components/auth/SignUpForm'
import { checkUsernameAvailability } from '@/services/auth'

jest.mock('next/navigation', () => ({
	useRouter: () => ({ push: jest.fn() }),
	useSearchParams: () => new URLSearchParams(),
}))

jest.mock('next/link', () => ({
	__esModule: true,
	default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
		<a href={href} {...props}>
			{children}
		</a>
	),
}))

jest.mock('@/i18n/hooks', () => ({
	useTranslations: () => (key: string) => key,
}))

jest.mock('@/services/auth', () => ({
	signUp: jest.fn(),
	checkUsernameAvailability: jest.fn(),
}))

jest.mock('@/components/auth/GoogleSignInButton', () => {
	const MockGoogleSignInButton = () => <button>Google</button>
	MockGoogleSignInButton.displayName = 'MockGoogleSignInButton'
	return MockGoogleSignInButton
})
jest.mock('@/lib/keycloak-sso', () => ({ startGoogleSignIn: jest.fn() }))
jest.mock('@/components/ui/animated-button', () => ({
	AnimatedButton: ({ children, isLoading: _isLoading, loadingText: _loadingText, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { isLoading?: boolean; loadingText?: string }) => (
		<button {...props}>{children}</button>
	),
}))
jest.mock('@/components/ui/checkbox', () => ({
	Checkbox: ({
		onCheckedChange,
		checked,
		...props
	}: React.InputHTMLAttributes<HTMLInputElement> & {
		onCheckedChange?: (checked: boolean) => void
	}) => (
		<input
			type='checkbox'
			checked={checked === true}
			onChange={event => onCheckedChange?.(event.currentTarget.checked)}
			{...props}
		/>
	),
}))

type AvailabilityResponse = Awaited<ReturnType<typeof checkUsernameAvailability>>

function deferred<T>() {
	let resolve!: (value: T) => void
	const promise = new Promise<T>(done => {
		resolve = done
	})
	return { promise, resolve }
}

describe('signup username availability', () => {
	afterEach(() => {
		jest.clearAllMocks()
	})

	it('ignores an older result after the field has moved to a newer username', async () => {
		const older = deferred<AvailabilityResponse>()
		const newer = deferred<AvailabilityResponse>()
		jest.mocked(checkUsernameAvailability).mockImplementation(username =>
			username === 'alex' ? older.promise : newer.promise,
		)

		render(<SignUpForm />)
		const username = screen.getByLabelText('username')

		fireEvent.change(username, { target: { value: 'alex' } })
		await waitFor(() =>
			expect(checkUsernameAvailability).toHaveBeenNthCalledWith(1, 'alex'),
		)

		fireEvent.change(username, { target: { value: 'alexander' } })
		await waitFor(() =>
			expect(checkUsernameAvailability).toHaveBeenNthCalledWith(
				2,
				'alexander',
			),
		)

		await act(async () => {
			newer.resolve({ success: true, data: { available: true } } as AvailabilityResponse)
		})
		await waitFor(() =>
			expect(screen.getByText('usernameAvailable')).toBeInTheDocument(),
		)

		await act(async () => {
			older.resolve({ success: true, data: { available: false } } as AvailabilityResponse)
		})

		expect(screen.getByText('usernameAvailable')).toBeInTheDocument()
		expect(screen.queryByText('usernameAlreadyTaken')).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'continueToVerification' })).toBeEnabled()
	})
})
