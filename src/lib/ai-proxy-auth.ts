export type AiProxyCallerAuth =
	| { authenticated: true; userId: string; allergenFlags?: string[] }
	| { authenticated: false; status: 401 | 503; message: string }

type FetchCaller = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>

function isBoundedProfileList(value: unknown): value is string[] {
	return (
		Array.isArray(value) &&
		value.length <= 100 &&
		value.every(
			(flag: unknown) =>
				typeof flag === 'string' &&
				flag.trim().length > 0 &&
				flag.length <= 100,
		)
	)
}

/** Read consolidated cooking restrictions with the same bearer used for /auth/me. */
export async function readConfirmedPantryRestrictions(
	authorization: string | null,
	backendUrl: string,
	profileFlags: string[] | undefined,
	request: FetchCaller = fetch,
): Promise<
	{ allergenFlags: string[]; dietaryRestrictions: string[] } | undefined
> {
	const token = authorization?.trim()
	if (
		!token ||
		!/^Bearer\s+\S+$/i.test(token) ||
		!isBoundedProfileList(profileFlags)
	)
		return
	try {
		const response = await request(
			`${backendUrl}/api/v1/auth/settings/cooking`,
			{
				headers: { Authorization: token },
				cache: 'no-store',
			},
		)
		if (!response.ok) return
		const payload = await response.json()
		if (
			payload?.success !== true ||
			!isBoundedProfileList(payload.data?.allergies) ||
			!isBoundedProfileList(payload.data?.dietaryRestrictions)
		)
			return
		// Never lose a restriction observed in either read or silently truncate the union.
		const flags = [...new Set([...profileFlags, ...payload.data.allergies])]
		return isBoundedProfileList(flags)
			? {
					allergenFlags: flags,
					dietaryRestrictions: payload.data.dietaryRestrictions,
				}
			: undefined
	} catch {
		return undefined
	}
}

const AUTH_REQUIRED: AiProxyCallerAuth = {
	authenticated: false,
	status: 401,
	message: 'Please sign in to continue.',
}

const AUTH_UNAVAILABLE: AiProxyCallerAuth = {
	authenticated: false,
	status: 503,
	message: 'AI caller authentication is temporarily unavailable.',
}

export async function authenticateAiProxyCaller(
	authorization: string | null,
	backendUrl: string,
	request: FetchCaller = fetch,
): Promise<AiProxyCallerAuth> {
	const normalized = authorization?.trim()
	if (!normalized || !/^Bearer\s+\S+$/i.test(normalized)) {
		return AUTH_REQUIRED
	}

	try {
		const response = await request(`${backendUrl}/api/v1/auth/me`, {
			headers: { Authorization: normalized },
			cache: 'no-store',
		})
		if (response.status === 401 || response.status === 403) {
			return AUTH_REQUIRED
		}
		if (!response.ok) {
			return AUTH_UNAVAILABLE
		}

		const payload: unknown = await response.json()
		const profile =
			typeof payload === 'object' &&
			payload !== null &&
			'data' in payload &&
			typeof payload.data === 'object' &&
			payload.data !== null
				? payload.data
				: null
		if (
			!profile ||
			!('userId' in profile) ||
			typeof profile.userId !== 'string' ||
			!profile.userId.trim()
		)
			return AUTH_UNAVAILABLE

		const flags = 'allergenFlags' in profile ? profile.allergenFlags : undefined
		const validFlags = isBoundedProfileList(flags)
		return {
			authenticated: true,
			userId: profile.userId.trim(),
			...(validFlags ? { allergenFlags: flags } : {}),
		}
	} catch {
		return AUTH_UNAVAILABLE
	}
}
