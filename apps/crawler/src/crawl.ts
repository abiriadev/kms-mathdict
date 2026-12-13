// Downloads every list page of the KMS math dictionary into RAW_DIR.
// Pages that are already on disk are skipped, so an interrupted run can be
// resumed. Pass --force to download everything again.

import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { BASE_URL, PAGE_SIZE, RAW_DIR, parsePage, rawPagePath } from './lib.ts'

const DELAY_MS = 500
const MAX_ATTEMPTS = 4
const USER_AGENT = 'kms-mathdict-crawler/0.1'

const force = process.argv.includes('--force')

async function fetchPage(start: number): Promise<string> {
	const url = `${BASE_URL}?start=${start}&sort=ename`
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(url, {
				headers: { 'user-agent': USER_AGENT },
				signal: AbortSignal.timeout(30_000),
			})
			if (!response.ok) throw new Error(`HTTP ${response.status}`)
			return await response.text()
		} catch (error) {
			if (attempt >= MAX_ATTEMPTS) throw error
			console.warn(`start=${start}: ${error}, retrying`)
			await sleep(DELAY_MS * 2 ** attempt)
		}
	}
}

/** Returns the page html, downloading it unless it is already on disk. */
async function ensurePage(start: number): Promise<string> {
	const path = rawPagePath(start)
	if (!force && existsSync(path)) return readFile(path, 'utf8')

	const html = await fetchPage(start)
	// write through a temp file so an interrupted run leaves no partial page
	await writeFile(`${path}.tmp`, html)
	await rename(`${path}.tmp`, path)
	await sleep(DELAY_MS)
	return html
}

await mkdir(RAW_DIR, { recursive: true })

const first = parsePage(await ensurePage(0))
if (first.total === null) throw new Error('total count not found on first page')
const total = first.total
const pageCount = Math.ceil(total / PAGE_SIZE)
console.log(`${total} entries, ${pageCount} pages`)

for (let index = 1; index < pageCount; index++) {
	const start = index * PAGE_SIZE
	const page = parsePage(await ensurePage(start))
	const expected = Math.min(PAGE_SIZE, total - start)
	if (page.total !== total) {
		throw new Error(
			`start=${start}: total changed from ${total} to ${page.total}`,
		)
	}
	if (page.entries.length !== expected) {
		throw new Error(
			`start=${start}: expected ${expected} rows, got ${page.entries.length}`,
		)
	}
	if ((index + 1) % 20 === 0 || index + 1 === pageCount) {
		console.log(`${index + 1}/${pageCount}`)
	}
}
