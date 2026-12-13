# kms-mathdict

The English-Korean mathematical dictionary of the Korean Mathematical Society
(KMS), https://www.kms.or.kr/mathdict/list.html, as a text file and as an MCP
server that a language model can query while writing or translating Korean
mathematical text.

- `data/mathdict.tsv`: the dictionary, one entry per line
- `apps/crawler`: downloads the dictionary and builds the TSV
- `apps/mcp`: a Cloudflare Worker that serves the TSV over MCP

The server needs no database. The TSV is bundled into the Worker and indexed
in memory on first use.

## Setup

Requires Node 24 and pnpm.

```sh
pnpm install
```

## Data

`data/mathdict.tsv` is a tab-separated file with a header row and two
columns, `en` and `ko`. The text is kept exactly as the site shows it,
including its duplicate rows. The committed file was crawled on 2026-12-10
and has 10,150 entries.

To refresh it:

```sh
pnpm crawl        # download the list pages into .cache/raw
pnpm build:data   # parse them into data/mathdict.tsv
```

`pnpm crawl` skips pages that are already in `.cache/raw`, so an interrupted
run can be resumed. To download everything again, run
`pnpm crawl --force`. After a refresh, update `SNAPSHOT_DATE` in
`apps/mcp/src/index.ts`.

## MCP server

### Run locally

```sh
cp apps/mcp/.dev.vars.example apps/mcp/.dev.vars   # then set AUTH_TOKEN
pnpm --filter @kms-mathdict/mcp dev
```

The endpoint is `http://localhost:8787/mcp`.

### Authentication

Every request must carry `Authorization: Bearer <AUTH_TOKEN>`. Anything else
gets a 401, and so does every request when `AUTH_TOKEN` is not set.

### Deploy

```sh
cd apps/mcp
pnpm exec wrangler secret put AUTH_TOKEN
pnpm run deploy
```

### Tools

`lookup(terms)` translates known terms. It takes up to 50 terms, English or
Korean, and for each one lists the entries that have it as one of their
alternatives. A term without its own entry gets the entries of its longest
parts that do exist.

```
소수
  exact (3):
    decimal fraction -> 십진소수, 소수
    prime -> 소, 소수
    prime number -> 소수
  32 more entries contain "소수" (use search)
compact Hausdorff space
  no exact entry; parts found:
    compact -> 콤팩트, 옹골찬
    compact -> 콤팩트
    Hausdorff space -> 하우스도르프 공간
```

`search(query, limit?, offset?)` lists every entry that contains the query,
best matches first. `limit` defaults to 20 and can go up to 100.

```
showing 1-6 of 95 entries for "ring"
  exact:
    ring -> 환
  prefix:
    ring of sets -> 집합환
    ring of generalized character -> 일반지표환
  word:
    near ring -> 근환
    semi ring -> 반환
    group ring -> 군환
```

### Matching rules

- A comma separates alternatives: `아벨 군, 가환군` matches either one.
- A parenthesized part is optional: `아벨(의) 정리` matches both `아벨 정리`
  and `아벨의 정리`.
- Case, hyphens and the style of apostrophes are ignored.
- A regular plural ending on the last English word is ignored.
- Spacing is ignored as a last resort for lookups, and for Korean searches.

Search results are grouped into tiers, in this order:

| Tier      | The query ...                          |
| --------- | -------------------------------------- |
| `exact`   | equals an alternative                  |
| `prefix`  | starts an alternative                  |
| `word`    | starts a word inside an alternative    |
| `suffix`  | ends an alternative                    |
| `inside`  | sits in the middle of a word           |
| `spacing` | only matches once spaces are taken out |

Known gaps: irregular plurals such as `matrices` are not folded, and
one-syllable Korean terms such as `군` are not reported as parts of a
compound.

## Development

```sh
pnpm test        # vitest
pnpm typecheck
pnpm format
```
