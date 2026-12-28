-- Owner-controlled, revocable access for a private billing/alert runner.
CREATE TABLE IF NOT EXISTS cs_connections (
 owner_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 purpose text NOT NULL CHECK(purpose IN ('alerts','billing')),
 fingerprint text UNIQUE NOT NULL,
 expires timestamptz NOT NULL DEFAULT now()+interval '30 days',
 staged jsonb, updated_at timestamptz,
 PRIMARY KEY(owner_id,purpose)
);
