import { getPriceInsight } from "@/lib/storage";

interface PriceInsightProps {
  name: string;
  price: number;
}

export function PriceInsight({ name, price }: PriceInsightProps) {
  const insight = getPriceInsight(name, price);
  if (!insight) return null;

  const colors = {
    cheap: "text-success bg-success/10",
    normal: "text-muted-foreground bg-secondary",
    expensive: "text-destructive bg-destructive/10",
  };

  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors[insight.type]}`}>
      {insight.message}
    </span>
  );
}
