import { useState, useRef } from "react";
import { Apple, Beef, Beer, Box, Check, Croissant, Milk, Minus, Plus, Pencil, Snowflake, SprayCan, Trash2, Wheat } from "lucide-react";
import type { ShoppingItem } from "@/lib/storage";
import type { ItemCategory } from "@/lib/categories";
import { getCategoryById, CATEGORIES, inferCategory, normalizeProductName } from "@/lib/categories";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { loadHistory } from "@/lib/storage";
import { useT } from "@/lib/i18n";
import { formatDecimalInput, parseDecimalInput } from "@/lib/number-input";
import { brl, subtotal, UNITS, validQuantity } from "@/lib/shopping-math";

const categoryIcons = { frutas: Apple, carnes: Beef, "laticínios": Milk, padaria: Croissant,
  limpeza: SprayCan, bebidas: Beer, "grãos": Wheat, higiene: SprayCan, frios: Box, congelados: Snowflake, outros: Box };

interface ShoppingItemCardProps {
  item: ShoppingItem;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, updates: Partial<Pick<ShoppingItem, "name" | "price" | "category" | "quantity" | "unit">>) => void;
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
  const cat = getCategoryById(item.category ?? inferCategory(item.name));
  const CategoryIcon = categoryIcons[cat.id];
  const unit = item.unit ?? "un";
  const [editUnit, setEditUnit] = useState(unit);
  const [editQuantity, setEditQuantity] = useState("");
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
    const quantity = editQuantity.trim() ? Number(editQuantity.replace(",", ".")) : null;
    if (!validQuantity(quantity, editUnit)) return;
    onUpdate(item.id, {
      name: trimmed,
      price: parsedPrice,
      category: editCategory,
      quantity,
      unit: editUnit,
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
    const step = unit === "kg" || unit === "l" ? 0.1 : 1;
    const newQty = Math.round(((item.quantity ?? 0) + delta * step) * 1000) / 1000;
    if (!validQuantity(newQty, unit)) return;
    vibrate(8);
    onUpdate(item.id, { quantity: newQty });
  };

  const handleMarketPriceChange = (value: string) => {
    setPriceDraft(value);
    const parsed = parseDecimalInput(value);
    if (!value.trim() || parsed !== null) onUpdate(item.id, { price: parsed });
  };

  const comparable = ["g", "kg", "l", "ml"].includes(unit) && !item.recipeOrigins?.length;
  const lastPurchase = marketMode && comparable ? loadHistory().find(purchase => purchase.items.some(previous =>
    previous.price !== null && previous.unit === unit && !previous.recipeOrigins?.length &&
    normalizeProductName(previous.name) === normalizeProductName(item.name))) : undefined;
  const lastPrice = lastPurchase?.items.find(previous => previous.price !== null && previous.unit === unit &&
    !previous.recipeOrigins?.length && normalizeProductName(previous.name) === normalizeProductName(item.name))?.price;
  const difference = lastPrice != null && item.price != null ? item.price - lastPrice : null;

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
        <div className="flex flex-wrap gap-2">
          <label className="text-sm">Quantidade<input inputMode="decimal" value={editQuantity}
            onChange={event => setEditQuantity(event.target.value)} className="ml-2 w-20 rounded-lg bg-secondary p-2" /></label>
          <label className="text-sm">Unidade<select value={editUnit} onChange={event => {
            const next = UNITS.find(option => option.value === event.target.value);
            if (next) setEditUnit(next.value);
          }} className="ml-2 rounded-lg bg-secondary p-2">{UNITS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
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
              {c.label}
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
          item.checked ? "border border-success/40" : "border border-border"
        } ${justChecked ? "animate-item-check" : ""}`}
      >
        <div className="flex items-center gap-3 px-4 pt-3.5 pb-2">
          <button
            onClick={handleCheck}
            aria-label={item.checked ? t("card.uncheck") : t("card.check")}
            aria-pressed={item.checked}
            className={`size-11 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-200 ${
              item.checked
                ? "bg-success border-success"
                : "border-muted-foreground/30 hover:border-primary"
            }`}
          >
            {item.checked && <Check className="w-4 h-4 text-success-foreground" />}
          </button>


          <CategoryIcon size={18} className="shrink-0 text-primary" aria-hidden="true" />

          <span
            className={`flex-1 min-w-0 break-words text-base font-medium transition-all duration-200 ${
              item.checked ? "line-through text-muted-foreground" : "text-foreground"
            }`}
          >
            <span>{item.name}</span><span className="block text-xs font-normal text-muted-foreground">{item.checked ? "Comprado" : "Pendente"} · {item.price === null ? "Sem preço" : unit}</span>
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
                className="size-11 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-6 text-center text-sm font-bold text-foreground tabular-nums">
                {item.quantity?.toLocaleString("pt-BR") ?? "—"}
              </span>
              <button
                onClick={() => handleQuantityChange(1)}
                aria-label={t("card.qty_plus")}
                className="size-11 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

            </div>

            {/* Price input */}
            <div className="flex-1 min-w-0 relative">
              <input
                ref={priceRef}
                data-market-price
                aria-label={`Preço unitário de ${item.name}`}
                enterKeyHint="next"
                type="text"
                inputMode="decimal"
                value={priceDraft ?? formatDecimalInput(item.price)}
                onBlur={() => setPriceDraft(null)}
                onFocus={event => event.currentTarget.select()}
                onKeyDown={event => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  const fields = Array.from(document.querySelectorAll<HTMLInputElement>("[data-market-price]")).filter(field => field.getClientRects().length > 0);
                  const next = fields[fields.indexOf(event.currentTarget) + 1];
                  if (next) next.focus();
                  else event.currentTarget.blur();
                }}
                onChange={e => handleMarketPriceChange(e.target.value)}
                placeholder="R$"
                className="w-full h-11 px-3 rounded-xl bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-base font-semibold text-right transition-shadow"
              />
            </div>

          </div>
        )}
        {lastPurchase && lastPrice != null && <p className="px-4 pb-3 text-xs text-muted-foreground">
          Último preço: {brl(lastPrice)} por {unit} · {new Date(lastPurchase.date).toLocaleDateString("pt-BR")}
          {lastPurchase.market && ` · ${lastPurchase.market}`}
          {difference !== null && difference !== 0 && ` · ${difference > 0 ? "+" : "−"}${brl(Math.abs(difference))}`}
          {difference !== null && difference !== 0 && lastPrice > 0 && ` (${(difference / lastPrice).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })})`}
        </p>}
      </div>
    );
  }

  // Pre-list mode: simple item card (no price prominent)
  return (
    <div
      className={`animate-item-enter flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-card card-shadow transition-all duration-300 group`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary" title={cat.label}><CategoryIcon size={20} aria-hidden="true" /></span>

      <div className="flex-1 min-w-0 break-words text-base font-medium text-foreground">
        <span>{item.name}</span>
        <p className="text-xs text-muted-foreground">{item.quantity?.toLocaleString("pt-BR") ?? "Quantidade pendente"} {unit} · {cat.label}</p>
        <p className="text-xs text-muted-foreground">{item.price !== null ? `${brl(item.price)} / ${unit}` : item.estimatedPrice != null ? `Estimativa: ${brl(item.estimatedPrice)} / ${unit}` : "Preço pendente"}</p>
        {!!item.recipeOrigins?.length && <p className="text-xs text-muted-foreground">Receita: {[...new Set(item.recipeOrigins.map(origin => origin.recipeTitle))].join(", ")}</p>}
      </div>

      {/* Em telas de toque os botões ficam sempre visíveis; no desktop aparecem no hover */}
      <div className="flex shrink-0 items-center gap-0.5 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-within:opacity-100">

        <button
          onClick={() => {
            setEditName(item.name);
            setEditPrice(formatDecimalInput(item.price));
            setEditCategory(cat.id);
            setEditUnit(unit);
            setEditQuantity(item.quantity?.toLocaleString("pt-BR", { useGrouping: false }) ?? "");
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
