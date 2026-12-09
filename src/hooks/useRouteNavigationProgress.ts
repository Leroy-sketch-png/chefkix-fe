'use client'

import { useEffect, useRef, useState } from 'react'

/** Show a brief completion pulse after the App Router commits a new pathname. */
export function useRouteNavigationProgress(
	pathname: string,
	settleDelay = 150,
) {
	const lastPathnameRef = useRef(pathname)
	const [isNavigating, setIsNavigating] = useState(false)

	useEffect(() => {
		if (lastPathnameRef.current === pathname) return
		lastPathnameRef.current = pathname
		setIsNavigating(true)

		const timeout = setTimeout(() => setIsNavigating(false), settleDelay)
		return () => clearTimeout(timeout)
	}, [pathname, settleDelay])

	return isNavigating
}
