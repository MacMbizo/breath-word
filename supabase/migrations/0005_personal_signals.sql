-- ============================================================================
-- 0005_personal_signals.sql — the reader's own marks on verses (A2 §4.5 FR-506).
-- Authority: B4 §4.3 (schema), B2 §4.2 (publication + LWW trigger), C4 §4.3 (RLS).
--
-- Apply this BEFORE deploying the matching line in supabase/powersync/sync-rules.yaml and before
-- giving a signed-in device an app version that writes marks: PostgREST answers 404 for a table it
-- does not know, which the client treats as "try again later", so that device's uploads would wait.
-- ============================================================================

CREATE TABLE public.personal_signals (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL,
    start_verse_id integer NOT NULL,
    end_verse_id integer NOT NULL,
    category text NOT NULL,              -- 'PROMISE' | 'COMMAND' | 'WARNING' | 'WISDOM' | 'CUSTOM'
    label_payload text,                  -- The reader's own name for a CUSTOM mark: plaintext or e2ee:v1:...
    note_payload text,                   -- Plaintext or e2ee:v1:... envelope
    is_encrypted boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);
CREATE INDEX idx_personal_signals_user_range
    ON public.personal_signals(user_id, start_verse_id, end_verse_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_personal_signals_updated_at
BEFORE UPDATE ON public.personal_signals
FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

ALTER TABLE public.personal_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own_personal_signals" ON public.personal_signals
    FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Explicit, so the table works whether or not the project grants new tables by default.
GRANT SELECT, INSERT, UPDATE ON public.personal_signals TO authenticated;

ALTER PUBLICATION powersync ADD TABLE public.personal_signals;
