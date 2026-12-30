-- Local catalog 1.0 import. The hash is caller-supplied file metadata, not
-- proof of the JSON bytes received by PostgreSQL.
ALTER TABLE public.recipes ALTER COLUMN preparation_time DROP NOT NULL;
ALTER TABLE public.recipes ALTER COLUMN cooking_time DROP NOT NULL;
ALTER TABLE public.recipe_ingredients
  ADD COLUMN IF NOT EXISTS purchase_default boolean,
  ADD COLUMN IF NOT EXISTS requires_quantity_confirmation boolean;

DROP POLICY IF EXISTS recipe_references_read ON public.recipe_references;
CREATE POLICY recipe_references_read ON public.recipe_references
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.recipes r
    WHERE r.id = recipe_references.recipe_id
      AND ((r.status = 'published' AND r.verification_status = 'verified')
        OR r.created_by = auth.uid() OR public.is_recipe_admin())
  ));

CREATE TABLE IF NOT EXISTS public.recipe_catalog_batches (
  run_id uuid PRIMARY KEY REFERENCES public.recipe_import_runs(id) ON DELETE RESTRICT,
  catalog_name text NOT NULL,
  catalog jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS public.recipe_catalog_batch_items (
  run_id uuid NOT NULL REFERENCES public.recipe_catalog_batches(run_id) ON DELETE RESTRICT,
  external_id text NOT NULL,
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE SET NULL,
  disposition text NOT NULL CHECK (disposition IN ('imported','skipped')),
  PRIMARY KEY (run_id, external_id)
);
CREATE TABLE IF NOT EXISTS public.recipe_catalog_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.recipe_catalog_batches(run_id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decision text NOT NULL CHECK (decision IN ('verified','rejected')),
  items jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.recipe_catalog_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_catalog_batch_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_catalog_reviews ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['recipe_catalog_batches','recipe_catalog_batch_items','recipe_catalog_reviews'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS catalog_admin_read ON public.%I', t);
    EXECUTE format('CREATE POLICY catalog_admin_read ON public.%I FOR SELECT TO authenticated USING (public.is_recipe_admin())', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_import_recipe_batch(p_catalog jsonb, p_file_name text, p_file_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r jsonb; i jsonb; s jsonb; st jsonb; ref jsonb; k text;
  run uuid; rid uuid; cid uuid; catid uuid; iid uuid; uid uuid; sid uuid;
  norm text; canonical text; v_slug text; v_difficulty text; n numeric; ord integer;
  imported integer := 0; skipped integer := 0; total integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_recipe_admin() THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_catalog) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_catalog->'schema_version') IS DISTINCT FROM 'string'
    OR p_catalog->>'schema_version' IS DISTINCT FROM '1.0'
    OR jsonb_typeof(p_catalog->'catalog') IS DISTINCT FROM 'string'
    OR btrim(p_catalog->>'catalog') = ''
    OR jsonb_typeof(p_catalog->'recipes') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_catalog->'sources') IS DISTINCT FROM 'array'
    OR p_file_name IS NULL OR p_file_name !~ '^[^/\\]{1,255}$'
    OR p_file_hash IS NULL OR p_file_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid catalog or file metadata' USING ERRCODE='22023';
  END IF;
  total := jsonb_array_length(p_catalog->'recipes');
  IF total < 1 OR total > 1000 OR jsonb_typeof(p_catalog->'recipe_count') IS DISTINCT FROM 'number'
    OR (p_catalog->>'recipe_count')::numeric <> total THEN
    RAISE EXCEPTION 'Invalid recipe count' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'sources') x
    WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR jsonb_typeof(x->'id') IS DISTINCT FROM 'string'
      OR btrim(x->>'id') = '' OR jsonb_typeof(x->'title') IS DISTINCT FROM 'string'
      OR btrim(x->>'title') = '' OR jsonb_typeof(x->'url') IS DISTINCT FROM 'string'
      OR x->>'url' !~ '^https?://[^/[:space:]?#@]+([/?#][^[:space:]]*)?$')
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'sources') x GROUP BY x->>'id' HAVING count(*) > 1)
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'recipes') x
      WHERE jsonb_typeof(x->'external_id') IS DISTINCT FROM 'string' OR btrim(x->>'external_id') = '')
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'recipes') x GROUP BY x->>'external_id' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Invalid or duplicate catalog identifiers' USING ERRCODE='22023';
  END IF;

  -- Serialize against the existing CLI importer and other batch invocations.
  LOCK TABLE public.recipes IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO public.recipe_import_runs(imported_by,file_name,file_hash,dry_run,total_recipes,report)
    VALUES (auth.uid(),p_file_name,p_file_hash,false,total,'{"contract":"catalog-1.0"}')
    RETURNING id INTO run;
  INSERT INTO public.recipe_catalog_batches VALUES (run,p_catalog->>'catalog',p_catalog);
  INSERT INTO public.measurement_units(name,code,measurement_type)
    VALUES ('Unidade a revisar','indefinida','other') ON CONFLICT(code) DO NOTHING;

  FOR r IN SELECT value FROM jsonb_array_elements(p_catalog->'recipes') LOOP
    IF jsonb_typeof(r) IS DISTINCT FROM 'object'
      OR jsonb_typeof(r->'slug') IS DISTINCT FROM 'string' OR r->>'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      OR jsonb_typeof(r->'title') IS DISTINCT FROM 'string' OR btrim(r->>'title') = ''
      OR jsonb_typeof(r->'cuisine') IS DISTINCT FROM 'string' OR btrim(r->>'cuisine') = ''
      OR jsonb_typeof(r->'category') IS DISTINCT FROM 'string' OR btrim(r->>'category') = ''
      OR jsonb_typeof(r->'language') IS DISTINCT FROM 'string' OR btrim(r->>'language') = ''
      OR r->>'status' IS DISTINCT FROM 'draft'
      OR r->>'verification_status' IS DISTINCT FROM 'pending_culinary_review'
      OR jsonb_typeof(r->'ingredients') IS DISTINCT FROM 'array'
      OR jsonb_typeof(r->'steps') IS DISTINCT FROM 'array'
      OR jsonb_typeof(r->'reference_ids') IS DISTINCT FROM 'array'
      OR jsonb_typeof(r->'reference_urls') IS DISTINCT FROM 'array'
      OR coalesce(jsonb_typeof(r->'time_note'),'missing') NOT IN ('string','null')
      OR jsonb_typeof(r->'image_url') IS DISTINCT FROM 'null'
      OR r ? 'preparation_time' OR r ? 'cooking_time' THEN
      RAISE EXCEPTION 'Invalid recipe %', r->>'external_id' USING ERRCODE='22023';
    END IF;
    FOREACH k IN ARRAY ARRAY['original_servings','estimated_total_minutes'] LOOP
      IF jsonb_typeof(r->k) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Invalid %', k USING ERRCODE='22023';
      END IF;
      n := (r->>k)::numeric;
      IF n <> trunc(n) OR n > 2147483647 OR n < (CASE WHEN k='original_servings' THEN 1 ELSE 0 END) THEN
        RAISE EXCEPTION 'Invalid %', k USING ERRCODE='22023';
      END IF;
    END LOOP;
    v_difficulty := CASE public.recipe_normalize(r->>'difficulty')
      WHEN 'facil' THEN 'Fácil' WHEN 'media' THEN 'Média' WHEN 'dificil' THEN 'Difícil' END;
    IF v_difficulty IS NULL OR jsonb_array_length(r->'ingredients')=0 OR jsonb_array_length(r->'steps')=0
      OR jsonb_array_length(r->'reference_ids') <> jsonb_array_length(r->'reference_urls') THEN
      RAISE EXCEPTION 'Invalid recipe content' USING ERRCODE='22023';
    END IF;
    -- Skip without attaching an unrelated existing recipe to this batch.
    IF EXISTS (SELECT 1 FROM public.recipe_catalog_batch_items bi
      JOIN public.recipe_catalog_batches b ON b.run_id=bi.run_id
      WHERE b.catalog_name=p_catalog->>'catalog' AND bi.external_id=r->>'external_id' AND bi.disposition='imported')
      OR EXISTS (SELECT 1 FROM public.recipes rr WHERE rr.slug=r->>'slug'
        OR public.recipe_normalize(rr.title)=public.recipe_normalize(r->>'title')) THEN
      INSERT INTO public.recipe_catalog_batch_items VALUES(run,r->>'external_id',NULL,'skipped');
      skipped := skipped+1;
      CONTINUE;
    END IF;
    v_slug := trim(both '-' FROM regexp_replace(public.recipe_normalize(r->>'cuisine'),'[^a-z0-9]+','-','g'));
    IF v_slug='' THEN RAISE EXCEPTION 'Invalid cuisine' USING ERRCODE='22023'; END IF;
    IF v_slug='brasil' THEN v_slug := 'brasileira'; END IF;
    INSERT INTO public.cuisines(name,slug) VALUES(r->>'cuisine',v_slug) ON CONFLICT (slug) DO NOTHING;
    SELECT id INTO STRICT cid FROM public.cuisines WHERE cuisines.slug=v_slug;
    v_slug := trim(both '-' FROM regexp_replace(public.recipe_normalize(r->>'category'),'[^a-z0-9]+','-','g'));
    IF v_slug='' THEN RAISE EXCEPTION 'Invalid category' USING ERRCODE='22023'; END IF;
    INSERT INTO public.recipe_categories(name,slug) VALUES(r->>'category',v_slug) ON CONFLICT (slug) DO NOTHING;
    SELECT id INTO STRICT catid FROM public.recipe_categories WHERE recipe_categories.slug=v_slug;
    INSERT INTO public.recipes(slug,title,cuisine_id,image_url,preparation_time,cooking_time,estimated_total_minutes,time_note,
      original_servings,difficulty,language,status,verification_status)
    VALUES(r->>'slug',r->>'title',cid,
      CASE WHEN r->>'external_id'='SC-R100' AND r->>'slug'='arroz-doce-cremoso'
        THEN '/images/recipes/arroz-doce-cremoso.webp' ELSE NULL END,
      NULL,NULL,(r->>'estimated_total_minutes')::integer,r->>'time_note',
      (r->>'original_servings')::integer,v_difficulty,r->>'language','draft','pending') RETURNING id INTO rid;
    INSERT INTO public.recipe_category_links VALUES(rid,catid);
    FOR i IN SELECT value FROM jsonb_array_elements(r->'ingredients') LOOP
      IF jsonb_typeof(i->'name') IS DISTINCT FROM 'string' OR btrim(i->>'name')=''
        OR jsonb_typeof(i->'sort_order') IS DISTINCT FROM 'number'
        OR (i->>'sort_order')::numeric <> trunc((i->>'sort_order')::numeric)
        OR (i->>'sort_order')::numeric NOT BETWEEN 1 AND 2147483647
        OR jsonb_typeof(i->'optional') IS DISTINCT FROM 'boolean'
        OR coalesce(i->>'scaling_rule','') NOT IN ('linear','fixed','to_taste')
        OR jsonb_typeof(i->'purchase_default') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(i->'requires_quantity_confirmation') IS DISTINCT FROM 'boolean'
        OR coalesce(jsonb_typeof(i->'quantity'),'missing') NOT IN ('number','null')
        OR coalesce(jsonb_typeof(i->'unit'),'missing') NOT IN ('string','null')
        OR coalesce(jsonb_typeof(i->'quantity_text'),'missing') NOT IN ('string','null')
        OR coalesce(jsonb_typeof(i->'note'),'missing') NOT IN ('string','null') THEN
        RAISE EXCEPTION 'Invalid ingredient' USING ERRCODE='22023';
      END IF;
      IF i->>'quantity' IS NOT NULL THEN
        n := (i->>'quantity')::numeric;
        IF n <= 0 OR n > 99999999999.999 OR n <> round(n,3) THEN
          RAISE EXCEPTION 'Invalid quantity' USING ERRCODE='22023';
        END IF;
      END IF;
      IF coalesce(i->>'unit','indefinida') NOT IN ('g','ml','un','indefinida') THEN
        RAISE EXCEPTION 'Invalid unit' USING ERRCODE='22023';
      END IF;
      norm := public.recipe_normalize(btrim(i->>'name'));
      INSERT INTO public.ingredients(canonical_name,normalized_name) VALUES(btrim(i->>'name'),norm)
        ON CONFLICT(normalized_name) DO NOTHING;
      SELECT id,canonical_name INTO STRICT iid,canonical FROM public.ingredients WHERE normalized_name=norm FOR SHARE;
      IF lower(canonical) <> lower(btrim(i->>'name')) THEN
        RAISE EXCEPTION 'Ingredient name conflicts with catalog' USING ERRCODE='22023';
      END IF;
      SELECT id INTO STRICT uid FROM public.measurement_units WHERE code=coalesce(i->>'unit','indefinida');
      INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,quantity,unit_id,original_description,preparation_note,optional,scaling_rule,sort_order,purchase_default,requires_quantity_confirmation)
      VALUES(rid,iid,(i->>'quantity')::numeric,uid,i->>'quantity_text',i->>'note',(i->>'optional')::boolean,i->>'scaling_rule',(i->>'sort_order')::integer,
        (i->>'purchase_default')::boolean,(i->>'requires_quantity_confirmation')::boolean);
    END LOOP;
    FOR st IN SELECT value FROM jsonb_array_elements(r->'steps') LOOP
      IF jsonb_typeof(st->'step_number') IS DISTINCT FROM 'number'
        OR (st->>'step_number')::numeric <> trunc((st->>'step_number')::numeric)
        OR (st->>'step_number')::numeric NOT BETWEEN 1 AND 2147483647
        OR jsonb_typeof(st->'instruction') IS DISTINCT FROM 'string' OR btrim(st->>'instruction')='' THEN
        RAISE EXCEPTION 'Invalid step' USING ERRCODE='22023';
      END IF;
      INSERT INTO public.recipe_steps(recipe_id,step_number,instruction)
        VALUES(rid,(st->>'step_number')::integer,st->>'instruction');
    END LOOP;
    ord := 0;
    FOR ref IN SELECT value FROM jsonb_array_elements(r->'reference_ids') LOOP
      ord := ord+1;
      IF jsonb_typeof(ref) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid reference' USING ERRCODE='22023'; END IF;
      SELECT value INTO s FROM jsonb_array_elements(p_catalog->'sources') WHERE value->>'id'=ref #>> '{}';
      IF s IS NULL OR jsonb_typeof(r->'reference_urls'->(ord-1)) IS DISTINCT FROM 'string'
        OR r->'reference_urls'->>(ord-1) IS DISTINCT FROM s->>'url' THEN
        RAISE EXCEPTION 'Unknown or mismatched reference' USING ERRCODE='22023';
      END IF;
      -- recipe_sources is readable to all authenticated users. Keep draft
      -- locators exclusively in the parent-protected references table.
      SELECT id INTO sid FROM public.recipe_sources WHERE name=s->>'title' AND source_url IS NULL
        AND license_type='A confirmar' AND NOT permanent_storage_allowed ORDER BY id LIMIT 1;
      IF sid IS NULL THEN
        INSERT INTO public.recipe_sources(name,license_type,permanent_storage_allowed)
          VALUES(s->>'title','A confirmar',false) RETURNING id INTO sid;
      END IF;
      INSERT INTO public.recipe_references(recipe_id,source_id,locator,sort_order)
        VALUES(rid,sid,s->>'url',ord);
    END LOOP;
    INSERT INTO public.recipe_catalog_batch_items VALUES(run,r->>'external_id',rid,'imported');
    imported := imported+1;
  END LOOP;
  UPDATE public.recipe_import_runs SET imported_recipes=imported,skipped_recipes=skipped WHERE id=run;
  RETURN jsonb_build_object('run_id',run,'total_recipes',total,'imported_recipes',imported,'skipped_recipes',skipped);
