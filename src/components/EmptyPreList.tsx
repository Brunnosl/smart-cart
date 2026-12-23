import { Plus, GripVertical, ShoppingCart } from "lucide-react";
import { useT } from "@/lib/i18n";

export function EmptyPreList() {
  const { t } = useT();
  return (
    <div className="animate-item-enter mt-4 p-6 rounded-3xl bg-card card-shadow text-center">
      <div className="text-5xl mb-3">📝</div>
      <h2 className="text-lg font-bold text-foreground mb-1">{t("empty.title")}</h2>
      <p className="text-sm text-muted-foreground mb-5">{t("empty.desc")}</p>

      <div className="space-y-3 text-left">
        <Step icon={<Plus className="w-4 h-4" />} title={t("empty.step1.title")} desc={t("empty.step1.desc")} />
        <Step icon={<GripVertical className="w-4 h-4" />} title={t("empty.step2.title")} desc={t("empty.step2.desc")} />
        <Step icon={<ShoppingCart className="w-4 h-4" />} title={t("empty.step3.title")} desc={t("empty.step3.desc")} />
      </div>
    </div>
  );
}

function Step({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-2xl bg-secondary/50">
      <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
}
