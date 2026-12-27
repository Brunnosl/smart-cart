import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, CookingPot, ReceiptText, ShoppingCart, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useShoppingList } from "@/hooks/use-shopping-list";
import { loadHistory, type ShoppingList } from "@/lib/storage";
import { brl } from "@/lib/shopping-math";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/inicio")({ component: Overview });

function Overview() {
  const { items, loaded } = useShoppingList();
  const [recent, setRecent] = useState<ShoppingList[]>([]);
  useEffect(() => {
    const reload = () => setRecent(loadHistory().slice(0, 3));
    reload();
    window.addEventListener("cloud-sync-applied", reload);
    return () => window.removeEventListener("cloud-sync-applied", reload);
  }, []);
  return <section className="mx-auto max-w-4xl px-4 pb-28 pt-8 sm:px-8">
    <header className="mb-8 flex items-center gap-3">
      <div className="app-logo"><ShoppingCart size={23} /></div>
      <p className="app-wordmark">Smart Cart<span>.</span></p>
    </header>
    <h1 className="mb-5 text-3xl font-bold tracking-tight">Início</h1>
    <div className="grid gap-4 sm:grid-cols-2">
      <Link to="/" className="rounded-3xl bg-primary p-6 text-primary-foreground">
        <ShoppingCart aria-hidden="true" />
        <h2 className="mt-6 text-xl font-semibold">Minha lista</h2>
        {loaded ? <p>{items.length} {items.length === 1 ? "produto" : "produtos"}</p> : <Skeleton className="mt-2 h-4 w-24" />}
        <span className="mt-4 inline-flex items-center gap-2 font-medium">Abrir compras <ArrowUpRight size={17} /></span>
      </Link>
      <Link to="/receitas" className="rounded-3xl border bg-card p-6">
        <CookingPot className="text-primary" aria-hidden="true" />
        <h2 className="mt-6 text-xl font-semibold">Receitas</h2>
        <p className="text-muted-foreground">Encontre uma receita e leve os ingredientes para a lista.</p>
      </Link>
      <Link to="/planejador" className="rounded-3xl border border-primary/20 bg-primary/10 p-6 sm:col-span-2">
        <Sparkles className="text-primary" aria-hidden="true" />
        <h2 className="mt-5 text-xl font-semibold">Não sei o que comprar</h2>
        <p className="text-muted-foreground">Responda algumas perguntas e receba um cardápio personalizado.</p>
        <span className="mt-4 inline-flex items-center gap-2 font-medium text-primary">Planejar compras <ArrowUpRight size={17} /></span>
      </Link>
    </div>
    <section className="mt-8 rounded-3xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Compras recentes</h2>
        <Link to="/historico" className="text-sm font-semibold text-primary">Ver histórico</Link>
      </div>
      {recent.length ? <ul className="mt-3 divide-y">{recent.map(purchase => <li key={purchase.id} className="flex items-center justify-between gap-3 py-3">
        <ReceiptText size={20} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{purchase.market || "Compra"}</p>
          <p className="text-sm text-muted-foreground">{new Date(purchase.date).toLocaleDateString("pt-BR")}</p></div>
        <span className="font-semibold tabular-nums">{purchase.items.some(item => item.price !== null) ? brl(purchase.total) : "Preço pendente"}</span>
      </li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Suas compras finalizadas aparecerão aqui.</p>}
    </section>
  </section>;
}
