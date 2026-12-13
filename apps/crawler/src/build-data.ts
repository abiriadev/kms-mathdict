// Parses the downloaded pages in RAW_DIR into DATA_FILE.
// The output keeps the site's order and text verbatim, one entry per line.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, relative } from 'node:path'
import {
	DATA_FILE,
	PAGE_SIZE,
	type Entry,
	parsePage,
	rawPagePath,
} from './lib.ts'

const first = parsePage(await readFile(rawPagePath(0), 'utf8'))
if (first.total === null) throw new Error('total count not found on first page')
const total = first.total

const entries: Entry[] = []
for (let start = 0; start < total; start += PAGE_SIZE) {
	const page = parsePage(await readFile(rawPagePath(start), 'utf8'))
	entries.push(...page.entries)
}

if (entries.length !== total) {
	throw new Error(`expected ${total} entries, got ${entries.length}`)
}

const seen = new Set<string>()
let duplicates = 0
let empty = 0
for (const { en, ko } of entries) {
	if (en.includes('\t') || ko.includes('\t')) {
		throw new Error(`tab inside an entry: ${en}`)
	}
	if (en === '' || ko === '') {
		empty++
		console.warn(`empty field: ${JSON.stringify({ en, ko })}`)
	}
	const line = `${en}\t${ko}`
	if (seen.has(line)) {
		duplicates++
		console.warn(`duplicate: ${JSON.stringify({ en, ko })}`)
	}
	seen.add(line)
}

const lines = ['en\tko', ...entries.map(({ en, ko }) => `${en}\t${ko}`)]
await mkdir(dirname(DATA_FILE), { recursive: true })
await writeFile(DATA_FILE, lines.join('\n') + '\n')

console.log(
	`${entries.length} entries written to ${relative(process.cwd(), DATA_FILE)}` +
		` (${duplicates} duplicates, ${empty} with an empty field)`,
)
