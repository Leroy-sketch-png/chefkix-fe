import fs from 'fs'
import path from 'path'

const SRC = path.join(process.cwd(), 'src')
const mobileNavigationPath = path.join(
	SRC,
	'components',
	'layout',
	'MobileBottomNav.tsx',
)
const removedScrollHookPath = path.join(
	SRC,
	'hooks',
	'useScrollDirection.ts',
)

describe('mobile navigation visibility contract', () => {
	it('keeps top-level navigation visible during ordinary mobile scrolling', () => {
		const source = fs.readFileSync(mobileNavigationPath, 'utf8')

		expect(source).not.toContain('useScrollDirection')
		expect(source).not.toContain('translate-y-full')
		expect(source).not.toContain('transition-transform')
		expect(source).toContain('relative z-sticky flex')
		expect(source).toContain('w-full shrink-0')
	})

	it('preserves the desktop breakpoint and removes the invalid scroll authority', () => {
		const source = fs.readFileSync(mobileNavigationPath, 'utf8')

		expect(source).toContain('md:hidden')
		expect(fs.existsSync(removedScrollHookPath)).toBe(false)
	})

	it('keeps the navigation outside the independently scrolling content area', () => {
		const source = fs.readFileSync(mobileNavigationPath, 'utf8')
		const navClassName = source.match(
			/<nav\s+className='([^']*relative z-sticky[^']*)'/,
		)?.[1]

		expect(navClassName).toContain('bg-bg-card px-2')
		expect(navClassName).toContain('md:hidden')
		expect(navClassName).not.toContain('fixed')
		expect(navClassName).not.toMatch(/bg-bg-card\/\d+/)
		expect(navClassName).not.toContain(
			'supports-[backdrop-filter]:bg-bg-card/70',
		)

		const appShellSource = fs.readFileSync(
			path.join(SRC, 'components', 'layout', 'AppShell.tsx'),
			'utf8',
		)
		const mainIndex = appShellSource.indexOf('<main')
		const navigationIndex = appShellSource.indexOf('{bottomNavigation}')
		expect(appShellSource.slice(mainIndex, navigationIndex)).toContain(
			'overflow-y-auto',
		)
		expect(navigationIndex).toBeGreaterThan(mainIndex)
	})
})
