'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'
import { getCookingPreferences, updateCookingPreferences } from '@/services/settings'
import {
	EU14_ALLERGENS,
	normalizeAllergenFlags,
	type AllergenFlag,
} from '@/lib/allergen-profile'
import { cn } from '@/lib/utils'

interface CookAllergenProfileSetupProps {
	initialAllergies?: string[]
	onSaved: (allergies: string[]) => void
	onDismiss: () => void
}

const isValidStringList = (value: unknown): value is string[] =>
	Array.isArray(value) &&
	value.every(item => typeof item === 'string' && item.trim().length > 0)

export function CookAllergenProfileSetup({
	initialAllergies,
	onSaved,
	onDismiss,
}: CookAllergenProfileSetupProps) {
	const t = useTranslations('cooking')
	const { user, setUser } = useAuth()
	const ownerAtOpenRef = useRef<string | undefined>(undefined)
	const [expanded, setExpanded] = useState(false)
	const [selected, setSelected] = useState<string[]>(
		normalizeAllergenFlags(initialAllergies),
	)
	const [customDraft, setCustomDraft] = useState('')
	const [loading, setLoading] = useState(false)
	const [saving, setSaving] = useState(false)
	const [loaded, setLoaded] = useState(false)
	const [error, setError] = useState<string | null>(null)

	const openEditor = async () => {
		setExpanded(true)
		setError(null)
		setLoaded(false)
		ownerAtOpenRef.current = user?.userId
		if (initialAllergies !== undefined) {
			setSelected(normalizeAllergenFlags(initialAllergies))
			setLoaded(true)
			return
		}
		setLoading(true)
		try {
			const response = await getCookingPreferences()
			const allergies = response.data?.allergies
			if (!response.success || !isValidStringList(allergies)) {
				setError(t('cookAllergenProfileLoadFailed'))
				return
			}
			if (useAuthStore.getState().user?.userId !== ownerAtOpenRef.current) {
				setError(t('cookAllergenProfileOwnerChanged'))
				return
			}
			setSelected(
				normalizeAllergenFlags([
					...(initialAllergies ?? []),
					...allergies,
				]),
			)
			setLoaded(true)
		} catch {
			setError(t('cookAllergenProfileLoadFailed'))
		} finally {
			setLoading(false)
		}
	}

	const toggle = (flag: AllergenFlag) => {
		setSelected(current =>
			normalizeAllergenFlags(
				current.includes(flag)
					? current.filter(value => value !== flag)
					: [...current, flag],
			),
		)
	}

	const addCustom = () => {
		const value = customDraft.trim()
		if (!value) return
		if (value.length > 100) {
			setError(t('cookAllergenProfileCustomTooLong'))
			return
		}
		const flag = `custom:${value}`
		setSelected(current =>
			normalizeAllergenFlags(
				current.some(item => item.toLowerCase() === flag.toLowerCase())
					? current
					: [...current, flag],
			),
		)
		setCustomDraft('')
	}

	const save = async () => {
		if (!loaded || selected.length === 0) return
		if (!ownerAtOpenRef.current || ownerAtOpenRef.current !== user?.userId) {
			setError(t('cookAllergenProfileOwnerChanged'))
			return
		}
		setSaving(true)
		setError(null)
		try {
			const allergies = normalizeAllergenFlags(selected)
			const response = await updateCookingPreferences({ allergies })
			const saved = response.data?.allergies
			if (!response.success || !isValidStringList(saved)) {
				setError(t('cookAllergenProfileSaveFailed'))
				return
			}
			const normalized = normalizeAllergenFlags(saved)
			if (!selected.every(flag => normalized.includes(flag))) {
				setError(t('cookAllergenProfileSaveFailed'))
				return
			}
			const currentUser = useAuthStore.getState().user
			if (!currentUser || currentUser.userId !== ownerAtOpenRef.current) {
				setError(t('cookAllergenProfileOwnerChanged'))
				return
			}
			setUser({ ...currentUser, allergenFlags: normalized })
			setSelected(normalized)
			setExpanded(false)
			onSaved(normalized)
		} catch {
			setError(t('cookAllergenProfileSaveFailed'))
		} finally {
			setSaving(false)
		}
	}

	if (!expanded) {
		return (
			<div className='mb-3'>
				<button
					type='button'
					onClick={() => void openEditor()}
					className='min-h-10 w-full rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-left text-sm font-medium text-text-primary focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					{t('cookAllergenProfileOpen')}
				</button>
			</div>
		)
	}

	return (
		<section
			aria-label={t('cookAllergenProfileTitle')}
			className='mb-4 rounded-xl border border-border-subtle bg-bg-elevated p-3'
		>
			<div className='flex items-start justify-between gap-3'>
				<div>
					<p className='text-sm font-semibold text-text-primary'>
						{t('cookAllergenProfileTitle')}
					</p>
					<p className='mt-1 text-xs text-text-secondary'>
						{t('cookAllergenProfileDescription')}
					</p>
				</div>
				<button
					type='button'
					onClick={onDismiss}
					className='rounded-md px-2 py-1 text-xs text-text-muted hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-brand/50'
				>
					{t('cookAllergenProfileLater')}
				</button>
			</div>
			{loading ? (
				<p role='status' className='mt-3 text-sm text-text-secondary'>
					{t('cookAllergenProfileLoading')}
				</p>
			) : (
				<>
					<div className='mt-3 flex flex-wrap gap-2'>
						{EU14_ALLERGENS.map(option => {
							const pressed = selected.includes(option.value)
							return (
								<button
									type='button'
									key={option.value}
									aria-pressed={pressed}
									onClick={() => toggle(option.value)}
									className={cn(
										'rounded-lg border px-2.5 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-brand/50',
										pressed
											? 'border-brand bg-brand text-white'
											: 'border-border-subtle bg-bg-card text-text-secondary hover:border-brand/50 hover:text-text-primary',
									)}
								>
									{t(`allergenFlag_${option.value}`)}
								</button>
							)
						})}
					</div>
					<div className='mt-3 flex gap-2'>
						<input
							value={customDraft}
							maxLength={100}
							placeholder={t('cookAllergenProfileCustomPlaceholder')}
							onChange={event => setCustomDraft(event.target.value)}
							onKeyDown={event => {
								if (event.key === 'Enter') {
									event.preventDefault()
									addCustom()
								}
							}}
							className='min-h-10 min-w-0 flex-1 rounded-lg border border-border-subtle bg-bg-card px-3 text-sm text-text-primary'
						/>
						<button
							type='button'
							disabled={!customDraft.trim()}
							onClick={addCustom}
							className='min-h-10 rounded-lg border border-border-subtle px-3 text-sm font-medium text-text-secondary disabled:opacity-50'
						>
							{t('cookAllergenProfileAddCustom')}
						</button>
					</div>
					{selected.some(flag => flag.startsWith('custom:')) && (
						<p className='mt-2 text-xs text-text-secondary'>
							{selected
								.filter(flag => flag.startsWith('custom:'))
								.map(flag => flag.slice('custom:'.length))
								.join(', ')}
						</p>
					)}
					<button
						type='button'
						disabled={saving || !loaded || selected.length === 0}
						onClick={() => void save()}
						className='mt-3 min-h-11 w-full rounded-lg bg-text-primary px-3 py-2 text-sm font-semibold text-bg disabled:opacity-50'
					>
						{saving
							? t('cookAllergenProfileSaving')
							: t('cookAllergenProfileSave')}
					</button>
				</>
			)}
			{error && (
				<p role='alert' className='mt-3 text-sm text-destructive'>
					{error}
				</p>
			)}
		</section>
	)
}
