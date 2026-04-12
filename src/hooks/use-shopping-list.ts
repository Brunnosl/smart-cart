import { useState, useCallback, useEffect } from "react";
import type { ShoppingItem } from "@/lib/storage";
import {
  loadItems, saveItems, loadBudget, saveBudget,
  getSuggestions, recordItemFrequency,
} from "@/lib/storage";

export function useShoppingList() {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [budget, setBudgetState] = useState(0);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setItems(loadItems());
    setBudgetState(loadBudget());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    saveItems(items);
    setSuggestions(getSuggestions(items));
  }, [items, loaded]);

  const total = items.reduce((sum, i) => sum + (i.price || 0), 0);
  const budgetPercent = budget > 0 ? Math.min((total / budget) * 100, 100) : 0;
  const overBudget = budget > 0 && total > budget;

  const addItem = useCallback((name: string, price: number | null) => {
    const item: ShoppingItem = {
      id: crypto.randomUUID(),
      name,
      price,
      checked: false,
    };
    recordItemFrequency(name);
    setItems(prev => [item, ...prev]);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
  }, []);

  const toggleItem = useCallback((id: string) => {
    setItems(prev => prev.map(i => i.id === id ? { ...i, checked: !i.checked } : i));
  }, []);

  const setBudget = useCallback((val: number) => {
    setBudgetState(val);
    saveBudget(val);
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  return {
    items, total, budget, budgetPercent, overBudget,
    suggestions, addItem, removeItem, toggleItem,
    setBudget, clearAll, loaded,
  };
}
