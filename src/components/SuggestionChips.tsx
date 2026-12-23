import { useT } from "@/lib/i18n";

interface SuggestionChipsProps {
  suggestions: string[];
  onAdd: (name: string) => void;
}

export function SuggestionChips({ suggestions, onAdd }: SuggestionChipsProps) {
  const { t } = useT();
  if (suggestions.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{t("suggestions.title")}</p>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((s, i) => (
          <button
            key={s}
            onClick={() => onAdd(s)}
            className="animate-chip-enter px-3.5 py-1.5 rounded-full bg-secondary text-secondary-foreground text-sm font-medium hover:bg-primary hover:text-primary-foreground active:scale-95 transition-all"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            + {s}
          </button>
        ))}
      </div>
    </div>
  );
}
