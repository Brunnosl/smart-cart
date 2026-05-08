export interface ShoppingItem {
  id: string;
  name: string;
  price: number | null;
  quantity: number;
  checked: boolean;
  category?: import("@/lib/categories").ItemCategory;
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
export function loadItems(): ShoppingItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    const items = raw ? JSON.parse(raw) : [];
    return items.map((i: any) => ({ ...i, quantity: i.quantity || 1 }));
  } catch { return []; }
}

export function saveItems(items: ShoppingItem[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  emitChange();
}

// --- History ---
export function loadHistory(): ShoppingList[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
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
    return raw ? Number(raw) : 0;
  } catch { return 0; }
}

export function saveBudget(budget: number) {
  if (typeof window === "undefined") return;
  localStorage.setItem(BUDGET_KEY, String(budget));
  emitChange();
}

// --- Frequency ---
export function loadFrequency(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(FREQUENCY_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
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
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PRICE_HISTORY_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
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
    return raw ? JSON.parse(raw) : [];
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
  if (!stats || stats.records.length < 2) return null;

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
  const total = items.reduce((sum, i) => sum + (i.price || 0) * i.quantity, 0);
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
    if (i.price !== null) {
      recordPrice(i.name, i.price, i.quantity, marketName);
    }
  });

  saveItems([]);
  if (typeof window !== "undefined") localStorage.removeItem(MARKET_KEY);
  emitChange();
}
