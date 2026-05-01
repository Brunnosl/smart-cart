import { useState } from "react";
import { Settings, ShoppingCart, History, X, Moon, Sun, Share2, Copy, MessageCircle } from "lucide-react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { TotalDisplay } from "@/components/TotalDisplay";
import { AddItemForm } from "@/components/AddItemForm";
import { ShoppingItemCard } from "@/components/ShoppingItemCard";
import { SortableItem } from "@/components/SortableItem";
import { SuggestionChips } from "@/components/SuggestionChips";
import { useShoppingList } from "@/hooks/use-shopping-list";
import { useTheme } from "@/hooks/use-theme";
import { finishShopping } from "@/lib/storage";
import { formatListAsText, shareViaWhatsApp, copyToClipboard } from "@/lib/share";
import { useHapticFeedback } from "@/hooks/use-haptic";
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
      { title: "Lista Inteligente — Sua lista de compras" },
      { name: "description", content: "Lista de compras inteligente que soma valores, controla orçamento e sugere itens automaticamente." },
    ],
  }),
});

function HomePage() {
  const {
    items, total, budget, budgetPercent, overBudget,
    suggestions, addItem, removeItem, toggleItem,
    updateItem, setBudget, clearAll, reorderItems, loaded,
  } = useShoppingList();

  const { dark, toggle: toggleTheme } = useTheme();
  const [marketMode, setMarketMode] = useState(false);
  const [showBudgetInput, setShowBudgetInput] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const [showShare, setShowShare] = useState(false);
  const { vibrate } = useHapticFeedback();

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

  const handleShareWhatsApp = () => {
    vibrate(10);
    shareViaWhatsApp(formatListAsText(items, total));
    setShowShare(false);
  };

  const handleCopyText = async () => {
    vibrate(10);
    const ok = await copyToClipboard(formatListAsText(items, total));
    toast(ok ? "Lista copiada!" : "Não foi possível copiar");
    setShowShare(false);
  };

  const checkedCount = items.filter(i => i.checked).length;

  const handleFinish = () => {
    if (items.length === 0) return;
    vibrate(30);
    finishShopping(items);
    clearAll();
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
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background transition-colors duration-300">
      <div className="max-w-lg mx-auto px-4 pb-24">
        {/* Header */}
        <header className="flex items-center justify-between pt-6 pb-2">
          <h1 className="text-xl font-bold text-foreground">
            {marketMode ? "🛒 Modo Mercado" : "Lista Inteligente"}
          </h1>
          <div className="flex items-center gap-1">
            <button
              onClick={() => { toggleTheme(); vibrate(10); }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title={dark ? "Modo claro" : "Modo escuro"}
            >
              {dark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
            <button
              onClick={() => setShowBudgetInput(!showBudgetInput)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
              title="Definir orçamento"
            >
              <Settings className="w-4.5 h-4.5" />
            </button>
            <button
              onClick={() => setShowShare(!showShare)}
              disabled={items.length === 0}
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
              title="Compartilhar lista"
            >
              <Share2 className="w-4.5 h-4.5" />
            </button>
            <Link
              to="/historico"
              className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
            >
              <History className="w-4.5 h-4.5" />
            </Link>
          </div>
        </header>

        {/* Budget Input */}
        {showBudgetInput && (
          <div className="animate-item-enter flex items-center gap-2 mb-4 p-3 rounded-2xl bg-card card-shadow">
            <span className="text-sm text-muted-foreground">Orçamento:</span>
            <input
              type="text"
              inputMode="decimal"
              value={budgetInput || (budget > 0 ? budget.toString() : "")}
              onChange={e => setBudgetInput(e.target.value)}
              placeholder="R$ 0,00"
              className="flex-1 h-9 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm font-semibold"
            />
            <button
              onClick={handleSetBudget}
              className="h-9 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-medium"
            >
              OK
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

        {/* Share Menu */}
        {showShare && items.length > 0 && (
          <div className="animate-item-enter flex items-center gap-2 mb-4 p-3 rounded-2xl bg-card card-shadow">
            <span className="text-sm text-muted-foreground flex-1">Compartilhar:</span>
            <button
              onClick={handleShareWhatsApp}
              className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-success text-success-foreground text-sm font-medium hover:opacity-90 active:scale-95 transition-all"
            >
              <MessageCircle className="w-4 h-4" /> WhatsApp
            </button>
            <button
              onClick={handleCopyText}
              className="flex items-center gap-1.5 h-9 px-3 rounded-xl bg-secondary text-secondary-foreground text-sm font-medium hover:bg-accent active:scale-95 transition-all"
            >
              <Copy className="w-4 h-4" /> Copiar
            </button>
          </div>
        )}
        <TotalDisplay
          total={total}
          budget={budget}
          overBudget={overBudget}
          budgetPercent={budgetPercent}
        />

        {/* Add Item */}
        <div className="mb-4">
          <AddItemForm onAdd={addItem} marketMode={marketMode} />
        </div>

        {/* Mode Toggle & Actions */}
        {items.length > 0 && (
          <div className="flex items-center justify-between mb-4">
            {!marketMode ? (
              <button
                onClick={handleEnterMarket}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 active:scale-95 transition-all shadow-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                Ir para o mercado 🛒
              </button>
            ) : (
              <button
                onClick={handleExitMarket}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-secondary text-secondary-foreground text-sm font-medium hover:bg-accent transition-all"
              >
                ← Voltar à pré-lista
              </button>
            )}

            {marketMode && checkedCount > 0 && (
              <button
                onClick={handleFinish}
                className="px-4 py-2 rounded-full bg-success text-success-foreground text-sm font-medium hover:opacity-90 active:scale-95 transition-all"
              >
                Finalizar ✓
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

        {/* Market mode hint */}
        {marketMode && items.length > 0 && (
          <div className="animate-item-enter mb-4 px-4 py-2.5 rounded-2xl bg-primary/5 border border-primary/10">
            <p className="text-xs text-muted-foreground">
              📝 Preencha preço e quantidade. Marque ✔ ao pegar o item.
            </p>
          </div>
        )}

        {/* Items List */}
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

        {items.length === 0 && (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">{marketMode ? "🛒" : "📝"}</p>
            <p className="text-muted-foreground text-sm">
              {marketMode ? "Nenhum item na lista" : "Sua pré-lista está vazia"}
            </p>
            <p className="text-muted-foreground/60 text-xs mt-1">
              {marketMode ? "Volte e adicione itens primeiro" : "Adicione itens para planejar sua compra"}
            </p>
          </div>
        )}

        {/* Item count */}
        {items.length > 0 && (
          <div className="text-center mt-6">
            <p className="text-xs text-muted-foreground">
              {items.length} {items.length === 1 ? "item" : "itens"}
              {marketMode && ` · ${checkedCount} marcados`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
