import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChefHat, PackageCheck, RefreshCw, ShoppingBasket, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getRecipe, searchRecipes } from "@/lib/recipes";
import type { RecipeDetail } from "@/lib/recipes";
import { addGeneratedItems, type ShoppingItem } from "@/lib/storage";
import { inferCategory } from "@/lib/categories";
import { useAuth } from "@/hooks/use-auth";
import { consolidateMealIngredients, createPlannerSessionScope, generateMealPlan, loadPlannerProfile, loadPlannerRun, type PlannerProfile, type PlannerRecipe, type PlannedMeal } from "@/lib/smart-planner";

export const Route = createFileRoute("/planejador")({
  component: PlannerPage,
  head: () => ({
    meta: [
      { title: "Smart Planner — Lista Inteligente" },
      { name: "description", content: "Planeje refeições e gere uma lista de compras personalizada." },
    ],
  }),
});

const stepTitles = [
  "Perfil da residência",
  "Período das compras",
  "Orçamento",
  "Refeições",
  "Estilo das refeições",
  "Tempo e experiência",
  "Preferências alimentares",
  "Ingredientes disponíveis",
];

const mealOptions = ["Café da manhã", "Almoço", "Lanche", "Jantar", "Refeições para levar"];
const styleOptions = ["Comida caseira", "Receitas rápidas", "Receitas econômicas", "Refeições variadas", "Marmitas", "Vegetarianas", "Veganas", "Para treino", "Air fryer", "Para quem mora sozinho"];

function detailToPlanner(recipe: RecipeDetail): PlannerRecipe {
  return { ...recipe, ingredients: recipe.ingredients.map(item => ({
    id: item.id,
    quantity: item.quantity,
    unit_code: item.unit_code,
    original_description: item.original_description,
    optional: item.optional,
    scaling_rule: item.scaling_rule,
    ingredient: item.ingredient,
    package_quantity: item.package_quantity,
    package_unit_code: item.package_unit_code,
  })) };
}

function PlannerPage() {
  const { user, ready } = useAuth();
  if (!ready) return <p className="p-8" role="status">Verificando sua conta…</p>;
  const ownerId = user?.id ?? null;
  return <PlannerWorkspace key={ownerId ?? "guest"} ownerId={ownerId} />;
}

