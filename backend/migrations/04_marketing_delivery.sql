BEGIN;
CREATE TABLE IF NOT EXISTS public.marketing_contacts (
  id uuid PRIMARY KEY,
  email text UNIQUE,
  segment text NOT NULL,
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  suppressed_at timestamptz
);
ALTER TABLE public.marketing_contacts ALTER COLUMN email DROP NOT NULL;
CREATE TABLE IF NOT EXISTS public.marketing_templates (
  key text PRIMARY KEY,
  subject text NOT NULL,
  body text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.marketing_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  contact_id uuid NOT NULL REFERENCES public.marketing_contacts(id),
  step integer NOT NULL DEFAULT 0 CHECK (step IN (0,1)),
  subject text NOT NULL,
  body text NOT NULL,
  landing text NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN
    ('queued','sending','accepted','failed','unknown','suppressed','delivered','bounced','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  provider_id text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (campaign_id, contact_id, step)
);
CREATE INDEX IF NOT EXISTS marketing_due ON public.marketing_deliveries(due_at) WHERE status = 'queued';
CREATE UNIQUE INDEX IF NOT EXISTS marketing_provider_id ON public.marketing_deliveries(provider_id) WHERE provider_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.marketing_reports (
  period text NOT NULL CHECK (period IN ('daily','weekly')),
  end_date date NOT NULL,
  counts jsonb NOT NULL,
  PRIMARY KEY (period,end_date)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['marketing_contacts','marketing_templates','marketing_deliveries','marketing_reports']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $$;
COMMIT;

