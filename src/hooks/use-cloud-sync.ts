import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useT, type Lang } from "@/lib/i18n";

const STORAGE_KEYS = {
  items: "lista-inteligente-items",
  history: "lista-inteligente-history",
  budget: "lista-inteligente-budget",
  frequency: "lista-inteligente-frequency",
  priceHistory: "lista-inteligente-price-history",
  market: "lista-inteligente-current-market",
  markets: "lista-inteligente-markets",
  lang: "lista-inteligente-lang",
};

const ALL_KEYS = Object.values(STORAGE_KEYS);
const FIRST_SYNC_FLAG = "lista-inteligente-first-sync-done";

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}

function readNumber(key: string): number {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
}

function readString(key: string): string {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}

type CloudRow = {
  items: any;
  history: any;
  price_history: any;
  frequency: any;
  markets: any;
  current_market: string | null;
  budget: number;
  lang: string;
  updated_at: string;
};

function snapshotLocal() {
  return {
    items: readJSON(STORAGE_KEYS.items, []),
    history: readJSON(STORAGE_KEYS.history, []),
    price_history: readJSON(STORAGE_KEYS.priceHistory, {}),
    frequency: readJSON(STORAGE_KEYS.frequency, {}),
    markets: readJSON(STORAGE_KEYS.markets, []),
    current_market: readString(STORAGE_KEYS.market) || null,
    budget: readNumber(STORAGE_KEYS.budget),
    lang: readString(STORAGE_KEYS.lang) || "pt",
  };
}

function applyToLocal(data: CloudRow) {
  localStorage.setItem(STORAGE_KEYS.items, JSON.stringify(data.items ?? []));
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(data.history ?? []));
  localStorage.setItem(STORAGE_KEYS.priceHistory, JSON.stringify(data.price_history ?? {}));
  localStorage.setItem(STORAGE_KEYS.frequency, JSON.stringify(data.frequency ?? {}));
  localStorage.setItem(STORAGE_KEYS.markets, JSON.stringify(data.markets ?? []));
  if (data.current_market) localStorage.setItem(STORAGE_KEYS.market, data.current_market);
  else localStorage.removeItem(STORAGE_KEYS.market);
  localStorage.setItem(STORAGE_KEYS.budget, String(data.budget ?? 0));
  if (data.lang) localStorage.setItem(STORAGE_KEYS.lang, data.lang);
}

// Merge helpers
function mergeArraysById<T extends { id?: string }>(local: T[], cloud: T[]): T[] {
  const map = new Map<string, T>();
  for (const x of cloud || []) if (x?.id) map.set(x.id, x);
  for (const x of local || []) if (x?.id) map.set(x.id, x); // local wins on conflict
  return Array.from(map.values());
}
function mergeFreq(a: Record<string, number>, b: Record<string, number>) {
  const out: Record<string, number> = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) out[k] = Math.max(out[k] || 0, v);
  return out;
}
function mergePriceHistory(a: any, b: any) {
  const out: Record<string, any[]> = { ...(a || {}) };
  for (const [k, arr] of Object.entries((b || {}) as Record<string, any[]>)) {
    const existing = out[k] || [];
    const seen = new Set(existing.map((r) => `${r.date}|${r.price}|${r.quantity}|${r.market || ""}`));
    for (const r of arr) {
      const key = `${r.date}|${r.price}|${r.quantity}|${r.market || ""}`;
      if (!seen.has(key)) { existing.push(r); seen.add(key); }
    }
    existing.sort((x, y) => (x.date > y.date ? 1 : -1));
    out[k] = existing.slice(-50);
  }
  return out;
}
function mergeMarkets(a: string[], b: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of [...(a || []), ...(b || [])]) {
    const k = m.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(m); }
  }
  return out.slice(0, 10);
}

export function useCloudSync() {
  const { user, ready } = useAuth();
  const { setLang } = useT();
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const pushTimer = useRef<number | null>(null);

  // Initial pull + first-time merge on login
  useEffect(() => {
    if (!ready || !user) return;
    let cancelled = false;
    (async () => {
      setSyncing(true);
      const { data, error } = await supabase
        .from("user_data")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (cancelled) return;
      const firstSyncDone = localStorage.getItem(`${FIRST_SYNC_FLAG}-${user.id}`);

      if (!error && data) {
        const local = snapshotLocal();
        if (!firstSyncDone) {
          // Merge local → cloud
          const merged = {
            items: mergeArraysById(local.items as any[], (data.items as any[]) || []),
            history: mergeArraysById(local.history as any[], (data.history as any[]) || []),
            price_history: mergePriceHistory(data.price_history, local.price_history),
            frequency: mergeFreq(data.frequency as any, local.frequency as any),
            markets: mergeMarkets(local.markets as string[], (data.markets as string[]) || []),
            current_market: local.current_market || data.current_market || null,
            budget: local.budget || Number(data.budget) || 0,
            lang: local.lang || data.lang || "pt",
          };
          await supabase.from("user_data").upsert({ user_id: user.id, ...merged });
          applyToLocal({ ...merged, updated_at: new Date().toISOString() } as CloudRow);
          localStorage.setItem(`${FIRST_SYNC_FLAG}-${user.id}`, "1");
        } else {
          applyToLocal(data as CloudRow);
        }
        if (data.lang) setLang(data.lang as Lang);
        // Notify app to reload from storage
        window.dispatchEvent(new Event("cloud-sync-applied"));
        setLastSyncAt(Date.now());
      }
      setSyncing(false);
    })();
    return () => { cancelled = true; };
  }, [ready, user?.id]);

  // Listen to local storage changes & push (debounced)
  useEffect(() => {
    if (!user) return;
    const schedulePush = () => {
      if (pushTimer.current) window.clearTimeout(pushTimer.current);
      pushTimer.current = window.setTimeout(async () => {
        setSyncing(true);
        const local = snapshotLocal();
        await supabase.from("user_data").upsert({ user_id: user.id, ...local });
        setSyncing(false);
        setLastSyncAt(Date.now());
      }, 800) as unknown as number;
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key && ALL_KEYS.includes(e.key)) schedulePush();
    };
    const onLocal = () => schedulePush();
    window.addEventListener("storage", onStorage);
    window.addEventListener("local-data-changed", onLocal);
    window.addEventListener("lang-change", onLocal);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("local-data-changed", onLocal);
      window.removeEventListener("lang-change", onLocal);
      if (pushTimer.current) window.clearTimeout(pushTimer.current);
    };
  }, [user?.id]);

  return { syncing, lastSyncAt, signedIn: !!user };
}
