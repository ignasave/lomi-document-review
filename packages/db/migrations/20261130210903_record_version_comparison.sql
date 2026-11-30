ALTER TABLE "document_versions" ADD COLUMN "comparison_version_number" integer;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_comparison_fkey" FOREIGN KEY ("document_id","comparison_version_number") REFERENCES "document_versions"("document_id","version_number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_comparison_check" CHECK ("document_versions"."comparison_version_number" > 0 AND "document_versions"."comparison_version_number" < "document_versions"."version_number");--> statement-breakpoint

-- A successful retry can publish an older version after one of its successors.
-- Without a finish timestamp, creation is a safe lower bound for the target's
-- publication time. An undated predecessor cannot establish publication order.
WITH publications AS (
  SELECT v.id, v.document_id, v.version_number, v.created_at,
         min(a.finished_at) AS published_at
  FROM document_versions v
  LEFT JOIN extraction_attempts a ON a.version_id = v.id AND a.status = 'succeeded'
  WHERE v.status = 'extracted'
  GROUP BY v.id
), predecessors AS (
  SELECT target.id, max(prior.version_number) AS comparison_version_number
  FROM publications target
  JOIN publications prior ON prior.document_id = target.document_id
    AND prior.version_number < target.version_number
    AND prior.published_at <= coalesce(target.published_at, target.created_at)
  GROUP BY target.id
)
UPDATE document_versions v
SET comparison_version_number = p.comparison_version_number
FROM predecessors p
WHERE p.id = v.id;
