export type ItemCategory = 
  | "frutas" | "carnes" | "laticínios" | "padaria" 
  | "limpeza" | "bebidas" | "grãos" | "higiene" | "frios" | "congelados" | "outros";

export const CATEGORIES: { id: ItemCategory; label: string; emoji: string; color: string }[] = [
  { id: "frutas", label: "Hortifruti", emoji: "🍎", color: "oklch(0.65 0.2 140)" },
  { id: "carnes", label: "Açougue", emoji: "🥩", color: "oklch(0.6 0.2 25)" },
  { id: "laticínios", label: "Laticínios", emoji: "🧀", color: "oklch(0.8 0.15 85)" },
  { id: "padaria", label: "Padaria", emoji: "🍞", color: "oklch(0.72 0.12 70)" },
  { id: "limpeza", label: "Limpeza", emoji: "🧹", color: "oklch(0.6 0.18 260)" },
  { id: "bebidas", label: "Bebidas", emoji: "🥤", color: "oklch(0.55 0.2 200)" },
  { id: "grãos", label: "Mercearia", emoji: "🌾", color: "oklch(0.7 0.1 80)" },
  { id: "higiene", label: "Higiene pessoal", emoji: "🧴", color: "oklch(0.65 0.15 310)" },
  { id: "frios", label: "Frios", emoji: "🧀", color: "oklch(0.7 0.1 80)" },
  { id: "congelados", label: "Congelados", emoji: "❄️", color: "oklch(0.65 0.15 230)" },
  { id: "outros", label: "Outros", emoji: "📦", color: "oklch(0.6 0.03 250)" },
];

export function getCategoryById(id: ItemCategory | undefined) {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

export function normalizeProductName(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
}

export function inferCategory(name: string): ItemCategory {
  const tokens = normalizeProductName(name).split(/[^a-z]+/);
  const rules: [ItemCategory, string[]][] = [
    ["congelados", ["congelado", "congelados", "sorvete"]],
    ["frios", ["presunto", "salame", "mortadela"]],
    ["frutas", ["banana", "maca", "laranja", "tomate", "alface", "cebola", "batata"]],
    ["carnes", ["frango", "carne", "bovina", "suina", "bife"]],
    ["laticínios", ["leite", "queijo", "iogurte", "manteiga"]],
    ["padaria", ["pao", "baguete"]],
    ["limpeza", ["detergente", "desinfetante", "amaciante"]],
    ["bebidas", ["suco", "refrigerante", "cerveja", "vinho"]],
    ["grãos", ["arroz", "feijao", "farinha", "macarrao", "cafe", "acucar", "oleo"]],
    ["higiene", ["shampoo", "sabonete", "desodorante"]],
  ];
  return rules.find(([, words]) => words.some(word => tokens.includes(word)))?.[0] ?? "outros";
}
