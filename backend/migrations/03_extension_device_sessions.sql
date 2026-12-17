BEGIN;
CREATE TABLE IF NOT EXISTS public.extension_device_sessions (
  id UUID PRIMARY KEY,
  account_id VARCHAR(255) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  installation_id UUID NOT NULL,
  extension_origin TEXT NOT NULL,
  google_session_id UUID NOT NULL,
  issued_at_ms BIGINT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  access_hash CHAR(64) NOT NULL UNIQUE,
  access_expires_at TIMESTAMPTZ NOT NULL,
  renewal_hash CHAR(64) NOT NULL UNIQUE,
  revoked_at TIMESTAMPTZ,
  UNIQUE (account_id, installation_id, extension_origin)
);
CREATE INDEX IF NOT EXISTS extension_device_google_session
  ON public.extension_device_sessions (google_session_id);
CREATE TABLE IF NOT EXISTS public.extension_device_renewal_history (
  renewal_hash CHAR(64) PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.extension_device_sessions(id) ON DELETE CASCADE
);
ALTER TABLE public.extension_device_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extension_device_renewal_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_device_sessions, public.extension_device_renewal_history FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS public.extension_revoked_google_sessions (
  account_id VARCHAR(255) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  google_session_id UUID NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_id, google_session_id)
);
ALTER TABLE public.extension_revoked_google_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_revoked_google_sessions FROM PUBLIC, anon, authenticated;
COMMIT;
