import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ArrowLeft, Trash2, Calendar, TrendingDown } from "lucide-react";
import { loadHistory, saveHistory, type ShoppingList } from "@/lib/storage";

export const Route = createFileRoute("/historico")({
  component: HistoricoPage,
  head: () => ({
    meta: [
      { title: "Histórico — Lista Inteligente" },
      { name: "description", content: "Veja seu histórico de compras e média de gastos." },
    ],
  }),
});

function HistoricoPage() {
  const [history, setHistory] = useState<ShoppingList[]>([]);

  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  const average = history.length > 0
    ? history.reduce((sum, h) => sum + h.total, 0) / history.length
    : 0;

  const handleDelete = (id: string) => {
    const updated = history.filter(h => h.id !== id);
    setHistory(updated);
    saveHistory(updated);
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 pb-12">
        <header className="flex items-center gap-3 pt-6 pb-6">
          <Link
            to="/"
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-xl font-bold text-foreground">Histórico</h1>
        </header>

        {history.length > 0 && (
          <div className="animate-item-enter flex items-center gap-4 p-5 rounded-2xl bg-card card-shadow mb-6">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
              <TrendingDown className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Média por compra</p>
              <p className="text-2xl font-bold text-foreground">
                R$ {average.toFixed(2).replace(".", ",")}
              </p>
            </div>
            <div className="ml-auto text-right">
              <p className="text-xs text-muted-foreground">Total de compras</p>
              <p className="text-lg font-semibold text-foreground">{history.length}</p>
            </div>
          </div>
        )}

        <div className="space-y-3">
          {history.map((list) => (
            <div
              key={list.id}
              className="animate-item-enter p-4 rounded-2xl bg-card card-shadow group"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="w-3.5 h-3.5" />
                  {formatDate(list.date)}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-foreground">
                    R$ {list.total.toFixed(2).replace(".", ",")}
                  </span>
                  <button
                    onClick={() => handleDelete(list.id)}
                    className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.items.map(item => (
                  <span
                    key={item.id}
                    className="text-xs px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground"
                  >
                    {item.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {history.length === 0 && (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">📋</p>
            <p className="text-muted-foreground text-sm">Nenhuma compra finalizada ainda</p>
            <p className="text-muted-foreground/60 text-xs mt-1">
              Finalize uma compra no Modo Mercado
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
