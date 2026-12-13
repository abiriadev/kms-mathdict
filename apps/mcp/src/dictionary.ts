// In-memory index over the dictionary TSV, plus the two queries the MCP tools
// expose. Nothing here depends on the Workers runtime.

export interface Entry {
	en: string
	ko: string
}

/** Match quality of a search hit, best first. */
export const TIERS = [
	'exact',
	'prefix',
	'word',
	'suffix',
	'inside',
	'spacing',
] as const
export type Tier = (typeof TIERS)[number]

export interface SearchHit {
	entry: Entry
	tier: Tier
	/** the normalized alternative that matched, used for ordering */
	matched: string
}

export interface SearchResult {
	total: number
	hits: SearchHit[]
}

export interface LookupResult {
	term: string
	/** entries where one alternative equals the term */
	exact: Entry[]
	/** on a miss: entries for the longest parts of the term that do exist */
	parts: Entry[]
	/** set when the term only matched after folding, e.g. a plural ending */
	foldedTerm?: string
	/** how many other entries merely contain the term, or its folded form */
	containing: number
	/** on a miss with no parts: the best entries containing the term */
	related: Entry[]
}

interface Indexed {
	entry: Entry
	/** normalized forms of every alternative on both sides */
	keys: string[]
	/** the same forms with all whitespace removed */
	tightKeys: string[]
}

