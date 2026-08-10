import { useState, useCallback, useEffect } from "react";
import type { ShoppingItem } from "@/lib/storage";
import type { ItemCategory } from "@/lib/categories";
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
    const reload = () => {
      setItems(loadItems());
      setBudgetState(loadBudget());
    };
    window.addEventListener("cloud-sync-applied", reload);
    return () => window.removeEventListener("cloud-sync-applied", reload);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    saveItems(items);
    setSuggestions(getSuggestions(items));
  }, [items, loaded]);

  const total = items.reduce((sum, i) => sum + (i.price || 0) * i.quantity, 0);
  const budgetPercent = budget > 0 ? Math.min((total / budget) * 100, 100) : 0;
  const overBudget = budget > 0 && total > budget;

  const addItem = useCallback((name: string, price: number | null, category?: ItemCategory) => {
    const item: ShoppingItem = {
      id: crypto.randomUUID(),
      name,
      price,
      quantity: 1,
      checked: false,
      category,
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

  const updateItem = useCallback((id: string, updates: Partial<Pick<ShoppingItem, "name" | "price" | "category" | "quantity">>) => {
    setItems(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
  }, []);

  const setBudget = useCallback((val: number) => {
    setBudgetState(val);
    saveBudget(val);
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  /** Substitui a lista (usado ao finalizar: mantém o que não foi comprado) */
  const replaceItems = useCallback((next: ShoppingItem[]) => {
    setItems(next);
  }, []);


  const reorderItems = useCallback((fromId: string, toId: string) => {
    setItems(prev => {
      const fromIdx = prev.findIndex(i => i.id === fromId);
      const toIdx = prev.findIndex(i => i.id === toId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  return {
    items, total, budget, budgetPercent, overBudget,
    suggestions, addItem, removeItem, toggleItem,
    updateItem, setBudget, clearAll, replaceItems, reorderItems, loaded,
  };
}
