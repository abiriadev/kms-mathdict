// Renders query results as compact text for a model to read.

import type { Entry, LookupResult, SearchResult } from './dictionary.ts'

/** Most exact matches shown for one term; homonyms rarely exceed a few. */
const EXACT_LIMIT = 10

function line(entry: Entry): string {
	return `${entry.en} -> ${entry.ko}`
}

function block(heading: string, entries: Entry[]): string[] {
	return [`  ${heading}`, ...entries.map(entry => `    ${line(entry)}`)]
}

export function formatLookup(results: LookupResult[]): string {
	const lines: string[] = []
	for (const result of results) {
		const { term, exact, parts, related, containing } = result
		lines.push(term)
		if (exact.length > 0) {
			lines.push(
				...block(
					`exact (${exact.length}):`,
					exact.slice(0, EXACT_LIMIT),
				),
			)
			if (exact.length > EXACT_LIMIT) {
				lines.push(`    ... ${exact.length - EXACT_LIMIT} more`)
			}
			if (containing > 0) {
				lines.push(
					`  ${containing} more entries contain "${result.foldedTerm ?? term}" (use search)`,
				)
			}
		} else if (parts.length > 0) {
			lines.push(...block('no exact entry; parts found:', parts))
		} else if (related.length > 0) {
			const shown = `${related.length} of ${containing}`
			lines.push(
				...block(
					`no exact entry; entries containing it (${shown}):`,
					related,
				),
			)
		} else {
			lines.push('  no entry')
		}
	}
	return lines.join('\n')
}

export function formatSearch(
	query: string,
	offset: number,
	result: SearchResult,
): string {
	if (result.total === 0) return `no entries contain "${query}"`
	if (result.hits.length === 0) {
		return `offset ${offset} is past the end; ${result.total} entries match`
	}
	const first = offset + 1
	const last = offset + result.hits.length
	const lines = [
		`showing ${first}-${last} of ${result.total} entries for "${query}"`,
	]
	let tier: string | null = null
	for (const hit of result.hits) {
		if (hit.tier !== tier) {
			tier = hit.tier
			lines.push(`  ${tier}:`)
		}
		lines.push(`    ${line(hit.entry)}`)
	}
	return lines.join('\n')
}
