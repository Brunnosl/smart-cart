-- Local-only foundation: one immutable archive row also serves as its receipt.
-- The payload is canonical base64 of little-endian UTF-16 code units, not
-- UTF-8. It is opaque: callers must encode null/absence explicitly in their
-- versioned envelope and verify the returned archive before any local cleanup.
-- At most 262144 decoded bytes (131072 code units) are accepted per snapshot.
-- Each user may keep at most 100 snapshots and 16 MiB of encoded payload.
-- This does not migrate or reconcile application data, or remove local data.
CREATE TABLE IF NOT EXISTS public.private_snapshot_archives (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  payload_base64 text NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT private_snapshot_archives_pkey PRIMARY KEY (user_id, operation_id),
  CONSTRAINT private_snapshot_archives_encoded_size CHECK (octet_length(payload_base64) <= 349528)
);

CREATE TABLE IF NOT EXISTS public.private_snapshot_archive_usage (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_count integer NOT NULL DEFAULT 0 CHECK (snapshot_count >= 0),
  encoded_bytes bigint NOT NULL DEFAULT 0 CHECK (encoded_bytes >= 0),
  generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0)
);

-- A local intermediate version did not include a generation or usage table.
-- Serialize the upgrade with archive writes and preserve all existing payloads.
ALTER TABLE public.private_snapshot_archive_usage
  ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 0 CHECK (generation >= 0);
LOCK TABLE public.private_snapshot_archive_usage, public.private_snapshot_archives
  IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO public.private_snapshot_archive_usage AS usage (user_id, snapshot_count, encoded_bytes)
  SELECT archive.user_id, count(*)::integer, sum(octet_length(archive.payload_base64))
  FROM public.private_snapshot_archives AS archive GROUP BY archive.user_id
ON CONFLICT (user_id) DO UPDATE
  SET snapshot_count = EXCLUDED.snapshot_count, encoded_bytes = EXCLUDED.encoded_bytes;
UPDATE public.private_snapshot_archive_usage AS usage
  SET snapshot_count = 0, encoded_bytes = 0
  WHERE NOT EXISTS (
    SELECT 1 FROM public.private_snapshot_archives AS archive WHERE archive.user_id = usage.user_id
  );

ALTER TABLE public.private_snapshot_archives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_snapshot_archive_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS private_snapshot_archives_read_own ON public.private_snapshot_archives;
CREATE POLICY private_snapshot_archives_read_own ON public.private_snapshot_archives
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS private_snapshot_archive_usage_read_own ON public.private_snapshot_archive_usage;
CREATE POLICY private_snapshot_archive_usage_read_own ON public.private_snapshot_archive_usage
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Only the definer can insert; no API role can modify or delete archive rows.
REVOKE ALL ON TABLE public.private_snapshot_archives FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.private_snapshot_archive_usage FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.private_snapshot_archives TO authenticated;
GRANT SELECT ON TABLE public.private_snapshot_archive_usage TO authenticated;

