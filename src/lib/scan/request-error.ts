import { isAxiosError } from 'axios'
import { ApiError, AuthRefreshError, parseError } from '@/lib/error-utils'

// Only status is used for display. Server messages may contain internal details.
export function scanRequestError(error: unknown): ApiError {
	if (error instanceof ApiError) return error
	if (error instanceof AuthRefreshError) {
		return new ApiError(
			'Session refresh failed.',
			error.reason === 'EXPIRED' ? 401 : error.reason === 'CHANGED' ? 409 : 503,
			'AUTH_REFRESH_FAILED',
		)
	}
	if (isAxiosError(error)) {
		if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
			return new ApiError('Scan request timed out.', 408, 'TIMEOUT')
		}
		return parseError(error)
	}
	if (typeof error === 'object' && error !== null && 'response' in error) {
		return parseError(error)
	}
	return new ApiError('Scan request failed.', 502, 'SCAN_REQUEST_FAILED')
}

export function scanRequestFailureKind(error: ApiError) {
	if (error.code === 'AUTH_REFRESH_FAILED' && error.status === 409)
		return 'sessionChanged'
	switch (error.status) {
		case 0:
			return 'network'
		case 401:
			return 'signIn'
		case 403:
			return 'denied'
		case 408:
		case 504:
			return 'timeout'
		case 429:
			return 'rateLimited'
		default:
			return error.status >= 500 ? 'unavailable' : 'invalid'
	}
}
