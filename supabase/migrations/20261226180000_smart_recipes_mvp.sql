-- Smart Recipes MVP. Additive and safe to re-run; it does not alter existing shopping data.
CREATE OR REPLACE FUNCTION public.recipe_normalize(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT translate(lower(coalesce(value,'')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
$$;
CREATE OR REPLACE FUNCTION public.recipe_edit_distance(a text, b text) RETURNS integer
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE i integer; j integer; cost integer; prev integer[]; curr integer[];
BEGIN
  IF a=b THEN RETURN 0; END IF; IF length(a)=0 THEN RETURN length(b); END IF; IF length(b)=0 THEN RETURN length(a); END IF;
  prev := ARRAY(SELECT generate_series(0,length(b)));
  FOR i IN 1..length(a) LOOP
    curr := ARRAY[i];
    FOR j IN 1..length(b) LOOP
      cost := CASE WHEN substr(a,i,1)=substr(b,j,1) THEN 0 ELSE 1 END;
      curr := curr || least(curr[j]+1,prev[j+1]+1,prev[j]+cost);
    END LOOP;
    prev := curr;
  END LOOP;
  RETURN prev[length(b)+1];
END $$;

CREATE TABLE IF NOT EXISTS public.cuisines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, country_code text,
  slug text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS public.recipe_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text NOT NULL UNIQUE,
  description text, image_url text, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS public.measurement_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, code text NOT NULL UNIQUE,
  measurement_type text NOT NULL CHECK (measurement_type IN ('mass','volume','count','culinary','other')),
  conversion_factor numeric(18,6), base_unit_code text
);
CREATE TABLE IF NOT EXISTS public.ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), canonical_name text NOT NULL,
  normalized_name text NOT NULL UNIQUE, category text, default_unit_id uuid REFERENCES public.measurement_units(id),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ingredient_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  alias text NOT NULL, normalized_alias text NOT NULL, language text NOT NULL DEFAULT 'pt-BR', UNIQUE(normalized_alias, language)
);
CREATE TABLE IF NOT EXISTS public.recipe_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, source_url text,
  license_type text NOT NULL, attribution text, permanent_storage_allowed boolean NOT NULL DEFAULT false,
  imported_at timestamptz, UNIQUE(name, source_url)
);
CREATE TABLE IF NOT EXISTS public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE, title text NOT NULL,
  description text, cuisine_id uuid REFERENCES public.cuisines(id), image_url text,
  preparation_time integer NOT NULL DEFAULT 0 CHECK (preparation_time >= 0), cooking_time integer NOT NULL DEFAULT 0 CHECK (cooking_time >= 0),
  total_time integer GENERATED ALWAYS AS (preparation_time + cooking_time) STORED,
  original_servings integer NOT NULL CHECK (original_servings > 0), difficulty text NOT NULL CHECK (difficulty IN ('Fácil','Média','Difícil')),
  source_id uuid REFERENCES public.recipe_sources(id), language text NOT NULL DEFAULT 'pt-BR',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','rejected')),
  tips text, created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.recipe_category_links (
  recipe_id uuid REFERENCES public.recipes(id) ON DELETE CASCADE, category_id uuid REFERENCES public.recipe_categories(id) ON DELETE CASCADE,
  PRIMARY KEY(recipe_id, category_id)
);
CREATE TABLE IF NOT EXISTS public.recipe_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id), quantity numeric(14,3),
  unit_id uuid NOT NULL REFERENCES public.measurement_units(id), original_description text, preparation_note text,
  optional boolean NOT NULL DEFAULT false, scaling_rule text NOT NULL DEFAULT 'linear' CHECK(scaling_rule IN ('linear','fixed','to_taste')),
  sort_order integer NOT NULL DEFAULT 0, UNIQUE(recipe_id, sort_order)
);
CREATE TABLE IF NOT EXISTS public.recipe_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  step_number integer NOT NULL CHECK(step_number > 0), instruction text NOT NULL, duration integer, image_url text,
  UNIQUE(recipe_id, step_number)
);
CREATE TABLE IF NOT EXISTS public.product_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE CASCADE,
  package_name text NOT NULL, package_quantity numeric(14,3) NOT NULL CHECK(package_quantity > 0),
  unit_id uuid NOT NULL REFERENCES public.measurement_units(id), sell_type text NOT NULL CHECK(sell_type IN ('closed','weight','volume','unit')),
  is_default boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS product_packages_one_default ON public.product_packages(ingredient_id) WHERE is_default;
