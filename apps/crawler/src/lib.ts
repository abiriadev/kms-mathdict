import { join } from 'node:path'

// paths are anchored at the repository root, so the scripts behave the same
// from any working directory
const ROOT = join(import.meta.dirname, '../../..')

export const BASE_URL = 'https://www.kms.or.kr/mathdict/list.html'
export const PAGE_SIZE = 30
export const RAW_DIR = join(ROOT, '.cache/raw')
export const DATA_FILE = join(ROOT, 'data/mathdict.tsv')

export interface Entry {
	en: string
	ko: string
}

export interface Page {
	/** total entry count the site reports, if present on the page */
	total: number | null
	entries: Entry[]
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
}

function decodeEntities(text: string): string {
	return text.replace(
		/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
		(whole, body: string) => {
			if (body[0] === '#') {
				const hex = body[1] === 'x' || body[1] === 'X'
				const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
				return String.fromCodePoint(code)
			}
			return NAMED_ENTITIES[body.toLowerCase()] ?? whole
		},
	)
}

function cellText(html: string): string {
	return decodeEntities(html.replace(/<[^>]*>/g, ''))
		.replace(/\s+/g, ' ')
		.trim()
}

export function parsePage(html: string): Page {
	const totalMatch = html.match(/총 검색결과\s*:\s*<[^>]*>\s*([\d,]+)/)
	const total = totalMatch ? Number(totalMatch[1]!.replaceAll(',', '')) : null

	const entries: Entry[] = []
	for (const row of html.matchAll(/<tr class='list'>([\s\S]*?)<\/tr>/g)) {
		const cells = [...row[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(
			cell => cellText(cell[1]!),
		)
		if (cells.length !== 2) {
			throw new Error(
				`expected 2 cells in a row, got ${cells.length}: ${row[0]}`,
			)
		}
		entries.push({ en: cells[0]!, ko: cells[1]! })
	}
	return { total, entries }
}

export function rawPagePath(start: number): string {
	return join(RAW_DIR, `start-${String(start).padStart(6, '0')}.html`)
}
