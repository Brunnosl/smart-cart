export const UNITS = [
  { value: "un", label: "unidade", fractional: false },
  { value: "kg", label: "kg", fractional: true },
  { value: "g", label: "g", fractional: true },
  { value: "l", label: "litro", fractional: true },
  { value: "ml", label: "ml", fractional: true },
  { value: "pacote", label: "pacote", fractional: false },
  { value: "caixa", label: "caixa", fractional: false },
] as const;
export type Unit = typeof UNITS[number]["value"];
export const isUnit = (value: unknown): value is Unit => UNITS.some(unit => unit.value === value);
export function validQuantity(value: number | null, unit: Unit): boolean {
  return value === null || (Number.isFinite(value) && value > 0 && value <= 999999.999 &&
    Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001 &&
    (UNITS.find(u => u.value === unit)?.fractional === true || Number.isInteger(value)));
}
export function validPrice(value: number | null): boolean {
  return value === null || (Number.isFinite(value) && value >= 0 && value <= 999999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001);
}
export function subtotal(quantity: number | null | undefined, price: number | null | undefined): number | null {
  if (quantity == null || price == null || !validQuantity(quantity, "kg") || !validPrice(price)) return null;
  const thousandths = BigInt(Math.round(quantity * 1000));
  const cents = BigInt(Math.round(price * 100));
  return Number((thousandths * cents + 500n) / 1000n) / 100;
}
export const brl = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
export function shoppingTotals(items: { quantity: number | null; price: number | null; plannedQuantity?: number | null; estimatedPrice?: number | null }[]) {
  let realCents = 0, estimatedCents = 0, pending = 0;
  for (const item of items) {
    const actual = subtotal(item.quantity, item.price);
    if (actual === null) pending++;
    else realCents += Math.round(actual * 100);
    estimatedCents += Math.round((subtotal(item.plannedQuantity, item.estimatedPrice) ?? 0) * 100);
  }
  return { real: realCents / 100, estimated: estimatedCents / 100, pending };
}
