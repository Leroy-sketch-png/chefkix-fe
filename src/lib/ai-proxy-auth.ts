export type AiProxyCallerAuth =
	| { authenticated: true; userId: string; allergenFlags?: string[] }
	| { authenticated: false; status: 401 | 503; message: string }

type FetchCaller = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>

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
		const validFlags =
			Array.isArray(flags) &&
			flags.length <= 100 &&
			flags.every(
				(flag: unknown): flag is string =>
					typeof flag === 'string' &&
					flag.trim().length > 0 &&
					flag.length <= 100,
			)
		return {
			authenticated: true,
			userId: profile.userId.trim(),
			...(validFlags ? { allergenFlags: flags } : {}),
		}
	} catch {
		return AUTH_UNAVAILABLE
	}
}
