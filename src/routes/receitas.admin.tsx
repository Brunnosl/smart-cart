import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChefHat } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import {
  adminImportRecipeBatch, getRecipeEditorialData, hashRecipeImportFile, isRecipeDifficulty, isRecipeUnit, listRecipeReviews,
  prepareRecipeDraftSave, RecipeDraftSaveError, recipeDraftSlug, recipeEditorialOptions,
  sendRecipeDraftSave, updateRecipeReview, updateRecipeReviewBatch,
  type RecipeCategoryOption, type RecipeDraftInput, type RecipeEditorialReferenceInput,
  type RecipeReview, type RecipeSourceOption,
} from "@/lib/recipes";
import {
  previewRecipeImportCatalog, summarizeRecipeImportIssues,
  type RecipeImportCatalog, type RecipeImportIssue,
} from "@/lib/recipe-import-preview";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/receitas/admin")({ component: RecipeAdmin });

type NumericFields = { preparation_time: string; cooking_time: string; original_servings: string };
type EditorSnapshot = {
  draft: RecipeDraftInput;
  baseline: RecipeDraftInput;
  numbers: NumericFields;
  id: string | null;
  token: string | null;
  categories: RecipeCategoryOption[];
  sources: RecipeSourceOption[];
  uncertain: boolean;
};

// Tab memory only: never persist editorial drafts or expose one owner's data to another.
const ownerSnapshots = new Map<string, EditorSnapshot>();

function numericFields(draft: RecipeDraftInput): NumericFields {
  return {
    preparation_time: String(draft.preparation_time),
    cooking_time: String(draft.cooking_time),
    original_servings: String(draft.original_servings),
  };
}

function validInteger(value: string, minimum: number): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= 2147483647 ? parsed : null;
}

function emptyDraft(): RecipeDraftInput {
  return {
    title: "", slug: "", description: null, image_url: null, preparation_time: 0, cooking_time: 0,
    original_servings: 4, difficulty: "Fácil", tips: null, source_id: null,
    category_ids: [], references: [], ingredients: [], steps: [],
  };
}

