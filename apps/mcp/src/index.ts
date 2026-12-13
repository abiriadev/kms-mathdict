import { McpServer } from '@modelcontextprotocol/server'
import { createMcpHandler } from 'agents/mcp/server'
import { z } from 'zod'
import tsv from '../../../data/mathdict.tsv'
import { isAuthorized, unauthorized } from './auth.ts'
import { Dictionary, parseTsv } from './dictionary.ts'
import { formatLookup, formatSearch } from './format.ts'

const SNAPSHOT_DATE = '2026-12-10'
const MAX_TERMS = 50
const MAX_TERM_LENGTH = 100
const MAX_SEARCH_LIMIT = 100

const INSTRUCTIONS = `
English-Korean mathematical terminology from the Korean Mathematical Society
(KMS) dictionary, https://www.kms.or.kr/mathdict/list.html, as crawled on
${SNAPSHOT_DATE}. Use it when writing or translating Korean mathematical
text, to pick the established Korean term for an English one or the reverse.

Entries are shown as "english -> korean". On the Korean side a comma
separates alternative translations, and a parenthesized part is usually
optional: "아벨(의) 정리" stands for both "아벨 정리" and "아벨의 정리".
A term that is not in the dictionary has no official translation here; do
not present a composed translation as an official one.
`.trim()

// built on first use, so the cost is not paid during worker startup
let dictionary: Dictionary | undefined
function getDictionary(): Dictionary {
	return (dictionary ??= new Dictionary(parseTsv(tsv)))
}

const READ_ONLY = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
}

function createServer(): McpServer {
	const server = new McpServer(
		{ name: 'kms-mathdict', version: '0.0.0' },
		{ instructions: INSTRUCTIONS },
	)

	server.registerTool(
		'lookup',
		{
			title: 'Look up math terms',
			description:
				'Finds the dictionary entries for one or more mathematical terms, ' +
				'English or Korean, in either direction. Pass every term you need ' +
				'in one call. A term matches when it equals one of the ' +
				'alternatives of an entry, ignoring case, spacing and a plural ' +
				'ending. For a term without its own entry, the entries of the ' +
				'longest parts that do exist are listed instead.',
			inputSchema: z.object({
				terms: z
					.array(z.string().min(1).max(MAX_TERM_LENGTH))
					.min(1)
					.max(MAX_TERMS)
					.describe('Terms to look up, English or Korean'),
			}),
			annotations: READ_ONLY,
		},
		async ({ terms }) => {
			const results = terms.map(term => getDictionary().lookup(term))
			return { content: [{ type: 'text', text: formatLookup(results) }] }
		},
	)

	server.registerTool(
		'search',
		{
			title: 'Search math terms',
			description:
				'Lists every dictionary entry whose English or Korean side ' +
				'contains the query, best matches first: exact, then prefix, ' +
				'then at a word start, then suffix, then inside a word. Use it ' +
				'to explore related terms; use lookup to translate known terms.',
			inputSchema: z.object({
				query: z.string().min(1).max(MAX_TERM_LENGTH),
				limit: z
					.number()
					.int()
					.min(1)
					.max(MAX_SEARCH_LIMIT)
					.default(20),
				offset: z.number().int().min(0).default(0),
			}),
			annotations: READ_ONLY,
		},
		async ({ query, limit, offset }) => {
			const result = getDictionary().search(query, limit, offset)
			return {
				content: [
					{ type: 'text', text: formatSearch(query, offset, result) },
				],
			}
		},
	)

	return server
}

const handler = createMcpHandler(createServer)

export default {
	fetch(request, env, ctx) {
		// CORS preflight requests never carry credentials
		if (
			request.method !== 'OPTIONS' &&
			!isAuthorized(request, env.AUTH_TOKEN)
		) {
			return unauthorized()
		}
		return handler(request, env, ctx)
	},
} satisfies ExportedHandler<Env>
