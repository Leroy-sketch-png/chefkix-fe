export function isLocalM03ResearchEnabled(input: {
	host: string | null
	localPreview: boolean
	featureFlag: boolean
}) {
	const hostname = (input.host ?? '').split(':')[0].trim().toLowerCase()
	return (
		input.localPreview &&
		input.featureFlag &&
		(hostname === 'localhost' || hostname === '127.0.0.1')
	)
}
