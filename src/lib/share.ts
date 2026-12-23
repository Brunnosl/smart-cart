import type { ShoppingItem } from "@/lib/storage";
import { isNativeApp } from "@/lib/native";
import { subtotal } from "@/lib/shopping-math";

type T = (key: string, vars?: Record<string, string | number>) => string;

export function formatListAsText(items: ShoppingItem[], total: number, t: T): string {
  if (items.length === 0) return t("share.empty");
  const lines: string[] = [t("share.list_title"), ""];

  // group by category
  const byCat = new Map<string, ShoppingItem[]>();
  for (const it of items) {
    const key = it.category || "outros";
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(it);
  }

  const emojis: Record<string, string> = {
    frutas: "🍎", carnes: "🥩", "laticínios": "🧀", padaria: "🍞",
    limpeza: "🧹", bebidas: "🥤", "grãos": "🌾", higiene: "🧴", outros: "📦",
  };

  for (const [catId, list] of byCat) {
    lines.push(`${emojis[catId] || "📦"} *${t(`cat.${catId}`)}*`);
    for (const it of list) {
      const qty = it.quantity !== null && it.quantity !== 1 ? ` ×${it.quantity}` : "";
      const itemTotal = subtotal(it.quantity, it.price);
      const price = itemTotal !== null
        ? ` — R$ ${itemTotal.toFixed(2).replace(".", ",")}`
        : "";
      lines.push(`• ${it.name}${qty}${price}`);
    }
    lines.push("");
  }

  if (total > 0) {
    lines.push(t("share.total", { v: total.toFixed(2).replace(".", ",") }));
  }
  lines.push("");
  lines.push(t("share.footer"));
  return lines.join("\n");
}

export async function shareViaWhatsApp(text: string) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  if (isNativeApp()) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
    return;
  }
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
