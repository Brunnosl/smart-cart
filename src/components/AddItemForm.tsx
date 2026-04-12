import { useState, useRef, useEffect } from "react";
import { Plus } from "lucide-react";
import { useHapticFeedback } from "@/hooks/use-haptic";

interface AddItemFormProps {
  onAdd: (name: string, price: number | null) => void;
}

export function AddItemForm({ onAdd }: AddItemFormProps) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const { vibrate } = useHapticFeedback();

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedPrice = price ? parseFloat(price.replace(",", ".")) : null;
    onAdd(trimmed, parsedPrice && !isNaN(parsedPrice) ? parsedPrice : null);
    vibrate(15);
    setName("");
    setPrice("");
    nameRef.current?.focus();
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 items-center">
      <div className="flex-1 flex gap-2">
        <input
          ref={nameRef}
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Adicionar item..."
          className="flex-1 h-12 px-4 rounded-2xl bg-card card-shadow border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow text-base"
        />
        <input
          type="text"
          inputMode="decimal"
          value={price}
          onChange={e => setPrice(e.target.value)}
          placeholder="R$"
          className="w-24 h-12 px-4 rounded-2xl bg-card card-shadow border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow text-base text-right font-semibold"
        />
      </div>
      <button
        type="submit"
        disabled={!name.trim()}
        className="h-12 w-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:scale-100"
      >
        <Plus className="w-5 h-5" />
      </button>
    </form>
  );
}
