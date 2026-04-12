import { useState } from "react";
import { Settings, ShoppingCart, History, X, Moon, Sun } from "lucide-react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { TotalDisplay } from "@/components/TotalDisplay";
import { AddItemForm } from "@/components/AddItemForm";
import { ShoppingItemCard } from "@/components/ShoppingItemCard";
import { SuggestionChips } from "@/components/SuggestionChips";
import { useShoppingList } from "@/hooks/use-shopping-list";
import { useTheme } from "@/hooks/use-theme";
import { finishShopping } from "@/lib/storage";
import { useHapticFeedback } from "@/hooks/use-haptic";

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
    updateItem, setBudget, clearAll, loaded,
  } = useShoppingList();

  const { dark, toggle: toggleTheme } = useTheme();
  const [marketMode, setMarketMode] = useState(false);
  const [showBudgetInput, setShowBudgetInput] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const { vibrate } = useHapticFeedback();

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
          <h1 className="text-xl font-bold text-foreground">Lista Inteligente</h1>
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

        {/* Total */}
        <TotalDisplay
          total={total}
          budget={budget}
          overBudget={overBudget}
          budgetPercent={budgetPercent}
        />

        {/* Add Item */}
        <div className="mb-4">
          <AddItemForm onAdd={addItem} />
        </div>

        {/* Market Mode Toggle */}
        {items.length > 0 && (
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={() => { setMarketMode(!marketMode); vibrate(15); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                marketMode
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              Modo Mercado
            </button>

            {marketMode && items.some(i => i.checked) && (
              <button
                onClick={handleFinish}
                className="px-4 py-2 rounded-full bg-success text-success-foreground text-sm font-medium hover:opacity-90 active:scale-95 transition-all"
              >
                Finalizar compra ✓
              </button>
            )}
          </div>
        )}

        {/* Suggestions */}
        {!marketMode && (
          <div className="mb-4">
            <SuggestionChips
              suggestions={suggestions}
              onAdd={(name) => addItem(name, null)}
            />
          </div>
        )}

        {/* Items List */}
        <div className="space-y-2">
          {items.map(item => (
            <ShoppingItemCard
              key={item.id}
              item={item}
              onToggle={toggleItem}
              onRemove={removeItem}
              onUpdate={updateItem}
              marketMode={marketMode}
            />
          ))}
        </div>

        {items.length === 0 && (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">🛒</p>
            <p className="text-muted-foreground text-sm">
              Sua lista está vazia
            </p>
            <p className="text-muted-foreground/60 text-xs mt-1">
              Adicione itens para começar
            </p>
          </div>
        )}

        {/* Item count */}
        {items.length > 0 && (
          <div className="text-center mt-6">
            <p className="text-xs text-muted-foreground">
              {items.length} {items.length === 1 ? "item" : "itens"}
              {marketMode && ` · ${items.filter(i => i.checked).length} marcados`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
