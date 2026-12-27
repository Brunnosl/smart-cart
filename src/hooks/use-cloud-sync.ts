import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ShoppingItem, ShoppingList, PriceRecord } from "@/lib/storage";
import type { Json } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/use-auth";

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
const OWNER_KEY = "lista-inteligente-data-owner";
const TRANSITION_KEY = "lista-inteligente-owner-transition";
const RAW_BACKUP_PREFIX = "lista-inteligente-account-raw-";

type RawStorage = Record<string, string | null>;

function snapshotRaw(): RawStorage {
  return Object.fromEntries(ALL_KEYS.map(key => [key, localStorage.getItem(key)]));
}

function parseRaw(value: unknown): RawStorage {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Backup local inválido.");
  const record = value as Record<string, unknown>;
  if (ALL_KEYS.some(key => !Object.hasOwn(record, key) || (record[key] !== null && typeof record[key] !== "string"))) {
    throw new Error("Backup local incompleto.");
  }
  return Object.fromEntries(ALL_KEYS.map(key => [key, record[key] as string | null]));
}

function restoreRaw(raw: RawStorage) {
  for (const key of ALL_KEYS) {
    if (raw[key] === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw[key]);
  }
}

function recoverTransition() {
  const stored = localStorage.getItem(TRANSITION_KEY);
  if (!stored) return;
  const journal: unknown = JSON.parse(stored);
  if (!journal || typeof journal !== "object" || Array.isArray(journal)) throw new Error("Transição local inválida.");
  const record = journal as Record<string, unknown>;
  if ((record.previousOwner !== null && typeof record.previousOwner !== "string") ||
      typeof record.nextOwner !== "string") throw new Error("Transição local inválida.");
  const raw = parseRaw(record.raw);
  if (localStorage.getItem(OWNER_KEY) !== record.nextOwner) {
    restoreRaw(raw);
    if (record.previousOwner === null) localStorage.removeItem(OWNER_KEY);
    else localStorage.setItem(OWNER_KEY, record.previousOwner as string);
  }
  localStorage.removeItem(TRANSITION_KEY);
}

function transitionOwner(previousOwner: string | null, nextOwner: string, change: () => void) {
  localStorage.setItem(TRANSITION_KEY, JSON.stringify({ previousOwner, nextOwner, raw: snapshotRaw() }));
  change();
  localStorage.setItem(OWNER_KEY, nextOwner);
  localStorage.removeItem(TRANSITION_KEY);
}

function backupOwner(owner: string) {
  localStorage.setItem(RAW_BACKUP_PREFIX + owner, JSON.stringify(snapshotRaw()));
  localStorage.setItem('lista-inteligente-account-' + owner, JSON.stringify(snapshotLocal()));
}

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
  items: ShoppingItem[];
  history: ShoppingList[];
  price_history: Record<string, PriceRecord[]>;
  frequency: Record<string, number>;
  markets: string[];
  current_market: string | null;
  budget: number;
  lang: string;
  updated_at: string;
};

