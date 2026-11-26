CREATE TABLE extraction_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES document_versions ON DELETE CASCADE,
  cycle integer NOT NULL CHECK (cycle > 0),
  ordinal integer NOT NULL CHECK (ordinal > 0),
  status text NOT NULL CHECK (status IN ('running','succeeded','failed','expired')),
  source text NOT NULL DEFAULT 'live' CHECK (source IN ('live','recorded')),
  lease_expires_at timestamptz,
  model text,
  prompt jsonb,
  raw_response jsonb,
  input_tokens integer,
  output_tokens integer,
  duration_ms integer,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (version_id, cycle, ordinal),
  UNIQUE (version_id, id)
);
ALTER TABLE document_versions ADD CONSTRAINT version_owns_current_attempt
  FOREIGN KEY (id, current_attempt_id) REFERENCES extraction_attempts(version_id,id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE extracted_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES document_versions ON DELETE CASCADE,
  field_key text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('string','date','money','number','percent')),
  value jsonb,
  page integer,
  quote text,
  gap_reason text,
  UNIQUE (version_id, field_key),
  CHECK (
    (value IS NULL AND nullif(trim(gap_reason),'') IS NOT NULL AND page IS NULL AND quote IS NULL) OR
    (value IS NOT NULL AND jsonb_typeof(value) IN ('string','number')
     AND page IS NOT NULL AND page > 0 AND nullif(trim(quote),'') IS NOT NULL AND gap_reason IS NULL)
  )
);
CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  value_id uuid NOT NULL UNIQUE REFERENCES extracted_values ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('approve','correct','confirm_absence')),
  corrected_value jsonb,
  note text,
  source_review_id uuid REFERENCES reviews DEFERRABLE INITIALLY DEFERRED,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (CASE WHEN action = 'correct' THEN corrected_value IS NOT NULL AND jsonb_typeof(corrected_value) IN ('string','number') ELSE corrected_value IS NULL END)
);
