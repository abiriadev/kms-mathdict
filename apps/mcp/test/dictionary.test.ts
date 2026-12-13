import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Dictionary, normalize, parseTsv } from '../src/dictionary.ts'

// rows copied from the real dictionary, chosen to cover each matching rule
const ROWS = [
	['decimal fraction', '십진소수, 소수'],
	['prime', '소, 소수'],
	['prime number', '소수'],
	['decimal point', '소수점'],
	['decimal expansion', '소수전개'],
	['field of prime characteristic', '표수가 소수인 체'],
	['recurring decimal', '순환소수'],
	['complex number', '복소수'],
	['local convergence', '국소수렴'],
	['decreasing sequence', '감소(하는) 수열'],
	['floating point representation', '부동소수(점)표현'],
	['Abelian group', '아벨 군, 가환군'],
	['Abelian near ring', '아벨 근환'],
	['Abel’s theorem', '아벨(의) 정리'],
	['Zorn’s lemma', '조른의 보조정리'],
	['compact', '콤팩트, 옹골찬'],
	['locally compact', '국소콤팩트'],
	['Hausdorff space', '하우스도르프 공간'],
	['commutative ring', '교환환, 가환환'],
	['near ring', '근환'],
	['ring', '환'],
	['group', '군'],
	['spectrum', '스펙트럼'],
	['matrix', '행렬'],
	['Last In First Out(LIFO)', '후입선출, 후착순'],
	['Burali-Forti paradox', '부랄리-포르티(의) 역설'],
	['tensor of type (m,n)', '(m,n)형 텐서'],
	['stopping time', '정지시간'],
	['stopping time', '정지시간'],
] as const

const TSV = ['en\tko', ...ROWS.map(row => row.join('\t'))].join('\n') + '\n'
const dictionary = new Dictionary(parseTsv(TSV))

const exactOf = (term: string) =>
	dictionary.lookup(term).exact.map(entry => entry.en)
const partsOf = (term: string) =>
	dictionary.lookup(term).parts.map(entry => entry.en)
const searchOf = (query: string) =>
	dictionary
		.search(query, 100, 0)
		.hits.map(hit => `${hit.tier}: ${hit.entry.ko}`)

describe('normalize', () => {
	it('folds case, apostrophes, hyphens and whitespace', () => {
		expect(normalize('  Zorn’s   Lemma ')).toBe("zorn's lemma")
		expect(normalize('Burali-Forti')).toBe('burali forti')
	})
})

describe('parseTsv', () => {
	it('skips the header and drops duplicate rows', () => {
		const entries = parseTsv(TSV)
		expect(entries).toHaveLength(ROWS.length - 1)
		expect(entries[0]).toEqual({
			en: 'decimal fraction',
			ko: '십진소수, 소수',
		})
	})

	it('rejects a line without two fields', () => {
		expect(() => parseTsv('en\tko\nbroken line\n')).toThrow(/malformed/)
	})

	it('reads the bundled data file', () => {
		const file = new URL('../../../data/mathdict.tsv', import.meta.url)
		const entries = parseTsv(readFileSync(file, 'utf8'))
		expect(entries.length).toBeGreaterThan(10_000)
		expect(entries.every(entry => entry.en !== '' && entry.ko !== '')).toBe(
			true,
		)
	})
})

