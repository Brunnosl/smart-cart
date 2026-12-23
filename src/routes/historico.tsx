import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ArrowLeft, Trash2, Calendar, TrendingDown, TrendingUp, ChevronDown, ChevronUp, Store } from "lucide-react";
import { loadHistory, saveHistory, getItemPriceStats, type ShoppingList } from "@/lib/storage";
import { getCategoryById } from "@/lib/categories";
import { useT, getDateLocale } from "@/lib/i18n";

export const Route = createFileRoute("/historico")({
  component: HistoricoPage,
  head: () => ({
    meta: [
      { title: "Histórico — Lista Inteligente" },
      { name: "description", content: "Veja seu histórico de compras finalizadas, compare preços por item e mercado, e acompanhe a média e o total dos seus gastos." },
      { property: "og:title", content: "Histórico de compras — Lista Inteligente" },
      { property: "og:description", content: "Histórico de compras finalizadas, comparação de preços por mercado, gasto médio e total." },
      { property: "og:url", content: "https://cartsmart.lovable.app/historico" },
      { name: "twitter:title", content: "Histórico de compras — Lista Inteligente" },
      { name: "twitter:description", content: "Histórico de compras finalizadas, comparação de preços por mercado, gasto médio e total." },
    ],
    links: [
      { rel: "canonical", href: "https://cartsmart.lovable.app/historico" },
    ],
  }),
});


