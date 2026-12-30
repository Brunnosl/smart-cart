import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ChefHat, ShoppingBasket } from "lucide-react";
import { toast } from "sonner";
import { getRecipe, recordRecipeView, toggleFavorite, type RecipeDetail } from "@/lib/recipes";
import { formatRecipeQuantity } from "@/lib/recipe-math";
import { addGeneratedItems } from "@/lib/storage";
import { UNITS } from "@/lib/shopping-math";
import { parseRecipeReviewDraft, parseSpaceRecipeAttempt, recipeReviewRows, recipeShoppingItems, spaceRecipePayload, type RecipeEdit, type SpaceRecipeAttempt } from "@/lib/recipe-handoff";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { SMART_SPACES_ENABLED } from "@/lib/features";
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
  const { user } = useAuth();
  const userId = user?.id;
  const [servings, setServings] = useState(recipe.original_servings);
  const [review, setReview] = useState(false);
  const [favorite, setFavorite] = useState(recipe.is_favorite);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [destination, setDestination] = useState("");
  const [spaces, setSpaces] = useState<{ id: string; name: string }[]>([]);
  const [spacesStatus, setSpacesStatus] = useState<"loading" | "ready" | "error" | "disabled">("loading");
  const [owned, setOwned] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<SpaceRecipeAttempt | null>(null);
  const [journalReady, setJournalReady] = useState(false);
  const [journalError, setJournalError] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const activeRef = useRef(true);
  const ownerRef = useRef(userId);
  ownerRef.current = userId;
  const [guidedMode, setGuidedMode] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(() => new Set());
  const [edits, setEdits] = useState<Record<string, RecipeEdit>>({});
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);
  useEffect(() => {
    setPending(null);
    setJournalError(false);
    setDraftError(false);
    setJournalReady(false);
    setServings(recipe.original_servings);
    setEdits({});
    setOwned({});
    if (!userId) return;
    try {
      const saved = sessionStorage.getItem(`recipe-space-attempt:${userId}:${recipe.id}`);
      if (saved) {
        const attempt = parseSpaceRecipeAttempt(saved, userId);
        setPending(attempt);
        setReference(attempt.reference);
        setDestination(`space:${attempt.spaceId}`);
      }
    } catch { setJournalError(true); }
    try {
      const saved = sessionStorage.getItem(`recipe-review-draft:${userId}:${recipe.id}`);
      if (saved) {
        const draft = parseRecipeReviewDraft(saved);
        setServings(draft.servings);
        setEdits(draft.edits);
        setOwned(draft.owned);
      }
    } catch { setDraftError(true); }
    setJournalReady(true);
  }, [userId, recipe.id, recipe.original_servings]);
  useEffect(() => {
    if (!review || !userId) return;
    if (!SMART_SPACES_ENABLED) {
      setSpaces([]);
      setSpacesStatus("disabled");
      return;
    }
    let active = true;
    setSpaces([]);
    setSpacesStatus("loading");
    void supabase.from("space_members").select("space_id,spaces!inner(id,name)")
      .eq("user_id", userId).then(({ data, error }) => {
        if (!active) return;
        if (error) { setSpacesStatus("error"); return; }
        setSpaces((data ?? []).flatMap(member => member.spaces ? [member.spaces] : []));
        setSpacesStatus("ready");
      }, () => { if (active) setSpacesStatus("error"); });
    return () => { active = false; };
  }, [review, userId]);
  const rows = recipeReviewRows(recipe, servings, edits, owned);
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
  async function confirm() {
    if (busyRef.current) return;
    if (!destination) { toast.error("Escolha uma lista de destino."); return; }
    if (destination !== "local" && (!SMART_SPACES_ENABLED || spacesStatus !== "ready" ||
      !spaces.some(space => `space:${space.id}` === destination))) {
      toast.error("A lista selecionada não está disponível. Confira sua participação.");
      return;
    }
    let attempt = pending;
    if (!attempt) {
      let items;
      try { items = recipeShoppingItems(recipe, rows, owned, () => crypto.randomUUID()); }
      catch (error) { toast.error(error instanceof Error ? error.message : "Confira os ingredientes."); return; }
      if (!items.length) {
        if (rows.some(row => row.selected)) toast.success("Não há ingredientes selecionados com quantidade para comprar.");
        else toast.error("Selecione pelo menos um ingrediente.");
        return;
      }
      if (destination === "local") {
        try {
          addGeneratedItems(items, reference);
          try { sessionStorage.removeItem(`recipe-review-draft:${userId}:${recipe.id}`); } catch { /* The list is already saved. */ }
          void navigate({ to: "/" });
        } catch { toast.error("Não foi possível salvar a lista neste dispositivo."); }
        return;
      }
      const spaceId = destination.startsWith("space:") ? destination.slice(6) : "";
      if (!userId || spacesStatus !== "ready" || !spaces.some(space => space.id === spaceId)) {
        toast.error("A lista selecionada não está disponível. Confira sua participação.");
        return;
      }
      if (!journalReady || journalError) {
        toast.error("Não foi possível preparar uma tentativa segura neste dispositivo.");
        return;
      }
      attempt = { spaceId, userId, reference, items: spaceRecipePayload(items) };
      try { sessionStorage.setItem(`recipe-space-attempt:${userId}:${recipe.id}`, JSON.stringify(attempt)); }
      catch { toast.error("Não foi possível guardar a tentativa para reenvio seguro."); return; }
      setPending(attempt);
    }
    if (!userId || userId !== attempt.userId) { toast.error("A conta mudou. Confira a lista antes de continuar."); return; }
    busyRef.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("add_recipe_items_to_space", {
        p_space_id: attempt.spaceId, p_generation_reference: attempt.reference, p_items: attempt.items,
      });
      if (error || !data || typeof data !== "object" || Array.isArray(data) ||
          typeof data.created !== "boolean" || !Array.isArray(data.item_ids) ||
          !data.item_ids.every(id => typeof id === "string")) throw error ?? new Error("Resposta inválida.");
      if (!activeRef.current || ownerRef.current !== attempt.userId) return;
      try { sessionStorage.removeItem(`recipe-space-attempt:${attempt.userId}:${recipe.id}`); } catch { /* Replay is safe if removal fails. */ }
      try { sessionStorage.removeItem(`recipe-review-draft:${attempt.userId}:${recipe.id}`); } catch { /* The Space operation is already complete. */ }
      toast.success(data.created ? "Ingredientes adicionados ao Space." : "Esta tentativa já havia sido processada.");
      setPending(null);
      void navigate({ to: "/spaces/$id", params: { id: attempt.spaceId } });
    } catch {
      if (activeRef.current && ownerRef.current === attempt.userId) toast.error("Não foi possível confirmar o envio. Tente novamente com a mesma tentativa.");
    } finally {
      busyRef.current = false;
      if (activeRef.current) setBusy(false);
    }
  }
  function discardAttempt() {
    if (!userId || !window.confirm("O envio pode já ter sido concluído. Confira o Space antes de descartar esta tentativa. Continuar?")) return;
    try {
      sessionStorage.removeItem(`recipe-space-attempt:${userId}:${recipe.id}`);
      setPending(null);
      setJournalError(false);
      setDestination("");
      setReference(crypto.randomUUID());
    } catch { toast.error("Não foi possível descartar a tentativa neste dispositivo."); }
  }
  return <article className="mx-auto max-w-3xl px-5 pb-32">
    <Link to="/receitas" className="my-5 inline-block text-primary">Voltar às receitas</Link>
    {recipe.image_url ? <img src={recipe.image_url} className="aspect-video w-full rounded-3xl object-cover" alt={recipe.title} /> :
      <div className="grid h-28 place-items-center rounded-3xl bg-primary/10"><ChefHat className="text-primary" size={42} /></div>}
    <header className="my-6">
      <p className="text-sm text-primary">{recipe.cuisine?.name}</p>
      <h1 className="text-3xl font-bold">{recipe.title}</h1>
      <p className="mt-2 text-muted-foreground">{recipe.description}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-secondary p-4 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Preparo</dt><dd className="font-semibold">{recipe.preparation_time} min</dd></div>
        <div><dt className="text-muted-foreground">Cozimento</dt><dd className="font-semibold">{recipe.cooking_time} min</dd></div>
        <div><dt className="text-muted-foreground">Tempo total</dt><dd className="font-semibold">{recipe.total_time} min</dd></div>
      </dl>
      {recipe.tips && <p className="mt-4 rounded-xl border p-3 text-sm"><strong>Dica:</strong> {recipe.tips}</p>}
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
      <input aria-label="Porções" type="number" min={1} max={999} disabled={!!pending} value={servings} onChange={event => {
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
    {recipe.steps.length > 0 && <div className="mt-3">
      <button type="button" aria-pressed={guidedMode} onClick={() => setGuidedMode(active => !active)}
        className="rounded-xl border px-3 py-2 font-semibold">
        {guidedMode ? "Sair do modo guiado" : "Preparar passo a passo"}
      </button>
      {guidedMode && <section aria-label="Modo de preparo guiado" className="mt-4 rounded-2xl border bg-card p-5">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Etapa {currentStepIndex + 1} de {recipe.steps.length}
          {recipe.steps[currentStepIndex].duration !== null && ` · ${recipe.steps[currentStepIndex].duration} min`}
        </p>
        <p className="my-5 text-lg">{recipe.steps[currentStepIndex].instruction}</p>
        <button type="button" aria-pressed={completedSteps.has(recipe.steps[currentStepIndex].step_number)}
          onClick={() => setCompletedSteps(previous => {
            const next = new Set(previous);
            const stepNumber = recipe.steps[currentStepIndex].step_number;
            if (next.has(stepNumber)) next.delete(stepNumber);
            else next.add(stepNumber);
            return next;
          })} className="rounded-xl border px-3 py-2">
          {completedSteps.has(recipe.steps[currentStepIndex].step_number) ? "Etapa concluída" : "Marcar etapa concluída"}
        </button>
        <div className="mt-5 flex justify-between gap-3">
          <button type="button" disabled={currentStepIndex === 0}
            onClick={() => setCurrentStepIndex(index => Math.max(0, index - 1))}
            className="rounded-xl border px-3 py-2 disabled:opacity-40">Etapa anterior</button>
          <button type="button" disabled={currentStepIndex === recipe.steps.length - 1}
            onClick={() => setCurrentStepIndex(index => Math.min(recipe.steps.length - 1, index + 1))}
            className="rounded-xl border px-3 py-2 disabled:opacity-40">Próxima etapa</button>
        </div>
      </section>}
    </div>}
    {!guidedMode && <ol className="mt-4 list-decimal space-y-4 pl-6">{recipe.steps.map(step =>
      <li key={step.step_number}>{step.instruction}{step.duration !== null && <span className="text-muted-foreground"> · {step.duration} min</span>}</li>
    )}</ol>}
    {recipe.source_attribution && <p className="mt-6 text-sm text-muted-foreground">Fonte · {recipe.source_attribution}</p>}
    <button type="button" disabled={!journalReady} onClick={() => { if (!pending) { setReference(crypto.randomUUID()); setDestination(""); } setReview(true); }}
      className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 justify-center gap-2 rounded-2xl bg-primary p-4 font-bold text-primary-foreground">
      <ShoppingBasket /> Comprar ingredientes
    </button>
    <Dialog open={review} onOpenChange={setReview}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle>Conferir ingredientes</DialogTitle>
        <DialogDescription>Escolha o que deseja comprar. Você pode informar os preços depois.</DialogDescription>
        {!pending && <label className="text-sm font-medium">Lista de destino
          <select aria-label="Lista de destino" disabled={!!pending || busy} value={destination} onChange={event => setDestination(event.target.value)}
            className="mt-1 block w-full rounded border bg-background p-2">
            <option value="">Escolha uma lista</option>
            <option value="local">Minha lista pessoal (lista atual)</option>
            {spaces.map(space => <option key={space.id} value={`space:${space.id}`}>{space.name} (Space)</option>)}
          </select>
        </label>}
        {pending && <p className="text-sm font-medium">Tentativa para Space: {spaces.find(space => space.id === pending.spaceId)?.name ?? "indisponível"}</p>}
        {spacesStatus === "loading" && <p role="status" className="text-sm">Consultando suas listas…</p>}
        {spacesStatus === "error" && <p role="alert" className="text-sm">Não foi possível consultar seus Spaces. Tente novamente.</p>}
        {journalError && <p role="alert" className="text-sm">Não foi possível recuperar a tentativa anterior. O envio para Spaces está indisponível neste dispositivo.</p>}
        {spacesStatus === "ready" && !spaces.length && <p className="text-sm">Você ainda não participa de um Space.</p>}
        {spacesStatus === "disabled" ? <p className="text-sm text-muted-foreground">Spaces estão temporariamente indisponíveis.</p> : <>
          <Link to="/spaces" className="text-sm text-primary" onClick={event => {
            try {
              if (!userId || draftError) throw new Error("Revisão indisponível.");
              sessionStorage.setItem(`recipe-review-draft:${userId}:${recipe.id}`, JSON.stringify({ servings, edits, owned }));
            } catch {
              event.preventDefault();
              toast.error("Não foi possível preservar sua revisão neste dispositivo.");
            }
          }}>Criar lista ou entrar com convite</Link>
          <p className="text-sm text-muted-foreground">Um Space pode ser pessoal ou compartilhado por convite.</p>
        </>}
        {pending && <p role="status" className="text-sm">Se a resposta falhou, o envio pode ter sido concluído. Tente novamente para confirmar sem duplicar.</p>}
        {pending ? <ul className="space-y-1 text-sm">{pending.items.map((item, index) =>
          <li key={index}>{item.name}: {item.quantity} {item.unit}</li>)}</ul> : rows.map(({ ingredient, kind, packs, unit, quantity, selected, group, showOwned }) => <fieldset disabled={busy} key={ingredient.id} className="space-y-2 rounded-xl border p-3">
          <legend className="px-1 font-semibold">{ingredient.ingredient.canonical_name}</legend>
          <label className="flex gap-2"><input type="checkbox" checked={selected} onChange={event => editRow(ingredient.id, { selected: event.target.checked })} /> Incluir na compra</label>
          {kind !== "direct" && <p className="text-sm text-muted-foreground">{measureLabel[kind]}. Informe sua medida de compra.</p>}
          {selected && <div className="grid gap-2 sm:grid-cols-2">
            {showOwned && <label className="text-sm sm:col-span-2">Já tenho ({group.unit})
              <input inputMode="decimal" type="number" min="0" step="any" value={owned[group.key] ?? ""} onChange={event => setOwned(previous => ({ ...previous, [group.key]: event.target.value }))} className="ml-2 w-24 rounded border p-1" />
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
        <button type="button" onClick={() => void confirm()} disabled={!destination || busy ||
          (destination !== "local" && (!SMART_SPACES_ENABLED || spacesStatus !== "ready" || !spaces.some(space => `space:${space.id}` === destination)))}
          className="rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Enviando…" : pending ? "Tentar novamente" : "Adicionar à lista"}</button>
        {(pending || journalError) && <button type="button" disabled={busy} onClick={discardAttempt}
          className="rounded-xl border p-3 disabled:opacity-50">Descartar tentativa local</button>}
      </DialogContent>
    </Dialog>
  </article>;
}
