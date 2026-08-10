import { useState, useEffect } from "react";
import { Settings, ShoppingCart, History, X, Moon, Sun, Share2, Wallet, Users } from "lucide-react";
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
import { LanguagePicker } from "@/components/LanguagePicker";
import { useShoppingList } from "@/hooks/use-shopping-list";
import { useTheme } from "@/hooks/use-theme";
import { finishShopping, loadCurrentMarket } from "@/lib/storage";
import { formatListAsText } from "@/lib/share";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { useT } from "@/lib/i18n";
import { useProfile } from "@/hooks/use-profile";
import { UserAvatar } from "@/components/UserAvatar";
import { SMART_SPACES_ENABLED } from "@/lib/features";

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
    items, total, budget, budgetPercent, overBudget,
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
  const { vibrate } = useHapticFeedback();

  useEffect(() => { setMarket(loadCurrentMarket()); }, []);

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

  const handleFinish = () => {
    const purchased = items.filter(i => i.checked);
    if (purchased.length === 0) return;
    vibrate(30);
    finishShopping(purchased, market);
    // Itens não marcados continuam na lista para a próxima compra
    replaceItems(items.filter(i => !i.checked));
    setMarket("");
    setMarketMode(false);
  };

  const handleSetBudget = () => {
    const val = parseFloat(budgetInput.replace(",", "."));
    if (!isNaN(val) && val > 0) {
      setBudget(val);
    }
    setShowBudgetInput(false);
    setBudgetInput("");
  };

  const handleEnterMarket = () => {
    vibrate(20);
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
      <div className="max-w-lg mx-auto px-4 pb-24">
        {/* Header */}
        <header className="flex items-start justify-between gap-2 pt-6 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            {signedIn && (
              <UserAvatar url={avatarUrl} name={firstName || email} className="w-9 h-9 text-sm" />
            )}
            <h1 className="flex-1 min-w-0 text-base sm:text-xl font-bold text-foreground leading-tight break-words line-clamp-2">
              {marketMode
                ? t("app.market_mode")
                : firstName
                  ? `${t("app.welcome")} — ${firstName}`
                  : signedIn
                    ? t("app.title")
                    : `${t("app.title")} — ${t("app.tagline")}`}
            </h1>

          </div>


          <div className="flex items-center gap-1">
            <button
              onClick={() => { toggleTheme(); vibrate(10); }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title={dark ? t("header.theme.light") : t("header.theme.dark")}
              aria-label={dark ? t("header.theme.light") : t("header.theme.dark")}
            >
              {dark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
            <LanguagePicker />
            <button
              onClick={() => setShowBudgetInput(!showBudgetInput)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title={t("header.budget")}
              aria-label={t("header.budget")}
            >
              <Wallet className="w-4.5 h-4.5" />
            </button>
            <button
              onClick={openShare}
              disabled={items.length === 0}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
              title={t("header.share")}
              aria-label={t("header.share")}
            >
              <Share2 className="w-4.5 h-4.5" />
            </button>
            {SMART_SPACES_ENABLED && (
              <Link
                to="/spaces"
                className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
                title={t("spaces.header")}
                aria-label={t("spaces.header")}
              >
                <Users className="w-4.5 h-4.5" />
              </Link>
            )}

            <Link
              to="/historico"
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title={t("header.history")}
              aria-label={t("header.history")}
            >
              <History className="w-4.5 h-4.5" />
            </Link>
            <Link
              to="/configuracoes"
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title={t("header.settings")}
              aria-label={t("header.settings")}
            >
              <Settings className="w-4.5 h-4.5" />
            </Link>
          </div>
        </header>


        <OfflineBanner />

        {/* Budget Input */}
        {showBudgetInput && (
          <div className="animate-item-enter flex items-center gap-2 mb-4 p-3 rounded-2xl bg-card card-shadow">
            <span className="text-sm text-muted-foreground">{t("budget.label")}</span>
            <input
              type="text"
              inputMode="decimal"
              value={budgetInput || (budget > 0 ? budget.toString() : "")}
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
          total={total}
          budget={budget}
          overBudget={overBudget}
          budgetPercent={budgetPercent}
        />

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

            {marketMode && checkedCount > 0 && (
              <button
                onClick={handleFinish}
                className="px-4 py-2 rounded-full bg-success text-success-foreground text-sm font-medium hover:opacity-90 active:scale-95 transition-all"
              >
                {t("mode.finish")}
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
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {items.map(item => (
                  <SortableItem key={item.id} id={item.id} disabled={marketMode}>
                    <ShoppingItemCard
                      item={item}
                      onToggle={toggleItem}
                      onRemove={removeItem}
                      onUpdate={updateItem}
                      marketMode={marketMode}
                    />
                  </SortableItem>
                ))}
              </div>
            </SortableContext>
          </DndContext>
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
    </div>
  );
}
