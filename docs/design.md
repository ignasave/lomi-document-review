# Document review design

An upload acknowledges the PDF as soon as Postgres commits it. A reviewer can leave the page at that point. The worker reads the same bytes that were accepted, and the browser can resume from the version's stored status.

## Extraction and recovery

| Event                                    | What happens                                                                                                                                                                                                                                          |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A PDF arrives                            | The API locks the document when appending a version, assigns the next number, and commits the bytes with a queued status. Two concurrent uploads receive distinct consecutive numbers.                                                                |
| Redis loses its data                     | Every five seconds the worker looks up eligible versions in Postgres and enqueues them again. A job identifies a version. The PDF, outcome and reviews live in Postgres.                                                                              |
| A worker starts a job                    | It claims a renewable 60-second lease in Postgres and records an attempt. A later version waits while an earlier version is queued or extracting. Other documents can make progress independently.                                                    |
| An attempt completes                     | One transaction checks the lease, stores pages and fields, copies eligible reviews, records the model exchange, and marks the version extracted. A duplicate job sees the committed status. A worker whose lease expired loses permission to publish. |
| A worker dies or a request fails         | The reconciler detects expiration. Timeouts, rate limits and provider outages allow up to three attempts per cycle, with delays of at least 2 and 10 seconds. A terminal failure retains its reason and can be retried from the UI.                   |
| A revised document arrives during review | Uploads, retries and review writes lock the document. Queued or extracting successors pause earlier reviews. A successful successor supersedes its predecessor. When all newer versions have failed, the latest extracted version is editable again.  |

## Evidence and inheritance

The worker parses each PDF into an ordered array of page texts. OpenAI receives those pages and the field catalog for the document type. Each model field supplies a typed value, one-based page number and verbatim quote, or an explanation for a gap. For money, the model transcribes the amount in document currency units as a decimal string. The worker converts it to integer cents and checks the amount against the quoted passage. Dates use ISO calendar dates. The worker stores the actual request, model response and available usage data on the attempt.

A proposed quote must occur on the specified page of this version. Numeric and date values must be supported by that quote. A missing field, a duplicate candidate or an unsupported value becomes a reviewable gap. The original PDF, pages, model values and review annotations remain associated with their own version.

Publication records the number of the latest earlier successful version in the same transaction as its extraction. A failed upload contributes no values. An intervening successful version with a pending field breaks that field’s chain of reviews. Retrying an older version later cannot replace a published comparison.

The worker pairs fields by key and compares their raw extracted values. Each quote must appear verbatim on its own cited page. Matching passages may move pages or differ in whitespace. For a narrower citation, the new cited page must still contain the reviewed passage and identify the cited span unambiguously. For inherited decisions, the original human-reviewed evidence remains the anchor. A changed value in an identical passage and a gap both require a new decision.

Date evidence supports ISO dates, English month names in either order, and slash dates. Ambiguous slash dates follow the existing month/day convention. Day/month is also recognized when the first number exceeds 12. A provider delay longer than five minutes leaves the version visibly failed and available for manual retry.

A correction stores a typed replacement alongside the original value. Inheritance copies the effective decision and optional note with a reference to the source review. Progress places each field in one category. A confirmed gap counts as approved and a carried correction counts as carried over.

## Boundaries

Fastify routes act as HTTP controllers. They validate multipart requests and review decisions, call application services, and map failures to HTTP responses. The document and review services define their repository interfaces and choose when a transaction begins and ends. The composition root supplies a Drizzle repository bound to that transaction. [API composition](../apps/api/src/composition.ts)

For a review, the service holds the document lock while checking the current version, applying the review rules, and saving the decision. The domain rules can run against plain data in a unit test. List, progress, and detail reads use a separate query interface. The PostgreSQL adapter reads a document version and its fields in one repeatable-read snapshot. [Review use case](../apps/api/src/application/reviews.ts) · [Review rules](../apps/api/src/domain/review.ts) · [Document queries](../apps/api/src/infrastructure/postgres/document-queries.ts)

The API and worker share Zod contracts and Postgres. BullMQ coordinates extraction across workers. Keeping the provider key in the worker and returning the upload immediately makes provider latency independent of the upload response. Local PDF storage in Postgres lets the API commit the bytes and version together.

Drizzle describes the tables and review-progress view and runs transactions on the shared `pg` pool. Queries that compare versions use parameterized SQL where the joins and JSON projections are easier to read directly. The original SQL migrations define two deferred foreign keys for attempt ownership and review inheritance. If a future migration recreates either key, preserve its `DEFERRABLE INITIALLY DEFERRED` clause in the generated SQL.

TanStack Query keys distinguish the list, current version and numbered history. A visible queued or extracting document triggers polling. Polling stops once the result is available. A successful write refreshes affected queries. The detail view derives progress from the fields it displays so that both come from the same database snapshot. A version conflict leaves the unsent correction available to the reviewer.

The browser and recovery tests run the actual app against isolated Postgres and Redis containers. The HTTP provider in these tests makes retries and particular model replies reproducible. The separate live evaluation measures extraction quality against all four public PDFs.
