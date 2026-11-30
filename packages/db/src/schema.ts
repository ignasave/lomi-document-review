import { sql } from 'drizzle-orm';
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  type PgTableExtraConfigValue,
  pgView,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { documentTypeValues } from '@lomi/contracts/document-type';
import { extractionStatusValues } from '@lomi/contracts/extraction-status';
import { fieldTypeValues } from '@lomi/contracts/field-type';
import type { ReviewInput } from '@lomi/contracts/review-input';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

// pg already decodes JSONB. Parsing a second time would turn a text field like "123" into 123.
const fieldValue = customType<{
  data: string | number;
  driverData: string | number;
}>({
  dataType: () => 'jsonb',
  toDriver: (value) => JSON.stringify(value),
});

export const documents = pgTable(
  'documents',
  {
    id: text('id')
      .primaryKey()
      .default(sql`gen_random_uuid()::text`),
    title: text('title').notNull(),
    type: text('type', { enum: documentTypeValues }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check('documents_title_check', sql`length(trim(${t.title})) > 0`),
    check(
      'documents_type_check',
      sql`${t.type} IN ('invoice','lease','market_report')`,
    ),
  ],
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: text('document_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    comparisonVersionNumber: integer('comparison_version_number'),
    pdf: bytea('pdf').notNull(),
    pages: text('pages')
      .array()
      .notNull()
      .default(sql`'{}'`),
    status: text('status', { enum: extractionStatusValues })
      .notNull()
      .default('queued'),
    currentAttemptId: uuid('current_attempt_id'),
    cycle: integer('cycle').notNull().default(1),
    attemptsUsed: integer('attempts_used').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t): PgTableExtraConfigValue[] => [
    foreignKey({
      name: 'document_versions_document_id_fkey',
      columns: [t.documentId],
      foreignColumns: [documents.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'document_versions_comparison_fkey',
      columns: [t.documentId, t.comparisonVersionNumber],
      foreignColumns: [t.documentId, t.versionNumber],
    }),
    // Migration 002 makes this ownership check DEFERRABLE INITIALLY DEFERRED.
    foreignKey({
      name: 'version_owns_current_attempt',
      columns: [t.id, t.currentAttemptId],
      foreignColumns: [extractionAttempts.versionId, extractionAttempts.id],
    }),
    unique('document_versions_document_id_version_number_key').on(
      t.documentId,
      t.versionNumber,
    ),
    index('versions_pending')
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'queued'`),
    check(
      'document_versions_version_number_check',
      sql`${t.versionNumber} > 0`,
    ),
    check(
      'document_versions_comparison_check',
      sql`${t.comparisonVersionNumber} > 0 AND ${t.comparisonVersionNumber} < ${t.versionNumber}`,
    ),
    check(
      'document_versions_status_check',
      sql`${t.status} IN ('queued','extracting','extracted','failed')`,
    ),
    check('document_versions_cycle_check', sql`${t.cycle} > 0`),
    check('document_versions_attempts_used_check', sql`${t.attemptsUsed} >= 0`),
  ],
);

export const extractionAttempts = pgTable(
  'extraction_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id').notNull(),
    cycle: integer('cycle').notNull(),
    ordinal: integer('ordinal').notNull(),
    status: text('status', {
      enum: ['running', 'succeeded', 'failed', 'expired'],
    }).notNull(),
    source: text('source', { enum: ['live', 'recorded'] })
      .notNull()
      .default('live'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    model: text('model'),
    prompt: jsonb('prompt'),
    rawResponse: jsonb('raw_response'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    durationMs: integer('duration_ms'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'extraction_attempts_version_id_fkey',
      columns: [t.versionId],
      foreignColumns: [documentVersions.id],
    }).onDelete('cascade'),
    unique('extraction_attempts_version_id_cycle_ordinal_key').on(
      t.versionId,
      t.cycle,
      t.ordinal,
    ),
    unique('extraction_attempts_version_id_id_key').on(t.versionId, t.id),
    check('extraction_attempts_cycle_check', sql`${t.cycle} > 0`),
    check('extraction_attempts_ordinal_check', sql`${t.ordinal} > 0`),
    check(
      'extraction_attempts_status_check',
      sql`${t.status} IN ('running','succeeded','failed','expired')`,
    ),
    check(
      'extraction_attempts_source_check',
      sql`${t.source} IN ('live','recorded')`,
    ),
  ],
);

export const extractedValues = pgTable(
  'extracted_values',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id').notNull(),
    fieldKey: text('field_key').notNull(),
    fieldType: text('field_type', { enum: fieldTypeValues }).notNull(),
    value: fieldValue('value'),
    page: integer('page'),
    quote: text('quote'),
    gapReason: text('gap_reason'),
  },
  (t) => [
    foreignKey({
      name: 'extracted_values_version_id_fkey',
      columns: [t.versionId],
      foreignColumns: [documentVersions.id],
    }).onDelete('cascade'),
    unique('extracted_values_version_id_field_key_key').on(
      t.versionId,
      t.fieldKey,
    ),
    check(
      'extracted_values_field_type_check',
      sql`${t.fieldType} IN ('string','date','money','number','percent')`,
    ),
    check(
      'extracted_values_check',
      sql`
    (${t.value} IS NULL AND nullif(trim(${t.gapReason}),'') IS NOT NULL AND ${t.page} IS NULL AND ${t.quote} IS NULL) OR
    (${t.value} IS NOT NULL AND jsonb_typeof(${t.value}) IN ('string','number') AND
      ${t.page} IS NOT NULL AND ${t.page} > 0 AND nullif(trim(${t.quote}),'') IS NOT NULL AND ${t.gapReason} IS NULL)`,
    ),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    valueId: uuid('value_id').notNull(),
    action: text('action').$type<ReviewInput['action']>().notNull(),
    correctedValue: fieldValue('corrected_value'),
    note: text('note'),
    sourceReviewId: uuid('source_review_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'reviews_value_id_fkey',
      columns: [t.valueId],
      foreignColumns: [extractedValues.id],
    }).onDelete('cascade'),
    // Migration 002 defers this self-reference until commit.
    foreignKey({
      name: 'reviews_source_review_id_fkey',
      columns: [t.sourceReviewId],
      foreignColumns: [t.id],
    }),
    unique('reviews_value_id_key').on(t.valueId),
    check(
      'reviews_action_check',
      sql`${t.action} IN ('approve','correct','confirm_absence')`,
    ),
    check(
      'reviews_check',
      sql`CASE WHEN ${t.action} = 'correct'
    THEN ${t.correctedValue} IS NOT NULL AND jsonb_typeof(${t.correctedValue}) IN ('string','number')
    ELSE ${t.correctedValue} IS NULL END`,
    ),
  ],
);

export const versionReviewProgress = pgView('version_review_progress', {
  versionId: uuid('version_id').notNull(),
  pending: integer('pending').notNull(),
  approved: integer('approved').notNull(),
  corrected: integer('corrected').notNull(),
  carriedOver: integer('carried_over').notNull(),
}).as(sql`
  SELECT f.version_id,
    count(*) FILTER (WHERE r.id IS NULL)::integer AS pending,
    count(*) FILTER (WHERE r.source_review_id IS NULL AND r.action IN ('approve','confirm_absence'))::integer AS approved,
    count(*) FILTER (WHERE r.source_review_id IS NULL AND r.action='correct')::integer AS corrected,
    count(*) FILTER (WHERE r.source_review_id IS NOT NULL)::integer AS carried_over
  FROM extracted_values f LEFT JOIN reviews r ON r.value_id=f.id
  GROUP BY f.version_id
`);
