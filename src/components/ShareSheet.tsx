import { useEffect, useState } from "react";
import { X, MessageCircle, Copy, Share2 } from "lucide-react";
import { isNativeApp } from "@/lib/native";
import { shareViaWhatsApp, copyToClipboard } from "@/lib/share";
import { useHapticFeedback } from "@/hooks/use-haptic";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";

interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  defaultText: string;
}

export function ShareSheet({ open, onClose, defaultText }: ShareSheetProps) {
  const [text, setText] = useState(defaultText);
  const { vibrate } = useHapticFeedback();
  const { t } = useT();

  useEffect(() => {
    if (open) setText(defaultText);
  }, [open, defaultText]);

  useEffect(() => {
    if (!open) return;
    const onBack = (event: Event) => { event.preventDefault(); onClose(); };
    window.addEventListener("smart-cart-back", onBack);
    return () => window.removeEventListener("smart-cart-back", onBack);
  }, [open, onClose]);

  if (!open) return null;

  const handleWhats = async () => {
    vibrate(10);
    try {
      await shareViaWhatsApp(text);
      onClose();
    } catch { toast.error(t("auth.error")); }
  };

  const handleCopy = async () => {
    vibrate(10);
    const ok = await copyToClipboard(text);
    toast(ok ? t("share.copied") : t("share.copy_fail"));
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
            <h2 className="text-base font-bold text-foreground">{t("share.title")}</h2>
            <p className="text-xs text-muted-foreground">{t("share.subtitle")}</p>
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
            <Copy className="w-4 h-4" /> {t("share.copy")}
          </button>
          <button
            onClick={handleWhats}
            className="flex-1 flex items-center justify-center gap-1.5 h-11 rounded-2xl bg-success text-success-foreground text-sm font-semibold hover:opacity-90 active:scale-95 transition-all"
          >
            <MessageCircle className="w-4 h-4" /> {t("share.whatsapp")}
          </button>
        </div>
        {isNativeApp() && <button className="mt-3 w-full h-11 flex items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground font-medium text-sm" onClick={async () => {
          try {
            const { Share } = await import("@capacitor/share");
            await Share.share({ title: "Smart Cart", text });
            onClose();
          } catch { /* Cancelling the system share sheet keeps the list open. */ }
        }}><Share2 size={18} />{t("mobile.share")}</button>}
      </div>
    </div>
  );
}
