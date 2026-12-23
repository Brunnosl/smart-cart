import { getItemPriceStats } from "@/lib/storage";
import { useT } from "@/lib/i18n";

interface PriceInsightProps {
  name: string;
  price: number;
}

export function PriceInsight({ name, price }: PriceInsightProps) {
  const { t } = useT();
  const stats = getItemPriceStats(name);
  if (!stats || stats.records.length < 2 || stats.avg <= 0) return null;

  const diff = ((price - stats.avg) / stats.avg) * 100;
  let type: "cheap" | "normal" | "expensive" = "normal";
  let message = t("insight.normal");
  if (diff > 15) {
    type = "expensive";
    message = t("insight.expensive", { p: diff.toFixed(0) });
  } else if (diff < -10) {
    type = "cheap";
    message = t("insight.cheap", { p: diff.toFixed(0) });
  }

  const colors = {
    cheap: "text-success bg-success/10",
    normal: "text-muted-foreground bg-secondary",
    expensive: "text-destructive bg-destructive/10",
  };

  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors[type]}`}>
      {message}
    </span>
  );
}
