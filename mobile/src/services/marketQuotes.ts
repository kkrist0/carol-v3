import { getSupabaseClient } from "../lib/supabase";

export interface MarketQuoteAsset {
  id: string;
  ticker: string;
  type: string;
  currency: string;
}

export interface MarketQuoteHistoryPoint {
  date: string;
  price: number;
}

export interface MarketQuote {
  assetId: string;
  price: number;
  changePercent: number | null;
  currency: string;
  source: string;
  updatedAt: string;
  history: MarketQuoteHistoryPoint[];
}

export interface MarketQuoteFailure {
  assetId: string;
  reason: string;
}

export interface MarketQuoteResponse {
  quotes: MarketQuote[];
  failures: MarketQuoteFailure[];
}

export async function fetchMarketQuotes(
  assets: MarketQuoteAsset[],
): Promise<MarketQuoteResponse> {
  const { data, error } = await getSupabaseClient()
    .functions
    .invoke<unknown>("market-quotes", { body: { assets } });

  if (error) {
    throw new Error(`Aggiornamento quotazioni non riuscito: ${error.message}`);
  }

  const response = asRecord(data);
  if (!Array.isArray(response.quotes) || !Array.isArray(response.failures)) {
    throw new Error("Il servizio quotazioni ha restituito una risposta non valida.");
  }

  return {
    quotes: response.quotes.map(parseMarketQuote),
    failures: response.failures.map(parseMarketQuoteFailure),
  };
}

function parseMarketQuote(value: unknown): MarketQuote {
  const quote = asRecord(value);
  const history = quote.history;
  const changePercent = quote.changePercent;
  const hasValidChange =
    changePercent === null ||
    (typeof changePercent === "number" && Number.isFinite(changePercent));
  if (
    typeof quote.assetId !== "string" ||
    !quote.assetId ||
    typeof quote.price !== "number" ||
    !Number.isFinite(quote.price) ||
    quote.price <= 0 ||
    !hasValidChange ||
    typeof quote.currency !== "string" ||
    typeof quote.source !== "string" ||
    typeof quote.updatedAt !== "string" ||
    !Array.isArray(history)
  ) {
    throw new Error("Il servizio quotazioni ha restituito dati non validi.");
  }

  return {
    assetId: quote.assetId,
    price: quote.price,
    changePercent,
    currency: quote.currency,
    source: quote.source,
    updatedAt: quote.updatedAt,
    history: history.map(parseHistoryPoint),
  };
}

function parseHistoryPoint(value: unknown): MarketQuoteHistoryPoint {
  const point = asRecord(value);
  if (
    typeof point.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(point.date) ||
    typeof point.price !== "number" ||
    !Number.isFinite(point.price) ||
    point.price <= 0
  ) {
    throw new Error("Lo storico quotazioni ricevuto non è valido.");
  }
  return { date: point.date, price: point.price };
}

function parseMarketQuoteFailure(value: unknown): MarketQuoteFailure {
  const failure = asRecord(value);
  if (typeof failure.assetId !== "string" || typeof failure.reason !== "string") {
    throw new Error("Il servizio quotazioni ha restituito errori non validi.");
  }
  return { assetId: failure.assetId, reason: failure.reason };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
