import { useState, useEffect, useRef } from "react";
import { Settings, ShoppingCart, X, Moon, Sun, Share2, Wallet, Sparkles } from "lucide-react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { TotalDisplay } from "@/components/TotalDisplay";
import { AddItemForm } from "@/components/AddItemForm";
import { ShoppingItemCard } from "@/components/ShoppingItemCard";
import { SortableItem } from "@/components/SortableItem";
import { SuggestionChips } from "@/components/SuggestionChips";
import { ShareSheet } from "@/components/ShareSheet";
import { EmptyPreList } from "@/components/EmptyPreList";
import { SplashScreen } from "@/components/SplashScreen";
import { OfflineBanner } from "@/components/OfflineBanner";
import { MarketBar } from "@/components/MarketBar";
import { useShoppingList } from "@/hooks/use-shopping-list";
import { useTheme } from "@/hooks/use-theme";
import { finishShopping, loadCurrentMarket } from "@/lib/storage";
import { formatListAsText } from "@/lib/share";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { useT } from "@/lib/i18n";
import { useProfile } from "@/hooks/use-profile";
import { UserAvatar } from "@/components/UserAvatar";
import { formatDecimalInput, parseDecimalInput } from "@/lib/number-input";
import { SMART_SPACES_ENABLED } from "@/lib/features";
import { brl, shoppingTotals } from "@/lib/shopping-math";
import { CATEGORIES, inferCategory } from "@/lib/categories";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor,
  useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
} from "@dnd-kit/sortable";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => ({
    meta: [
      { title: "Lista Inteligente — Sua lista de compras com controle" },
      { name: "description", content: "Lista de compras inteligente que soma valores, controla orçamento, sugere itens e mostra histórico de preços por mercado. Funciona offline." },
      { property: "og:title", content: "Lista Inteligente — Sua lista de compras com controle" },
      { property: "og:description", content: "Lista de compras inteligente que soma valores, controla orçamento, sugere itens e mostra histórico de preços por mercado. Funciona offline." },
      { property: "og:url", content: "https://cartsmart.lovable.app/" },
      { name: "twitter:title", content: "Lista Inteligente — Sua lista de compras com controle" },
      { name: "twitter:description", content: "Lista de compras inteligente que soma valores, controla orçamento, sugere itens e mostra histórico de preços por mercado." },
    ],
    links: [
      { rel: "canonical", href: "https://cartsmart.lovable.app/" },
    ],
  }),
});