CREATE TABLE IF NOT EXISTS public.recipe_favorites (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, recipe_id)
);
CREATE TABLE IF NOT EXISTS public.recipe_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE, viewed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recipes_title_normalized ON public.recipes(public.recipe_normalize(title) text_pattern_ops);
CREATE INDEX IF NOT EXISTS recipes_published_created ON public.recipes(status, verification_status, created_at DESC);
CREATE INDEX IF NOT EXISTS recipe_ingredients_recipe ON public.recipe_ingredients(recipe_id, sort_order);
CREATE INDEX IF NOT EXISTS ingredient_aliases_normalized ON public.ingredient_aliases(normalized_alias text_pattern_ops);

CREATE OR REPLACE FUNCTION public.is_recipe_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->'app_metadata'->>'role') = 'admin', false)
$$;

ALTER TABLE public.cuisines ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recipe_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.measurement_units ENABLE ROW LEVEL SECURITY; ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_aliases ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recipe_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recipe_category_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recipe_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_packages ENABLE ROW LEVEL SECURITY; ALTER TABLE public.recipe_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_views ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['cuisines','recipe_categories','measurement_units','ingredients','ingredient_aliases','recipe_sources','recipe_category_links','recipe_ingredients','recipe_steps','product_packages'] LOOP
    IF t IN ('recipe_category_links', 'recipe_ingredients', 'recipe_steps') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_id))', t||'_read', t);
    ELSE
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', t||'_read', t);
    END IF;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_recipe_admin()) WITH CHECK (public.is_recipe_admin())', t||'_admin', t);
  END LOOP;
END $$;
CREATE POLICY recipes_read ON public.recipes FOR SELECT TO authenticated USING ((status='published' AND verification_status='verified') OR created_by=auth.uid() OR public.is_recipe_admin());
CREATE POLICY recipes_admin ON public.recipes FOR ALL TO authenticated USING (public.is_recipe_admin() OR (created_by=auth.uid() AND status='draft')) WITH CHECK (public.is_recipe_admin() OR (created_by=auth.uid() AND status='draft'));
CREATE POLICY favorites_own ON public.recipe_favorites FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY views_own ON public.recipe_views FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());

GRANT SELECT ON public.cuisines,public.recipe_categories,public.measurement_units,public.ingredients,public.ingredient_aliases,public.recipe_sources,public.recipes,public.recipe_category_links,public.recipe_ingredients,public.recipe_steps,public.product_packages TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.recipe_favorites,public.recipe_views TO authenticated;
GRANT UPDATE (status,verification_status,updated_at) ON public.recipes TO authenticated;
GRANT ALL ON public.cuisines,public.recipe_categories,public.measurement_units,public.ingredients,public.ingredient_aliases,public.recipe_sources,public.recipes,public.recipe_category_links,public.recipe_ingredients,public.recipe_steps,public.product_packages,public.recipe_favorites,public.recipe_views TO service_role;

CREATE OR REPLACE FUNCTION public.search_recipes(search_term text DEFAULT '', category_slug text DEFAULT NULL, cuisine_slug text DEFAULT NULL, page_size integer DEFAULT 20, page_offset integer DEFAULT 0,
  discovery_mode text DEFAULT 'catalog', difficulty_filter text DEFAULT NULL, max_minutes integer DEFAULT NULL, min_servings integer DEFAULT NULL)
RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT jsonb_build_object('id',r.id,'slug',r.slug,'title',r.title,'description',r.description,'image_url',r.image_url,
    'total_time',r.total_time,'original_servings',r.original_servings,'difficulty',r.difficulty,'cuisine',jsonb_build_object('name',c.name),
    'is_favorite',f.recipe_id IS NOT NULL)
  FROM public.recipes r LEFT JOIN public.cuisines c ON c.id=r.cuisine_id
    LEFT JOIN public.recipe_favorites f ON f.recipe_id=r.id AND f.user_id=(SELECT auth.uid())
    LEFT JOIN LATERAL (
      SELECT max(v.viewed_at) AS last_view FROM public.recipe_views v
      WHERE discovery_mode='recent' AND v.recipe_id=r.id AND v.user_id=(SELECT auth.uid())
    ) history ON true
  WHERE r.status='published' AND r.verification_status='verified'
    AND (discovery_mode <> 'favorites' OR f.recipe_id IS NOT NULL)
    AND (discovery_mode <> 'recent' OR history.last_view IS NOT NULL)
    AND (difficulty_filter IS NULL OR r.difficulty=difficulty_filter)
    AND (max_minutes IS NULL OR r.total_time<=max_minutes)
    AND (min_servings IS NULL OR r.original_servings>=min_servings)
    AND (coalesce(search_term,'')='' OR public.recipe_normalize(r.title) LIKE '%'||public.recipe_normalize(search_term)||'%'
      OR EXISTS (SELECT 1 FROM regexp_split_to_table(public.recipe_normalize(r.title),'\s+') word WHERE public.recipe_edit_distance(word,public.recipe_normalize(search_term)) <= CASE WHEN length(search_term)>5 THEN 2 ELSE 1 END)
      OR EXISTS (SELECT 1 FROM public.recipe_ingredients ri JOIN public.ingredients i ON i.id=ri.ingredient_id WHERE ri.recipe_id=r.id AND public.recipe_normalize(i.canonical_name) LIKE '%'||public.recipe_normalize(search_term)||'%'))
    AND (cuisine_slug IS NULL OR c.slug=cuisine_slug)
    AND (category_slug IS NULL OR EXISTS(SELECT 1 FROM public.recipe_category_links l JOIN public.recipe_categories rc ON rc.id=l.category_id WHERE l.recipe_id=r.id AND rc.slug=category_slug))
  ORDER BY history.last_view DESC NULLS LAST,
    CASE WHEN public.recipe_normalize(r.title)=public.recipe_normalize(search_term) THEN 2 WHEN public.recipe_normalize(r.title) LIKE public.recipe_normalize(search_term)||'%' THEN 1 ELSE 0 END DESC,
    r.created_at DESC, r.id
  LIMIT least(greatest(page_size,1),50) OFFSET greatest(page_offset,0)
$$;

