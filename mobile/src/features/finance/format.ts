import type { FinanceState } from "./model";

const CURRENCY_RATES: Record<string, number> = {
  EUR: 1,
  USD: 1.08,
  CHF: 0.96,
  GBP: 0.85,
};
const CURRENCIES = new Set(Object.keys(CURRENCY_RATES));

export function currencyForState(state: FinanceState): string {
  const currency = state.settings.currency;
  return typeof currency === "string" && CURRENCIES.has(currency) ? currency : "EUR";
}

export function formatMoney(amount: number, currency: string): string {
  const rate = CURRENCY_RATES[currency] ?? 1;
  return formatNativeMoney(amount * rate, currency);
}

export function formatNativeMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatTransactionDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
