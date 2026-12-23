import { useEffect, useRef, useState } from "react";
import { Store, X } from "lucide-react";
import { saveCurrentMarket, loadMarkets } from "@/lib/storage";
import { useT } from "@/lib/i18n";

interface Props {
  value: string;
  onChange: (v: string) => void;
}

export function MarketBar({ value, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useT();

  useEffect(() => { setRecent(loadMarkets()); }, [editing]);
  useEffect(() => { if (editing) setTimeout(() => inputRef.current?.focus(), 50); }, [editing]);

  const commit = (v: string) => {
    const trimmed = v.trim();
    onChange(trimmed);
    saveCurrentMarket(trimmed);
    setEditing(false);
  };

  if (!editing && !value) {
    return (
      <button
        onClick={() => { setDraft(value); setEditing(true); }}
        className="animate-item-enter mb-3 w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors text-sm"
      >
        <Store className="w-4 h-4" />
        <span>{t("market.ask")} <span className="opacity-60">{t("market.optional")}</span></span>
      </button>
    );
  }

  if (!editing) {
    return (
      <div className="animate-item-enter mb-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-primary/8 border border-primary/15">
        <Store className="w-4 h-4 text-primary shrink-0" />
        <button
          onClick={() => { setDraft(value); setEditing(true); }}
          className="flex-1 text-left text-sm font-medium text-foreground truncate"
        >
          {value}
        </button>
        <button
          onClick={() => commit("")}
          className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          title={t("market.remove")}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="animate-item-enter mb-3 p-3 rounded-xl bg-card card-shadow space-y-2">
      <div className="flex items-center gap-2">
        <Store className="w-4 h-4 text-primary shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") commit(draft); if (e.key === "Escape") setEditing(false); }}
          placeholder={t("market.placeholder")}
          className="flex-1 h-9 px-3 rounded-lg bg-secondary text-foreground placeholder:text-muted-foreground focus:outline-none text-sm"
        />
        <button
          onClick={() => commit(draft)}
          className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-sm font-medium"
        >
          {t("budget.ok")}
        </button>
      </div>
      {recent.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {recent.map((m) => (
            <button
              key={m}
              onClick={() => commit(m)}
              className="text-xs px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground hover:bg-accent transition-colors"
            >
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
