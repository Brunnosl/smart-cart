import { useState, useRef } from "react";
import { Check, Trash2, Pencil, X, Minus, Plus } from "lucide-react";
import type { ShoppingItem } from "@/lib/storage";
import type { ItemCategory } from "@/lib/categories";
import { getCategoryById, CATEGORIES } from "@/lib/categories";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { PriceInsight } from "@/components/PriceInsight";
import { getSuggestedPrice, getItemPriceStats } from "@/lib/storage";
import { useT } from "@/lib/i18n";
import { formatDecimalInput, parseDecimalInput } from "@/lib/number-input";
import { subtotal } from "@/lib/shopping-math";

interface ShoppingItemCardProps {
  item: ShoppingItem;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, updates: Partial<Pick<ShoppingItem, "name" | "price" | "category" | "quantity">>) => void;
  marketMode: boolean;
}

export function ShoppingItemCard({ item, onToggle, onRemove, onUpdate, marketMode }: ShoppingItemCardProps) {
  const [justChecked, setJustChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(item.name);
  const [editPrice, setEditPrice] = useState(formatDecimalInput(item.price));
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<ItemCategory>(item.category || "outros");
  const { vibrate } = useHapticFeedback();
  const { t } = useT();
  const cat = getCategoryById(item.category);
  const itemTotal = subtotal(item.quantity, item.price);
  const priceRef = useRef<HTMLInputElement>(null);

  const handleCheck = () => {
    if (!marketMode) return;
    vibrate(20);
    setJustChecked(true);
    onToggle(item.id);
    setTimeout(() => setJustChecked(false), 300);
  };

  const handleSaveEdit = () => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    const parsedPrice = parseDecimalInput(editPrice);
    if (editPrice.trim() && parsedPrice === null) return;
    onUpdate(item.id, {
      name: trimmed,
      price: parsedPrice,
      category: editCategory,
    });
    vibrate(10);
    setEditing(false);
  };

  const handleCancelEdit = () => {
    setEditName(item.name);
    setEditPrice(formatDecimalInput(item.price));
    setEditCategory(item.category || "outros");
    setEditing(false);
  };

  const handleQuantityChange = (delta: number) => {
    const newQty = Math.min(999999, Math.max(1, (item.quantity ?? 0) + delta));
    vibrate(8);
    onUpdate(item.id, { quantity: newQty });
  };

  const handleMarketPriceChange = (value: string) => {
    setPriceDraft(value);
    const parsed = parseDecimalInput(value);
    if (!value.trim() || parsed !== null) onUpdate(item.id, { price: parsed });
  };

  // Show suggested price hint in market mode
  const suggestedPrice = marketMode && item.price === null ? getSuggestedPrice(item.name) : null;
  const stats = marketMode ? getItemPriceStats(item.name) : null;

  if (editing) {
    return (
      <div className="animate-item-enter p-3 rounded-2xl bg-card card-shadow space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-secondary text-foreground focus:outline-none text-sm font-medium"
            autoFocus
          />
          <input
            type="text"
            inputMode="decimal"
            value={editPrice}
            onChange={e => setEditPrice(e.target.value)}
            placeholder="R$"
            className="w-20 shrink-0 h-10 px-3 rounded-xl bg-secondary text-foreground focus:outline-none text-sm font-semibold text-right"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => setEditCategory(c.id)}
              className={`text-xs px-2 py-1 rounded-full transition-all ${
                editCategory === c.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              {c.emoji} {t(`cat.${c.id}`)}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={handleCancelEdit}
            className="h-8 px-3 rounded-lg text-sm text-muted-foreground hover:bg-secondary transition-colors"
          >
            {t("card.cancel")}
          </button>
          <button
            onClick={handleSaveEdit}
            className="h-8 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-medium"
          >
            {t("card.save")}
          </button>
        </div>
      </div>
    );
  }

  // Market mode: expanded card with price + quantity inputs
  if (marketMode) {
    return (
      <div
        className={`animate-item-enter rounded-2xl bg-card card-shadow transition-all duration-300 ${
          item.checked ? "opacity-50" : ""
        } ${justChecked ? "animate-item-check" : ""}`}
      >
        <div className="flex items-center gap-3 px-4 pt-3.5 pb-2">
          <button
            onClick={handleCheck}
            aria-label={item.checked ? t("card.uncheck") : t("card.check")}
            aria-pressed={item.checked}
            className={`w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-200 ${
              item.checked
                ? "bg-success border-success"
                : "border-muted-foreground/30 hover:border-primary"
            }`}
          >
            {item.checked && <Check className="w-4 h-4 text-success-foreground" />}
          </button>


          <span className="text-base shrink-0" title={t(`cat.${cat.id}`)}>{cat.emoji}</span>

          <span
            className={`flex-1 min-w-0 break-words text-base font-medium transition-all duration-200 ${
              item.checked ? "line-through text-muted-foreground" : "text-foreground"
            }`}
          >
            {item.name}
          </span>

          {itemTotal !== null && (
            <span className={`shrink-0 text-base font-bold tabular-nums ${
              item.checked ? "text-muted-foreground" : "text-foreground"
            }`}>
              R$ {itemTotal.toFixed(2).replace(".", ",")}
            </span>
          )}
        </div>

        {/* Market mode inputs */}
        {!item.checked && (
          <div className="flex items-center gap-2 px-4 pb-3 pt-1">
            {/* Quantity */}
            <div className="flex items-center gap-1 bg-secondary rounded-xl px-1">
              <button
                onClick={() => handleQuantityChange(-1)}
                aria-label={t("card.qty_minus")}
                className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-sm font-bold text-foreground tabular-nums">
                {item.quantity ?? "—"}
              </span>
              <button
                onClick={() => handleQuantityChange(1)}
                aria-label={t("card.qty_plus")}
                className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

            </div>

            {/* Price input */}
            <div className="flex-1 min-w-0 relative">
              <input
                ref={priceRef}
                type="text"
                inputMode="decimal"
                value={priceDraft ?? formatDecimalInput(item.price)}
                onBlur={() => setPriceDraft(null)}
                onChange={e => handleMarketPriceChange(e.target.value)}
                placeholder={suggestedPrice ? `~R$ ${suggestedPrice.toFixed(2).replace(".", ",")}` : "R$"}
                className="w-full h-8 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm font-semibold text-right transition-shadow"
              />
            </div>

            {/* Price insight */}
            {item.price !== null && item.price > 0 && (
              <PriceInsight name={item.name} price={item.price} />
            )}
          </div>
        )}
      </div>
    );
  }

  // Pre-list mode: simple item card (no price prominent)
  return (
    <div
      className={`animate-item-enter flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-card card-shadow transition-all duration-300 group`}
    >
      <span className="text-base shrink-0" title={t(`cat.${cat.id}`)}>{cat.emoji}</span>

      <span className="flex-1 min-w-0 break-words text-base font-medium text-foreground">
        {item.name}
      </span>

      {item.price !== null && (
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
          R$ {item.price.toFixed(2).replace(".", ",")}
        </span>
      )}

      {item.quantity !== null && item.quantity > 1 && (
        <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground font-medium">
          ×{item.quantity}
        </span>
      )}

      {/* Em telas de toque os botões ficam sempre visíveis; no desktop aparecem no hover */}
      <div className="flex shrink-0 items-center gap-0.5 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-within:opacity-100">

        <button
          onClick={() => {
            setEditName(item.name);
            setEditPrice(formatDecimalInput(item.price));
            setEditCategory(item.category || "outros");
            setEditing(true);
          }}
          aria-label={t("card.edit")}
          className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all shrink-0"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => { vibrate(10); onRemove(item.id); }}
          aria-label={t("card.delete")}
          className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>

      </div>
    </div>
  );
}
