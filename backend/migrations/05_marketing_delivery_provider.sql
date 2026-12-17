BEGIN;
ALTER TABLE public.marketing_deliveries
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'resend' CHECK (provider IN ('resend','gmail'));
CREATE INDEX IF NOT EXISTS marketing_provider_due ON public.marketing_deliveries(provider,due_at)
  WHERE status='queued';
COMMIT;
