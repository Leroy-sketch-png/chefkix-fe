import { render, screen } from '@testing-library/react'
import { GraphExplorer } from '../components/GraphExplorer'
import { getGraphData } from '../services/graphExplorerService'
import { useAuthStore } from '@/store/authStore'

jest.mock('../services/graphExplorerService', () => ({
	...jest.requireActual('../services/graphExplorerService'),
	getGraphData: jest.fn(),
}))
jest.mock('../components/GraphCanvas', () => ({ GraphCanvas: () => null }))
jest.mock('next-intl', () => {
	const messages = require('../../../../messages/en.json')
	return {
		useTranslations: (namespace: string) =>
			(key: string, values?: Record<string, unknown>) => {
				const message = `${namespace}.${key}`
					.split('.')
					.reduce((value: unknown, part: string) => {
						if (typeof value !== 'object' || value === null) return undefined
						return (value as Record<string, unknown>)[part]
					}, messages)
				if (typeof message !== 'string') return key
				return message.replace(/\{(\w+)\}/g, (_match, name: string) =>
					String(values?.[name] ?? `{${name}}`),
				)
			},
	}
})

beforeEach(() => {
	useAuthStore.setState({
		isAuthenticated: true,
		isHydrated: true,
		isLoading: false,
		accessToken: 'fixture-token',
	})
})

it('keeps the Explorer on the pinned product graph without a legacy fallback', () => {
	render(<GraphExplorer />)

	expect(
		screen.getByRole('region', { name: 'Compare two food records' }),
	).toBeInTheDocument()
	expect(
		screen.getByRole('tablist', { name: 'Food record view' }),
	).toBeInTheDocument()
	expect(screen.getByRole('tabpanel', { name: 'Compare' })).toBeInTheDocument()
	expect(
		screen.getByRole('textbox', { name: 'Search first food' }),
	).toBeInTheDocument()
	expect(
		screen.getByRole('textbox', { name: 'Search second food' }),
	).toBeInTheDocument()
	expect(
		screen.getByRole('button', { name: 'Show what they share' }),
	).toBeDisabled()
	expect(
		screen.queryByRole('button', { name: 'Legacy knowledge graph' }),
	).toBeNull()
	expect(getGraphData).not.toHaveBeenCalled()
})