END $$;
REVOKE ALL ON FUNCTION public.admin_import_recipe_batch(jsonb,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_import_recipe_batch(jsonb,text,text) TO authenticated;

-- Review explicitly selected imported drafts using their current edit tokens.
-- Verification is not publication. One stale or invalid item rolls back all.
CREATE OR REPLACE FUNCTION public.admin_review_recipe_batch(p_run_id uuid, p_decision text, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE item jsonb; r record; reviewed integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_recipe_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('verified','rejected')
    OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 1000
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object'
      OR jsonb_typeof(x->'recipe_id') IS DISTINCT FROM 'string' OR jsonb_typeof(x->'edit_token') IS DISTINCT FROM 'string')
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_items) x GROUP BY x->>'recipe_id' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Invalid review' USING ERRCODE='22023';
  END IF;
  -- Deterministic parent locking reduces deadlocks with other reviews.
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'recipe_id' LOOP
    SELECT recipes.id,recipes.status,recipes.verification_status,recipes.edit_token INTO r
    FROM public.recipes JOIN public.recipe_catalog_batch_items bi ON bi.recipe_id=recipes.id
    WHERE bi.run_id=p_run_id AND bi.disposition='imported' AND recipes.id=(item->>'recipe_id')::uuid
    FOR UPDATE OF recipes;
    IF NOT FOUND OR r.status <> 'draft' OR r.verification_status <> 'pending'
      OR r.edit_token IS DISTINCT FROM (item->>'edit_token')::uuid THEN
      RAISE EXCEPTION 'Review conflict or recipe not in batch' USING ERRCODE='40001';
    END IF;
    UPDATE public.recipes SET verification_status=p_decision,updated_at=now() WHERE id=r.id;
    reviewed := reviewed+1;
  END LOOP;
  INSERT INTO public.recipe_catalog_reviews(run_id,reviewed_by,decision,items)
    VALUES(p_run_id,auth.uid(),p_decision,p_items);
  RETURN jsonb_build_object('run_id',p_run_id,'decision',p_decision,'reviewed',reviewed);
END $$;
REVOKE ALL ON FUNCTION public.admin_review_recipe_batch(uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_recipe_batch(uuid,text,jsonb) TO authenticated;
