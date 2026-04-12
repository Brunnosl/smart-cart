export interface ShoppingItem {
  id: string;
  name: string;
  price: number | null;
  checked: boolean;
  category?: import("@/lib/categories").ItemCategory;
}

export interface ShoppingList {
  id: string;
  date: string;
  items: ShoppingItem[];
  total: number;
}

const ITEMS_KEY = "lista-inteligente-items";
const HISTORY_KEY = "lista-inteligente-history";
const BUDGET_KEY = "lista-inteligente-budget";
const FREQUENCY_KEY = "lista-inteligente-frequency";

export function loadItems(): ShoppingItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function saveItems(items: ShoppingItem[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
}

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
}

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
}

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

export function finishShopping(items: ShoppingItem[]) {
  const total = items.reduce((sum, i) => sum + (i.price || 0), 0);
  const list: ShoppingList = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    items: [...items],
    total,
  };
  const history = loadHistory();
  history.unshift(list);
  saveHistory(history);
  items.forEach(i => recordItemFrequency(i.name));
  saveItems([]);
}
