import { isUnit, shoppingTotals, validPrice, validQuantity } from "@/lib/shopping-math";
import type { Unit } from "@/lib/shopping-math";

export interface ShoppingItem {
  id: string;
  name: string;
  price: number | null;
  quantity: number | null;
  plannedQuantity?: number | null;
  estimatedPrice?: number | null;
  unit?: Unit;
  checked: boolean;
  category?: import("@/lib/categories").ItemCategory;
  recipeOrigins?: { recipeId: string; recipeTitle: string; recipeIngredientId: string; requiredQuantity: number | null; unit: string }[];
  generationReference?: string;
}

export function addGeneratedItems(items: ShoppingItem[], generationReference: string): number {
  const current = loadItems();
  if (current.some(item => item.generationReference === generationReference)) return 0;
  saveItems([...items.map(item => ({ ...item, generationReference })), ...current]);
  return items.length;
}

export interface ShoppingList {
  id: string;
  date: string;
  items: ShoppingItem[];
  total: number;
  market?: string;
}

export interface PriceRecord {
  date: string;
  price: number;
  quantity: number;
  market?: string;
}

const ITEMS_KEY = "lista-inteligente-items";
const HISTORY_KEY = "lista-inteligente-history";
const BUDGET_KEY = "lista-inteligente-budget";
const FREQUENCY_KEY = "lista-inteligente-frequency";
const PRICE_HISTORY_KEY = "lista-inteligente-price-history";
const MARKET_KEY = "lista-inteligente-current-market";
const MARKETS_KEY = "lista-inteligente-markets";

function emitChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("local-data-changed"));
  }
}

// --- Items ---
function normalizeItems(items: unknown): ShoppingItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter((i): i is ShoppingItem =>
    i !== null && typeof i === "object" && typeof i.id === "string" && typeof i.name === "string"
  ).map(i => {
    const unit = isUnit(i.unit) ? i.unit : "un";
    const quantity = i.quantity === null ? null : typeof i.quantity === "number" && validQuantity(i.quantity, unit) ? i.quantity : 1;
    return {
      ...i, unit, quantity,
      price: typeof i.price === "number" && validPrice(i.price) ? i.price : null,
      plannedQuantity: i.plannedQuantity === null ? null : typeof i.plannedQuantity === "number" && validQuantity(i.plannedQuantity, unit) ? i.plannedQuantity : quantity,
      estimatedPrice: typeof i.estimatedPrice === "number" && validPrice(i.estimatedPrice) ? i.estimatedPrice : null,
      checked: i.checked === true,
    };
  });
}

export function loadItems(): ShoppingItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    const items: unknown = raw ? JSON.parse(raw) : [];
    return normalizeItems(items);
  } catch { return []; }
}

export function saveItems(items: ShoppingItem[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(items);
  if (localStorage.getItem(ITEMS_KEY) === serialized) return;
  localStorage.setItem(ITEMS_KEY, serialized);
  emitChange();
}

// --- History ---
export function loadHistory(): ShoppingList[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const history: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(history)) return [];
    return history.filter(h => h && typeof h.id === "string" && typeof h.date === "string" && Number.isFinite(Date.parse(h.date)) && Array.isArray(h.items))
      .map(h => ({ ...h, items: normalizeItems(h.items),
        total: typeof h.total === "number" && Number.isFinite(h.total) && h.total >= 0 ? h.total : shoppingTotals(normalizeItems(h.items)).real,
        market: typeof h.market === "string" ? h.market : undefined }));
  } catch { return []; }
}

export function saveHistory(history: ShoppingList[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  emitChange();
}

// --- Budget ---
export function loadBudget(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(BUDGET_KEY);
    const budget = raw ? Number(raw) : 0;
    return Number.isFinite(budget) && budget >= 0 ? budget : 0;
  } catch { return 0; }
}

export function saveBudget(budget: number) {
  if (typeof window === "undefined") return;
  localStorage.setItem(BUDGET_KEY, String(budget));
  emitChange();
}

// --- Frequency ---
export function loadFrequency(): Record<string, number> {
  const empty = () => Object.create(null) as Record<string, number>;
  if (typeof window === "undefined") return empty();
  try {
    const raw = localStorage.getItem(FREQUENCY_KEY);
    const data: unknown = raw ? JSON.parse(raw) : {};
    if (!data || typeof data !== "object" || Array.isArray(data)) return empty();
    return Object.assign(empty(), Object.fromEntries(Object.entries(data).filter(([, count]) => typeof count === "number" && Number.isFinite(count) && count >= 0)));
  } catch { return empty(); }
}

export function saveFrequency(freq: Record<string, number>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(FREQUENCY_KEY, JSON.stringify(freq));
  emitChange();
}

export function recordItemFrequency(name: string) {
  const freq = loadFrequency();
  const key = name.toLowerCase().trim();
  freq[key] = (freq[key] || 0) + 1;
  saveFrequency(freq);
}