describe('lookup', () => {
	it('returns every entry that has the term as one alternative', () => {
		// a homonym: both the "prime" and the "decimal" sense
		expect(exactOf('소수')).toEqual([
			'decimal fraction',
			'prime',
			'prime number',
		])
	})

	it('does not treat a longer alternative as exact', () => {
		expect(exactOf('소수')).not.toContain('decimal point')
		expect(exactOf('소수')).not.toContain('complex number')
	})

	it('works in both directions', () => {
		expect(exactOf('prime number')).toEqual(['prime number'])
		expect(exactOf('가환군')).toEqual(['Abelian group'])
	})

	it('ignores case and apostrophe style', () => {
		expect(exactOf('abelian GROUP')).toEqual(['Abelian group'])
		expect(exactOf("Zorn's lemma")).toEqual(['Zorn’s lemma'])
		expect(exactOf('Zorn’s lemma')).toEqual(['Zorn’s lemma'])
	})

	it('treats a parenthesized part as optional', () => {
		expect(exactOf('아벨 정리')).toEqual(['Abel’s theorem'])
		expect(exactOf('아벨의 정리')).toEqual(['Abel’s theorem'])
		expect(exactOf('부동소수표현')).toEqual([
			'floating point representation',
		])
		expect(exactOf('부동소수점표현')).toEqual([
			'floating point representation',
		])
	})

	it('does not split on a comma inside parentheses', () => {
		expect(exactOf('tensor of type (m,n)')).toEqual([
			'tensor of type (m,n)',
		])
		expect(exactOf('n)형 텐서')).toEqual([])
	})

	it('ignores spacing when nothing else matches', () => {
		expect(exactOf('아벨군')).toEqual(['Abelian group'])
		expect(exactOf('국소 콤팩트')).toEqual(['locally compact'])
	})

	it('folds a plural ending and reports the folded term', () => {
		const result = dictionary.lookup('Abelian groups')
		expect(result.exact.map(entry => entry.en)).toEqual(['Abelian group'])
		expect(result.foldedTerm).toBe('abelian group')
		expect(dictionary.lookup('Abelian group').foldedTerm).toBeUndefined()
	})

	it('counts other entries against the folded term', () => {
		// "near ring", "commutative ring", "Abelian near ring" and, inside a
		// word, "recurring decimal"
		expect(dictionary.lookup('ring').containing).toBe(4)
		expect(dictionary.lookup('rings').containing).toBe(4)
	})

	it('does not fold irregular plurals', () => {
		expect(dictionary.lookup('matrices')).toMatchObject({
			exact: [],
			parts: [],
			related: [],
		})
	})

	it('lists the longest existing parts of an English compound', () => {
		expect(partsOf('compact Hausdorff space')).toEqual([
			'compact',
			'Hausdorff space',
		])
		// "near ring" wins over "ring"
		expect(partsOf('commutative near ring')).toEqual(['near ring'])
	})

	it('lists the parts of a Korean compound despite particles', () => {
		expect(partsOf('가환환의 스펙트럼')).toEqual([
			'commutative ring',
			'spectrum',
		])
	})

	it('skips one-syllable Korean parts', () => {
		expect(partsOf('국소 콤팩트 군')).toEqual(['locally compact'])
	})

	it('falls back to entries containing the term', () => {
		const result = dictionary.lookup('LIFO')
		expect(result.exact).toEqual([])
		expect(result.parts).toEqual([])
		expect(result.related.map(entry => entry.en)).toEqual([
			'Last In First Out(LIFO)',
		])
	})

	it('returns nothing for an unknown or blank term', () => {
		const empty = { exact: [], parts: [], related: [], containing: 0 }
		expect(dictionary.lookup('qwerty')).toMatchObject(empty)
		expect(dictionary.lookup('   ')).toMatchObject(empty)
	})
})

describe('search', () => {
	it('ranks by tier, then by the alternative that matched', () => {
		expect(searchOf('소수')).toEqual([
			'exact: 십진소수, 소수',
			'exact: 소, 소수',
			'exact: 소수',
			'prefix: 소수점',
			'prefix: 소수전개',
			'word: 표수가 소수인 체',
			'suffix: 복소수',
			'suffix: 순환소수',
			'inside: 국소수렴',
			'inside: 부동소수(점)표현',
			'spacing: 감소(하는) 수열',
		])
	})

	it('ranks a word start above a mid-word match', () => {
		expect(searchOf('ring')).toEqual([
			'exact: 환',
			'word: 근환',
			'word: 교환환, 가환환',
			'word: 아벨 근환',
			// "recurring decimal"
			'inside: 순환소수',
		])
	})

	it('ignores spacing only for Korean queries', () => {
		// "burali forti" must not match "lifo" across the word gap
		// an opening parenthesis counts as a word start
		expect(searchOf('lifo')).toEqual(['word: 후입선출, 후착순'])
	})

	it('pages through the results and reports the total', () => {
		const page = dictionary.search('소수', 2, 3)
		expect(page.total).toBe(11)
		expect(page.hits.map(hit => hit.entry.ko)).toEqual([
			'소수점',
			'소수전개',
		])
		expect(dictionary.search('소수', 5, 50).hits).toEqual([])
	})

	it('returns nothing for an unknown or blank query', () => {
		expect(dictionary.search('qwerty', 10, 0)).toEqual({
			total: 0,
			hits: [],
		})
		expect(dictionary.search(' ', 10, 0)).toEqual({ total: 0, hits: [] })
	})
})
