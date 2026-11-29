'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'

import { Button } from '@/components/ui/button'
import { AnimatedButton } from '@/components/ui/animated-button'
import { DividerOr } from '@/components/ui/divider-or'
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { signUp, checkUsernameAvailability } from '@/services/auth'
import { PATHS } from '@/constants'
import GoogleSignInButton from '@/components/auth/GoogleSignInButton'
import { toast } from 'sonner'
import { isOtpDeliveryTiming, saveOtpDeliveryTiming } from '@/lib/otp-delivery'
import { useTranslations } from '@/i18n/hooks'
import { staggerContainer, staggerItem } from '@/lib/motion'
import { Checkbox } from '@/components/ui/checkbox'
import { CheckCircle2, XCircle, Loader2, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { startGoogleSignIn } from '@/lib/keycloak-sso'

function createSignUpSchema(t: (key: string) => string) {
	return z.object({
		firstName: z.string().min(1, {
			message: t('validationFirstNameRequired'),
		}),
		lastName: z.string().min(1, {
			message: t('validationLastNameRequired'),
		}),
		username: z.string().min(2, {
			message: t('validationUsernameMin'),
		}),
		email: z.string().email({ message: t('validationEmailInvalid') }),
		acceptTerms: z.boolean().refine(val => val === true, {
			message: t('acceptTermsRequired'),
		}),
	})
}

export function SignUpForm() {
	const router = useRouter()
	const searchParams = useSearchParams()
	const returnTo = searchParams.get('returnTo')
	const t = useTranslations('auth')
	const formSchema = useMemo(() => createSignUpSchema(t), [t])
	const [isSubmitting, setIsSubmitting] = useState(false)

	// Username availability check state
	const [usernameCheck, setUsernameCheck] = useState<{
		username: string
		status: 'idle' | 'checking' | 'available' | 'taken' | 'error'
	}>({ username: '', status: 'idle' })
	const usernameCheckTimeout = useRef<NodeJS.Timeout | null>(null)
	const usernameCheckSequence = useRef(0)

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		defaultValues: {
			firstName: '',
			lastName: '',
			username: '',
			email: '',
			acceptTerms: false,
		},
	})

	// Watch username for live availability check
	const usernameValue = form.watch('username')
	const currentUsername = usernameValue ?? ''
	const usernameStatus =
		usernameCheck.username === currentUsername
			? usernameCheck.status
			: currentUsername.length >= 2
				? 'checking'
				: 'idle'

	// Debounced username availability check
	useEffect(() => {
		const requestId = ++usernameCheckSequence.current
		const checkedUsername = usernameValue ?? ''

		// Clear any pending check
		if (usernameCheckTimeout.current) {
			clearTimeout(usernameCheckTimeout.current)
		}

		// Reset if username is too short
		if (checkedUsername.length < 2) {
			setUsernameCheck({ username: checkedUsername, status: 'idle' })
			return () => {
				if (usernameCheckSequence.current === requestId) {
					usernameCheckSequence.current += 1
				}
			}
		}

		setUsernameCheck({ username: checkedUsername, status: 'checking' })

		// Debounce: wait 500ms before checking
		usernameCheckTimeout.current = setTimeout(async () => {
			try {
				const response = await checkUsernameAvailability(checkedUsername)
				if (requestId !== usernameCheckSequence.current) return

				if (response.success && response.data) {
					setUsernameCheck({
						username: checkedUsername,
						status: response.data.available ? 'available' : 'taken',
					})
				} else {
					setUsernameCheck({ username: checkedUsername, status: 'error' })
				}
			} catch {
				if (requestId !== usernameCheckSequence.current) return
				setUsernameCheck({ username: checkedUsername, status: 'error' })
			}
		}, 500)

		return () => {
			if (usernameCheckTimeout.current) {
				clearTimeout(usernameCheckTimeout.current)
			}
			if (usernameCheckSequence.current === requestId) {
				usernameCheckSequence.current += 1
			}
		}
	}, [usernameValue])

	async function onSubmit(values: z.infer<typeof formSchema>) {
		if (isSubmitting) return
		if (usernameStatus === 'taken') {
			form.setError('username', {
				type: 'manual',
				message: t('usernameAlreadyTaken'),
			})
			return
		}
		setIsSubmitting(true)

		try {
			const response = await signUp({
				username: values.username,
				email: values.email,
				firstName: values.firstName,
				lastName: values.lastName,
				termsAccepted: values.acceptTerms,
			})

			if (response.success) {
				if (!isOtpDeliveryTiming(response.data)) {
					form.setError('root', {
						type: 'manual',
						message: t('signUpTimingMissing'),
					})
					setIsSubmitting(false)
					return
				}
				saveOtpDeliveryTiming(values.email, response.data)
				toast.success(t('accountCreatedCheckEmail'))
				const otpUrl = `${PATHS.AUTH.VERIFY_OTP}?email=${encodeURIComponent(values.email)}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`
				router.push(otpUrl)
				// Don't reset isSubmitting on success — navigation is async
			} else {
				if (response.error) {
					Object.keys(response.error).forEach(key => {
						const field = key as keyof z.infer<typeof formSchema>
						const message =
							response.error?.[field]?.join(', ') || t('signUpFormError')
						form.setError(field, {
							type: 'manual',
							message: message,
						})
					})
				} else {
					const errorMsg = t('signUpFailed')
					form.setError('root', {
						type: 'manual',
						message: errorMsg,
					})
				}
				setIsSubmitting(false)
			}
		} catch {
			form.setError('root', {
				type: 'manual',
				message: t('unexpectedError'),
			})
			setIsSubmitting(false)
		}
	}

	return (
		<motion.div
			variants={staggerContainer}
			initial='hidden'
			animate='visible'
			className='w-full space-y-6'
		>
			<Form {...form}>
				<form
					onSubmit={form.handleSubmit(onSubmit)}
					className='space-y-4'
					noValidate
				>
					{form.formState.errors.root?.message && (
						<motion.div
							initial={{ opacity: 0, height: 0 }}
							animate={{ opacity: 1, height: 'auto' }}
							className='rounded-xl bg-error/10 p-4 text-sm text-error'
							role='alert'
						>
							{form.formState.errors.root.message}
						</motion.div>
					)}
					<motion.div
						variants={staggerItem}
						className='grid grid-cols-1 gap-3 sm:grid-cols-2'
					>
						<FormField
							control={form.control}
							name='firstName'
							render={({ field }) => (
								<FormItem>
									<FormLabel className='text-sm font-medium text-text-primary'>
										{t('firstName')}
									</FormLabel>
									<FormControl>
										<Input
											placeholder={t('firstNamePlaceholder')}
											autoComplete='given-name'
											{...field}
											className='h-11 rounded-xl border-border-medium bg-bg-elevated text-text-primary transition-all focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20'
										/>
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>
						<FormField
							control={form.control}
							name='lastName'
							render={({ field }) => (
								<FormItem>
									<FormLabel className='text-sm font-medium text-text-primary'>
										{t('lastName')}
									</FormLabel>
									<FormControl>
										<Input
											placeholder={t('lastNamePlaceholder')}
											autoComplete='family-name'
											{...field}
											className='h-11 rounded-xl border-border-medium bg-bg-elevated text-text-primary transition-all focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20'
										/>
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>
					</motion.div>
					<motion.div variants={staggerItem}>
						<FormField
							control={form.control}
							name='username'
							render={({ field }) => (
								<FormItem>
									<FormLabel className='text-sm font-medium text-text-primary'>
										{t('username')}
									</FormLabel>
									<div className='relative'>
										<FormControl>
											<Input
												placeholder={t('usernamePlaceholder')}
												autoComplete='username'
												autoCapitalize='none'
												autoCorrect='off'
												spellCheck={false}
												{...field}
												className={cn(
													'h-11 rounded-xl border-border-medium bg-bg-elevated pr-10 text-text-primary transition-all focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20',
													usernameStatus === 'taken' &&
														'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20',
													usernameStatus === 'available' &&
														'border-success focus-visible:border-success focus-visible:ring-success/20',
												)}
											/>
										</FormControl>
										{/* Username availability indicator */}
										<div className='absolute right-3 top-1/2 -translate-y-1/2'>
											{usernameStatus === 'checking' && (
												<Loader2 className='size-4 animate-spin text-text-muted' />
											)}
											{usernameStatus === 'available' && (
												<CheckCircle2 className='size-4 text-success' />
											)}
											{usernameStatus === 'taken' && (
												<XCircle className='size-4 text-destructive' />
											)}
											{usernameStatus === 'error' && (
												<AlertCircle className='size-4 text-warning' />
											)}
										</div>
									</div>
									{usernameStatus === 'taken' && (
										<p className='text-xs text-destructive'>
											{t('usernameAlreadyTaken')}
										</p>
									)}
									{usernameStatus === 'available' && (
										<p className='text-xs text-success'>
											{t('usernameAvailable')}
										</p>
									)}
									{usernameStatus === 'error' && (
										<p className='text-xs text-warning'>
											{t('usernameCheckError')}
										</p>
									)}
									<FormMessage />
								</FormItem>
							)}
						/>
					</motion.div>
					<motion.div variants={staggerItem}>
						<FormField
							control={form.control}
							name='email'
							render={({ field }) => (
								<FormItem>
									<FormLabel className='text-sm font-medium text-text-primary'>
										{t('email')}
									</FormLabel>
									<FormControl>
										<Input
											placeholder={t('emailPlaceholder')}
											autoComplete='email'
											inputMode='email'
											autoCapitalize='none'
											autoCorrect='off'
											spellCheck={false}
											{...field}
											className='h-11 rounded-xl border-border-medium bg-bg-elevated text-text-primary transition-all focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20'
										/>
									</FormControl>
									<FormMessage />
								</FormItem>
							)}
						/>
					</motion.div>
					<motion.div variants={staggerItem} className='pt-2'>
						<FormField
							control={form.control}
							name='acceptTerms'
							render={({ field }) => (
								<FormItem>
									<div className='flex items-start gap-3'>
										<FormControl>
											<Checkbox
												id='accept-terms'
												checked={field.value}
												aria-labelledby='accept-terms-label terms-of-service-link accept-terms-join privacy-policy-link'
												onCheckedChange={checked =>
													field.onChange(checked === true)
												}
											/>
										</FormControl>
										<p className='min-w-0 flex-1 text-sm leading-6 text-text-secondary'>
											<label
												id='accept-terms-label'
												htmlFor='accept-terms'
												className='cursor-pointer font-medium text-text-primary'
											>
												{t('acceptTerms')}
											</label>{' '}
											<Link
												id='terms-of-service-link'
												href='/terms'
												className='font-medium text-brand underline underline-offset-2 hover:no-underline'
											>
												{t('termsOfService')}
											</Link>
											<span id='accept-terms-join'> and </span>
											<Link
												id='privacy-policy-link'
												href='/privacy'
												className='font-medium text-brand underline underline-offset-2 hover:no-underline'
											>
												{t('privacyPolicy')}
											</Link>
										</p>
									</div>
									<FormMessage className='ml-9 text-xs' />
								</FormItem>
							)}
						/>
					</motion.div>
					<motion.div variants={staggerItem}>
						<AnimatedButton
							type='submit'
							className='h-11 w-full rounded-xl bg-brand text-base font-semibold text-white shadow-warm transition-all hover:bg-brand/90 hover:shadow-glow sm:h-12'
							isLoading={isSubmitting}
							loadingText={t('creatingAccount')}
							disabled={usernameStatus === 'taken'}
						>
							{t('continueToVerification')}
						</AnimatedButton>
					</motion.div>
					<motion.div variants={staggerItem} className='my-5'>
						<DividerOr>{t('or')}</DividerOr>
					</motion.div>
					<motion.div variants={staggerItem} className='w-full'>
						<GoogleSignInButton
							text={t('signUpWithGoogle')}
							onClick={async () => {
								try {
									await startGoogleSignIn(returnTo)
								} catch {
									const errorMessage = t('googleSignInFailedRetry')
									form.setError('root', {
										type: 'manual',
										message: errorMessage,
									})
								}
							}}
						/>
					</motion.div>
				</form>
			</Form>
			<motion.div
				variants={staggerItem}
				className='text-center text-sm leading-normal text-text-secondary'
			>
				{t('hasAccount')}{' '}
				<Link
					href={
						returnTo
							? `${PATHS.AUTH.SIGN_IN}?returnTo=${encodeURIComponent(returnTo)}`
							: PATHS.AUTH.SIGN_IN
					}
					className='font-semibold text-brand transition-colors hover:text-brand/80'
				>
					{t('signInLink')}
				</Link>
			</motion.div>
		</motion.div>
	)
}
