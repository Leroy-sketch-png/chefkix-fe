import { NextRequest, NextResponse } from 'next/server'
import { API_ENDPOINTS } from '@/constants'
import { getServerBackendUrl } from '@/lib/server-backend-url'

export const dynamic = 'force-dynamic'

type RefreshResponse = {
	data?: {
		accessToken?: string
	}
}

type MeResponse = {
	data?: {
		userId?: string
	}
}

const buildBackendUrl = (path: string) => `${getServerBackendUrl()}${path}`

function redirectWithinApp(path: string) {
	return new NextResponse(null, { status: 307, headers: { Location: path } })
}

function createSignInRedirect() {
	return redirectWithinApp('/auth/sign-in?returnTo=%2Fprofile')
}

function forwardRefreshCookie(source: Response, target: NextResponse) {
	const refreshCookie = source.headers.get('set-cookie')

	if (refreshCookie) {
		target.headers.set('set-cookie', refreshCookie)
	}

	return target
}

export async function GET(request: NextRequest) {
	const cookieHeader = request.headers.get('cookie')

	if (!cookieHeader) {
		return createSignInRedirect()
	}

	let refreshResponse: Response

	try {
		refreshResponse = await fetch(
			buildBackendUrl(API_ENDPOINTS.AUTH.REFRESH_TOKEN),
			{
				method: 'POST',
				headers: {
					cookie: cookieHeader,
				},
				cache: 'no-store',
			},
		)
	} catch {
		return createSignInRedirect()
	}

	if (!refreshResponse.ok) {
		return forwardRefreshCookie(refreshResponse, createSignInRedirect())
	}

	const refreshBody = (await refreshResponse
		.json()
		.catch(() => null)) as RefreshResponse | null
	const accessToken = refreshBody?.data?.accessToken

	if (!accessToken) {
		return forwardRefreshCookie(refreshResponse, createSignInRedirect())
	}

	let meResponse: Response

	try {
		meResponse = await fetch(buildBackendUrl(API_ENDPOINTS.AUTH.ME), {
			headers: {
				Authorization: `Bearer ${accessToken}`,
				cookie: cookieHeader,
			},
			cache: 'no-store',
		})
	} catch {
		return forwardRefreshCookie(refreshResponse, createSignInRedirect())
	}

	if (!meResponse.ok) {
		return forwardRefreshCookie(refreshResponse, createSignInRedirect())
	}

	const meBody = (await meResponse
		.json()
		.catch(() => null)) as MeResponse | null
	const userId = meBody?.data?.userId

	if (typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
		return forwardRefreshCookie(refreshResponse, createSignInRedirect())
	}

	const redirectResponse = redirectWithinApp(`/${encodeURIComponent(userId)}`)

	return forwardRefreshCookie(refreshResponse, redirectResponse)
}
