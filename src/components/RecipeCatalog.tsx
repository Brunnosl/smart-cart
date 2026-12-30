import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, ChefHat, Clock, Heart, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { recipeFacets, searchRecipes, toggleFavorite, type RecipeFacet, type RecipeSummary } from "@/lib/recipes";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";

type CatalogRecipe = RecipeSummary & { is_favorite: boolean };
const pageSize = 20;
const fieldStyle = "mt-1.5 min-h-11 w-full rounded-xl border bg-card px-3 text-foreground";

export function RecipeCatalog({ favoritesOnly = false }: { favoritesOnly?: boolean }) {
  const { ready, user } = useAuth();
  const userId = user?.id;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [minutes, setMinutes] = useState("");
  const [servings, setServings] = useState("");
  const [recent, setRecent] = useState(false);
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [facets, setFacets] = useState<{ categories: RecipeFacet[]; cuisines: RecipeFacet[] }>({ categories: [], cuisines: [] });
  const [facetError, setFacetError] = useState(false);
  const [recipes, setRecipes] = useState<CatalogRecipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pendingFavorite, setPendingFavorite] = useState<string | null>(null);
  const [resultOwner, setResultOwner] = useState<string>();
  const mode = favoritesOnly ? "favorites" : recent ? "recent" : "catalog";
  useEffect(() => {
    if (!userId) return;
    let active = true;
    recipeFacets().then(
      result => { if (active) { setFacets(result); setFacetError(false); } },
      () => { if (active) setFacetError(true); },
    );
    return () => { active = false; };
  }, [userId, retry]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(false);
      searchRecipes(query, category, cuisine, page, pageSize, {
        mode, difficulty, minutes: Number(minutes), servings: Number(servings),
      }, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        setRecipes(result);
        setResultOwner(userId);
      }).catch(() => {
        if (!controller.signal.aborted) setError(true);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, category, cuisine, page, mode, difficulty, minutes, servings, userId, retry]);

  async function changeFavorite(recipe: CatalogRecipe) {
    setPendingFavorite(recipe.id);
    try {
      await toggleFavorite(recipe.id, !recipe.is_favorite);
      setRecipes(previous => favoritesOnly ? previous.filter(item => item.id !== recipe.id) :
        previous.map(item => item.id === recipe.id ? { ...item, is_favorite: !item.is_favorite } : item));
      if (favoritesOnly) {
        if (recipes.length === 1) setPage(previous => Math.max(0, previous - 1));
        setRetry(previous => previous + 1);
      }
    } catch {
      toast.error("Não foi possível atualizar os favoritos.");
    } finally {
      setPendingFavorite(null);
    }
  }
  function filter(update: (value: string) => void, value: string) {
    update(value);
    setPage(0);
    setLoading(true);
  }
  const featured = !loading && !error && resultOwner === userId && !favoritesOnly && !recent && page === 0 &&
    !query && !category && !cuisine && !difficulty && !minutes && !servings
    ? recipes[0] : undefined;

  function recipeCard(recipe: CatalogRecipe, isFeatured = false) {
    return <article key={recipe.id} className={`relative overflow-hidden rounded-3xl border bg-card ${isFeatured ? "sm:grid sm:grid-cols-2" : ""}`}>
      <Link to="/receitas/$slug" params={{ slug: recipe.slug }}
        className={`group block h-full ${isFeatured ? "sm:col-span-2 sm:grid sm:grid-cols-2" : ""}`}>
        <div className={`grid place-items-center overflow-hidden bg-secondary ${isFeatured ? "aspect-video sm:aspect-auto sm:min-h-64" : "aspect-video"}`}>
          {recipe.image_url ? <img src={recipe.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" /> :
            <ChefHat size={40} className="text-primary" aria-hidden="true" />}
        </div>
        <div className={`flex flex-col items-start ${isFeatured ? "justify-center p-5 sm:p-8" : "p-5"}`}>
          {recipe.cuisine?.name && <p className="text-xs font-bold uppercase tracking-wider text-primary">{recipe.cuisine.name}</p>}
          <h3 className="mt-1 text-lg font-bold leading-snug text-card-foreground group-hover:text-primary">{recipe.title}</h3>
          {isFeatured && recipe.description && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{recipe.description}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Clock size={16} aria-hidden="true" /> {recipe.total_time} min</span>
            <span className="inline-flex items-center gap-1"><Users size={16} aria-hidden="true" /> {recipe.original_servings} porções</span>
            <span>{recipe.difficulty}</span>
          </div>
          {isFeatured && <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary">Ver receita <ArrowRight size={16} aria-hidden="true" /></span>}
        </div>
      </Link>
      <button type="button" aria-pressed={recipe.is_favorite} aria-label={`${recipe.is_favorite ? "Remover dos favoritos" : "Favoritar"}: ${recipe.title}`}
        disabled={pendingFavorite !== null} onClick={() => void changeFavorite(recipe)}
        className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border bg-card text-primary shadow-sm disabled:opacity-60">
        <Heart size={20} fill={recipe.is_favorite ? "currentColor" : "none"} aria-hidden="true" />
      </button>
    </article>;
  }

  return <section className="mx-auto min-h-screen max-w-5xl px-4 pb-28 pt-8 sm:px-6">
    <header className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Smart Recipes</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{favoritesOnly ? "Minhas receitas favoritas" : "Receitas"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{favoritesOnly ? "Suas receitas salvas em um só lugar." : "Encontre inspiração para sua próxima refeição."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {user?.app_metadata?.role === "admin" && <Link to="/receitas/admin" className="font-semibold text-primary">Revisão de receitas</Link>}
          {favoritesOnly ? <Link to="/receitas" className="inline-flex min-h-11 items-center rounded-xl border bg-card px-4 text-sm font-semibold text-primary">Explorar receitas</Link> :
            <Link to="/receitas/favoritas" className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-card px-4 text-sm font-semibold"><Heart size={18} aria-hidden="true" /> Favoritas</Link>}
        </div>
      </div>
    </header>
    {ready && !userId ? <p>Entre na sua conta para consultar o catálogo. <Link to="/login" className="font-semibold text-primary">Entrar</Link></p> :
      <>
        <label className="flex items-center gap-3 rounded-2xl border bg-card px-4 shadow-sm focus-within:ring-2 focus-within:ring-primary"><Search size={20} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input aria-label="Pesquisar receitas" value={query} maxLength={100} onChange={event => filter(setQuery, event.target.value)}
            placeholder="Busque por receita ou ingrediente" className="min-h-14 w-full bg-transparent outline-none placeholder:text-muted-foreground" />
        </label>

        {featured && <section className="mt-5" aria-labelledby="featured-heading">
          <h2 id="featured-heading" className="mb-3 text-xl font-bold">Para descobrir</h2>
          {recipeCard(featured, true)}
        </section>}

        <div className="mt-7">
          <h2 className="text-lg font-bold">Explore por categoria</h2>
          <div role="group" aria-label="Filtrar por categoria" className="mt-3 flex gap-2 overflow-x-auto pb-2">
            {[{ slug: "", name: "Todas" }, ...facets.categories].map(item =>
              <button key={item.slug} type="button" aria-pressed={category === item.slug} onClick={() => filter(setCategory, item.slug)}
                className="min-h-11 shrink-0 rounded-full border bg-card px-4 text-sm font-semibold text-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {item.name}
              </button>)}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <label>País ou cultura<select className={fieldStyle} value={cuisine} onChange={event => filter(setCuisine, event.target.value)}>
            <option value="">Todos</option>{facets.cuisines.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
          <label>Dificuldade<select className={fieldStyle} value={difficulty} onChange={event => filter(setDifficulty, event.target.value)}>
            <option value="">Todas</option>{["Fácil", "Média", "Difícil"].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Tempo máximo<select className={fieldStyle} value={minutes} onChange={event => filter(setMinutes, event.target.value)}>
            <option value="">Qualquer</option>{[15, 30, 60, 90].map(value => <option key={value} value={value}>{value} min</option>)}</select></label>
          <label>Rendimento mínimo<select className={fieldStyle} value={servings} onChange={event => filter(setServings, event.target.value)}>
            <option value="">Qualquer</option>{[2, 4, 6, 8].map(value => <option key={value} value={value}>{value} porções</option>)}</select></label>
        </div>
        {!favoritesOnly && <div role="group" aria-label="Modo de descoberta" className="mt-5 flex flex-wrap gap-2">
          {["Adicionadas recentemente", "Visualizadas recentemente"].map((label, index) =>
            <button key={label} type="button" aria-pressed={recent === Boolean(index)} onClick={() => {
              if (recent !== Boolean(index) || page !== 0) setLoading(true);
              setRecent(Boolean(index)); setPage(0);
            }} className="min-h-11 rounded-xl border bg-card px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-primary">{label}</button>)}
        </div>}
        {(error || facetError) && <p role="alert" className="mt-4">Não foi possível carregar {error ? "as receitas" : "os filtros"}.{" "}
          <button type="button" className="font-semibold text-primary" onClick={() => setRetry(previous => previous + 1)}>Tentar de novo</button></p>}
        {(!featured || recipes.length > 1) && <>
          <h2 className="mt-8 text-xl font-bold">{favoritesOnly ? "Suas favoritas" : "Explore receitas"}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy={loading}>
            {loading ? [1, 2, 3].map(item => <Skeleton key={item} className="h-56 rounded-3xl" />) :
              !error && resultOwner === userId && recipes.filter(recipe => recipe.id !== featured?.id).map(recipe => recipeCard(recipe))}
          </div>
        </>}
        {!loading && !error && resultOwner === userId && !recipes.length && <p className="mt-4 rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Nenhuma receita encontrada.</p>}
        {!error && resultOwner === userId && (page > 0 || recipes.length === pageSize) && <div className="mt-5 flex justify-between gap-3">
          <button type="button" disabled={loading || page === 0} onClick={() => { setLoading(true); setPage(page - 1); }} className="rounded-xl border px-3 py-2 disabled:opacity-40">Anterior</button>
          <button type="button" disabled={loading || recipes.length < pageSize} onClick={() => { setLoading(true); setPage(page + 1); }} className="rounded-xl border px-3 py-2 disabled:opacity-40">Próxima</button>
        </div>}
      </>}
  </section>;
}
