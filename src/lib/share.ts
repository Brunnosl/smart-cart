import type { ShoppingItem } from "@/lib/storage";
import { getCategoryById } from "@/lib/categories";

export function formatListAsText(items: ShoppingItem[], total: number): string {
  if (items.length === 0) return "Lista vazia";
  const lines: string[] = ["🛒 *Lista de Compras*", ""];

  // group by category
  const byCat = new Map<string, ShoppingItem[]>();
  for (const it of items) {
    const key = it.category || "outros";
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(it);
  }

  for (const [catId, list] of byCat) {
    const cat = getCategoryById(catId as any);
    lines.push(`${cat.emoji} *${cat.label}*`);
    for (const it of list) {
      const qty = it.quantity > 1 ? ` ×${it.quantity}` : "";
      const price = it.price !== null
        ? ` — R$ ${(it.price * it.quantity).toFixed(2).replace(".", ",")}`
        : "";
      lines.push(`• ${it.name}${qty}${price}`);
    }
    lines.push("");
  }

  if (total > 0) {
    lines.push(`💰 *Total: R$ ${total.toFixed(2).replace(".", ",")}*`);
  }
  lines.push("");
  lines.push("_Feito com Lista Inteligente_");
  return lines.join("\n");
}

export function shareViaWhatsApp(text: string) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener");
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}
