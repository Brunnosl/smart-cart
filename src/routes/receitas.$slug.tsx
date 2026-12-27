import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChefHat, ShoppingBasket } from "lucide-react";
import { toast } from "sonner";
import { getRecipe, recordRecipeView, toggleFavorite, type RecipeDetail } from "@/lib/recipes";
import { classifyRecipeMeasure, convertQuantity, formatRecipeQuantity, missingQuantity, packagesFor, scaleQuantity } from "@/lib/recipe-math";
import { addGeneratedItems, type ShoppingItem } from "@/lib/storage";
import { isUnit, UNITS, validQuantity } from "@/lib/shopping-math";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/receitas/$slug")({ component: RecipeRoute });

function RecipeRoute() {
  const { slug } = Route.useParams();
  const [result, setResult] = useState<{ slug: string; recipe?: RecipeDetail }>();
  useEffect(() => {
    let active = true;
    getRecipe(slug).then(
      recipe => {
        if (!active) return;
        setResult({ slug, recipe });
        void recordRecipeView(recipe.id).catch(() => undefined);
      },
      () => { if (active) setResult({ slug }); },
    );
    return () => { active = false; };
  }, [slug]);
  if (result?.slug !== slug) return <p className="p-8" role="status">Carregando receita…</p>;
  if (!result.recipe) return <p className="p-8" role="alert">Receita indisponível. <Link to="/receitas">Ver catálogo</Link></p>;
  return <RecipePage key={slug} recipe={result.recipe} />;
}

const measureLabel = {
  to_taste: "A gosto",
  undefined_quantity: "Quantidade indefinida",
  incomplete: "Medida incompleta",
  manual_conversion: "Conversão manual",
};

