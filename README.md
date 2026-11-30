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

A document groups immutable PDF versions. A version owns its pages, extraction attempts and one value per expected field. A review stores the human decision separately from the original extraction and links to its source when inherited. Progress counts each field once. The UI polls while extraction is active because the result arrives asynchronously. Submitting a review from an older tab returns a conflict so a correction cannot land on the wrong version.

The upload commits the file and queued version together in Postgres, then returns HTTP 202. Redis coordinates jobs. At startup and every five seconds the worker reconciles outstanding work against Postgres. A renewable lease and conditional transaction protect publication from stale workers. Versions of a document are processed in order. Transient failures get a bounded retry budget, and a failed version can be retried from the UI. Model requests and responses are recorded on the extraction attempt.

The worker verifies quotes against the exact text of the cited page before storing a field. For comparable field types it also checks that the quoted passage supports the proposed value. Missing or invalid evidence produces a gap with a reason. To inherit a review, it compares verified quotes for the same field across consecutive versions, trimming and collapsing whitespace. Moving a passage does not invalidate the review. A changed passage or an unconfirmed field needs human attention.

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

## Scope and scaling

This exercise covers text PDFs, one reviewer and local deployment. OCR, collaborative editing and historical amendments are outside its scope. At 10,000 documents, paginate the list, move PDF bytes into durable object storage with immutable version references, and bound worker concurrency by provider limits. Track queue lag and compare live evaluation results before changing the prompt or model. [Design and failure handling](docs/design.md)

Lomi's submission portal accepts the repository and a public Gist with one exported agent log per session. A walkthrough video and a hosted instance are optional. [Submission instructions](https://github.com/Lomi-Labs/take-home-assignment#submitting)
