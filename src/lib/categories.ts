export type ItemCategory = 
  | "frutas" | "carnes" | "laticínios" | "padaria" 
  | "limpeza" | "bebidas" | "grãos" | "higiene" | "outros";

export const CATEGORIES: { id: ItemCategory; label: string; emoji: string; color: string }[] = [
  { id: "frutas", label: "Frutas", emoji: "🍎", color: "oklch(0.65 0.2 140)" },
  { id: "carnes", label: "Carnes", emoji: "🥩", color: "oklch(0.6 0.2 25)" },
  { id: "laticínios", label: "Laticínios", emoji: "🧀", color: "oklch(0.8 0.15 85)" },
  { id: "padaria", label: "Padaria", emoji: "🍞", color: "oklch(0.72 0.12 70)" },
  { id: "limpeza", label: "Limpeza", emoji: "🧹", color: "oklch(0.6 0.18 260)" },
  { id: "bebidas", label: "Bebidas", emoji: "🥤", color: "oklch(0.55 0.2 200)" },
  { id: "grãos", label: "Grãos", emoji: "🌾", color: "oklch(0.7 0.1 80)" },
  { id: "higiene", label: "Higiene", emoji: "🧴", color: "oklch(0.65 0.15 310)" },
  { id: "outros", label: "Outros", emoji: "📦", color: "oklch(0.6 0.03 250)" },
];

export function getCategoryById(id: ItemCategory | undefined) {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}