function snapshotLocal(): Omit<CloudRow, "updated_at"> {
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

function cloudPayload(data: Omit<CloudRow, "updated_at">) {
  return { ...data, items: data.items as unknown as Json, history: data.history as unknown as Json,
    price_history: data.price_history as unknown as Json };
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
  const out: Record<string, number> = Object.assign(Object.create(null), a || {});
  for (const [k, v] of Object.entries(b || {})) out[k] = Math.max(out[k] || 0, v);
  return out;
}
function mergePriceHistory(a: Record<string, PriceRecord[]>, b: Record<string, PriceRecord[]>) {
  const out: Record<string, PriceRecord[]> = Object.assign(Object.create(null), a || {});
  for (const [k, arr] of Object.entries((b || {}) as Record<string, PriceRecord[]>)) {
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

export const CloudSyncContext = createContext({
  syncing: false, lastSyncAt: null as number | null, signedIn: false,
  syncError: false,
  syncConflict: false,
  preparedOwner: null as string | null,
  resolveConflict: (_choice: 'local' | 'cloud') => {},
});

export function useCloudSync() {
  return useContext(CloudSyncContext);
}

/** Only the root provider runs the synchronization engine. */
export function useCloudSyncEngine() {
  const { user, ready } = useAuth();
  const userId = user?.id;
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState(false);
  const [syncConflict, setSyncConflict] = useState(false);
  const [preparedOwner, setPreparedOwner] = useState<string | null>(null);

  useEffect(() => {
    setPreparedOwner(null);
    setLastSyncAt(null);
    setSyncError(false);
    setSyncing(false);
    setSyncConflict(false);
    if (!ready) return;
    if (!userId) {
      try {
        recoverTransition();
        const owner = localStorage.getItem(OWNER_KEY);
        if (owner && owner !== 'guest') {
          backupOwner(owner);
          transitionOwner(owner, 'guest', () => {
            for (const key of ALL_KEYS) localStorage.removeItem(key);
          });
          window.dispatchEvent(new Event('cloud-sync-applied'));
        }
      } catch { setSyncError(true); }
      return;
    }
    let cancelled = false;
    let initialized = false;
    let running = false;
    let applying = false;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let accountPrepared = false;
    let conflicted = false;
    let cloudVersion: string | null = null;
    const versionKey = 'lista-inteligente-version-' + userId;
    const dirtyKey = 'lista-inteligente-pending-' + userId;
    const notify = () => {
      applying = true;
      window.dispatchEvent(new Event('cloud-sync-applied'));
      const lang = readString(STORAGE_KEYS.lang);
      if (['pt', 'en', 'es'].includes(lang)) {
        window.dispatchEvent(new CustomEvent('lang-change', { detail: lang }));
      }
      applying = false;
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void sync(); }, 800);
    };
    const changed = () => {
      if (applying || localStorage.getItem('lista-inteligente-data-owner') !== userId) return;
      revision++;
      localStorage.setItem(dirtyKey, '1');
      setLastSyncAt(null);
      schedule();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || ALL_KEYS.includes(event.key)) changed();
    };
    async function sync() {
      if (cancelled || running || conflicted) return;
      if (accountPrepared && localStorage.getItem('lista-inteligente-data-owner') !== userId) return;
      running = true;
      setSyncing(true);
      setSyncError(false);
      try {
        // Keep each account's local work separate when sharing a browser.
        if (!accountPrepared) {
          recoverTransition();
          const backupPrefix = 'lista-inteligente-account-';
          const previousOwner = localStorage.getItem(OWNER_KEY);
          if (previousOwner !== userId) {
            if (previousOwner && previousOwner !== 'guest') {
              backupOwner(previousOwner);
            } else {
              const unclaimed = snapshotRaw();
              if (Object.values(unclaimed).some(value => value !== null)) {
                let index = 1;
                let key = 'lista-inteligente-unclaimed-' + index;
                while (localStorage.getItem(key) !== null) {
                  index += 1;
                  key = 'lista-inteligente-unclaimed-' + index;
                }
                localStorage.setItem(key, JSON.stringify(unclaimed));
              }
            }
            const rawBackup = localStorage.getItem(RAW_BACKUP_PREFIX + userId);
            const savedRaw = rawBackup === null ? null : parseRaw(JSON.parse(rawBackup));
            const saved = savedRaw ? null : readJSON<CloudRow | null>(backupPrefix + userId, null);
            transitionOwner(previousOwner, userId!, () => {
              if (savedRaw) restoreRaw(savedRaw);
              else if (saved) applyToLocal(saved);
              else for (const key of ALL_KEYS) localStorage.removeItem(key);
            });
            notify();
          } else {
            localStorage.setItem(OWNER_KEY, userId!);
          }
          accountPrepared = true;
          setPreparedOwner(userId!);
        }
        if (!initialized) {
          const { data: rawData, error } = await supabase.from('user_data')
            .select('*').eq('user_id', userId!).maybeSingle();
          if (cancelled || localStorage.getItem('lista-inteligente-data-owner') !== userId) return;
          if (error) throw error;
          const data = rawData as unknown as CloudRow | null;
          cloudVersion = data?.updated_at ?? null;
          const savedVersion = localStorage.getItem(versionKey);
          if (data && localStorage.getItem(dirtyKey) && savedVersion && savedVersion !== data.updated_at) {
            conflicted = true;
            setSyncConflict(true);
            return;
          }
          const firstSyncDone = localStorage.getItem(FIRST_SYNC_FLAG + '-' + userId);
          if (data && !firstSyncDone) {
            const local = snapshotLocal();
            const merged = {
              items: mergeArraysById(local.items, data.items || []),
              history: mergeArraysById(local.history, data.history || [])
                .sort((a, b) => b.date.localeCompare(a.date)),
              price_history: mergePriceHistory(data.price_history, local.price_history),
              frequency: mergeFreq(data.frequency, local.frequency),
              markets: mergeMarkets(local.markets, (data.markets as string[]) || []),
              current_market: local.current_market || data.current_market || null,
              budget: local.budget || Number(data.budget) || 0,
              lang: readString(STORAGE_KEYS.lang) || data.lang || 'pt',
            };
            applyToLocal({ ...merged, updated_at: data.updated_at });
            localStorage.setItem(dirtyKey, '1');
            notify();
          } else if (data && !localStorage.getItem(dirtyKey)) {
            applyToLocal(data);
            notify();
          } else if (!data) {
            localStorage.setItem(dirtyKey, '1');
          }
          initialized = true;
        }
        const sentRevision = revision;
        if (localStorage.getItem(dirtyKey)) {
          const payload = cloudPayload(snapshotLocal());
          // Compare-and-swap: another device's newer version must not be overwritten.
          const result = cloudVersion
            ? await supabase.from('user_data').update(payload).eq('user_id', userId!)
                .eq('updated_at', cloudVersion).select('updated_at').maybeSingle()
            : await supabase.from('user_data').insert({ user_id: userId!, ...payload })
                .select('updated_at').maybeSingle();
          if (cancelled || localStorage.getItem('lista-inteligente-data-owner') !== userId) return;
          if (result.error?.code === '23505' || (!result.error && !result.data)) {
            conflicted = true;
            setSyncConflict(true);
            return;
          }
          if (result.error) throw result.error;
          cloudVersion = result.data!.updated_at;
          if (revision === sentRevision) localStorage.removeItem(dirtyKey);
        }
        if (cancelled) return;
        if (cloudVersion) localStorage.setItem(versionKey, cloudVersion);
        localStorage.setItem(FIRST_SYNC_FLAG + '-' + userId, '1');
        if (revision === sentRevision) setLastSyncAt(Date.now());
        else schedule();
      } catch {
        if (!cancelled) setSyncError(true);
      } finally {
        running = false;
        if (!cancelled) setSyncing(false);
      }
    }
    const resolve = async (event: Event) => {
      const choice = (event as CustomEvent).detail;
      if (!conflicted || running || !['local', 'cloud'].includes(choice)) return;
      running = true;
      setSyncing(true);
      const before = revision;
      try {
        const { data, error } = await supabase.from('user_data').select('*').eq('user_id', userId!).maybeSingle();
        if (cancelled || localStorage.getItem('lista-inteligente-data-owner') !== userId) return;
        if (error) throw error;
        // Do not discard an edit made while the user was choosing a version.
        if (before !== revision) return;
        localStorage.setItem('lista-inteligente-conflict-backup-' + userId,
          JSON.stringify({ local: snapshotLocal(), cloud: data, savedAt: new Date().toISOString() }));
        cloudVersion = data?.updated_at ?? null;
        if (choice === 'cloud' && data) {
          applyToLocal(data as unknown as CloudRow);
          localStorage.removeItem(dirtyKey);
          notify();
        } else localStorage.setItem(dirtyKey, '1');
        initialized = true;
        conflicted = false;
        setSyncConflict(false);
        if (cloudVersion) localStorage.setItem(versionKey, cloudVersion);
        schedule();
      } catch { if (!cancelled) setSyncError(true); }
      finally { running = false; if (!cancelled) setSyncing(false); }
    };
    window.addEventListener('resolve-sync-conflict', resolve);
    window.addEventListener('storage', onStorage);
    window.addEventListener('local-data-changed', changed);
    window.addEventListener('lang-change', changed);
    window.addEventListener('online', schedule);
    void sync();
    return () => {
      cancelled = true;
      window.removeEventListener('resolve-sync-conflict', resolve);
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('local-data-changed', changed);
      window.removeEventListener('lang-change', changed);
      window.removeEventListener('online', schedule);
    };
  }, [ready, userId]);

  return { syncing, lastSyncAt, signedIn: !!user, syncError, syncConflict, preparedOwner,
    resolveConflict: (choice: 'local' | 'cloud') => window.dispatchEvent(new CustomEvent('resolve-sync-conflict', { detail: choice })),
  };
}
