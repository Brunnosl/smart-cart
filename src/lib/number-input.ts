/** Accept a complete non-negative decimal, including Brazilian decimal commas. */
export function parseDecimalInput(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed <= 999999.99 &&
    Math.abs(parsed * 100 - Math.round(parsed * 100)) < 0.000001 ? parsed : null;
}

/** Keep monetary fields readable with a decimal comma after editing or reload. */
export function formatDecimalInput(value: number | null | undefined): string {
  return value == null ? "" : value.toFixed(2).replace(".", ",");
}
