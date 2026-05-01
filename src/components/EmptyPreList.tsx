import { Plus, GripVertical, ShoppingCart } from "lucide-react";

export function EmptyPreList() {
  return (
    <div className="animate-item-enter mt-4 p-6 rounded-3xl bg-card card-shadow text-center">
      <div className="text-5xl mb-3">📝</div>
      <h2 className="text-lg font-bold text-foreground mb-1">Comece sua pré-lista</h2>
      <p className="text-sm text-muted-foreground mb-5">
        Planeje tudo que precisa antes de ir ao mercado.
      </p>

      <div className="space-y-3 text-left">
        <Step
          icon={<Plus className="w-4 h-4" />}
          title="Adicione itens"
          desc="Digite o nome no campo acima e toque em +."
        />
        <Step
          icon={<GripVertical className="w-4 h-4" />}
          title="Reordene à vontade"
          desc="Arraste pelo ícone ⋮⋮ para organizar a ordem da compra."
        />
        <Step
          icon={<ShoppingCart className="w-4 h-4" />}
          title="Vá para o mercado"
          desc="Ative o Modo Mercado para preencher preços e quantidades."
        />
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