/** Folds case, apostrophes, hyphens and whitespace. */
export function normalize(text: string): string {
	return text
		.normalize('NFC')
		.toLowerCase()
		.replace(/[\u2018\u2019`]/g, "'")
		.replace(/-/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
}

function tighten(key: string): string {
	return key.replaceAll(' ', '')
}

/** Splits on commas that are not inside parentheses. */
function splitAlternatives(cell: string): string[] {
	const parts: string[] = []
	let depth = 0
	let current = ''
	for (const ch of cell) {
		if (ch === '(') depth++
		else if (ch === ')') depth = Math.max(0, depth - 1)
		if (ch === ',' && depth === 0) {
			parts.push(current)
			current = ''
		} else {
			current += ch
		}
	}
	parts.push(current)
	return parts.map(part => part.trim()).filter(part => part !== '')
}

/**
 * Expands parenthesized parts as optional: "a(b) c" gives "a c" and "ab c".
 * The dictionary mostly uses parentheses this way. Where it does not, as in
 * a hanja gloss, the extra forms are harmless.
 */
function expandOptional(text: string): string[] {
	const match = text.match(/\(([^()]*)\)/)
	if (!match) return [text]
	const before = text.slice(0, match.index)
	const after = text.slice(match.index! + match[0].length)
	return [
		...expandOptional(before + after),
		...expandOptional(before + match[1] + after),
	]
}

function keysOf(cell: string): string[] {
	const keys = new Set<string>()
	for (const alternative of splitAlternatives(cell)) {
		keys.add(normalize(alternative))
		for (const form of expandOptional(alternative))
			keys.add(normalize(form))
	}
	keys.delete('')
	return [...keys]
}

export function parseTsv(tsv: string): Entry[] {
	const entries: Entry[] = []
	const seen = new Set<string>()
	for (const line of tsv.split('\n').slice(1)) {
		if (line === '' || seen.has(line)) continue
		seen.add(line)
		const [en, ko] = line.split('\t')
		if (en === undefined || ko === undefined) {
			throw new Error(`malformed line: ${line}`)
		}
		entries.push({ en, ko })
	}
	return entries
}

/** Candidate singular forms of an English word, most specific first. */
function singulars(word: string): string[] {
	const forms: string[] = []
	if (word.endsWith('ies')) forms.push(word.slice(0, -3) + 'y')
	if (word.endsWith('es')) forms.push(word.slice(0, -2))
	if (word.endsWith('s') && !word.endsWith('ss'))
		forms.push(word.slice(0, -1))
	return forms
}

const WORD_BOUNDARY = /[\s(),']/
const HANGUL = /[\uac00-\ud7a3]/
const RELATED_LIMIT = 5

export class Dictionary {
	readonly size: number
	#items: Indexed[]
	#byKey = new Map<string, Indexed[]>()
	#byTightKey = new Map<string, Indexed[]>()
	#maxTightLength = 0

	constructor(entries: Entry[]) {
		this.size = entries.length
		this.#items = entries.map(entry => {
			const keys = [
				...new Set([...keysOf(entry.en), ...keysOf(entry.ko)]),
			]
			return { entry, keys, tightKeys: [...new Set(keys.map(tighten))] }
		})
		for (const item of this.#items) {
			for (const key of item.keys) push(this.#byKey, key, item)
			for (const key of item.tightKeys) {
				push(this.#byTightKey, key, item)
				this.#maxTightLength = Math.max(
					this.#maxTightLength,
					key.length,
				)
			}
		}
	}

	/**
	 * Entries where one alternative equals the key, ignoring spacing last.
	 * Also returns the form of the key that matched.
	 */
	#exact(key: string): { items: Indexed[]; key: string } {
		const direct = this.#byKey.get(key)
		if (direct) return { items: direct, key }

		// plural of the last word: "abelian groups" -> "abelian group"
		const words = key.split(' ')
		for (const singular of singulars(words.at(-1)!)) {
			const folded = [...words.slice(0, -1), singular].join(' ')
			const items = this.#byKey.get(folded)
			if (items) return { items, key: folded }
		}

		return { items: this.#byTightKey.get(tighten(key)) ?? [], key }
	}

	/**
	 * Covers the key with the longest dictionary terms it contains, scanning
	 * left to right. Terms shorter than two characters are skipped because
	 * one-syllable Korean terms match almost anywhere.
	 */
	#parts(key: string): Indexed[] {
		const found = new Set<Indexed>()

		// Korean attaches particles to words and spacing varies, so word
		// boundaries only help for Latin text
		if (!HANGUL.test(key)) {
			const words = key.split(' ')
			for (let start = 0; start < words.length;) {
				let matched = 0
				for (let end = words.length; end > start; end--) {
					if (start === 0 && end === words.length) continue
					const { items } = this.#exact(
						words.slice(start, end).join(' '),
					)
					if (items.length > 0) {
						for (const item of items) found.add(item)
						matched = end - start
						break
					}
				}
				start += Math.max(1, matched)
			}
			return [...found]
		}

		const tight = tighten(key)
		for (let start = 0; start < tight.length;) {
			let matched = 0
			const longest = Math.min(tight.length - start, this.#maxTightLength)
			for (let length = longest; length >= 2; length--) {
				if (length === tight.length) continue
				const items = this.#byTightKey.get(
					tight.slice(start, start + length),
				)
				if (items) {
					for (const item of items) found.add(item)
					matched = length
					break
				}
			}
			start += Math.max(1, matched)
		}
		return [...found]
	}

	#match(item: Indexed, key: string, tightKey: string): SearchHit | null {
		let best: { rank: number; matched: string } | null = null
		const consider = (tier: Tier, matched: string) => {
			const rank = TIERS.indexOf(tier)
			if (
				best === null ||
				rank < best.rank ||
				(rank === best.rank && matched.length < best.matched.length)
			) {
				best = { rank, matched }
			}
		}
		for (const candidate of item.keys) {
			const at = candidate.indexOf(key)
			if (at === -1) continue
			if (candidate === key) consider('exact', candidate)
			else if (at === 0) consider('prefix', candidate)
			else if (hasWordStart(candidate, key)) consider('word', candidate)
			else if (candidate.endsWith(key)) consider('suffix', candidate)
			else consider('inside', candidate)
		}
		// Ignoring spaces helps with Korean, where spacing of compounds varies.
		// For Latin text it only joins unrelated words together.
		if (best === null && HANGUL.test(key)) {
			for (const candidate of item.tightKeys) {
				if (candidate.includes(tightKey)) consider('spacing', candidate)
			}
		}
		// the closure assignment is invisible to control flow analysis
		const found = best as { rank: number; matched: string } | null
		return found === null
			? null
			: {
					entry: item.entry,
					tier: TIERS[found.rank]!,
					matched: found.matched,
				}
	}

	#scan(key: string): SearchHit[] {
		const tightKey = tighten(key)
		const hits: SearchHit[] = []
		for (const item of this.#items) {
			const hit = this.#match(item, key, tightKey)
			if (hit) hits.push(hit)
		}
		return hits
	}

	lookup(term: string): LookupResult {
		const key = normalize(term)
		if (key === '') {
			return { term, exact: [], parts: [], containing: 0, related: [] }
		}
		const found = this.#exact(key)
		const exact = found.items.map(item => item.entry)
		const exactSet = new Set(exact)
		// count against the form that matched, so "abelian groups" reports the
		// same neighbours as "abelian group"
		const others = this.#scan(found.key).filter(
			hit => !exactSet.has(hit.entry),
		)
		const parts =
			exact.length > 0 ? [] : this.#parts(key).map(item => item.entry)
		const related =
			exact.length > 0 || parts.length > 0
				? []
				: sortHits(others)
						.slice(0, RELATED_LIMIT)
						.map(hit => hit.entry)
		return {
			term,
			exact,
			parts,
			...(found.key !== key && { foldedTerm: found.key }),
			containing: others.length,
			related,
		}
	}

	search(query: string, limit: number, offset: number): SearchResult {
		const key = normalize(query)
		if (key === '') return { total: 0, hits: [] }
		const hits = sortHits(this.#scan(key))
		return { total: hits.length, hits: hits.slice(offset, offset + limit) }
	}
}

/**
 * Orders by match quality, then by the alternative that matched. Shorter
 * matches come first since the query makes up more of them.
 */
function sortHits(hits: SearchHit[]): SearchHit[] {
	return hits.sort(
		(a, b) =>
			TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) ||
			a.matched.length - b.matched.length ||
			a.matched.localeCompare(b.matched) ||
			a.entry.en.localeCompare(b.entry.en),
	)
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
	const list = map.get(key)
	if (list) list.push(value)
	else map.set(key, [value])
}

/** True if the key occurs right after a space or punctuation. */
function hasWordStart(candidate: string, key: string): boolean {
	for (
/**
 * Orders by match quality, then by the alternative that matched. Shorter
 * matches come first since the query makes up more of them.
 */
		let at = candidate.indexOf(key, 1);
		at !== -1;
		at = candidate.indexOf(key, at + 1)
	) {
		if (WORD_BOUNDARY.test(candidate[at - 1]!)) return true
	}
	return false
}
