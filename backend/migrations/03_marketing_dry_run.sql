BEGIN;
CREATE TABLE IF NOT EXISTS public.marketing_workspace (
  id integer PRIMARY KEY CHECK (id = 1),
  state jsonb NOT NULL
);
ALTER TABLE public.marketing_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_workspace FROM PUBLIC, anon, authenticated;
INSERT INTO public.marketing_workspace (id, state)
VALUES (1, '{"paused":true,"campaigns":[],"recipients":[],"opportunities":[]}')
ON CONFLICT (id) DO NOTHING;
COMMIT;

