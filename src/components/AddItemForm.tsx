import { useState, useRef, useEffect } from "react";
import { Plus, Tags } from "lucide-react";
import { parseDecimalInput } from "@/lib/number-input";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { CATEGORIES, inferCategory, normalizeProductName, type ItemCategory } from "@/lib/categories";
import { loadHistory, loadItems } from "@/lib/storage";
import type { Unit } from "@/lib/shopping-math";
import { useT } from "@/lib/i18n";

interface AddItemFormProps {
  onAdd: (name: string, price: number | null, category?: ItemCategory, plannedQuantity?: number | null, unit?: Unit) => void;
  marketMode?: boolean;
}

export function AddItemForm({ onAdd, marketMode = false }: AddItemFormProps) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<ItemCategory>();
  const [unit, setUnit] = useState<Unit>("un");
  const [showCategories, setShowCategories] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const { vibrate } = useHapticFeedback();
  const { t } = useT();

  useEffect(() => {
    // Keep the mobile keyboard closed until the user chooses to add an item.
    if (window.matchMedia("(hover: hover) and (min-width: 768px)").matches) nameRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedPrice = marketMode ? parseDecimalInput(price) : null;
    if (marketMode && price.trim() && parsedPrice === null) return;
    const previous = [...loadItems(), ...loadHistory().flatMap(purchase => purchase.items)]
      .find(item => normalizeProductName(item.name) === normalizeProductName(trimmed));
    onAdd(trimmed, parsedPrice, category ?? previous?.category ?? inferCategory(trimmed), null, previous?.unit ?? unit);
    vibrate(15);
    setName("");
    setPrice("");
    setCategory(undefined);
    setUnit("un");
    setShowCategories(false);
    nameRef.current?.focus();
  };

  const search = normalizeProductName(name);
  const suggestions = search.length < 2 ? [] : Array.from(new Map(
    [...loadHistory().flatMap(purchase => purchase.items).reverse(), ...loadItems()]
      .filter(item => normalizeProductName(item.name).includes(search))
      .map(item => [normalizeProductName(item.name), item]),
  ).values()).slice(0, 5);

  return (
    <div className="space-y-2">
      <form onSubmit={handleSubmit} className="flex gap-2 items-center">
        <button
          type="button"
          onClick={() => setShowCategories(!showCategories)}
          className="h-12 w-12 rounded-2xl bg-card card-shadow flex items-center justify-center shrink-0 text-lg hover:scale-105 active:scale-95 transition-transform"
          title={t("add.category")}
          aria-label={t("add.category")}
        >
          <Tags size={20} aria-hidden="true" />
        </button>

        <div className="flex-1 flex gap-2 min-w-0">
          <input
            ref={nameRef}
            type="text"
            value={name}
            onChange={e => { setName(e.target.value); setUnit("un"); }}
            placeholder={t("add.placeholder")}
            className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-card card-shadow border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow text-base"
          />
          {marketMode && (
            <input
              type="text"
              inputMode="decimal"
              value={price}
              onChange={e => setPrice(e.target.value)}
              placeholder="R$"
              className="w-20 shrink-0 h-12 px-3 rounded-2xl bg-card card-shadow border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow text-base text-right font-semibold"
            />
          )}
        </div>
        <button
          type="submit"
          disabled={!name.trim()}
          aria-label={t("add.submit")}
          className="h-12 w-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:scale-100"
        >
          <Plus className="w-5 h-5" />
        </button>

      </form>
      {suggestions.length > 0 && <ul aria-label="Sugestões do histórico" className="divide-y rounded-xl border bg-card">
        {suggestions.map(item => <li key={item.id}>
          <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm" onClick={() => {
            setName(item.name);
            setCategory(item.category ?? inferCategory(item.name));
            setUnit(item.unit ?? "un");
            nameRef.current?.focus();
          }}><span className="min-w-0 break-words">{item.name}</span><span className="shrink-0 text-muted-foreground">{item.unit ?? "un"}</span></button>
        </li>)}
      </ul>}

      {showCategories && (
        <div className="animate-item-enter flex flex-wrap gap-1.5 p-3 rounded-2xl bg-card card-shadow">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => { setCategory(cat.id); setShowCategories(false); vibrate(10); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                category === cat.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-accent"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
