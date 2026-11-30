# Lomi Labs · Document review

Review fields extracted from a PDF alongside their source quotes, then carry those decisions forward when a revised PDF arrives.

## Get an OpenAI API key

Before starting the app, set up API billing and a project key for PDF extraction.

1. Sign in to OpenAI Platform, select the project you want to use, and open **API keys**. [Open the API keys dashboard](https://platform.openai.com/api-keys)
2. Choose **Create new secret key**, name it (for example, `lomi-local`), and copy the secret when it appears. OpenAI displays the full key once. If you choose **Restricted** permissions, allow requests to `POST /v1/responses`. [Project and key permissions](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
3. Confirm that the API organization has available credits or active API billing. API usage is billed separately from a ChatGPT subscription. [API billing settings](https://platform.openai.com/settings/organization/billing/overview) · [Billing guide](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)

## Start the app

Save your key as `OPENAI_API_KEY` in the repository root’s local `.env` file.

```dotenv
OPENAI_API_KEY=your_project_api_key_here
```

Then start the stack from the repository root.

```sh
docker compose up
```

Open the [document library](http://localhost:5173/) or the [Swagger UI](http://localhost:3001/docs/). The [OpenAPI document](http://localhost:3001/docs/json) describes the multipart uploads, review writes, errors and version reads.

## Try the revised invoice

1. Open **Invoice — Meridian Office Supplies**. Review five fields, correcting the supplier and approving the other four. Each value sits beside its source passage.
2. Upload [invoice-001.v2.pdf](fixtures/documents/invoice-001.v2.pdf) as a **new version** of that invoice.
3. Look for two pending fields, the due date and the total. The other three inherit their decisions when the evidence is unchanged. Select v1 to see the original total of $5,230.29. In the Eastport market report, the missing median household income illustrates a gap.

The three initial documents use recorded responses from OpenAI’s `gpt-5.4-mini-2026-03-17`. On first start the seed checks each PDF and response against the SHA-256 manifest, then validates every quote against its page. Restarting preserves documents and reviews. Every user upload, including the revised invoice, goes through live extraction. [Recording manifest](fixtures/recordings/manifest.json) · [Official PDFs](https://github.com/Lomi-Labs/take-home-assignment/tree/c207d7429bb8440a00338b20d52d111158fce119/fixtures)

## How it runs

| Workspace                           | Responsibility                                                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                          | React and Vite. React Hook Form and Zod validate uploads and corrections. TanStack Query polls processing documents and refreshes affected views after a write. |
| `apps/api`                          | Fastify, multipart upload validation, Zod response contracts, review writes and Swagger UI.                                                                     |
| `apps/worker`                       | BullMQ, PDF parsing with unpdf, structured extraction through OpenAI, citation validation and review inheritance.                                               |
| `packages/db`, `packages/contracts` | Drizzle's PostgreSQL schema and connection pool, SQL migrations, and shared Zod schemas.                                                                        |

The API and worker run independently so provider latency never blocks an upload. They share contracts for field types and responses. The browser polls only while extraction is active. A reviewer can close the tab and come back to the saved result.

## Schema and design decisions

| Decision the brief leaves open          | Choice and reason                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How to represent a revision             | Each document owns numbered versions with immutable PDF bytes and saved page text. Each successful version records which earlier extraction it compared against. Retrying an older failed upload later preserves the comparison the reviewer originally saw.                                       |
| How to record a correction              | Each version has one extracted value per field key. A review annotates that row with the decision, replacement and optional note. The original value and quote remain available. A carried review links to the original human decision.                                                            |
| What survives a restart                 | Postgres commits the PDF and queued version together before the API returns HTTP 202. It also owns attempts, leases, model exchanges, results and reviews. Redis dispatches jobs. Every five seconds the worker finds eligible work in Postgres, and only the holder of a valid lease may publish. |
| What happens during overlapping uploads | The API accepts both uploads. The worker processes versions of the same document in order. A newer queued or extracting upload pauses reviews on its predecessor. If all newer uploads fail, the most recent extracted version becomes editable again.                                             |

### Recovery after a hard restart

An interrupted document can still show `extracting` after the stack comes back. The worker holds a 60-second lease in Postgres and renews it every 15 seconds. A replacement worker waits for that lease to expire before retrying, so only one attempt can publish the result. In a test that killed the worker and flushed Redis, recovery took about 80 seconds including the retry. If the attempt budget is exhausted, the UI shows `failed` and offers **Retry extraction**.

### Date evidence

The model returns dates as `YYYY-MM-DD`. The validator checks that value against the source quote, treating ambiguous slash dates as `MM/DD/YYYY` and accepting `DD/MM/YYYY` when the day exceeds 12. For a quote of `03/04/2025`, March 4 passes even if the author meant April 3. A model value of April 3 becomes a gap for the reviewer.

### When a review carries forward

The baseline is the latest earlier **successfully extracted** version at publication. For each field, the worker checks the raw extracted value and verifies each quote against its own version’s page text. An approval or correction can carry when the value and reviewed passage still match, even if the passage moved or whitespace changed. A shorter citation can qualify when it uniquely identifies the same reviewed passage on the new cited page. A changed value, changed evidence, ambiguous match or gap needs a fresh decision. The UI shows the comparison value, decision and available source quote.

For example, if v1 was reviewed, v2 failed to parse, and v3 is the revised sample invoice, v3 compares against v1. The due date and total need review. If one passage contains both the issue date and due date, switching between those two values also needs review even though the passage is identical.

## Language support

English is the only UI and API locale. The frontend uses `react-i18next` and requests English even when the browser prefers another language. The API uses `i18next` to select messages per request from the `Accept-Language` header. A missing or unsupported language falls back to English. The response identifies the selected locale with `Content-Language: en`.

API clients can use the stable error `code` for control flow and display the localized `message` to the reviewer. Source passages, document values, and reviewer notes retain their original text. [API English messages](apps/api/src/locales/en.ts) · [Frontend English messages](apps/web/src/locales/en.ts)

## Working with the database

The API and worker use Drizzle ORM with the `pg` driver. To change the database, edit the [typed schema](packages/db/src/schema.ts) and generate a named migration, for example `pnpm --filter @lomi/db db:generate --name=add_document_reference`. Review the generated SQL and commit it with its metadata. The Compose migration service applies pending files under a PostgreSQL advisory lock and verifies the checksums of previously applied files. The Drizzle baseline records the schema installed by the first three migrations.

To inspect a running local stack with Drizzle Studio, run the following command and open [Drizzle Studio](https://local.drizzle.studio). The published port is bound to localhost.

```sh
docker compose run --rm --no-deps -p 127.0.0.1:4983:4983 api pnpm --filter @lomi/db exec drizzle-kit studio --host 0.0.0.0
```

## Development and verification

Use Node 24, pnpm 10 and Docker with Compose. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
RUN_RECOVERY=1 pnpm exec vitest run --config tests/vitest.config.ts tests/recovery/stack.test.ts
```

Run `pnpm hooks:install` once per clone to enable staged checks and Conventional Commit validation. [Commit rules](CONTRIBUTING.md)

The coverage command starts dedicated Postgres and Redis containers, runs the integration tests and writes an HTML report to `coverage/index.html`. It enforces 80% line coverage. For integration tests with an existing test database, set `TEST_DATABASE_URL` and `TEST_REDIS_URL` before running `pnpm test`.

The browser and recovery suites create their own Compose projects, volumes and controlled HTTP provider. Install Chromium once with `pnpm exec playwright install chromium` before running the browser test locally. Regular tests do not need provider credits.

Run `pnpm eval:replay` to score the four saved OpenAI responses offline. On November 26, 2026, replay and an independent `pnpm eval:live` run both returned 20 of 20 present values with verified quotes, the missing Eastport income field, and exactly two fields to review on the revised invoice. The evaluator prints the model, prompt version and result for every field.

To regenerate the recordings, run `pnpm capture` with the project key configured in the root `.env`. Three v1 responses go into the seed set and the revised invoice response goes under test fixtures. CI runs replay on every push and pull request.

## What I cut and what I’d do next

I scoped this to text PDFs, one reviewer and a local deployment. Scanned pages surface as extraction failures. Adding OCR would require validating quotes against the OCR text for that exact page. Next I’d add page-level quote highlighting and expand the evaluation set with real layouts and ambiguous dates before changing the prompt. A multi-user release also needs authenticated reviewer identities and an edit history.

At 10,000 documents I’d paginate the library, move PDF bytes into object storage with immutable version references, and bound worker concurrency by provider limits. Queue lag, provider throttling and extraction accuracy would guide that rollout. [Design and failure handling](docs/design.md)
