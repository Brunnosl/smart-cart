import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import type { ShoppingItem } from "@/lib/storage";
import { useHapticFeedback } from "@/hooks/use-haptic";

interface ShoppingItemCardProps {
  item: ShoppingItem;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  marketMode: boolean;
}

export function ShoppingItemCard({ item, onToggle, onRemove, marketMode }: ShoppingItemCardProps) {
  const [justChecked, setJustChecked] = useState(false);
  const { vibrate } = useHapticFeedback();

  const handleCheck = () => {
    if (!marketMode) return;
    vibrate(20);
    setJustChecked(true);
    onToggle(item.id);
    setTimeout(() => setJustChecked(false), 300);
  };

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

      <button
        onClick={() => { vibrate(10); onRemove(item.id); }}
        className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all shrink-0"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