function HistoricoPage() {
  const [history, setHistory] = useState<ShoppingList[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const { t, lang } = useT();

  useEffect(() => {
    const reload = () => setHistory(loadHistory());
    reload();
    window.addEventListener("cloud-sync-applied", reload);
    return () => window.removeEventListener("cloud-sync-applied", reload);
  }, []);

  const average = history.length > 0
    ? history.reduce((sum, h) => sum + h.total, 0) / history.length
    : 0;

  const totalSpent = history.reduce((sum, h) => sum + h.total, 0);

  const handleDelete = (id: string) => {
    const updated = history.filter(h => h.id !== id);
    setHistory(updated);
    saveHistory(updated);
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(getDateLocale(lang), { day: "2-digit", month: "short", year: "numeric" });
  };

  const toggleExpand = (id: string) => {
    setExpandedId(prev => prev === id ? null : id);
    setSelectedItem(null);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 pb-12">
        <header className="flex items-center gap-3 pt-6 pb-6">
          <Link
            to="/"
            aria-label={t("nav.back_home")}
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <h1 className="text-xl font-bold text-foreground">{t("history.title")}</h1>
        </header>

        {/* Summary stats */}
        {history.length > 0 && (
          <section aria-labelledby="hist-summary" className="animate-item-enter grid grid-cols-2 gap-3 mb-6">
            <h2 id="hist-summary" className="sr-only">{t("history.summary")}</h2>
            <div className="p-4 rounded-2xl bg-card card-shadow">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                  <TrendingDown className="w-4 h-4 text-primary" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("history.avg")}</p>
              <p className="text-xl font-bold text-foreground">
                R$ {average.toFixed(2).replace(".", ",")}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-card card-shadow">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-full bg-success/10 flex items-center justify-center">
                  <TrendingUp className="w-4 h-4 text-success" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("history.total_spent")}</p>
              <p className="text-xl font-bold text-foreground">
                R$ {totalSpent.toFixed(2).replace(".", ",")}
              </p>
            </div>
            <div className="col-span-2 p-3 rounded-2xl bg-secondary/50 text-center">
              <p className="text-xs text-muted-foreground">
                {history.length === 1 ? t("history.count_one", { n: history.length }) : t("history.count_other", { n: history.length })}
              </p>
            </div>
          </section>
        )}

        {/* History list */}
        <section aria-labelledby="hist-list">
          <h2 id="hist-list" className="sr-only">{t("history.lists")}</h2>
          <div className="space-y-3">

          {history.map((list) => (
            <div
              key={list.id}
              className="animate-item-enter rounded-2xl bg-card card-shadow overflow-hidden"
            >
              {/* Header */}
              <button
                onClick={() => toggleExpand(list.id)}
                className="w-full flex items-center justify-between p-4 hover:bg-secondary/30 transition-colors"
              >
                <div className="flex flex-col items-start gap-1 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5" />
                    {formatDate(list.date)}
                  </div>
                  {list.market && (
                    <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                      <Store className="w-3 h-3" />
                      {list.market}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-foreground">
                    R$ {list.total.toFixed(2).replace(".", ",")}
                  </span>
                  {expandedId === list.id ? (
                    <ChevronUp className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
              </button>

              {/* Item chips (collapsed) */}
              {expandedId !== list.id && (
                <div className="flex flex-wrap gap-1.5 px-4 pb-3">
                  {list.items.slice(0, 6).map(item => {
                    const cat = getCategoryById(item.category);
                    return (
                      <span
                        key={item.id}
                        className="text-xs px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground"
                      >
                        {cat.emoji} {item.name}
                      </span>
                    );
                  })}
                  {list.items.length > 6 && (
                    <span className="text-xs px-2.5 py-1 rounded-full bg-secondary text-muted-foreground">
                      +{list.items.length - 6}
                    </span>
                  )}
                </div>
              )}

              {/* Expanded item details */}
              {expandedId === list.id && (
                <div className="animate-item-enter border-t border-secondary">
                  <div className="divide-y divide-secondary/50">
                    {list.items.map(item => {
                      const cat = getCategoryById(item.category);
                      const qty = item.quantity || 1;
                      const isSelected = selectedItem === item.name;

                      return (
                        <div key={item.id}>
                          <button
                            onClick={() => setSelectedItem(isSelected ? null : item.name)}
                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-secondary/20 transition-colors"
                          >
                            <span className="text-sm shrink-0">{cat.emoji}</span>
                            <span className="flex-1 text-left text-sm font-medium text-foreground">
                              {item.name}
                            </span>
                            {qty > 1 && (
                              <span className="text-xs text-muted-foreground">×{qty}</span>
                            )}
                            {item.price !== null && (
                              <span className="text-sm font-semibold text-foreground tabular-nums">
                                R$ {(item.price * qty).toFixed(2).replace(".", ",")}
                              </span>
                            )}
                          </button>

                          {/* Price history for selected item */}
                          {isSelected && <PriceHistoryPanel name={item.name} />}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex justify-end p-3">
                    <button
                      onClick={() => handleDelete(list.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                    >
                      <Trash2 className="w-3 h-3" />
                      {t("history.delete")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          </div>
        </section>


        {history.length === 0 && (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">📋</p>
            <p className="text-muted-foreground text-sm">{t("history.empty_title")}</p>
            <p className="text-muted-foreground/60 text-xs mt-1">
              {t("history.empty_sub")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function PriceHistoryPanel({ name }: { name: string }) {
  const stats = getItemPriceStats(name);
  const { t, lang } = useT();

  if (!stats) {
    return (
      <div className="px-4 pb-3">
        <p className="text-xs text-muted-foreground italic">{t("history.price.none")}</p>
      </div>
    );
  }

  const formatDateShort = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(getDateLocale(lang), { day: "2-digit", month: "short" });
  };

  const lastRecords = stats.records.slice(-5).reverse();
  const trend = stats.records.length >= 2
    ? stats.records[stats.records.length - 1].price - stats.records[stats.records.length - 2].price
    : 0;

  return (
    <div className="animate-item-enter mx-4 mb-3 p-3 rounded-xl bg-secondary/50 space-y-2">
      <p className="text-xs font-semibold text-foreground">{t("history.price.title")}</p>

      <div className="flex gap-3">
        <div className="flex-1 text-center">
          <p className="text-xs text-muted-foreground">{t("history.price.avg")}</p>
          <p className="text-sm font-bold text-foreground">
            R$ {stats.avg.toFixed(2).replace(".", ",")}
          </p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-xs text-success">{t("history.price.min")}</p>
          <p className="text-sm font-bold text-success">
            R$ {stats.min.toFixed(2).replace(".", ",")}
          </p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-xs text-destructive">{t("history.price.max")}</p>
          <p className="text-sm font-bold text-destructive">
            R$ {stats.max.toFixed(2).replace(".", ",")}
          </p>
        </div>
      </div>

      {trend !== 0 && (
        <div className={`text-xs font-medium px-2 py-1 rounded-lg ${
          trend > 0 ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"
        }`}>
          {trend > 0 ? t("history.price.up") : t("history.price.down")}
        </div>
      )}

      <div className="space-y-1">
        {lastRecords.map((r, i) => (
          <div key={i} className="flex justify-between items-center text-xs gap-2">
            <span className="text-muted-foreground shrink-0">{formatDateShort(r.date)}</span>
            {r.market && (
              <span className="flex-1 truncate text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary text-center">
                {r.market}
              </span>
            )}
            <span className="font-semibold text-foreground tabular-nums shrink-0">
              R$ {r.price.toFixed(2).replace(".", ",")}
              {r.quantity > 1 && <span className="text-muted-foreground ml-1">×{r.quantity}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
