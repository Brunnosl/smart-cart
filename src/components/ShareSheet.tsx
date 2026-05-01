import { useEffect, useState } from "react";
import { X, MessageCircle, Copy } from "lucide-react";
import { shareViaWhatsApp, copyToClipboard } from "@/lib/share";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { toast } from "sonner";

interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  defaultText: string;
}

export function ShareSheet({ open, onClose, defaultText }: ShareSheetProps) {
  const [text, setText] = useState(defaultText);
  const { vibrate } = useHapticFeedback();

  useEffect(() => {
    if (open) setText(defaultText);
  }, [open, defaultText]);

  if (!open) return null;

  const handleWhats = () => {
    vibrate(10);
    shareViaWhatsApp(text);
    onClose();
  };

  const handleCopy = async () => {
    vibrate(10);
    const ok = await copyToClipboard(text);
    toast(ok ? "Lista copiada!" : "Não foi possível copiar");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm animate-item-enter"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-card rounded-t-3xl sm:rounded-3xl p-5 card-shadow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Compartilhar lista</h2>
            <p className="text-xs text-muted-foreground">Edite o texto antes de enviar</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          className="w-full p-3 rounded-2xl bg-secondary text-foreground text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
        />

        <div className="flex gap-2 mt-3">
          <button
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-1.5 h-11 rounded-2xl bg-secondary text-secondary-foreground text-sm font-medium hover:bg-accent active:scale-95 transition-all"
          >
            <Copy className="w-4 h-4" /> Copiar
          </button>
          <button
            onClick={handleWhats}
            className="flex-1 flex items-center justify-center gap-1.5 h-11 rounded-2xl bg-success text-success-foreground text-sm font-semibold hover:opacity-90 active:scale-95 transition-all"
          >
            <MessageCircle className="w-4 h-4" /> WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}