function RecipePage({ recipe }: { recipe: RecipeDetail }) {
  const navigate = useNavigate();
  const [servings, setServings] = useState(recipe.original_servings);
  const [review, setReview] = useState(false);
  const [favorite, setFavorite] = useState(recipe.is_favorite);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [edits, setEdits] = useState<Record<string, { selected?: boolean; owned?: string; quantity?: string; unit?: string }>>({});
  const rows = recipe.ingredients.map(ingredient => {
    const edit = edits[ingredient.id] ?? {};
    const kind = classifyRecipeMeasure(ingredient.quantity, ingredient.unit_code, ingredient.original_description);
    const required = scaleQuantity(ingredient.quantity, recipe.original_servings, servings, ingredient.scaling_rule === "linear");
    const missing = kind === "direct" && required !== null ? missingQuantity(required, Math.max(0, Number(edit.owned) || 0)) : null;
    const packageSize = ingredient.package_quantity;
    const inPackageUnits = missing !== null && ingredient.package_unit_code
      ? convertQuantity(missing, ingredient.unit_code, ingredient.package_unit_code) : null;
    const packs = inPackageUnits !== null && packageSize ? packagesFor(inPackageUnits, packageSize) : null;
    const defaultUnit = packs !== null ? "pacote" : kind === "direct" ? ingredient.unit_code : "";
    const unit = edit.unit ?? defaultUnit;
    const suggestion = packs ?? missing;
    const manual = !isUnit(unit) || suggestion === null || (suggestion > 0 && !validQuantity(suggestion, unit));
    const quantity = edit.quantity ?? (!manual && suggestion !== null ? String(suggestion) : "");
    return { ingredient, edit, kind, required, packs, unit, quantity, selected: edit.selected ?? (kind === "direct" && !ingredient.optional) };
  });
  function editRow(id: string, patch: Record<string, boolean | string>) {
    setEdits(previous => ({ ...previous, [id]: { ...previous[id], ...patch } }));
  }
  async function saveFavorite() {
    setFavoriteBusy(true);
    try {
      await toggleFavorite(recipe.id, !favorite);
      setFavorite(!favorite);
    } catch {
      toast.error("Não foi possível atualizar os favoritos.");
    } finally {
      setFavoriteBusy(false);
    }
  }
  function confirm() {
    const items: ShoppingItem[] = [];
    for (const row of rows) {
      if (!row.selected || row.quantity === "0") continue;
      const quantity = Number(row.quantity.replace(",", "."));
      if (!isUnit(row.unit) || !validQuantity(quantity, row.unit)) {
        toast.error(`Confira a quantidade e a unidade de ${row.ingredient.ingredient.canonical_name}.`);
        return;
      }
      items.push({
        id: crypto.randomUUID(), name: row.ingredient.ingredient.canonical_name,
        price: null, quantity, unit: row.unit, checked: false,
        recipeOrigins: [{ recipeId: recipe.id, recipeTitle: recipe.title, recipeIngredientId: row.ingredient.id, requiredQuantity: row.required, unit: row.ingredient.unit_code }],
      });
    }
    if (!items.length) {
      toast.error("Selecione pelo menos um ingrediente com quantidade de compra.");
      return;
    }
    try {
      addGeneratedItems(items, reference);
      void navigate({ to: "/" });
    } catch {
      toast.error("Não foi possível salvar a lista neste dispositivo.");
    }
  }
  return <article className="mx-auto max-w-3xl px-5 pb-32">
    <Link to="/receitas" className="my-5 inline-block text-primary">Voltar às receitas</Link>
    {recipe.image_url ? <img src={recipe.image_url} className="aspect-video w-full rounded-3xl object-cover" alt={recipe.title} /> :
      <div className="grid h-28 place-items-center rounded-3xl bg-primary/10"><ChefHat className="text-primary" size={42} /></div>}
    <header className="my-6">
      <p className="text-sm text-primary">{recipe.cuisine?.name}</p>
      <h1 className="text-3xl font-bold">{recipe.title}</h1>
      <p className="mt-2 text-muted-foreground">{recipe.description}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" disabled={favoriteBusy} aria-pressed={favorite} onClick={saveFavorite} className="rounded-xl border px-3 py-2">{favorite ? "Remover dos favoritos" : "Favoritar"}</button>
        <button type="button" className="rounded-xl border px-3 py-2" onClick={async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            toast.success("Link da receita copiado.");
          } catch {
            toast.error("Não foi possível copiar o link.");
          }
        }}>Copiar link</button>
      </div>
    </header>
    <label className="flex items-center justify-between rounded-2xl bg-secondary p-4">Porções
      <input aria-label="Porções" type="number" min={1} max={999} value={servings} onChange={event => {
        const next = event.currentTarget.valueAsNumber;
        if (Number.isInteger(next) && next >= 1 && next <= 999) setServings(next);
      }} className="w-24 rounded-lg border bg-background p-2" />
    </label>
    <h2 className="mt-8 text-xl font-bold">Ingredientes</h2>
    <ul className="divide-y">{rows.map(({ ingredient, kind, required }) => <li key={ingredient.id} className="py-3">
      <strong>{ingredient.ingredient.canonical_name}</strong>{" "}
      {kind === "direct" ? `${formatRecipeQuantity(required)} ${ingredient.unit_code}` : ingredient.original_description || measureLabel[kind]}
      {ingredient.preparation_note && ` · ${ingredient.preparation_note}`}
    </li>)}</ul>
    <h2 className="mt-8 text-xl font-bold">Modo de preparo</h2>
    <ol className="mt-4 list-decimal space-y-4 pl-6">{recipe.steps.map(step => <li key={step.step_number}>{step.instruction}</li>)}</ol>
    {recipe.source_attribution && <p className="mt-6 text-sm text-muted-foreground">Fonte · {recipe.source_attribution}</p>}
    <button type="button" onClick={() => { setReference(crypto.randomUUID()); setReview(true); }}
      className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 justify-center gap-2 rounded-2xl bg-primary p-4 font-bold text-primary-foreground">
      <ShoppingBasket /> Comprar ingredientes
    </button>
    <Dialog open={review} onOpenChange={setReview}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle>Conferir ingredientes</DialogTitle>
        <DialogDescription>Escolha o que deseja comprar. Você pode informar os preços depois.</DialogDescription>
        {rows.map(({ ingredient, edit, kind, packs, unit, quantity, selected }) => <fieldset key={ingredient.id} className="space-y-2 rounded-xl border p-3">
          <legend className="px-1 font-semibold">{ingredient.ingredient.canonical_name}</legend>
          <label className="flex gap-2"><input type="checkbox" checked={selected} onChange={event => editRow(ingredient.id, { selected: event.target.checked })} /> Incluir na compra</label>
          {kind !== "direct" && <p className="text-sm text-muted-foreground">{measureLabel[kind]}. Informe sua medida de compra.</p>}
          {selected && <div className="grid gap-2 sm:grid-cols-2">
            {kind === "direct" && <label className="text-sm sm:col-span-2">Já tenho ({ingredient.unit_code})
              <input inputMode="decimal" type="number" min="0" step="any" value={edit.owned ?? ""} onChange={event => editRow(ingredient.id, { owned: event.target.value })} className="ml-2 w-24 rounded border p-1" />
            </label>}
            <label className="text-sm">Quantidade a comprar
              <input inputMode="decimal" value={quantity} onChange={event => editRow(ingredient.id, { quantity: event.target.value })} className="block w-full rounded border p-2" />
            </label>
            <label className="text-sm">Unidade de compra
              <select value={unit} onChange={event => editRow(ingredient.id, { unit: event.target.value, quantity: "" })} className="block w-full rounded border bg-background p-2">
                <option value="">Selecione</option>
                {UNITS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {packs !== null && <p className="text-sm text-muted-foreground sm:col-span-2">Sugestão cadastrada: {packs} embalagem(ns) de {ingredient.package_quantity} {ingredient.package_unit_code}.</p>}
          </div>}
        </fieldset>)}
        <button type="button" onClick={confirm} className="rounded-xl bg-primary p-3 font-semibold text-primary-foreground">Adicionar à lista pessoal</button>
      </DialogContent>
    </Dialog>
  </article>;
}
