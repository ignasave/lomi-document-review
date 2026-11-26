CREATE TABLE documents (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  type text NOT NULL CHECK (type IN ('invoice','lease','market_report')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id text NOT NULL REFERENCES documents ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number > 0),
  pdf bytea NOT NULL,
  pages text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','extracting','extracted','failed')),
  current_attempt_id uuid,
  cycle integer NOT NULL DEFAULT 1 CHECK (cycle > 0),
  attempts_used integer NOT NULL DEFAULT 0 CHECK (attempts_used >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_number)
);
CREATE INDEX versions_pending ON document_versions (next_attempt_at) WHERE status = 'queued';
