import { useT } from "@/lib/i18n";

interface TotalDisplayProps {
  total: number;
  budget: number;
  overBudget: boolean;
  budgetPercent: number;
}

export function TotalDisplay({ total, budget, overBudget, budgetPercent }: TotalDisplayProps) {
  const { t } = useT();

  const getBudgetColor = () => {
    if (budgetPercent >= 100) return "bg-destructive";
    if (budgetPercent >= 75) return "bg-warning";
    return "bg-success";
  };

  const getBudgetMessage = () => {
    if (budgetPercent >= 100) return t("budget.over");
    if (budgetPercent >= 85) return t("budget.almost");
    if (budgetPercent >= 70) return t("budget.warn");
    return null;
  };

  const totalColor = overBudget
    ? "text-destructive"
    : budgetPercent >= 75
    ? "text-warning-foreground"
    : "text-foreground";

  return (
    <div className="total-card text-center py-6">
      <p className="text-sm font-medium text-muted-foreground tracking-wide uppercase mb-1">
        {t("total.label")}
      </p>
      <p className={`text-5xl font-bold tracking-tight transition-colors duration-300 ${totalColor}`}>
        R$ {total.toFixed(2).replace(".", ",")}
      </p>

      {budget > 0 && (
        <div className="mt-4 px-2">
          <div className="relative h-2 w-full rounded-full bg-secondary overflow-hidden">
            <div
              className={`absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out ${getBudgetColor()}`}
              style={{ width: `${Math.min(budgetPercent, 100)}%` }}
            />
          </div>
          <div className="flex justify-between mt-1.5">
            <span className="text-xs text-muted-foreground">
              {t("budget.percent", { p: budgetPercent.toFixed(0) })}
            </span>
            <span className="text-xs text-muted-foreground">
              R$ {budget.toFixed(2).replace(".", ",")}
            </span>
          </div>
          {getBudgetMessage() && (
            <p className={`text-sm font-medium mt-2 ${overBudget ? "text-destructive" : "text-warning-foreground"}`}>
              {getBudgetMessage()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