function PlannerWorkspace({ ownerId }: { ownerId: string | null }) {
  const navigate = useNavigate();
  const scopeRef = useRef<ReturnType<typeof createPlannerSessionScope> | null>(null);
  const [saved] = useState(() => loadPlannerProfile(ownerId));
  const [lastRun] = useState(() => loadPlannerRun(ownerId));
  const [step, setStep] = useState(lastRun ? 8 : 0);
  const [people, setPeople] = useState(saved?.people ?? 1);
  const [days, setDays] = useState(saved?.days ?? 7);
  const [budget, setBudget] = useState<number | null>(saved?.budget ?? null);
  const [budgetText, setBudgetText] = useState(saved?.budget ? String(saved.budget).replace(".", ",") : "");
  const [meals, setMeals] = useState<string[]>(saved?.meals ?? ["Almoço", "Jantar"]);
  const [styles, setStyles] = useState<string[]>(saved?.styles ?? []);
  const [maxMinutes, setMaxMinutes] = useState<number | null>(saved?.maxMinutes ?? null);
  const [experience, setExperience] = useState<PlannerProfile["experience"]>(saved?.experience ?? "beginner");
  const [excludedText, setExcludedText] = useState(saved?.excludedIngredients.join(", ") ?? "");
  const [availableText, setAvailableText] = useState("");
  const [available, setAvailable] = useState<Record<string, number>>(saved?.availableIngredients ?? {});
  const [candidateRecipes, setCandidateRecipes] = useState<PlannerRecipe[]>(() =>
    lastRun ? lastRun.meals.map(item => item.recipe).filter((recipe, index, all) => all.findIndex(value => value.id === recipe.id) === index) : []
  );
  const [plannedMeals, setPlannedMeals] = useState<PlannedMeal[]>(lastRun?.meals ?? []);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const scope = createPlannerSessionScope(ownerId);
    scopeRef.current = scope;
    return () => {
      scope.dispose();
      if (scopeRef.current === scope) scopeRef.current = null;
    };
  }, [ownerId]);

  const profile: PlannerProfile = {
    people,
    days,
    budget,
    meals,
    styles,
    maxMinutes,
    experience,
    excludedIngredients: excludedText.split(",").map(value => value.trim()).filter(Boolean),
    availableIngredients: available,
  };

  function toggleIn(values: string[], value: string, setter: (next: string[]) => void) {
    setter(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  }

  function parseAvailable() {
    const next: Record<string, number> = {};
    availableText.split("\n").forEach(line => {
      const match = line.trim().match(/^(.+?)(?:\s+(\d+(?:[.,]\d+)?))?\s*$/);
      if (!match) return;
      const name = match[1].trim();
      const quantity = match[2] ? Number(match[2].replace(",", ".")) : 0;
      if (name) next[name] = quantity;
    });
    setAvailable(next);
  }

  async function generate() {
    const scope = scopeRef.current;
    if (!scope?.isActive()) return;
    setGenerating(true);
    try {
      const summaries = await searchRecipes("", "", "", 0, 50, {
        minutes: maxMinutes ?? undefined,
      }, scope.signal);
      if (!scope.isActive()) return;
      const detailResults = await Promise.allSettled(summaries.map(summary => getRecipe(summary.slug, scope.signal)));
      if (!scope.isActive()) return;
      const recipes = detailResults
        .filter((result): result is PromiseFulfilledResult<RecipeDetail> => result.status === "fulfilled")
        .map(result => detailToPlanner(result.value));
      setCandidateRecipes(recipes);
      const next = generateMealPlan(recipes, profile);
      if (!next.length) {
        toast.error("Nenhuma receita publicada atende a estes critérios.");
        setGenerating(false);
        return;
      }
      setPlannedMeals(next);
      scope.saveProfile(profile);
      scope.saveRun({ profile, meals: next });
      setStep(8);
    } catch {
      if (scope.isActive()) toast.error("Não foi possível consultar o catálogo publicado.");
    } finally {
      if (scope.isActive()) setGenerating(false);
    }
  }

  function replaceMeal(key: string) {
    const scope = scopeRef.current;
    if (!scope?.isActive() || !candidateRecipes.length) return;
    setPlannedMeals(previous => {
      if (!scope.isActive()) return previous;
      const index = previous.findIndex(item => item.key === key);
      if (index < 0 || previous[index].fixed) return previous;
      const used = new Set(previous.map(item => item.recipe.id));
      const alternatives = candidateRecipes.filter(recipe => !used.has(recipe.id));
      const pool = alternatives.length ? alternatives : candidateRecipes;
      const current = previous[index];
      const nextRecipe = pool[Math.floor(Math.random() * pool.length)];
      if (!nextRecipe) return previous;
      const next = [...previous];
      next[index] = { ...current, recipe: nextRecipe };
      scope.saveRun({ profile, meals: next });
      return next;
    });
  }

  function toggleFixed(key: string) {
    const scope = scopeRef.current;
    if (!scope?.isActive()) return;
    setPlannedMeals(previous => {
      if (!scope.isActive()) return previous;
      const next = previous.map(item => item.key === key ? { ...item, fixed: !item.fixed } : item);
      scope.saveRun({ profile, meals: next });
      return next;
    });
  }

  function changeServings(key: string, servings: number) {
    const scope = scopeRef.current;
    if (!scope?.isActive() || !Number.isInteger(servings) || servings < 1 || servings > 99) return;
    setPlannedMeals(previous => {
      if (!scope.isActive()) return previous;
      const next = previous.map(item => item.key === key ? { ...item, servings } : item);
      scope.saveRun({ profile, meals: next });
      return next;
    });
  }

  function generateList() {
    if (!scopeRef.current?.isActive() || !plannedMeals.length) return;
    const consolidated = consolidateMealIngredients(plannedMeals, available);
    const items: ShoppingItem[] = consolidated.map(item => ({
      id: crypto.randomUUID(),
      name: item.name,
      price: null,
      quantity: item.requiredPackages,
      plannedQuantity: item.requiredPackages,
      unit: item.packageQuantity ? "pacote" : item.unit === "g" || item.unit === "kg" ? "kg" : item.unit === "ml" || item.unit === "l" ? "l" : "un",
      estimatedPrice: null,
      checked: false,
      recipeOrigins: item.origins.map(origin => ({ ...origin, requiredQuantity: item.quantity, unit: item.unit })),
      category: inferCategory(item.name),
    }));
    if (!items.length) {
      toast.success("Você já possui os ingredientes necessários.");
      return;
    }
    const reference = crypto.randomUUID();
    try {
      addGeneratedItems(items, reference);
      toast.success(`${items.length} itens foram adicionados à lista.`);
      void navigate({ to: "/" });
    } catch {
      toast.error("Não foi possível atualizar a lista.");
    }
  }

  if (step === 8) {
    const consolidated = consolidateMealIngredients(plannedMeals, available);
    return (
      <section className="mx-auto max-w-3xl px-4 pb-32 pt-6">
        <header className="mb-5 flex items-center gap-3">
          <button type="button" onClick={() => setStep(7)} className="grid h-10 w-10 place-items-center rounded-full bg-secondary" aria-label="Voltar ao questionário"><ArrowLeft size={19} /></button>
          <div>
            <p className="text-sm font-medium text-primary">Smart Planner</p>
            <h1 className="text-2xl font-bold">Seu cardápio</h1>
          </div>
        </header>
        <div className="mb-5 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-card p-3 card-shadow"><CalendarDays className="mb-2 text-primary" size={18} /><strong>{days}</strong><p className="text-xs text-muted-foreground">dias</p></div>
          <div className="rounded-2xl bg-card p-3 card-shadow"><ChefHat className="mb-2 text-primary" size={18} /><strong>{plannedMeals.length}</strong><p className="text-xs text-muted-foreground">refeições</p></div>
          <div className="rounded-2xl bg-card p-3 card-shadow"><PackageCheck className="mb-2 text-primary" size={18} /><strong>{consolidated.length}</strong><p className="text-xs text-muted-foreground">ingredientes</p></div>
        </div>
        {budget && <p className="mb-4 rounded-2xl bg-warning/10 px-4 py-3 text-sm text-warning-foreground">Orçamento informado: R$ {budget.toFixed(2).replace(".", ",")}. Valores finais dependem dos preços reais.</p>}
        <div className="space-y-3">
          {plannedMeals.map(item => (
            <article key={item.key} className="rounded-3xl border bg-card p-4 card-shadow">
              <div className="flex gap-3">
                {item.recipe.image_url ? <img src={item.recipe.image_url} alt="" className="h-20 w-20 rounded-2xl object-cover" /> : <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-primary/10"><ChefHat className="text-primary" /></div>}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-primary">Dia {item.day} · {item.meal}</p>
                  <h2 className="mt-1 font-bold leading-tight">{item.recipe.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{item.recipe.total_time} min · {item.recipe.difficulty}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <label className="text-xs text-muted-foreground">Porções</label>
                <input aria-label={`Porções de ${item.recipe.title}`} type="number" min={1} max={99} value={item.servings} onChange={event => changeServings(item.key, event.target.valueAsNumber)} className="h-9 w-16 rounded-xl border bg-background px-2 text-center" />
                <button type="button" onClick={() => toggleFixed(item.key)} className={`ml-auto rounded-xl px-3 py-2 text-xs font-semibold ${item.fixed ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{item.fixed ? "Fixada" : "Fixar"}</button>
                <button type="button" disabled={item.fixed} onClick={() => replaceMeal(item.key)} className="grid h-9 w-9 place-items-center rounded-xl bg-secondary disabled:opacity-40" aria-label="Trocar receita"><RefreshCw size={15} /></button>
              </div>
            </article>
          ))}
        </div>
        <button type="button" onClick={generateList} className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-center gap-2 rounded-2xl bg-primary p-4 font-bold text-primary-foreground card-shadow-hover">
          <ShoppingBasket size={20} /> Gerar minha lista de compras
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-lg px-4 pb-32 pt-6">
      <header className="mb-6 flex items-center gap-3">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)} className="grid h-10 w-10 place-items-center rounded-full bg-secondary" aria-label="Voltar"><ArrowLeft size={19} /></button> : <Link to="/inicio" className="grid h-10 w-10 place-items-center rounded-full bg-secondary" aria-label="Voltar ao início"><ArrowLeft size={19} /></Link>}
        <div className="flex-1">
          <p className="text-sm font-medium text-primary">Smart Planner · {step + 1} de 8</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((step + 1) / 8) * 100}%` }} /></div>
        </div>
      </header>
      <h1 className="mb-5 text-2xl font-bold">{stepTitles[step]}</h1>

      {step === 0 && <div className="grid grid-cols-1 gap-3">
        {[["Moro sozinho", 1], ["Moro com meu parceiro(a)", 2], ["Moro com minha família", 4], ["Moro com outras pessoas", 3]].map(([label, value]) => (
          <button key={String(label)} type="button" onClick={() => setPeople(Number(value))} className={`rounded-2xl border p-4 text-left font-semibold ${people === value ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>{String(label)}{people === value && <Check className="float-right" size={18} />}</button>
        ))}
        <label className="rounded-2xl border bg-card p-4"><span className="block text-sm font-semibold">Personalizar quantidade</span><input type="number" min={1} max={30} value={people} onChange={event => setPeople(Math.max(1, event.target.valueAsNumber || 1))} className="mt-2 h-11 w-full rounded-xl border bg-background px-3" /></label>
      </div>}

      {step === 1 && <div className="grid grid-cols-2 gap-3">
        {[1, 3, 7, 15, 30].map(value => <button key={value} type="button" onClick={() => setDays(value)} className={`rounded-2xl border p-5 text-center font-semibold ${days === value ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>{value} {value === 1 ? "dia" : "dias"}</button>)}
        <label className="col-span-2 rounded-2xl border bg-card p-4"><span className="block text-sm font-semibold">Período personalizado</span><input type="number" min={1} max={90} value={days} onChange={event => setDays(Math.max(1, event.target.valueAsNumber || 1))} className="mt-2 h-11 w-full rounded-xl border bg-background px-3" /></label>
      </div>}

      {step === 2 && <div className="grid grid-cols-2 gap-3">
        {[50, 100, 150, 200, 300, 500].map(value => <button key={value} type="button" onClick={() => { setBudget(value); setBudgetText(String(value)); }} className={`rounded-2xl border p-4 font-semibold ${budget === value ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>R$ {value}</button>)}
        <button type="button" onClick={() => setBudget(null)} className={`col-span-2 rounded-2xl border p-4 font-semibold ${budget === null ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>Ainda não defini um orçamento</button>
        <label className="col-span-2 rounded-2xl border bg-card p-4"><span className="block text-sm font-semibold">Valor personalizado</span><input inputMode="decimal" value={budgetText} onChange={event => { setBudgetText(event.target.value); const value = Number(event.target.value.replace(",", ".")); setBudget(Number.isFinite(value) && value >= 0 ? value : null); }} placeholder="R$ 0,00" className="mt-2 h-11 w-full rounded-xl border bg-background px-3" /></label>
      </div>}

      {step === 3 && <div className="grid grid-cols-1 gap-3">{mealOptions.map(value => <button key={value} type="button" onClick={() => toggleIn(meals, value, setMeals)} className={`flex items-center justify-between rounded-2xl border p-4 font-semibold ${meals.includes(value) ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}><span>{value}</span>{meals.includes(value) && <Check size={18} />}</button>)}</div>}

      {step === 4 && <div className="grid grid-cols-2 gap-3">{styleOptions.map(value => <button key={value} type="button" onClick={() => toggleIn(styles, value, setStyles)} className={`rounded-2xl border p-4 text-left text-sm font-semibold ${styles.includes(value) ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>{styles.includes(value) && <Check className="mr-1 inline" size={15} />}{value}</button>)}</div>}

      {step === 5 && <div className="space-y-5">
        <fieldset className="rounded-2xl border bg-card p-4"><legend className="px-1 text-sm font-semibold">Tempo para cozinhar</legend><div className="grid grid-cols-2 gap-2">{[
          { label: "Até 15 minutos", value: 15 },
          { label: "Até 30 minutos", value: 30 },
          { label: "Até 60 minutos", value: 60 },
          { label: "Sem preferência", value: null },
        ].map(option => <button key={option.label} type="button" onClick={() => setMaxMinutes(option.value)} className={`rounded-xl p-3 text-sm font-semibold ${maxMinutes === option.value ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{option.label}</button>)}</div></fieldset>
        <fieldset className="rounded-2xl border bg-card p-4"><legend className="px-1 text-sm font-semibold">Experiência na cozinha</legend><div className="space-y-2">{(["beginner","basic","frequent"] as const).map(value => <button key={value} type="button" onClick={() => setExperience(value)} className={`block w-full rounded-xl p-3 text-left text-sm font-semibold ${experience === value ? "bg-primary text-primary-foreground" : "bg-secondary"}`}>{value === "beginner" ? "Estou começando" : value === "basic" ? "Sei preparar o básico" : "Cozinho frequentemente"}</button>)}</div></fieldset>
      </div>}

      {step === 6 && <div className="space-y-3">
        <label className="block rounded-2xl border bg-card p-4"><span className="block text-sm font-semibold">Ingredientes que não deseja comprar ou receber</span><textarea value={excludedText} onChange={event => setExcludedText(event.target.value)} placeholder="Ex.: camarão, leite, amendoim" className="mt-2 min-h-28 w-full resize-none rounded-xl border bg-background p-3" /></label>
        <p className="text-xs text-muted-foreground">Esta informação é usada como filtro de exclusão. Para alergias, não podemos garantir segurança sem informações completas da receita e do produto.</p>
      </div>}

      {step === 7 && <div className="space-y-3">
        <label className="block rounded-2xl border bg-card p-4"><span className="block text-sm font-semibold">O que você já possui em casa</span><p className="mt-1 text-xs text-muted-foreground">Uma quantidade por linha. Ex.: Arroz 1000; ovo 6.</p><textarea value={availableText} onChange={event => setAvailableText(event.target.value)} placeholder={"Arroz 1000\nOvo 6\nSal"} className="mt-3 min-h-36 w-full resize-none rounded-xl border bg-background p-3" /></label>
        <button type="button" onClick={parseAvailable} className="w-full rounded-2xl border bg-card p-4 font-semibold">Confirmar ingredientes disponíveis</button>
      </div>}

      {step < 7 ? <button type="button" onClick={() => setStep(step + 1)} className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-center gap-2 rounded-2xl bg-primary p-4 font-bold text-primary-foreground"><span>Continuar</span><ArrowRight size={20} /></button> :
        <button type="button" disabled={generating} onClick={generate} className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-center gap-2 rounded-2xl bg-primary p-4 font-bold text-primary-foreground disabled:opacity-60"><Sparkles size={20} />{generating ? "Montando cardápio…" : "Gerar meu cardápio"}</button>}
    </section>
  );
}