export function getSuggestions(currentItems: ShoppingItem[]): string[] {
  const freq = loadFrequency();
  const currentNames = new Set(currentItems.map(i => i.name.toLowerCase().trim()));
  return Object.entries(freq)
    .filter(([name]) => !currentNames.has(name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name.charAt(0).toUpperCase() + name.slice(1));
}

// --- Price History ---
export function loadPriceHistory(): Record<string, PriceRecord[]> {
  const empty = () => Object.create(null) as Record<string, PriceRecord[]>;
  if (typeof window === "undefined") return empty();
  try {
    const raw = localStorage.getItem(PRICE_HISTORY_KEY);
    const data: unknown = raw ? JSON.parse(raw) : {};
    if (!data || typeof data !== "object" || Array.isArray(data)) return empty();
    return Object.assign(empty(), Object.fromEntries(Object.entries(data).filter(([, rows]) => Array.isArray(rows))
      .map(([name, rows]) => [name, rows.filter((r: PriceRecord) => r && typeof r.date === "string" && Number.isFinite(Date.parse(r.date)) &&
        typeof r.price === "number" && validPrice(r.price) && typeof r.quantity === "number" && validQuantity(r.quantity, "kg"))])));
  } catch { return empty(); }
}

export function savePriceHistory(history: Record<string, PriceRecord[]>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PRICE_HISTORY_KEY, JSON.stringify(history));
  emitChange();
}

export function recordPrice(name: string, price: number, quantity: number, market?: string) {
  const history = loadPriceHistory();
  const key = name.toLowerCase().trim();
  if (!history[key]) history[key] = [];
  history[key].push({
    date: new Date().toISOString(),
    price,
    quantity,
    market: market?.trim() || undefined,
  });
  // Keep last 50 records per item
  if (history[key].length > 50) history[key] = history[key].slice(-50);
  savePriceHistory(history);
}

// --- Current market (in-progress shopping) ---
export function loadCurrentMarket(): string {
  if (typeof window === "undefined") return "";
  try { return localStorage.getItem(MARKET_KEY) || ""; } catch { return ""; }
}
export function saveCurrentMarket(name: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(MARKET_KEY, name);
  emitChange();
  if (name.trim()) {
    const list = loadMarkets();
    const norm = name.trim();
    const next = [norm, ...list.filter(m => m.toLowerCase() !== norm.toLowerCase())].slice(0, 10);
    localStorage.setItem(MARKETS_KEY, JSON.stringify(next));
    emitChange();
  }
}
export function loadMarkets(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(MARKETS_KEY);
    const markets: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(markets) ? markets.filter((m): m is string => typeof m === "string" && !!m.trim()) : [];
  } catch { return []; }
}

export function getItemPriceStats(name: string) {
  const history = loadPriceHistory();
  const key = name.toLowerCase().trim();
  const records = history[key] || [];
  if (records.length === 0) return null;

  const prices = records.map(r => r.price);
  const avg = prices.reduce((s, p) => s + p, 0) / prices.length;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const lastPrice = prices[prices.length - 1];
  const commonQty = getMostCommonQuantity(records);

  return { avg, min, max, lastPrice, commonQty, records };
}

function getMostCommonQuantity(records: PriceRecord[]): number {
  const freq: Record<number, number> = {};
  for (const r of records) {
    freq[r.quantity] = (freq[r.quantity] || 0) + 1;
  }
  let maxCount = 0;
  let mostCommon = 1;
  for (const [qty, count] of Object.entries(freq)) {
    if (count > maxCount) {
      maxCount = count;
      mostCommon = Number(qty);
    }
  }
  return mostCommon;
}

export function getSuggestedPrice(name: string): number | null {
  const stats = getItemPriceStats(name);
  if (!stats) return null;
  return Math.round(stats.avg * 100) / 100;
}

export function getPriceInsight(name: string, currentPrice: number): { type: "cheap" | "normal" | "expensive"; message: string } | null {
  const stats = getItemPriceStats(name);
  if (!stats || stats.records.length < 2 || stats.avg <= 0) return null;

  const diff = ((currentPrice - stats.avg) / stats.avg) * 100;

  if (diff > 15) {
    return { type: "expensive", message: `Acima do normal (+${diff.toFixed(0)}%) 👀` };
  } else if (diff < -10) {
    return { type: "cheap", message: `Bom preço! (${diff.toFixed(0)}%) 💰` };
  }
  return { type: "normal", message: "Preço dentro da média" };
}

// --- Finish Shopping ---
export function finishShopping(items: ShoppingItem[], market?: string) {
  if (items.length === 0) return;
  const total = shoppingTotals(items).real;
  const marketName = market?.trim() || undefined;
  const list: ShoppingList = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    items: [...items],
    total,
    market: marketName,
  };
  const history = loadHistory();
  history.unshift(list);
  saveHistory(history);

  // Record price history for each item (frequency was already recorded on add)
  items.forEach(i => {
    if (i.price !== null && i.quantity !== null) {
      recordPrice(i.name, i.price, i.quantity, marketName);
    }
  });

  const purchasedIds = new Set(items.map(item => item.id));
  saveItems(loadItems().filter(item => !purchasedIds.has(item.id)));
  if (typeof window !== "undefined") localStorage.removeItem(MARKET_KEY);
  emitChange();
}
