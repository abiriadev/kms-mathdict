import { createHash, timingSafeEqual } from 'node:crypto'

function digest(text: string): Buffer {
	return createHash('sha256').update(text).digest()
}

/**
 * Checks the request for "Authorization: Bearer <token>".
 * Digests are compared instead of the raw strings so the comparison takes
 * the same time whatever the length or content of the presented token.
 */
export function isAuthorized(request: Request, token: string): boolean {
	// an unset or empty secret must not let everything through
	if (token === '') return false
	const match = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)
	if (!match) return false
	return timingSafeEqual(digest(match[1]!), digest(token))
}

export function unauthorized(): Response {
	return new Response('unauthorized\n', {
		status: 401,
		headers: { 'www-authenticate': 'Bearer' },
	})
}
