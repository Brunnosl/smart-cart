import { useState } from "react";
import { Check, Trash2, Pencil, X } from "lucide-react";
import type { ShoppingItem } from "@/lib/storage";
import type { ItemCategory } from "@/lib/categories";
import { getCategoryById, CATEGORIES } from "@/lib/categories";
import { useHapticFeedback } from "@/hooks/use-haptic";

interface ShoppingItemCardProps {
  item: ShoppingItem;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, updates: Partial<Pick<ShoppingItem, "name" | "price" | "category">>) => void;
  marketMode: boolean;
}

export function ShoppingItemCard({ item, onToggle, onRemove, onUpdate, marketMode }: ShoppingItemCardProps) {
  const [justChecked, setJustChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(item.name);
  const [editPrice, setEditPrice] = useState(item.price?.toString() || "");
  const [editCategory, setEditCategory] = useState<ItemCategory>(item.category || "outros");
  const { vibrate } = useHapticFeedback();
  const cat = getCategoryById(item.category);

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
    const parsedPrice = editPrice ? parseFloat(editPrice.replace(",", ".")) : null;
    onUpdate(item.id, {
      name: trimmed,
      price: parsedPrice && !isNaN(parsedPrice) ? parsedPrice : null,
      category: editCategory,
    });
    vibrate(10);
    setEditing(false);
  };

  const handleCancelEdit = () => {
    setEditName(item.name);
    setEditPrice(item.price?.toString() || "");
    setEditCategory(item.category || "outros");
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="animate-item-enter p-3 rounded-2xl bg-card card-shadow space-y-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            className="flex-1 h-10 px-3 rounded-xl bg-secondary text-foreground focus:outline-none text-sm font-medium"
            autoFocus
          />
          <input
            type="text"
            inputMode="decimal"
            value={editPrice}
            onChange={e => setEditPrice(e.target.value)}
            placeholder="R$"
            className="w-20 h-10 px-3 rounded-xl bg-secondary text-foreground focus:outline-none text-sm font-semibold text-right"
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
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={handleCancelEdit}
            className="h-8 px-3 rounded-lg text-sm text-muted-foreground hover:bg-secondary transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSaveEdit}
            className="h-8 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-medium"
          >
            Salvar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`animate-item-enter flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-card card-shadow transition-all duration-300 group ${
        item.checked ? "opacity-50" : ""
      } ${justChecked ? "animate-item-check" : ""}`}
    >
      {marketMode && (
        <button
          onClick={handleCheck}
          className={`w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-200 ${
            item.checked
              ? "bg-success border-success"
              : "border-muted-foreground/30 hover:border-primary"
          }`}
        >
          {item.checked && <Check className="w-4 h-4 text-success-foreground" />}
        </button>
      )}

      <span className="text-base shrink-0" title={cat.label}>{cat.emoji}</span>

      <span
        className={`flex-1 text-base font-medium transition-all duration-200 ${
          item.checked ? "line-through text-muted-foreground" : "text-foreground"
        }`}
      >
        {item.name}
      </span>

      {item.price !== null && (
        <span className={`text-base font-bold tabular-nums ${
          item.checked ? "text-muted-foreground" : "text-foreground"
        }`}>
          R$ {item.price.toFixed(2).replace(".", ",")}
        </span>
      )}

      {!marketMode && (
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            onClick={() => setEditing(true)}
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => { vibrate(10); onRemove(item.id); }}
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
