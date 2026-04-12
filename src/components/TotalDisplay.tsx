interface TotalDisplayProps {
  total: number;
  budget: number;
  overBudget: boolean;
  budgetPercent: number;
}

export function TotalDisplay({ total, budget, overBudget, budgetPercent }: TotalDisplayProps) {
  const getBudgetColor = () => {
    if (budgetPercent >= 100) return "bg-destructive";
    if (budgetPercent >= 75) return "bg-warning";
    return "bg-success";
  };

  const getBudgetMessage = () => {
    if (budgetPercent >= 100) return "Passou do orçamento 😬";
    if (budgetPercent >= 85) return "Tá chegando no limite 👀";
    if (budgetPercent >= 70) return "Atenção ao orçamento";
    return null;
  };

  const totalColor = overBudget
    ? "text-destructive"
    : budgetPercent >= 75
    ? "text-warning-foreground"
    : "text-foreground";

  return (
    <div className="text-center py-6">
      <p className="text-sm font-medium text-muted-foreground tracking-wide uppercase mb-1">
        Total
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
              {budgetPercent.toFixed(0)}% do orçamento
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