-- Do not remove legacy functions, but prevent API roles from using contracts
-- that lack the owner and generation checks.
DO $$
BEGIN
  IF to_regprocedure('public.archive_private_snapshot(uuid,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.archive_private_snapshot(uuid,text) FROM PUBLIC, anon, authenticated, service_role';
  END IF;
  IF to_regprocedure('public.delete_private_snapshot(uuid,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.delete_private_snapshot(uuid,text) FROM PUBLIC, anon, authenticated, service_role';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_private_snapshot(
  _expected_user_id uuid,
  _expected_generation bigint,
  _operation_id uuid,
  _payload_base64 text
)
RETURNS TABLE (receipt_operation_id uuid, archived_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_decoded bytea;
  v_existing_payload text;
  v_archived_at timestamptz;
  v_count bigint;
  v_bytes bigint;
  v_generation bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF _expected_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'session owner changed' USING ERRCODE = '42501';
  END IF;
  IF _expected_generation IS NULL OR _expected_generation < 0 OR _operation_id IS NULL OR _payload_base64 IS NULL THEN
    RAISE EXCEPTION 'operation and payload are required' USING ERRCODE = '22023';
  END IF;
  -- Bound work and allocation before decoding untrusted input.
  IF octet_length(_payload_base64) > 349528 THEN
    RAISE EXCEPTION 'snapshot exceeds encoded size limit' USING ERRCODE = '22023';
  END IF;
  IF _payload_base64 !~ '^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$' THEN
    RAISE EXCEPTION 'invalid base64 payload' USING ERRCODE = '22023';
  END IF;
  v_decoded := decode(_payload_base64, 'base64');
  IF octet_length(v_decoded) > 262144 OR octet_length(v_decoded) % 2 <> 0 OR
     replace(encode(v_decoded, 'base64'), E'\n', '') <> _payload_base64 COLLATE "C" THEN
    RAISE EXCEPTION 'invalid or oversized UTF-16LE payload' USING ERRCODE = '22023';
  END IF;

  -- The usage row serializes quota checks even at higher isolation levels.
  INSERT INTO public.private_snapshot_archive_usage (user_id) VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;
  SELECT usage.snapshot_count, usage.encoded_bytes, usage.generation INTO v_count, v_bytes, v_generation
    FROM public.private_snapshot_archive_usage AS usage
    WHERE usage.user_id = v_user_id FOR UPDATE;
  IF v_generation <> _expected_generation THEN
    RAISE EXCEPTION 'archive generation changed; reconcile first' USING ERRCODE = '22023';
  END IF;
  SELECT archive.payload_base64, archive.archived_at
    INTO v_existing_payload, v_archived_at
    FROM public.private_snapshot_archives AS archive
    WHERE archive.user_id = v_user_id AND archive.operation_id = _operation_id;
  IF FOUND THEN
    IF v_existing_payload <> _payload_base64 COLLATE "C" THEN
      RAISE EXCEPTION 'operation already used for a different payload' USING ERRCODE = '23505';
    END IF;
    RETURN QUERY SELECT _operation_id, v_archived_at;
    RETURN;
  END IF;

  IF v_count >= 100 OR v_bytes + octet_length(_payload_base64) > 16777216 THEN
    RAISE EXCEPTION 'snapshot storage quota exceeded' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.private_snapshot_archives AS archive (user_id, operation_id, payload_base64)
  VALUES (v_user_id, _operation_id, _payload_base64)
  RETURNING archive.archived_at INTO v_archived_at;
  UPDATE public.private_snapshot_archive_usage
    SET snapshot_count = snapshot_count + 1,
        encoded_bytes = encoded_bytes + octet_length(_payload_base64)
    WHERE user_id = v_user_id;
  RETURN QUERY SELECT _operation_id, v_archived_at;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_private_snapshot(uuid, bigint, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.archive_private_snapshot(uuid, bigint, uuid, text) TO authenticated;

-- This only removes a server archive after a caller has explicitly chosen it.
-- Clients must verify the snapshot and obtain confirmation before calling it.
CREATE OR REPLACE FUNCTION public.delete_private_snapshot(
  _expected_user_id uuid,
  _expected_generation bigint,
  _operation_id uuid,
  _expected_payload_base64 text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_payload text;
  v_generation bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF _expected_user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'session owner changed' USING ERRCODE = '42501';
  END IF;
  IF _expected_generation IS NULL OR _expected_generation < 0 OR _operation_id IS NULL OR
     _expected_payload_base64 IS NULL OR octet_length(_expected_payload_base64) > 349528 THEN
    RAISE EXCEPTION 'operation and expected payload are required' USING ERRCODE = '22023';
  END IF;
  SELECT usage.generation INTO v_generation FROM public.private_snapshot_archive_usage AS usage
    WHERE usage.user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_generation <> _expected_generation THEN
    RAISE EXCEPTION 'archive generation changed; reconcile first' USING ERRCODE = '22023';
  END IF;
  SELECT archive.payload_base64 INTO v_existing_payload
    FROM public.private_snapshot_archives AS archive
    WHERE archive.user_id = v_user_id AND archive.operation_id = _operation_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_existing_payload <> _expected_payload_base64 COLLATE "C" THEN
    RAISE EXCEPTION 'snapshot does not match expected payload' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.private_snapshot_archives
    WHERE user_id = v_user_id AND operation_id = _operation_id;
  UPDATE public.private_snapshot_archive_usage
    SET snapshot_count = snapshot_count - 1,
        encoded_bytes = encoded_bytes - octet_length(v_existing_payload),
        generation = generation + 1
    WHERE user_id = v_user_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_private_snapshot(uuid, bigint, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_private_snapshot(uuid, bigint, uuid, text) TO authenticated;