CREATE OR REPLACE FUNCTION public.get_recipe_detail(recipe_slug text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER AS $$
 SELECT jsonb_build_object('id',r.id,'slug',r.slug,'title',r.title,'description',r.description,'image_url',r.image_url,
 'preparation_time',r.preparation_time,'cooking_time',r.cooking_time,'total_time',r.total_time,'original_servings',r.original_servings,'difficulty',r.difficulty,'tips',r.tips,
 'cuisine',jsonb_build_object('name',c.name),'source_attribution',s.attribution,
 'is_favorite',EXISTS(SELECT 1 FROM public.recipe_favorites f WHERE f.recipe_id=r.id AND f.user_id=auth.uid()),
 'ingredients',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',ri.id,'quantity',ri.quantity,'unit_code',u.code,'original_description',ri.original_description,'preparation_note',ri.preparation_note,'optional',ri.optional,'scaling_rule',ri.scaling_rule,'ingredient',jsonb_build_object('id',i.id,'canonical_name',i.canonical_name,'category',i.category),'package_quantity',p.package_quantity,'package_unit_code',pu.code) ORDER BY ri.sort_order),'[]') FROM public.recipe_ingredients ri JOIN public.ingredients i ON i.id=ri.ingredient_id JOIN public.measurement_units u ON u.id=ri.unit_id LEFT JOIN public.product_packages p ON p.ingredient_id=i.id AND p.is_default LEFT JOIN public.measurement_units pu ON pu.id=p.unit_id WHERE ri.recipe_id=r.id),
 'steps',(SELECT coalesce(jsonb_agg(jsonb_build_object('step_number',rs.step_number,'instruction',rs.instruction,'duration',rs.duration) ORDER BY rs.step_number),'[]') FROM public.recipe_steps rs WHERE rs.recipe_id=r.id))
 FROM public.recipes r LEFT JOIN public.cuisines c ON c.id=r.cuisine_id LEFT JOIN public.recipe_sources s ON s.id=r.source_id WHERE r.slug=recipe_slug AND r.status='published' AND r.verification_status='verified'
$$;
REVOKE EXECUTE ON FUNCTION public.search_recipes(text,text,text,integer,integer,text,text,integer,integer), public.get_recipe_detail(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_recipes(text,text,text,integer,integer,text,text,integer,integer), public.get_recipe_detail(text) TO authenticated;
CREATE INDEX recipe_views_recent_idx ON public.recipe_views(user_id,recipe_id,viewed_at DESC);

-- One original, verified starter recipe. No third-party image or copyrighted text is bundled.
INSERT INTO public.cuisines(name,country_code,slug) VALUES('Brasileira','BR','brasileira') ON CONFLICT(slug) DO NOTHING;
INSERT INTO public.recipe_categories(name,slug) VALUES('Tortas','tortas'),('Almoço','almoco'),('Receitas econômicas','economicas') ON CONFLICT(slug) DO NOTHING;
INSERT INTO public.measurement_units(name,code,measurement_type,conversion_factor,base_unit_code) VALUES
 ('Grama','g','mass',1,'g'),('Quilograma','kg','mass',1000,'g'),('Mililitro','ml','volume',1,'ml'),('Litro','l','volume',1000,'ml'),('Unidade','un','count',1,'un'),('Pacote','pacote','count',1,'pacote'),('Caixa','caixa','count',1,'caixa') ON CONFLICT(code) DO NOTHING;
INSERT INTO public.recipe_sources(name,license_type,attribution,permanent_storage_allowed) VALUES('Smart Cart — receitas próprias','Proprietária','Receita original Smart Cart',true) ON CONFLICT(name,source_url) DO NOTHING;
INSERT INTO public.ingredients(canonical_name,normalized_name,category,default_unit_id) SELECT x.name,x.norm,x.category,u.id FROM (VALUES('Peito de frango','peito de frango','Carnes','g'),('Farinha de trigo','farinha de trigo','Mercearia','g'),('Ovo','ovo','Laticínios e ovos','un'),('Leite integral','leite integral','Laticínios e ovos','ml'),('Milho-verde','milho-verde','Mercearia','un'),('Fermento químico','fermento quimico','Mercearia','g')) x(name,norm,category,unit) JOIN public.measurement_units u ON u.code=x.unit ON CONFLICT(normalized_name) DO NOTHING;
INSERT INTO public.recipes(slug,title,description,cuisine_id,preparation_time,cooking_time,original_servings,difficulty,source_id,status,verification_status,tips)
SELECT 'torta-de-frango-smart-cart','Torta de frango de liquidificador','Torta salgada cremosa, prática e pensada para aproveitar frango cozido.',c.id,25,40,8,'Fácil',s.id,'published','verified','Espere alguns minutos antes de cortar para obter fatias mais firmes.' FROM public.cuisines c,public.recipe_sources s WHERE c.slug='brasileira' AND s.name='Smart Cart — receitas próprias' ON CONFLICT(slug) DO NOTHING;
INSERT INTO public.recipe_category_links(recipe_id,category_id) SELECT r.id,c.id FROM public.recipes r CROSS JOIN public.recipe_categories c WHERE r.slug='torta-de-frango-smart-cart' AND c.slug IN('tortas','almoco','economicas') ON CONFLICT DO NOTHING;
INSERT INTO public.recipe_ingredients(recipe_id,ingredient_id,quantity,unit_id,preparation_note,sort_order) SELECT r.id,i.id,x.qty,u.id,x.note,x.ord FROM (VALUES('peito de frango',500.0,'g','cozido e desfiado',1),('farinha de trigo',240.0,'g',NULL,2),('ovo',3.0,'un',NULL,3),('leite integral',500.0,'ml',NULL,4),('milho-verde',1.0,'un','escorrido',5),('fermento quimico',15.0,'g',NULL,6)) x(norm,qty,unit,note,ord) JOIN public.recipes r ON r.slug='torta-de-frango-smart-cart' JOIN public.ingredients i ON i.normalized_name=x.norm JOIN public.measurement_units u ON u.code=x.unit ON CONFLICT(recipe_id,sort_order) DO NOTHING;
INSERT INTO public.product_packages(ingredient_id,package_name,package_quantity,unit_id,sell_type,is_default) SELECT i.id,x.pname,x.qty,u.id,'closed',true FROM (VALUES('peito de frango','Bandeja',500.0,'g'),('farinha de trigo','Pacote de 1 kg',1000.0,'g'),('ovo','Caixa com 6',6.0,'un'),('leite integral','Caixa de 1 litro',1000.0,'ml'),('milho-verde','Lata',1.0,'un'),('fermento quimico','Pote de 100 g',100.0,'g')) x(norm,pname,qty,unit) JOIN public.ingredients i ON i.normalized_name=x.norm JOIN public.measurement_units u ON u.code=x.unit ON CONFLICT DO NOTHING;
INSERT INTO public.recipe_steps(recipe_id,step_number,instruction) SELECT r.id,x.n,x.text FROM public.recipes r CROSS JOIN (VALUES(1,'Aqueça o forno a 180 °C e unte uma assadeira média.'),(2,'Bata os ovos e o leite. Acrescente a farinha aos poucos até obter uma massa uniforme.'),(3,'Misture o fermento delicadamente. Despeje metade da massa, distribua o frango e o milho e cubra com o restante.'),(4,'Asse por cerca de 40 minutos, até a superfície ficar dourada e o centro estar firme.')) x(n,text) WHERE r.slug='torta-de-frango-smart-cart' ON CONFLICT(recipe_id,step_number) DO NOTHING;
