import { describe, expect, it } from 'vitest'
import { isAuthorized, unauthorized } from '../src/auth.ts'

const TOKEN = 'correct-token'

function request(authorization?: string): Request {
	return new Request('https://example.com/mcp', {
		headers: authorization === undefined ? {} : { authorization },
	})
}

describe('isAuthorized', () => {
	it('accepts the configured bearer token', () => {
		expect(isAuthorized(request(`Bearer ${TOKEN}`), TOKEN)).toBe(true)
	})

	it('accepts any letter case for the scheme', () => {
		expect(isAuthorized(request(`bearer ${TOKEN}`), TOKEN)).toBe(true)
	})

	it('rejects a missing header', () => {
		expect(isAuthorized(request(), TOKEN)).toBe(false)
	})

	it('rejects a wrong, partial or padded token', () => {
		expect(isAuthorized(request('Bearer wrong-token'), TOKEN)).toBe(false)
		expect(isAuthorized(request('Bearer correct'), TOKEN)).toBe(false)
		expect(isAuthorized(request(`Bearer ${TOKEN}x`), TOKEN)).toBe(false)
	})

	it('rejects other schemes and a bare token', () => {
		expect(isAuthorized(request(`Basic ${TOKEN}`), TOKEN)).toBe(false)
		expect(isAuthorized(request(TOKEN), TOKEN)).toBe(false)
	})

	it('rejects everything when no token is configured', () => {
		expect(isAuthorized(request('Bearer '), '')).toBe(false)
		expect(isAuthorized(request('Bearer anything'), '')).toBe(false)
		expect(isAuthorized(request(), '')).toBe(false)
	})
})

describe('unauthorized', () => {
	it('is a 401 that names the bearer scheme', () => {
		const response = unauthorized()
		expect(response.status).toBe(401)
		expect(response.headers.get('www-authenticate')).toBe('Bearer')
	})
})