function copyDraft(draft: RecipeDraftInput): RecipeDraftInput {
  return JSON.parse(JSON.stringify(draft)) as RecipeDraftInput;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

function DraftImage({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src?.trim() || failed) {
    return <div role="status" className="grid aspect-video w-full place-items-center rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">
      <span><ChefHat className="mx-auto mb-2 text-primary" aria-hidden="true" />{failed ? "Não foi possível carregar esta imagem." : "Nenhuma imagem informada."}</span>
    </div>;
  }

  return <img src={src} alt={title ? `Prévia da imagem: ${title}` : "Prévia da imagem da receita"}
    onError={() => setFailed(true)} className="aspect-video w-full rounded-xl bg-secondary object-cover" />;
}

function SourceMetadata({ source }: { source?: RecipeSourceOption }) {
  if (!source) return null;
  return <div className="grid gap-1 text-xs text-muted-foreground">
    <p>{source.name} · Licença: {source.license_type}</p>
    {source.source_url && <a href={source.source_url} target="_blank" rel="noreferrer" className="break-all text-primary underline">
      {source.source_url}
    </a>}
    {source.attribution && <p>Atribuição: {source.attribution}</p>}
    <p>Armazenamento permanente: {source.permanent_storage_allowed ? "permitido" : "não permitido"}</p>
  </div>;
}

function RecipeAdmin() {
  const { ready, user } = useAuth();
  const adminId = user?.app_metadata?.role === "admin" ? user.id : undefined;
  if (!ready) return <p className="p-5">Verificando acesso…</p>;
  if (!adminId) return <p className="p-5">A seção exige uma conta de administração. <Link to="/receitas">Voltar às receitas</Link></p>;
  return <RecipeAdminWorkspace key={adminId} adminId={adminId} />;
}

function RecipeAdminWorkspace({ adminId }: { adminId: string }) {
  const [result, setResult] = useState<{ owner: string; recipes?: RecipeReview[] }>();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<{ recipe: RecipeReview; type: "approve" | "archive" }>();
  const [confirmed, setConfirmed] = useState(false);
  const [selectedReviewIds, setSelectedReviewIds] = useState<Set<string>>(() => new Set());
  const [batchAction, setBatchAction] = useState<"approve" | "archive" | null>(null);
  const [batchConfirmed, setBatchConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importHash, setImportHash] = useState("");
  const [importCatalog, setImportCatalog] = useState<RecipeImportCatalog | null>(null);
  const [importIssues, setImportIssues] = useState<RecipeImportIssue[]>([]);
  const [importError, setImportError] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);
  const [importConfirmed, setImportConfirmed] = useState(false);
  const [importDetailsOpen, setImportDetailsOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftEditToken, setDraftEditToken] = useState<string | null>(null);
  const [draft, setDraft] = useState<RecipeDraftInput>(emptyDraft);
  const [draftBaseline, setDraftBaseline] = useState<RecipeDraftInput>(emptyDraft);
  const [numbers, setNumbers] = useState<NumericFields>(() => numericFields(emptyDraft()));
  const [numberErrors, setNumberErrors] = useState<Partial<Record<keyof NumericFields, string>>>({});
  const [invalidQuantities, setInvalidQuantities] = useState<number[]>([]);
  const [editorialCategories, setEditorialCategories] = useState<RecipeCategoryOption[]>([]);
  const [editorialSources, setEditorialSources] = useState<RecipeSourceOption[]>([]);
  const [loadingDraftId, setLoadingDraftId] = useState<string | null>(null);
  const [hasRecovery, setHasRecovery] = useState(() => ownerSnapshots.has(adminId));
  const [discardRecoveryOpen, setDiscardRecoveryOpen] = useState(false);
  const [recoveryProblem, setRecoveryProblem] = useState("");
  const [saveUncertain, setSaveUncertain] = useState(false);
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [actionError, setActionError] = useState("");
  const loadIntent = useRef(0);
  const importIntent = useRef(0);
  const workspaceActive = useRef(true);
  const hasUnsavedChanges = JSON.stringify(draft) !== JSON.stringify(draftBaseline) ||
    JSON.stringify(numbers) !== JSON.stringify(numericFields(draftBaseline));
  const shouldBlockNavigation = useCallback(() => hasUnsavedChanges || saveUncertain || busy, [busy, hasUnsavedChanges, saveUncertain]);
  const blocker = useBlocker({
    shouldBlockFn: shouldBlockNavigation,
    enableBeforeUnload: hasUnsavedChanges || saveUncertain || busy,
    withResolver: true,
  });
  useEffect(() => {
    workspaceActive.current = true;
    return () => {
      workspaceActive.current = false;
      loadIntent.current += 1;
    };
  }, []);
  useLayoutEffect(() => {
    if (!draftOpen) return;
    if (hasUnsavedChanges || saveUncertain) {
      ownerSnapshots.set(adminId, {
        draft: copyDraft(draft),
        baseline: copyDraft(draftBaseline),
        numbers: { ...numbers },
        id: draftId,
        token: draftEditToken,
        categories: editorialCategories,
        sources: editorialSources,
        uncertain: saveUncertain,
      });
    } else {
      ownerSnapshots.delete(adminId);
    }
  }, [adminId, draftOpen, hasUnsavedChanges, saveUncertain, draft, draftBaseline, numbers,
    draftId, draftEditToken, editorialCategories, editorialSources]);
  useEffect(() => {
    if (blocker.status === "blocked") setDiscardPromptOpen(true);
  }, [blocker.status]);
  useEffect(() => {
    let active = true;
    listRecipeReviews().then(
      recipes => { if (active) setResult({ owner: adminId, recipes }); },
      () => { if (active) setResult({ owner: adminId }); },
    );
    return () => { active = false; };
  }, [adminId, revision]);
  const recipes = result?.owner === adminId ? result.recipes : undefined;
  const visible = recipes?.filter(recipe => recipe.title.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")) &&
    (!status || recipe.status === status));
  const importIssueSummary = summarizeRecipeImportIssues(importIssues);
  function requestCloseDraft() {
    if (busy) return;
    if (hasUnsavedChanges || saveUncertain) {
      setDiscardPromptOpen(true);
      return;
    }
    setDraftOpen(false);
  }

  function discardDraftAndClose() {
    const cleanDraft = copyDraft(draftBaseline);
    ownerSnapshots.delete(adminId);
    setHasRecovery(false);
    setDraft(cleanDraft);
    setNumbers(numericFields(cleanDraft));
    setNumberErrors({});
    setInvalidQuantities([]);
    setRecoveryProblem("");
    setSaveUncertain(false);
    setDiscardPromptOpen(false);
    setDraftOpen(false);
    setSaveError("");
    setPreviewOpen(false);
  }

  function cancelBlockedNavigation() {
    setDiscardPromptOpen(false);
    if (blocker.status === "blocked") blocker.reset();
  }

  function confirmDiscard() {
    if (busy) return;
    discardDraftAndClose();
    if (blocker.status === "blocked") blocker.proceed();
  }

  async function commit() {
    if (!action || busy || (action.type === "approve" && !confirmed)) return;
    setActionError("");
    setBusy(true);
    try {
      await updateRecipeReview(action.recipe.id, action.type, action.recipe.edit_token);
      if (!workspaceActive.current) return;
      toast.success(action.type === "approve" ? "Receita aprovada e publicada." : "Receita arquivada.");
      setAction(undefined);
      setRevision(value => value + 1);
    } catch (error) {
      if (!workspaceActive.current) return;
      const message = getErrorMessage(error, "Não foi possível salvar a revisão.");
      if (message.toLocaleLowerCase("pt-BR").includes("mudou desde que a revisão foi aberta")) {
        setAction(undefined);
        setConfirmed(false);
        setRevision(value => value + 1);
        toast.error("A receita mudou desde que a revisão foi aberta. A lista foi atualizada; revise novamente.");
        return;
      }
      setActionError(message);
      toast.error(message);
    } finally {
      if (workspaceActive.current) setBusy(false);
    }
  }

  async function openNewDraft() {
    if (hasRecovery || busy) return;
    const intent = ++loadIntent.current;
    setLoadingDraftId("new");
    try {
      const options = await recipeEditorialOptions();
      if (loadIntent.current !== intent) return;
      const cleanDraft = emptyDraft();
      setEditorialCategories(options.categories);
      setEditorialSources(options.sources);
      setDraftId(null);
      setDraftEditToken(null);
      setDraft(cleanDraft);
      setDraftBaseline(copyDraft(cleanDraft));
      setNumbers(numericFields(cleanDraft));
      setNumberErrors({});
      setInvalidQuantities([]);
      setRecoveryProblem("");
      setSaveUncertain(false);
      setPreviewOpen(false);
      setSaveError("");
      setDraftOpen(true);
    } catch (error) {
      if (loadIntent.current === intent) {
        toast.error(getErrorMessage(error, "Não foi possível carregar categorias e fontes."));
      }
    } finally {
      if (loadIntent.current === intent) setLoadingDraftId(null);
    }
  }

  async function openEditDraft(recipe: RecipeReview) {
    if (recipe.status === "published" || hasRecovery || busy) return;
    const intent = ++loadIntent.current;
    setLoadingDraftId(recipe.id);
    try {
      if (!isRecipeDifficulty(recipe.difficulty)) {
        throw new Error("A receita contém uma dificuldade desconhecida. Os dados não foram alterados.");
      }
      const [editorial, options, ingredientResult, stepResult] = await Promise.all([
        getRecipeEditorialData(recipe.id),
        recipeEditorialOptions(),
        supabase.from("recipe_ingredients").select("id,ingredient_id,quantity,unit_id,original_description,preparation_note,optional,scaling_rule,sort_order").eq("recipe_id", recipe.id).order("sort_order"),
        supabase.from("recipe_steps").select("id,instruction,duration,image_url,step_number").eq("recipe_id", recipe.id).order("step_number"),
      ]);
      if (loadIntent.current !== intent) return;
      if (ingredientResult.error) throw ingredientResult.error;
      if (stepResult.error) throw stepResult.error;
      const ingredientRows = ingredientResult.data ?? [];
      const ingredientIds = [...new Set(ingredientRows.map(row => row.ingredient_id))];
      const unitIds = [...new Set(ingredientRows.map(row => row.unit_id))];
      const [ingredientLookup, unitLookup] = await Promise.all([
        ingredientIds.length
          ? supabase.from("ingredients").select("id,canonical_name").in("id", ingredientIds)
          : Promise.resolve({ data: [], error: null }),
        unitIds.length
          ? supabase.from("measurement_units").select("id,code").in("id", unitIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (loadIntent.current !== intent) return;
      if (ingredientLookup.error) throw ingredientLookup.error;
      if (unitLookup.error) throw unitLookup.error;
      const ingredientNameById = new Map(ingredientLookup.data.map(row => [row.id, row.canonical_name]));
      const unitCodeById = new Map(unitLookup.data.map(row => [row.id, row.code]));
      const ingredients = ingredientRows.map(row => {
        const name = ingredientNameById.get(row.ingredient_id);
        const unitCode = unitCodeById.get(row.unit_id);
        if (!name || !unitCode || !isRecipeUnit(unitCode)) {
          throw new Error("A receita contém um ingrediente ou unidade desconhecidos. Os dados não foram alterados.");
        }
        return {
          id: row.id,
          name,
          quantity: row.quantity,
          quantity_text: row.quantity === null ? "" : String(row.quantity),
          unit: unitCode,
          note: row.preparation_note,
          sort_order: row.sort_order,
          original_description: row.original_description,
          optional: row.optional,
          scaling_rule: row.scaling_rule,
        };
      });
      const { data: latestToken, error: latestTokenError } = await supabase.from("recipes")
        .select("edit_token").eq("id", recipe.id).single();
      if (loadIntent.current !== intent) return;
      if (latestTokenError) throw latestTokenError;
      if (editorial.edit_token !== recipe.edit_token || latestToken.edit_token !== recipe.edit_token) {
        setRevision(value => value + 1);
        toast.error("Os dados da receita mudaram durante a leitura. A lista foi atualizada; abra novamente para recarregar.");
        return;
      }
      const sourceOptionsById = new Map(options.sources.map(source => [source.id, source]));
      editorial.references.forEach(reference => sourceOptionsById.set(reference.source.id, reference.source));
      if (editorial.source_id && !sourceOptionsById.has(editorial.source_id)) {
        throw new Error("A fonte principal da receita não está disponível. Recarregue antes de editar.");
      }
      const basicDraft = {
        title: recipe.title,
        slug: recipe.slug,
        description: recipe.description,
        image_url: recipe.image_url,
        preparation_time: recipe.preparation_time ?? 0,
        cooking_time: recipe.cooking_time ?? 0,
        original_servings: recipe.original_servings,
        difficulty: recipe.difficulty,
        tips: recipe.tips,
        source_id: editorial.source_id,
        category_ids: editorial.category_ids,
        references: editorial.references.map(({ id, source_id, locator, note, sort_order }) => ({
          id, source_id, locator, note, sort_order,
        })),
        ingredients,
        steps: (stepResult.data ?? []).map(row => ({
          id: row.id,
          instruction: row.instruction,
          duration: row.duration,
          image_url: row.image_url,
          step_number: row.step_number,
        })),
      } satisfies RecipeDraftInput;
      if (loadIntent.current !== intent) return;
      setEditorialCategories(options.categories);
      setEditorialSources([...sourceOptionsById.values()]);
      setDraftId(recipe.id);
      setDraftEditToken(recipe.edit_token);
      setDraft(basicDraft);
      setDraftBaseline(copyDraft(basicDraft));
      setNumbers(numericFields(basicDraft));
      setNumberErrors({});
      setInvalidQuantities([]);
      setRecoveryProblem("");
      setSaveUncertain(false);
      setPreviewOpen(false);
      setSaveError("");
      setDraftOpen(true);
    } catch (error) {
      if (loadIntent.current === intent) {
        const message = getErrorMessage(error, "Não foi possível carregar a receita para edição.");
        toast.error(message);
      }
    } finally {
      if (loadIntent.current === intent) setLoadingDraftId(null);
      if (import.meta.env.DEV) window.dispatchEvent(new Event("recipe-admin-edit-settled"));
    }
  }

  async function verifyRecoveredVersion(id: string, token: string) {
    const intent = ++loadIntent.current;
    setRecoveryProblem("Verificando a versão da receita…");
    try {
      const { data, error } = await supabase.from("recipes").select("edit_token,status").eq("id", id).single();
      if (!workspaceActive.current || loadIntent.current !== intent) return;
      if (error) throw error;
      if (data.edit_token !== token || data.status === "published") {
        setRecoveryProblem("A receita mudou desde a edição ou foi publicada. Seu trabalho foi preservado; copie-o antes de descartar e reabrir a versão atual.");
      } else {
        setRecoveryProblem("");
        setSaveError("");
      }
    } catch {
      if (workspaceActive.current && loadIntent.current === intent) {
        setRecoveryProblem("Não foi possível verificar a versão. Seu trabalho foi preservado; tente novamente antes de salvar.");
      }
    }
  }

  function recoverDraft() {
    const snapshot = ownerSnapshots.get(adminId);
    if (!snapshot) {
      setHasRecovery(false);
      return;
    }
    ++loadIntent.current;
    setDraftId(snapshot.id);
    setDraftEditToken(snapshot.token);
    setDraft(copyDraft(snapshot.draft));
    setDraftBaseline(copyDraft(snapshot.baseline));
    setNumbers({ ...snapshot.numbers });
    setEditorialCategories(snapshot.categories);
    setEditorialSources(snapshot.sources);
    setSaveUncertain(snapshot.uncertain);
    setNumberErrors({});
    setInvalidQuantities([]);
    setSaveError("");
    setPreviewOpen(false);
    setHasRecovery(false);
    setDraftOpen(true);
    if (snapshot.uncertain) {
      setRecoveryProblem("O resultado do salvamento anterior é incerto. Confira o catálogo antes de descartar este trabalho; não envie novamente.");
    } else if (snapshot.id && snapshot.token) {
      void verifyRecoveredVersion(snapshot.id, snapshot.token);
    } else if (snapshot.id) {
      setRecoveryProblem("Não foi possível verificar a versão desta receita. Seu trabalho foi preservado.");
    } else {
      setRecoveryProblem("");
    }
  }

  async function saveDraft() {
    if (busy || recoveryProblem || saveUncertain) return;
    setSaveError("");
    const preparation = validInteger(numbers.preparation_time, 0);
    const cooking = validInteger(numbers.cooking_time, 0);
    const servings = validInteger(numbers.original_servings, 1);
    const errors: Partial<Record<keyof NumericFields, string>> = {};
    if (preparation === null) errors.preparation_time = "Informe um número inteiro de minutos maior ou igual a zero.";
    if (cooking === null) errors.cooking_time = "Informe um número inteiro de minutos maior ou igual a zero.";
    if (servings === null) errors.original_servings = "Informe um número inteiro de porções maior que zero.";
    if (preparation !== null && cooking !== null && preparation + cooking > 2147483647) {
      errors.cooking_time = "A soma dos tempos excede o limite permitido.";
    }
    setNumberErrors(errors);
    if (Object.keys(errors).length || preparation === null || cooking === null || servings === null) {
      setSaveError("Confira os campos de tempo e porções.");
      return;
    }
    const originalIngredients = new Map(draftBaseline.ingredients.filter(item => item.id).map(item => [item.id, item]));
    const invalidQuantityIndexes: number[] = [];
    const ingredients = draft.ingredients.map((item, index) => {
      const previous = item.id ? originalIngredients.get(item.id) : undefined;
      const text = item.quantity_text ?? (item.quantity === null ? "" : String(item.quantity));
      const previousText = previous?.quantity_text ?? (previous?.quantity == null ? "" : String(previous.quantity));
      if (previous && text === previousText) return item;
      if (text === "") return { ...item, quantity: null };
      if (!/^\d+(?:[.,]\d{1,3})?$/.test(text)) {
        invalidQuantityIndexes.push(index);
        return item;
      }
      const quantity = Number(text.replace(",", "."));
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99999999999.999) {
        invalidQuantityIndexes.push(index);
        return item;
      }
      return { ...item, quantity };
    });
    setInvalidQuantities(invalidQuantityIndexes);
    if (invalidQuantityIndexes.length) {
      setSaveError("Confira as quantidades: use um número positivo com até 11 dígitos inteiros e 3 casas decimais, ou deixe vazio.");
      return;
    }
    const input: RecipeDraftInput = {
      ...draft,
      preparation_time: preparation,
      cooking_time: cooking,
      original_servings: servings,
      ingredients,
    };
    if (draftId && input.slug !== draftBaseline.slug && !input.slug.trim()) {
      setSaveError("Informe um identificador de URL válido.");
      return;
    }
    if (((!draftId || input.title !== draftBaseline.title) && !input.title.trim()) ||
      ((!draftId || draftBaseline.ingredients.length > 0) && input.ingredients.length === 0) ||
      ((!draftId || draftBaseline.steps.length > 0) && input.steps.length === 0)) {
      const message = "Informe título, ingredientes e pelo menos uma etapa.";
      setSaveError(message);
      toast.error(message);
      return;
    }
    if (!draftId && !recipeDraftSlug(input.slug, input.title)) {
      setSaveError("Informe um título ou identificador que gere uma URL válida.");
      return;
    }
    const invalidIngredient = input.ingredients.find(item => {
      const previous = item.id ? originalIngredients.get(item.id) : undefined;
      return ((!previous || item.name !== previous.name) && !item.name.trim()) ||
        ((!previous || item.unit !== previous.unit) && !isRecipeUnit(item.unit));
    });
    if (invalidIngredient) {
      const message = `Confira nome, unidade e quantidade de ${invalidIngredient.name || "cada ingrediente"}.`;
      setSaveError(message);
      toast.error(message);
      return;
    }
    const originalSteps = new Map(draftBaseline.steps.filter(item => item.id).map(item => [item.id, item]));
    if (input.steps.some(step => {
      const previous = step.id ? originalSteps.get(step.id) : undefined;
      return (!previous || step.instruction !== previous.instruction) && !step.instruction.trim();
    })) {
      const message = "Cada etapa precisa de uma instrução.";
      setSaveError(message);
      toast.error(message);
      return;
    }
    if ((draft.references ?? []).some(reference => !reference.source_id)) {
      const message = "Selecione uma fonte para cada referência ou remova a referência vazia.";
      setSaveError(message);
      toast.error(message);
      return;
    }
    let prepared: ReturnType<typeof prepareRecipeDraftSave>;
    try {
      prepared = prepareRecipeDraftSave(draftId, draftEditToken, input, draftId ? draftBaseline : null);
    } catch (error) {
      const message = getErrorMessage(error, "Não foi possível preparar o salvamento. Nenhum dado foi enviado.");
      setSaveError(message);
      toast.error(message);
      return;
    }
    ownerSnapshots.set(adminId, {
      draft: copyDraft(draft), baseline: copyDraft(draftBaseline), numbers: { ...numbers },
      id: draftId, token: draftEditToken, categories: editorialCategories, sources: editorialSources,
      uncertain: true,
    });
    setSaveUncertain(true);
    setBusy(true);
    try {
      const saved = await sendRecipeDraftSave(prepared);
      if (!workspaceActive.current) return;
      ownerSnapshots.delete(adminId);
      setSaveUncertain(false);
      setHasRecovery(false);
      setDraftId(saved.id);
      setDraftEditToken(saved.edit_token);
      // The editor closes after saving. Its next opening reads a fresh,
      // token-consistent snapshot, including server-assigned child IDs.
      setDraft(input);
      setDraftBaseline(copyDraft(input));
      setNumbers(numericFields(input));
      setDraftOpen(false);
      setPreviewOpen(false);
      setRevision(value => value + 1);
      toast.success(draftId ? "Receita salva; o estado editorial foi preservado." : "Receita salva como rascunho.");
    } catch (error) {
      if (!workspaceActive.current) return;
      const message = getErrorMessage(error, "Não foi possível salvar a receita.");
      setSaveError(message);
      if (error instanceof RecipeDraftSaveError && error.kind === "rejected") {
        setSaveUncertain(false);
        if (draftId && ["40001", "40P01", "55000"].includes(error.sqlstate ?? "")) {
          setRecoveryProblem("A receita pode ter mudado ou sido publicada. Seu trabalho foi preservado; verifique a versão antes de salvar.");
        } else {
          setRecoveryProblem("");
        }
      } else {
        setRecoveryProblem("O resultado do salvamento é incerto. Confira o catálogo antes de descartar este trabalho; não envie novamente.");
      }
      toast.error(message);
    } finally {
      if (workspaceActive.current) setBusy(false);
      if (import.meta.env.DEV) window.dispatchEvent(new Event("recipe-admin-save-settled"));
    }
  }

  function updateReference(index: number, patch: Partial<RecipeEditorialReferenceInput>) {
    setDraft(previous => ({
      ...previous,
      references: (previous.references ?? []).map((reference, referenceIndex) =>
        referenceIndex === index ? { ...reference, ...patch } : reference),
    }));
  }

  async function selectImportFile(file?: File) {
    const intent = ++importIntent.current;
    setImportCatalog(null);
    setImportIssues([]);
    setImportHash("");
    setImportFileName(file?.name ?? "");
    setImportError("");
    setImportDetailsOpen(false);
    if (!file) return;
    if (file.name.length > 255 || /[\\/]/.test(file.name)) {
      setImportError("O nome do arquivo precisa ter até 255 caracteres e não pode conter separadores de caminho.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImportError("O arquivo excede o limite de 10 MB.");
      return;
    }
    setImportLoading(true);
    try {
      const [text, hash] = await Promise.all([file.text(), hashRecipeImportFile(file)]);
      if (importIntent.current !== intent) return;
      const preview = previewRecipeImportCatalog(text);
      setImportCatalog(preview.catalog);
      setImportIssues(preview.issues);
      setImportHash(hash);
    } catch (error) {
      if (importIntent.current === intent) setImportError(getErrorMessage(error, "Não foi possível ler o arquivo."));
    } finally {
      if (importIntent.current === intent) setImportLoading(false);
    }
  }

  async function confirmImport() {
    if (!importConfirmed || !importCatalog || !importFileName || !importHash ||
        importIssueSummary.errors > 0 || busy) return;
    setBusy(true);
    setImportError("");
    try {
      await adminImportRecipeBatch(importCatalog, importFileName, importHash);
      if (!workspaceActive.current) return;
      toast.success("Lote importado como rascunhos pendentes de revisão; nenhuma receita foi publicada.");
      setImportConfirmOpen(false);
      setImportConfirmed(false);
      setImportCatalog(null);
      setImportIssues([]);
      setImportHash("");
      setImportFileName("");
      setRevision(value => value + 1);
    } catch (error) {
      if (!workspaceActive.current) return;
      const message = getErrorMessage(error, "Não foi possível importar o lote.");
      setImportError(message);
      toast.error(message);
    } finally {
      if (workspaceActive.current) setBusy(false);
    }
  }

  async function commitBatchReview() {
    if (!batchAction || !batchConfirmed || busy || !recipes) return;
    const targets = recipes.filter(recipe => selectedReviewIds.has(recipe.id));
    if (!targets.length) return;
    setBusy(true);
    try {
      const result = await updateRecipeReviewBatch(
        targets.map(({ id, edit_token }) => ({ id, edit_token })),
        batchAction,
      );
      if (workspaceActive.current) {
        setBatchAction(null);
        setBatchConfirmed(false);
        setSelectedReviewIds(previous => {
          const next = new Set(previous);
          result.succeeded.forEach(id => next.delete(id));
          return next;
        });
        if (result.succeeded.length) setRevision(value => value + 1);
        if (result.failed.length) {
          const actionLabel = batchAction === "approve" ? "aprovar" : "arquivar";
          toast.error(`${result.succeeded.length} concluída(s); ${result.failed.length} falharam ao ${actionLabel}. Recarregue e revise os itens restantes.`);
        } else {
          toast.success(`${result.succeeded.length} receita(s) ${batchAction === "approve" ? "aprovada(s) e publicada(s)" : "arquivada(s)"}.`);
        }
      }
    } catch (error) {
      if (workspaceActive.current) toast.error(getErrorMessage(error, "Não foi possível concluir a ação em lote."));
    } finally {
      if (workspaceActive.current) setBusy(false);
    }
  }

  return <section className="mx-auto max-w-4xl px-4 pb-28 pt-8">
    <Link to="/receitas" className="text-primary">Voltar às receitas</Link>
    <div className="my-4 flex items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">Revisão de receitas</h1>
      <button type="button" onClick={openNewDraft} disabled={hasRecovery || busy} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">Nova receita</button>
    </div>
    {hasRecovery && <div role="status" className="mb-4 grid gap-3 rounded-xl border bg-card p-4">
      <p>Há um rascunho não salvo desta conta, mantido apenas nesta sessão. Recupere-o ou descarte-o antes de iniciar outra edição.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={recoverDraft} className="min-h-11 rounded-lg bg-primary px-4 text-primary-foreground">Recuperar rascunho</button>
        <button type="button" onClick={() => setDiscardRecoveryOpen(true)} className="min-h-11 rounded-lg border px-4">Descartar rascunho recuperável</button>
      </div>
    </div>}
    <section aria-labelledby="import-title" className="mb-6 grid gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div>
        <h2 id="import-title" className="text-lg font-semibold">Importar lote JSON</h2>
        <p className="mt-1 text-sm text-muted-foreground">Selecione um catálogo compatível (v1.0 ou v2) para validar e revisar antes de confirmar. A prévia é local e não consulta o banco.</p>
      </div>
      <label className="grid gap-2 text-sm font-medium">
        Arquivo de receitas (.json)
        <input type="file" accept=".json,application/json" disabled={busy || importLoading}
          onChange={event => { const file = event.target.files?.[0]; event.currentTarget.value = ""; void selectImportFile(file); }}
          className="min-h-11 w-full rounded-xl border bg-background p-2 text-sm file:mr-3 file:min-h-8 file:rounded-lg file:border-0 file:bg-secondary file:px-3" />
      </label>
      {importLoading && <p role="status" className="text-sm text-muted-foreground">Lendo e validando arquivo…</p>}
      {importError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{importError}</p>}
      {!importCatalog && importIssues.length > 0 && <ul role="alert" className="grid gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        {importIssues.map((item, index) => <li key={`${item.path}-${index}`}><span className="font-medium">{item.path}</span>: {item.message}</li>)}
      </ul>}
      {importCatalog && <>
        <div role="status" className="grid gap-1 rounded-xl bg-secondary/60 p-3 text-sm">
          <p className="font-medium">{importFileName} · {importCatalog.recipes.length} receita(s)</p>
          <p>{importIssueSummary.errors} erro(s) de validação · {importIssueSummary.reviews} alerta(s) para revisão</p>
          <p className="break-all text-xs text-muted-foreground">SHA-256: {importHash}</p>
          <p className="text-xs text-muted-foreground">A importação permanecerá em rascunho e pendente; ela não publica receitas.</p>
        </div>
        <button type="button" aria-expanded={importDetailsOpen} onClick={() => setImportDetailsOpen(value => !value)}
          className="min-h-11 justify-self-start rounded-lg border px-3 text-sm">
          {importDetailsOpen ? "Ocultar prévia" : "Mostrar prévia e inconsistências"}
        </button>
        {importDetailsOpen && <div className="grid max-h-96 gap-3 overflow-y-auto rounded-xl border p-3">
          <ol className="grid gap-2">
            {importCatalog.recipes.slice(0, 20).map((recipe, index) => <li key={`${String(recipe.slug ?? "receita")}-${index}`} className="rounded-lg bg-background p-3 text-sm">
              <p className="font-medium">{index + 1}. {String(recipe.title ?? "Sem título")}</p>
              <p className="text-xs text-muted-foreground">{String(recipe.cuisine ?? "Cozinha ausente")} · {String(recipe.category ?? "Categoria ausente")} · {String(recipe.difficulty ?? "Dificuldade ausente")}</p>
              <p className="text-xs text-muted-foreground">{Array.isArray(recipe.ingredients) ? recipe.ingredients.length : 0} ingrediente(s) · {Array.isArray(recipe.steps) ? recipe.steps.length : 0} etapa(s) · {Array.isArray(recipe.reference_urls) ? recipe.reference_urls.length : 0} referência(s)</p>
            </li>)}
          </ol>
          {importCatalog.recipes.length > 20 && <p className="text-xs text-muted-foreground">Prévia limitada às primeiras 20 receitas.</p>}
          {importIssues.length > 0
            ? <ul aria-label="Inconsistências do lote" className="grid gap-2 text-sm">
              {importIssues.map((item, index) => <li key={`${item.path}-${index}`} className={item.kind === "error" ? "rounded-lg border border-destructive/40 p-2 text-destructive" : "rounded-lg border p-2 text-muted-foreground"}>
                <span className="font-medium">{item.kind === "error" ? "Erro" : "Revisar"} · {item.path}</span>: {item.message}
              </li>)}
            </ul>
            : <p role="status" className="text-sm text-muted-foreground">Nenhuma inconsistência encontrada na validação local. A conferência editorial continua necessária.</p>}
        </div>}
        <button type="button" disabled={busy || importLoading || importIssueSummary.errors > 0}
          onClick={() => { setImportConfirmed(false); setImportConfirmOpen(true); }}
          className="min-h-11 justify-self-start rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">
          Confirmar importação do lote
        </button>
      </>}
    </section>
    {result?.owner !== adminId && <p role="status">Carregando receitas…</p>}
    {result?.owner === adminId && !recipes && <p role="alert">Não foi possível carregar a revisão.{" "}
      <button type="button" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></p>}
    {recipes && <>
      <p className="mb-4 text-muted-foreground">{recipes.length} no catálogo · {recipes.filter(item => item.verification_status === "pending").length} pendentes de revisão</p>
      <div className="mb-4 flex flex-wrap gap-2">
        <input aria-label="Pesquisar por título" value={query} onChange={event => setQuery(event.target.value)} placeholder="Pesquisar por título" className="min-h-11 flex-1 rounded-xl border bg-card px-3" />
        <select aria-label="Estado da receita" value={status} onChange={event => setStatus(event.target.value)} className="min-h-11 rounded-xl border bg-card px-3">
          <option value="">Todos os estados</option><option value="draft">Rascunhos</option><option value="published">Publicadas</option><option value="archived">Arquivadas</option>
        </select>
      </div>
      {Boolean(visible?.length) && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" aria-label="Selecionar todas as receitas visíveis"
            checked={Boolean(visible?.length) && visible?.every(recipe => selectedReviewIds.has(recipe.id))}
            onChange={event => setSelectedReviewIds(previous => {
              const next = new Set(previous);
              visible?.forEach(recipe => event.target.checked ? next.add(recipe.id) : next.delete(recipe.id));
              return next;
            })} />
          Selecionar visíveis
        </label>
        <span className="text-sm text-muted-foreground">{selectedReviewIds.size} selecionada(s)</span>
        <button type="button" disabled={!selectedReviewIds.size || busy || hasRecovery}
          onClick={() => { setBatchAction("approve"); setBatchConfirmed(false); }}
          className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50">Aprovar selecionadas</button>
        <button type="button" disabled={!selectedReviewIds.size || busy || hasRecovery}
          onClick={() => { setBatchAction("archive"); setBatchConfirmed(false); }}
          className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50">Arquivar selecionadas</button>
      </div>}
      <ul className="divide-y rounded-xl border bg-card">{visible?.map(recipe => <li key={recipe.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div><p className="font-semibold">{recipe.title}</p><p className="text-xs text-muted-foreground">
          {recipe.status === "published" ? "Publicada" : recipe.status === "archived" ? "Arquivada" : "Rascunho"}
        </p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-11 items-center gap-2 px-2 text-sm">
            <input type="checkbox" aria-label={`Selecionar ${recipe.title}`} checked={selectedReviewIds.has(recipe.id)}
              onChange={event => setSelectedReviewIds(previous => {
                const next = new Set(previous);
                if (event.target.checked) next.add(recipe.id);
                else next.delete(recipe.id);
                return next;
              })} />
            Selecionar
          </label>
          <button type="button" disabled={recipe.status === "published" || loadingDraftId !== null || hasRecovery || busy} title={recipe.status === "published" ? "Arquive a receita antes de editar." : undefined} className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50" onClick={() => void openEditDraft(recipe)}>{loadingDraftId === recipe.id ? "Carregando…" : "Editar"}</button>
          <button type="button" disabled={hasRecovery || busy} className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50" onClick={() => {
            setConfirmed(false);
            setActionError("");
            setAction({ recipe, type: recipe.status === "published" ? "archive" : "approve" });
          }}>{recipe.status === "published" ? "Arquivar" : "Aprovar e publicar"}</button>
        </div>
      </li>)}</ul>
      {!visible?.length && <p className="mt-4 rounded-xl border p-4 text-sm text-muted-foreground" role="status">
        {recipes.length ? "Nenhuma receita corresponde à pesquisa e ao estado selecionados." : "Ainda não há receitas para revisar."}
      </p>}
    </>}
    <Dialog open={draftOpen} onOpenChange={open => { if (open) setDraftOpen(true); else requestCloseDraft(); }}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:max-h-[85dvh] sm:p-6">
        <DialogTitle>{draftId ? "Editar receita" : "Cadastrar receita"}</DialogTitle>
        <DialogDescription>Os novos dados começam em rascunho. A publicação exige confirmação editorial separada.</DialogDescription>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {busy ? "Salvando alterações…" : hasUnsavedChanges ? "Há alterações não salvas." : "Todas as alterações estão salvas."}
          </p>
          <button type="button" aria-pressed={previewOpen} onClick={() => setPreviewOpen(value => !value)}
            className="min-h-11 rounded-lg border px-3 text-sm font-medium">
            {previewOpen ? "Voltar à edição" : "Pré-visualizar"}
          </button>
        </div>
        {(hasUnsavedChanges || saveUncertain) && <p role="status" className="text-sm text-muted-foreground">
          A recuperação fica apenas na memória desta aba e não sobrevive à recarga ou ao fechamento.
        </p>}
        {previewOpen ? <article aria-label="Pré-visualização da receita" className="grid gap-4 rounded-2xl border p-3 sm:p-5">
          <DraftImage src={draft.image_url} title={draft.title} />
          <header className="grid gap-2">
            <p className="text-sm text-muted-foreground">
              {validInteger(numbers.preparation_time, 0) !== null && validInteger(numbers.cooking_time, 0) !== null
                ? `${Number(numbers.preparation_time) + Number(numbers.cooking_time)} min` : "Tempo não informado"} · {numbers.original_servings || "Porções não informadas"} porções · {draft.difficulty}
            </p>
            <h2 className="text-2xl font-bold">{draft.title || "Sem título"}</h2>
            {draft.description && <p className="text-muted-foreground">{draft.description}</p>}
          </header>
          <section>
            <h3 className="text-lg font-semibold">Ingredientes</h3>
            {draft.ingredients.length ? <ul className="mt-2 list-disc space-y-2 pl-5">
              {draft.ingredients.map((ingredient, index) => <li key={ingredient.id ?? `preview-ingredient-${index}`}>
                <span>{ingredient.quantity === null ? "A gosto" : `${ingredient.quantity} ${ingredient.unit}`} {ingredient.name || "Ingrediente"}</span>
                {ingredient.optional && <span className="text-muted-foreground"> (opcional)</span>}
                {ingredient.note && <span className="text-muted-foreground"> · {ingredient.note}</span>}
              </li>)}
            </ul> : <p className="mt-2 text-sm text-muted-foreground">Nenhum ingrediente informado.</p>}
          </section>
          <section>
            <h3 className="text-lg font-semibold">Modo de preparo</h3>
            {draft.steps.length ? <ol className="mt-2 list-decimal space-y-3 pl-5">
              {draft.steps.map((step, index) => <li key={step.id ?? `preview-step-${index}`}>{step.instruction || "Etapa sem instrução"}</li>)}
            </ol> : <p className="mt-2 text-sm text-muted-foreground">Nenhuma etapa informada.</p>}
          </section>
          {draft.tips && <section><h3 className="text-lg font-semibold">Dicas</h3><p className="mt-2">{draft.tips}</p></section>}
        </article> : <fieldset disabled={busy} className="grid gap-4 disabled:opacity-70">
          {saveError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{saveError}</p>}
          {recoveryProblem && <div role="alert" className="grid gap-2 rounded-lg border border-destructive/40 p-3 text-sm">
            <p>{recoveryProblem}</p>
            {!saveUncertain && draftId && draftEditToken &&
              <button type="button" className="min-h-11 text-left font-semibold text-primary"
                onClick={() => void verifyRecoveredVersion(draftId, draftEditToken)}>Verificar versão novamente</button>}
          </div>}
          <label className="text-sm">Título<input value={draft.title} onChange={event => setDraft(previous => ({ ...previous, title: event.target.value }))} className="mt-1 block w-full rounded-xl border bg-background p-3" /></label>
          <label className="text-sm">Identificador de URL<input value={draft.slug} onChange={event => setDraft(previous => ({ ...previous, slug: event.target.value }))} className="mt-1 block w-full rounded-xl border bg-background p-3" /></label>
          <label className="text-sm">Descrição<textarea value={draft.description ?? ""} onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))} className="mt-1 block min-h-20 w-full rounded-xl border bg-background p-3" /></label>
          <label className="text-sm">Imagem (URL autorizada)<input type="url" inputMode="url" value={draft.image_url ?? ""} onChange={event => setDraft(previous => ({ ...previous, image_url: event.target.value }))} className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3" /></label>
          <DraftImage src={draft.image_url} title={draft.title} />
          <fieldset className="grid gap-2 rounded-xl border p-3">
            <legend className="px-1 text-sm font-medium">Categorias</legend>
            {editorialCategories.length ? <div className="grid gap-2 sm:grid-cols-2">
              {editorialCategories.map(category => <label key={category.id} className="flex min-h-11 items-center gap-3 rounded-lg px-2">
                <input type="checkbox" checked={(draft.category_ids ?? []).includes(category.id)}
                  aria-label={category.name}
                  onChange={event => setDraft(previous => {
                    const current = previous.category_ids ?? [];
                    return {
                      ...previous,
                      category_ids: event.target.checked
                        ? [...new Set([...current, category.id])]
                        : current.filter(id => id !== category.id),
                    };
                  })} />
                <span>{category.name}</span>
              </label>)}
            </div> : <p className="text-sm text-muted-foreground">Nenhuma categoria disponível.</p>}
            {(draft.category_ids ?? []).some(id => !editorialCategories.some(category => category.id === id)) &&
              <p role="status" className="text-sm text-muted-foreground">Categorias não disponíveis permanecem preservadas ao salvar.</p>}
          </fieldset>
          <div className="grid gap-2 rounded-xl border p-3">
            <label className="text-sm">Fonte principal
              <select aria-label="Fonte principal" value={draft.source_id ?? ""} onChange={event =>
                setDraft(previous => ({ ...previous, source_id: event.target.value || null }))}
                className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3">
                <option value="">Sem fonte principal</option>
                {editorialSources.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
              </select>
            </label>
            <SourceMetadata source={editorialSources.find(source => source.id === draft.source_id)} />
          </div>
          <fieldset className="grid gap-3">
            <legend className="text-sm font-medium">Referências e fontes</legend>
            <p className="text-xs text-muted-foreground">Os dados da fonte são somente leitura; cada referência mantém seu identificador e metadados editoriais.</p>
            {(draft.references ?? []).map((reference, index) => (
              <div key={reference.id ?? `nova-referencia-${index}`} className="grid gap-2 rounded-xl border p-3">
                <label className="text-sm">Fonte da referência
                  <select aria-label={`Fonte da referência ${index + 1}`} value={reference.source_id}
                    onChange={event => updateReference(index, { source_id: event.target.value })}
                    className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3">
                    <option value="">Selecione uma fonte</option>
                    {editorialSources.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
                  </select>
                </label>
                <SourceMetadata source={editorialSources.find(source => source.id === reference.source_id)} />
                <label className="text-sm">Localizador
                  <input aria-label={`Localizador da referência ${index + 1}`} value={reference.locator ?? ""}
                    onChange={event => updateReference(index, { locator: event.target.value })}
                    placeholder="Página, seção ou URL específica" className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3" />
                </label>
                <label className="text-sm">Observação editorial
                  <textarea aria-label={`Observação da referência ${index + 1}`} value={reference.note ?? ""}
                    onChange={event => updateReference(index, { note: event.target.value })}
                    className="mt-1 block min-h-20 w-full rounded-xl border bg-background p-3" />
                </label>
                <button type="button" aria-label={`Remover referência ${index + 1}`}
                  className="min-h-11 text-left text-sm text-destructive"
                  onClick={() => setDraft(previous => ({
                    ...previous,
                    references: (previous.references ?? []).filter((_, referenceIndex) => referenceIndex !== index),
                  }))}>Remover referência</button>
              </div>
            ))}
            <button type="button" disabled={!editorialSources.length}
              className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50"
              onClick={() => setDraft(previous => ({
                ...previous,
                references: [...(previous.references ?? []), {
                  source_id: editorialSources[0]?.id ?? "", locator: "", note: "",
                }],
              }))}>Adicionar referência</button>
            {!editorialSources.length && <p className="text-sm text-muted-foreground">Não há fontes cadastradas para adicionar.</p>}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">Preparo (min)<input type="text" inputMode="numeric" aria-label="Preparo (min)" value={numbers.preparation_time}
              aria-invalid={Boolean(numberErrors.preparation_time)} aria-describedby={numberErrors.preparation_time ? "preparation-error" : undefined}
              onChange={event => setNumbers(previous => ({ ...previous, preparation_time: event.target.value }))}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3" />
              {numberErrors.preparation_time && <span id="preparation-error" className="text-destructive">{numberErrors.preparation_time}</span>}</label>
            <label className="text-sm">Cozimento (min)<input type="text" inputMode="numeric" aria-label="Cozimento (min)" value={numbers.cooking_time}
              aria-invalid={Boolean(numberErrors.cooking_time)} aria-describedby={numberErrors.cooking_time ? "cooking-error" : undefined}
              onChange={event => setNumbers(previous => ({ ...previous, cooking_time: event.target.value }))}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3" />
              {numberErrors.cooking_time && <span id="cooking-error" className="text-destructive">{numberErrors.cooking_time}</span>}</label>
            <label className="text-sm">Porções<input type="text" inputMode="numeric" aria-label="Porções" value={numbers.original_servings}
              aria-invalid={Boolean(numberErrors.original_servings)} aria-describedby={numberErrors.original_servings ? "servings-error" : undefined}
              onChange={event => setNumbers(previous => ({ ...previous, original_servings: event.target.value }))}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3" />
              {numberErrors.original_servings && <span id="servings-error" className="text-destructive">{numberErrors.original_servings}</span>}</label>
            <label className="text-sm">Dificuldade<select value={draft.difficulty} onChange={event => {
              const difficulty = event.target.value;
              if (isRecipeDifficulty(difficulty)) setDraft(previous => ({ ...previous, difficulty }));
            }} className="mt-1 block min-h-11 w-full rounded-xl border bg-background p-3"><option>Fácil</option><option>Média</option><option>Difícil</option></select></label>
          </div>
            <fieldset className="grid gap-3">
              <legend className="text-sm font-medium">Ingredientes</legend>
              {draft.ingredients.map((ingredient, index) => (
                <div key={ingredient.id ?? `novo-ingrediente-${index}`} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
                  <input aria-label={`Nome do ingrediente ${index + 1}`} value={ingredient.name} onChange={event => setDraft(previous => ({ ...previous, ingredients: previous.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} placeholder="Ingrediente" className="min-h-11 rounded-lg border bg-background p-2" />
                  <input aria-label={`Quantidade do ingrediente ${index + 1}`} type="text" inputMode="decimal" aria-invalid={invalidQuantities.includes(index)} aria-describedby="ingredient-quantity-help" value={ingredient.quantity_text ?? (ingredient.quantity === null ? "" : String(ingredient.quantity))} onChange={event => {
                    setInvalidQuantities(previous => previous.filter(itemIndex => itemIndex !== index));
                    setDraft(previous => ({ ...previous, ingredients: previous.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, quantity_text: event.target.value } : item) }));
                  }} placeholder="Quantidade (vazio = a gosto)" className="min-h-11 rounded-lg border bg-background p-2" />
                  <select aria-label={`Unidade do ingrediente ${index + 1}`} value={ingredient.unit} onChange={event => {
                    const unit = event.target.value;
                    if (isRecipeUnit(unit)) setDraft(previous => ({ ...previous, ingredients: previous.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, unit } : item) }));
                  }} className="min-h-11 rounded-lg border bg-background p-2">
                    {["un", "kg", "g", "l", "ml", "pacote", "caixa", "colher_sopa", "colher_cha", "xicara", "pitada", "a_gosto", "indefinida"].map(unit => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                  <input aria-label={`Observação do ingrediente ${index + 1}`} value={ingredient.note ?? ""} onChange={event => setDraft(previous => ({ ...previous, ingredients: previous.ingredients.map((item, itemIndex) => itemIndex === index ? { ...item, note: event.target.value } : item) }))} placeholder="Observação" className="min-h-11 rounded-lg border bg-background p-2" />
                  <button type="button" aria-label={`Remover ingrediente ${index + 1}`} className="min-h-11 text-left text-sm text-destructive" onClick={() => {
                    setInvalidQuantities([]);
                    setDraft(previous => ({ ...previous, ingredients: previous.ingredients.filter((_, itemIndex) => itemIndex !== index) }));
                  }}>Remover ingrediente</button>
                </div>
              ))}
              <button type="button" className="min-h-10 rounded-lg border px-3 text-sm" onClick={() => setDraft(previous => ({ ...previous, ingredients: [...previous.ingredients, { name: "", quantity: null, unit: "un", note: "" }] }))}>Adicionar ingrediente</button>
              <p id="ingredient-quantity-help" className="text-xs text-muted-foreground">Deixe a quantidade vazia para “a gosto”; use até 3 casas decimais. A unidade deve existir no catálogo.</p>
            </fieldset>
            <fieldset className="grid gap-3">
              <legend className="text-sm font-medium">Etapas</legend>
              {draft.steps.map((step, index) => (
                <div key={step.id ?? `nova-etapa-${index}`} className="flex gap-2">
                  <textarea aria-label={`Instrução da etapa ${index + 1}`} value={step.instruction} onChange={event => setDraft(previous => ({ ...previous, steps: previous.steps.map((item, itemIndex) => itemIndex === index ? { ...item, instruction: event.target.value } : item) }))} className="min-h-16 flex-1 rounded-xl border bg-background p-3" />
                  <button type="button" aria-label={`Remover etapa ${index + 1}`} className="min-h-11 px-2 text-sm text-destructive" onClick={() => setDraft(previous => ({ ...previous, steps: previous.steps.filter((_, itemIndex) => itemIndex !== index) }))}>Remover</button>
                </div>
              ))}
              <button type="button" className="min-h-10 rounded-lg border px-3 text-sm" onClick={() => setDraft(previous => ({ ...previous, steps: [...previous.steps, { instruction: "" }] }))}>Adicionar etapa</button>
            </fieldset>
          <label className="text-sm">Dicas<textarea value={draft.tips ?? ""} onChange={event => setDraft(previous => ({ ...previous, tips: event.target.value }))} className="mt-1 block min-h-20 w-full rounded-xl border bg-background p-3" /></label>
          <button type="button" onClick={() => void saveDraft()} disabled={busy || Boolean(recoveryProblem) || saveUncertain} className="min-h-12 rounded-xl bg-primary p-3 font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Salvando…" : "Salvar como rascunho"}</button>
        </fieldset>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={discardRecoveryOpen} onOpenChange={setDiscardRecoveryOpen}>
      <AlertDialogContent className="w-[calc(100vw-1rem)]">
        <AlertDialogHeader>
          <AlertDialogTitle>Descartar rascunho recuperável?</AlertDialogTitle>
          <AlertDialogDescription>O trabalho não salvo será perdido. Se havia um salvamento em andamento, verifique o catálogo antes de criar outra receita.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Manter rascunho</AlertDialogCancel>
          <AlertDialogAction onClick={() => { ownerSnapshots.delete(adminId); setHasRecovery(false); }}>Descartar rascunho</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={discardPromptOpen} onOpenChange={open => {
      if (!open) cancelBlockedNavigation();
      else setDiscardPromptOpen(true);
    }}>
      <AlertDialogContent className="w-[calc(100vw-1rem)] p-4 sm:p-6">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {busy ? "Aguarde a operação em andamento" : hasUnsavedChanges || saveUncertain ? "Descartar alterações não salvas?" : "Continuar para fora desta página?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {busy
              ? "A navegação está pausada até o salvamento ou a revisão terminar. Você pode cancelar a navegação e permanecer aqui."
              : hasUnsavedChanges || saveUncertain
                ? saveUncertain
                  ? "As alterações serão perdidas. O salvamento pode ter sido concluído; confira o catálogo antes de criar outra receita."
                  : "As alterações deste rascunho serão perdidas. Você pode voltar para continuar editando."
                : "A operação terminou e não há alterações não salvas."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={cancelBlockedNavigation}>{busy ? "Cancelar navegação" : "Continuar editando"}</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); confirmDiscard(); }}
            className={hasUnsavedChanges || saveUncertain ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}>
            {busy ? "Aguarde…" : hasUnsavedChanges || saveUncertain ? "Descartar alterações" : "Continuar para destino"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Dialog open={importConfirmOpen} onOpenChange={open => { if (!open && !busy) setImportConfirmOpen(false); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-lg p-4 sm:p-6">
        <DialogTitle>Confirmar importação do lote</DialogTitle>
        <DialogDescription>
          Importar {importCatalog?.recipes.length ?? 0} receita(s) de {importFileName}. O backend deverá gravá-las somente como rascunhos pendentes; esta ação não as publica.
        </DialogDescription>
        {importIssueSummary.reviews > 0 && <p className="rounded-lg border p-3 text-sm">
          Há {importIssueSummary.reviews} alerta(s) de revisão. Confira as inconsistências e referências na prévia antes de continuar.
        </p>}
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input type="checkbox" checked={importConfirmed} onChange={event => setImportConfirmed(event.target.checked)} className="mt-1" />
          Confirmo o envio deste catálogo para importação administrativa após revisar a prévia.
        </label>
        {importError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{importError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => setImportConfirmOpen(false)} className="min-h-11 rounded-lg border px-4">Cancelar</button>
          <button type="button" disabled={busy || !importConfirmed || !importCatalog || importIssueSummary.errors > 0}
            onClick={() => void confirmImport()} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50">
            {busy ? "Importando…" : "Confirmar importação"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={batchAction !== null} onOpenChange={open => { if (!open && !busy) setBatchAction(null); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-lg p-4 sm:p-6">
        <DialogTitle>{batchAction === "approve" ? "Confirmar aprovação em lote" : "Confirmar arquivamento em lote"}</DialogTitle>
        <DialogDescription>
          {selectedReviewIds.size} receita(s) selecionada(s). {batchAction === "approve"
            ? "A aprovação publicará estas receitas."
            : "Estas receitas serão arquivadas."}
        </DialogDescription>
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input type="checkbox" checked={batchConfirmed} onChange={event => setBatchConfirmed(event.target.checked)} className="mt-1" />
          {batchAction === "approve"
            ? "Confirmo que concluí a revisão editorial e culinária de todas as receitas selecionadas."
            : "Confirmo que desejo arquivar todas as receitas selecionadas."}
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => setBatchAction(null)} className="min-h-11 rounded-lg border px-4">Cancelar</button>
          <button type="button" disabled={busy || !batchConfirmed || !selectedReviewIds.size}
            onClick={() => void commitBatchReview()} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50">
            {busy ? "Processando…" : batchAction === "approve" ? "Confirmar aprovação" : "Confirmar arquivamento"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(action)} onOpenChange={open => { if (!open && !busy) setAction(undefined); }}>
      <DialogContent>
        <DialogTitle>{action?.type === "approve" ? "Confirmar publicação" : "Confirmar arquivamento"}</DialogTitle>
        <DialogDescription>{action?.recipe.title}</DialogDescription>
        {actionError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{actionError}</p>}
        {action?.type === "approve" && <label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          Confirmo que a revisão editorial e culinária foi concluída.</label>}
        <button type="button" onClick={() => void commit()} disabled={busy || (action?.type === "approve" && !confirmed)} className="min-h-11 rounded-xl bg-primary p-3 text-primary-foreground disabled:opacity-50">
          {busy ? action?.type === "approve" ? "Publicando…" : "Arquivando…" : action?.type === "approve" ? "Confirmar publicação" : "Confirmar arquivamento"}
        </button>
      </DialogContent>
    </Dialog>
  </section>;
}
