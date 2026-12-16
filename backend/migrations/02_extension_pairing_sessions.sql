BEGIN;
CREATE TABLE IF NOT EXISTS public.extension_pairing_sessions (
  account_id VARCHAR(255) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  sealed_session TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.extension_pairing_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_pairing_sessions FROM PUBLIC, anon, authenticated;
COMMIT;
