import { useState, useRef, useEffect } from "react";
import { Plus } from "lucide-react";
import { parseDecimalInput } from "@/lib/number-input";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { CATEGORIES, type ItemCategory } from "@/lib/categories";
import { useT } from "@/lib/i18n";

interface AddItemFormProps {
  onAdd: (name: string, price: number | null, category?: ItemCategory) => void;
  marketMode?: boolean;
}

export function AddItemForm({ onAdd, marketMode = false }: AddItemFormProps) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<ItemCategory>("outros");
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
    onAdd(trimmed, parsedPrice, category);
    vibrate(15);
    setName("");
    setPrice("");
    setCategory("outros");
    setShowCategories(false);
    nameRef.current?.focus();
  };

  const selectedCat = CATEGORIES.find(c => c.id === category)!;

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
          {selectedCat.emoji}
        </button>

        <div className="flex-1 flex gap-2 min-w-0">
          <input
            ref={nameRef}
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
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
              <span>{cat.emoji}</span>
              {t(`cat.${cat.id}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