function HomePage() {
  const {
    items, total, budget,
    suggestions, addItem, removeItem, toggleItem,
    updateItem, setBudget, replaceItems, reorderItems, loaded,
  } = useShoppingList();

  const { dark, toggle: toggleTheme } = useTheme();
  const { t } = useT();
  const { firstName, email, avatarUrl, signedIn } = useProfile();
  const [marketMode, setMarketMode] = useState(false);
  const [showBudgetInput, setShowBudgetInput] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const [showShare, setShowShare] = useState(false);
  const [market, setMarket] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const checkoutLock = useRef(false);
  const [filter, setFilter] = useState<"all" | "pending" | "checked">("all");
  const [grouped, setGrouped] = useState(false);
  const [splitChecked, setSplitChecked] = useState(false);
  const { vibrate } = useHapticFeedback();

  useEffect(() => {
    const reload = () => setMarket(loadCurrentMarket());
    reload();
    window.addEventListener("cloud-sync-applied", reload);
    return () => window.removeEventListener("cloud-sync-applied", reload);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    vibrate(15);
    reorderItems(String(active.id), String(over.id));
  };

  const openShare = () => {
    if (items.length === 0) return;
    vibrate(10);
    setShowShare(true);
  };

  const checkedCount = items.filter(i => i.checked).length;
  const financialItems = marketMode ? items.filter(item => item.checked) : items;
  const financialTotals = shoppingTotals(financialItems);
  const confirmedPercent = budget > 0 ? Math.min(100, financialTotals.real / budget * 100) : 0;
  const visibleItems = items.filter(item => !marketMode || filter === "all" || item.checked === (filter === "checked"));
  const separated = marketMode && splitChecked && filter === "all";
  const pendingSection = separated ? visibleItems.filter(item => !item.checked) : visibleItems;
  const groups = grouped ? CATEGORIES.map(category => ({
    id: category.id, label: category.label,
    items: pendingSection.filter(item => (item.category ?? inferCategory(item.name)) === category.id),
  })).filter(group => group.items.length) : [{ id: "all", label: "", items: pendingSection }];
  const renderItem = (item: typeof items[number]) => (
    <SortableItem key={item.id} id={item.id} disabled={marketMode || grouped}>
      <ShoppingItemCard item={item} onToggle={toggleItem} onRemove={removeItem} onUpdate={updateItem} marketMode={marketMode} />
    </SortableItem>
  );

  const handleFinish = () => {
    const purchased = items.filter(i => i.checked);
    if (!purchased.length || checkoutLock.current) return;
    checkoutLock.current = true;
    try {
      finishShopping(purchased, market);
      replaceItems(items.filter(i => !i.checked));
      vibrate(30);
      setCheckoutOpen(false);
      setMarket("");
      setMarketMode(false);
    } catch {
      checkoutLock.current = false;
      toast.error("Não foi possível salvar a compra neste dispositivo.");
    }
  };

  const handleSetBudget = () => {
    const val = parseDecimalInput(budgetInput);
    if (val === null) return;
    setBudget(val);
    setShowBudgetInput(false);
    setBudgetInput("");
  };

  const handleEnterMarket = () => {
    vibrate(20);
    checkoutLock.current = false;
    setFilter("all");
    setMarketMode(true);
  };

  const handleExitMarket = () => {
    vibrate(10);
    setMarketMode(false);
  };

  if (!loaded) {
    return <SplashScreen label={t("app.loading")} />;
  }

  return (
    <div className="min-h-screen bg-background transition-colors duration-300">
      <div className={`mx-auto max-w-lg px-4 ${marketMode ? "pb-44" : "pb-24"}`}>
        <header className="shopping-header">
          <div className="flex items-center gap-3 min-w-0">
            <div className="app-logo"><ShoppingCart size={23} strokeWidth={2.2} /></div>
            <div className="min-w-0">
              <p className="app-wordmark">Smart Cart<span>.</span></p>
              <p className="text-xs text-muted-foreground truncate">{firstName ? t("app.welcome") + ", " + firstName : t("mobile.tagline")}</p>
            </div>
          </div>
          <Link to="/configuracoes" aria-label={t("header.settings")} className="profile-button">
            {signedIn ? <UserAvatar url={avatarUrl} name={firstName || email} className="w-10 h-10" /> : <Settings size={21} />}
          </Link>
        </header>

        <div className="shopping-toolbar">
          <h1>{marketMode ? t("app.market_mode") : t("mobile.list")}</h1>
          <div className="flex items-center gap-1">
            <button onClick={() => { toggleTheme(); vibrate(10); }} className="toolbar-button" aria-label={dark ? t("header.theme.light") : t("header.theme.dark")}>
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button onClick={() => { setBudgetInput(budget > 0 ? formatDecimalInput(budget) : ""); setShowBudgetInput(!showBudgetInput); }} className="toolbar-button" aria-label={t("header.budget")}>
              <Wallet size={19} />
            </button>
            <button onClick={openShare} disabled={!items.length} className="toolbar-button" aria-label={t("header.share")}>
              <Share2 size={19} />
            </button>
          </div>
        </div>

        <OfflineBanner />

        <Link
          to="/planejador"
          className="mb-4 flex items-center gap-3 rounded-2xl border border-primary/20 bg-primary/10 p-4 text-foreground card-shadow"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-sm">Não sei o que comprar</strong>
            <span className="block text-xs text-muted-foreground">Planeje refeições e gere sua lista.</span>
          </span>
        </Link>

        {/* Budget Input */}
        {showBudgetInput && (
          <div className="animate-item-enter flex items-center gap-2 mb-4 p-3 rounded-2xl bg-card card-shadow">
            <span className="text-sm text-muted-foreground">{t("budget.label")}</span>
            <input
              type="text"
              inputMode="decimal"
              value={budgetInput}
              onChange={e => setBudgetInput(e.target.value)}
              placeholder={t("budget.placeholder")}
              className="flex-1 h-9 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm font-semibold"
            />
            <button
              onClick={handleSetBudget}
              className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-medium"
            >
              {t("budget.ok")}
            </button>
            {budget > 0 && (
              <button
                onClick={() => { setBudget(0); setShowBudgetInput(false); }}
                className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <ShareSheet
          open={showShare}
          onClose={() => setShowShare(false)}
          defaultText={formatListAsText(items, total, t)}
        />
        <TotalDisplay
          total={financialTotals.real}
          budget={budget}
          overBudget={budget > 0 && financialTotals.real >= budget}
          budgetPercent={confirmedPercent}
          itemCount={financialItems.length}
          pendingCount={financialTotals.pending}
          marketMode={marketMode}
          remainingTotal={marketMode ? shoppingTotals(items.filter(item => !item.checked)).real : 0}
          remainingPriced={marketMode && items.some(item => !item.checked && item.price !== null && item.quantity !== null)}
          onSetBudget={() => { setBudgetInput(""); setShowBudgetInput(true); }}
        />
        {marketMode && items.length > 0 && <section className="mb-4 rounded-2xl border bg-card p-4">
          <label htmlFor="purchase-progress" className="block text-sm font-medium">{checkedCount} de {items.length} produtos comprados</label>
          <progress id="purchase-progress" value={checkedCount} max={items.length} className="mt-2 block h-2 w-full accent-primary" />
        </section>}
        {!marketMode && SMART_SPACES_ENABLED && (
          <Link to="/spaces" className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary">
            {t("spaces.header")}
          </Link>
        )}

        {/* Add Item */}
        <section aria-labelledby="section-add" className="mb-4">
          <h2 id="section-add" className="sr-only">{t("section.add")}</h2>
          <AddItemForm onAdd={addItem} marketMode={marketMode} />
        </section>


        {/* Mode Toggle & Actions */}
        {items.length > 0 && (
          <div className="flex items-center justify-between mb-4">
            {!marketMode ? (
              <button
                onClick={handleEnterMarket}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 active:scale-95 transition-all shadow-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                {t("mode.go_market")}
              </button>
            ) : (
              <button
                onClick={handleExitMarket}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-secondary text-secondary-foreground text-sm font-medium hover:bg-accent transition-all"
              >
                {t("mode.back_prelist")}
              </button>
            )}

          </div>
        )}

        {/* Suggestions (pre-list only) */}
        {!marketMode && (
          <div className="mb-4">
            <SuggestionChips
              suggestions={suggestions}
              onAdd={(name) => addItem(name, null)}
            />
          </div>
        )}

        {/* Market name (optional, only in market mode) */}
        {marketMode && (
          <MarketBar value={market} onChange={setMarket} />
        )}

        {/* Market mode hint */}
        {marketMode && items.length > 0 && (
          <div className="animate-item-enter mb-4 px-4 py-2.5 rounded-2xl bg-primary/5 border border-primary/10">
            <p className="text-xs text-muted-foreground">
              {t("mode.market_hint")}
            </p>
          </div>
        )}

        {/* Items List */}
        <section aria-labelledby="section-items">
          <h2 id="section-items" className="sr-only">{t("section.items")}</h2>
          {items.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            {marketMode && (["all", "pending", "checked"] as const).map((option, index) => (
              <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}
                className="min-h-11 rounded-xl border px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {["Todos", "Pendentes", "Comprados"][index]}
              </button>
            ))}
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={grouped} onChange={event => setGrouped(event.target.checked)} /> Por setor</label>
            {marketMode && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={splitChecked} onChange={event => setSplitChecked(event.target.checked)} /> Separar comprados</label>}
          </div>}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={visibleItems.map(i => i.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">{groups.map(group => grouped ?
                <details key={group.id} open className="rounded-2xl border p-2">
                  <summary className="cursor-pointer p-2 font-semibold">{group.label} <span className="text-sm font-normal text-muted-foreground">· {group.items.filter(item => !item.checked).length} pendentes</span></summary>
                  <div className="space-y-2">{group.items.map(renderItem)}</div>
                </details> : <div key={group.id} className="space-y-2">{group.items.map(renderItem)}</div>)}
                {separated && visibleItems.some(item => item.checked) && <details className="rounded-2xl border p-2">
                  <summary className="cursor-pointer p-2 font-semibold">Comprados · {checkedCount}</summary>
                  <div className="space-y-2">{visibleItems.filter(item => item.checked).map(renderItem)}</div>
                </details>}
              </div>
            </SortableContext>
          </DndContext>
          {marketMode && items.length > 0 && !visibleItems.length && <p className="py-5 text-sm text-muted-foreground">Nenhum produto neste filtro.</p>}
        </section>


        {items.length === 0 && (
          marketMode ? (
            <div className="text-center py-16">
              <p className="text-4xl mb-3">🛒</p>
              <p className="text-muted-foreground text-sm">{t("items.empty_market_title")}</p>
              <p className="text-muted-foreground/60 text-xs mt-1">
                {t("items.empty_market_sub")}
              </p>
            </div>
          ) : (
            <EmptyPreList />
          )
        )}

        {/* Item count */}
        {items.length > 0 && (
          <div className="text-center mt-6">
            <p className="text-xs text-muted-foreground">
              {items.length === 1 ? t("items.count_one", { n: items.length }) : t("items.count_other", { n: items.length })}
              {marketMode && ` · ${t("items.checked", { n: checkedCount })}`}
            </p>
          </div>
        )}
      </div>
      {marketMode && <aside className="market-checkout" aria-label="Finalização da compra">
        <div className="min-w-0"><p className="text-xs text-muted-foreground">{checkedCount} comprados</p>
          <p className="font-bold tabular-nums">{checkedCount > 0 && financialTotals.pending === checkedCount ? "Preço pendente" : brl(financialTotals.real)}</p></div>
        <button type="button" disabled={!checkedCount} onClick={() => setCheckoutOpen(true)}
          className="min-h-11 shrink-0 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{t("mode.finish")}</button>
      </aside>}
      <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent>
          <DialogTitle>Conferir compra</DialogTitle>
          <DialogDescription>Os produtos pendentes ficam na sua lista.</DialogDescription>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
            <dt>Supermercado</dt><dd>{market.trim() || "Não informado"}</dd>
            <dt>Total confirmado</dt><dd>{checkedCount > financialTotals.pending ? brl(financialTotals.real) : "Preço pendente"}</dd>
            <dt>Orçamento</dt><dd>{budget > 0 ? brl(budget) : "Não definido"}</dd>
            {budget > 0 && checkedCount > financialTotals.pending && <><dt>{budget < financialTotals.real ? "Valor excedido" : financialTotals.pending ? "Saldo parcial" : "Saldo"}</dt><dd>{brl(Math.abs(budget - financialTotals.real))}</dd></>}
            <dt>Produtos comprados</dt><dd>{checkedCount}</dd>
            <dt>Produtos pendentes</dt><dd>{items.length - checkedCount}</dd>
            <dt>Comprados sem preço</dt><dd>{financialItems.filter(item => item.price === null).length}</dd>
          </dl>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setCheckoutOpen(false)} className="min-h-11 rounded-xl border px-3 text-sm">Continuar compra</button>
            <button type="button" disabled={!checkedCount} onClick={handleFinish} className="min-h-11 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground">Confirmar compra</button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
