import { describe, expect, it } from 'vitest'
import { Dictionary, parseTsv } from '../src/dictionary.ts'
import { formatLookup, formatSearch } from '../src/format.ts'

const TSV = [
	'en\tko',
	'prime\t소, 소수',
	'prime number\t소수',
	'decimal point\t소수점',
	'Abelian group\t아벨 군, 가환군',
	'non Abelian group\t비가환군',
	'compact\t콤팩트',
	'Hausdorff space\t하우스도르프 공간',
	'Last In First Out(LIFO)\t후입선출, 후착순',
].join('\n')
const dictionary = new Dictionary(parseTsv(TSV))

const lookup = (...terms: string[]) =>
	formatLookup(terms.map(term => dictionary.lookup(term)))

describe('formatLookup', () => {
	it('lists exact entries and counts the rest', () => {
		expect(lookup('소수')).toBe(
			[
				'소수',
				'  exact (2):',
				'    prime -> 소, 소수',
				'    prime number -> 소수',
				'  1 more entries contain "소수" (use search)',
			].join('\n'),
		)
	})

	it('names the folded term in the count', () => {
		expect(lookup('Abelian groups')).toBe(
			[
				'Abelian groups',
				'  exact (1):',
				'    Abelian group -> 아벨 군, 가환군',
				'  1 more entries contain "abelian group" (use search)',
			].join('\n'),
		)
	})

	it('says so when only parts of the term exist', () => {
		expect(lookup('compact Hausdorff space')).toBe(
			[
				'compact Hausdorff space',
				'  no exact entry; parts found:',
				'    compact -> 콤팩트',
				'    Hausdorff space -> 하우스도르프 공간',
			].join('\n'),
		)
	})

	it('falls back to containing entries, then to "no entry"', () => {
		expect(lookup('LIFO', 'qwerty')).toBe(
			[
				'LIFO',
				'  no exact entry; entries containing it (1 of 1):',
				'    Last In First Out(LIFO) -> 후입선출, 후착순',
				'qwerty',
				'  no entry',
			].join('\n'),
		)
	})
})

describe('formatSearch', () => {
	const search = (query: string, limit: number, offset: number) =>
		formatSearch(query, offset, dictionary.search(query, limit, offset))

	it('groups hits by tier under a range header', () => {
		expect(search('소수', 10, 0)).toBe(
			[
				'showing 1-3 of 3 entries for "소수"',
				'  exact:',
				'    prime -> 소, 소수',
				'    prime number -> 소수',
				'  prefix:',
				'    decimal point -> 소수점',
			].join('\n'),
		)
	})

	it('reports the range of a later page', () => {
		expect(search('소수', 1, 2)).toBe(
			[
				'showing 3-3 of 3 entries for "소수"',
				'  prefix:',
				'    decimal point -> 소수점',
			].join('\n'),
		)
	})

	it('explains an empty page and an empty result', () => {
		expect(search('소수', 10, 9)).toBe(
			'offset 9 is past the end; 3 entries match',
		)
		expect(search('qwerty', 10, 0)).toBe('no entries contain "qwerty"')
	})
})
