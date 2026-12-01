import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const coinIds: Record<string, string> = {
  ADA: "cardano",
  BNB: "binancecoin",
  BTC: "bitcoin",
  DOGE: "dogecoin",
  DOT: "polkadot",
  ETH: "ethereum",
  LTC: "litecoin",
  SOL: "solana",
  XRP: "ripple",
};

const yahooSymbols: Record<string, string> = {
  EIMI: "EIMI.L",
  SWDA: "SWDA.MI",
  VALL: "VALL-ETFP.MI",
  VFEA: "VFEA.MI",
  VHVE: "VHVE.MI",
  VHYL: "VHYL.MI",
  VUSA: "VUSA.MI",
  VWCE: "VWCE.MI",
  VWRL: "VWRL.MI",
  XEON: "XEON.MI",
};

interface QuoteAsset {
  id: string;
  ticker: string;
  type: string;
  currency: string;
}

interface QuoteHistoryPoint {
  date: string;
  price: number;
}

interface QuoteResult {
  assetId: string;
  price: number;
  changePercent: number | null;
  currency: string;
  source: string;
  updatedAt: string;
  history: QuoteHistoryPoint[];
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Metodo non supportato." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!authorization) {
    return jsonResponse({ error: "Autenticazione richiesta." }, 401);
  }
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse({ error: "Configurazione Supabase non disponibile." }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData.user) {
    return jsonResponse({ error: "Sessione non valida o scaduta." }, 401);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Corpo della richiesta non valido." }, 400);
  }

  const body = asRecord(payload);
  if (!Array.isArray(body.assets) || body.assets.length < 1 || body.assets.length > 20) {
    return jsonResponse({ error: "Invia da 1 a 20 strumenti per richiesta." }, 400);
  }

  const assets = body.assets.map(parseAsset);
  if (assets.some((asset) => asset === null)) {
    return jsonResponse({ error: "Uno o più strumenti non sono validi." }, 400);
  }

  const validAssets = assets.filter((asset): asset is QuoteAsset => asset !== null);
  const quotes: QuoteResult[] = [];
  const failures: { assetId: string; reason: string }[] = [];
  const cryptoAssets = validAssets.filter((asset) =>
    asset.type.toLowerCase() === "crypto" || Boolean(coinIds[asset.ticker])
  );
  const otherAssets = validAssets.filter((asset) => !cryptoAssets.includes(asset));

  await Promise.all([
    updateCryptoQuotes(cryptoAssets, quotes, failures),
    ...otherAssets.map(async (asset) => {
      try {
        quotes.push(await fetchYahooQuote(asset));
      } catch (error) {
        failures.push({
          assetId: asset.id,
          reason: error instanceof Error ? error.message : "Quotazione non disponibile.",
        });
      }
    }),
  ]);

  return jsonResponse({ quotes, failures }, 200);
});

async function updateCryptoQuotes(
  assets: QuoteAsset[],
  quotes: QuoteResult[],
  failures: { assetId: string; reason: string }[],
): Promise<void> {
  const supported = assets.filter((asset) => coinIds[asset.ticker]);
  for (const asset of assets) {
    if (!coinIds[asset.ticker]) {
      failures.push({ assetId: asset.id, reason: "Ticker crypto non supportato." });
    }
  }

  const groups = new Map<string, QuoteAsset[]>();
  for (const asset of supported) {
    const currency = asset.currency.toLowerCase();
    groups.set(currency, [...(groups.get(currency) ?? []), asset]);
  }

  await Promise.all([...groups.entries()].map(async ([currency, group]) => {
    const ids = [...new Set(group.map((asset) => coinIds[asset.ticker]))];
    try {
      const current = await fetchJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=${currency}&include_24hr_change=true`,
      );
      await Promise.all(group.map(async (asset) => {
        try {
          const coinId = coinIds[asset.ticker];
          const priceRecord = asRecord(asRecord(current)[coinId]);
          const price = numberField(priceRecord[currency]);
          if (price <= 0) throw new Error("Quotazione non disponibile per questo ticker.");
          const historyResponse = asRecord(await fetchJson(
            `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=${currency}&days=90`,
          ));
          const history = parseCoinHistory(historyResponse.prices);
          quotes.push({
            assetId: asset.id,
            price,
            changePercent: nullableNumber(priceRecord[`${currency}_24h_change`]),
            currency: currency.toUpperCase(),
            source: "CoinGecko",
            updatedAt: new Date().toISOString(),
            history,
          });
        } catch (error) {
          failures.push({
            assetId: asset.id,
            reason: error instanceof Error ? error.message : "Quotazione non disponibile.",
          });
        }
      }));
    } catch (error) {
      for (const asset of group) {
        failures.push({
          assetId: asset.id,
          reason: error instanceof Error ? error.message : "Quotazione non disponibile.",
        });
      }
    }
  }));
}

async function fetchYahooQuote(asset: QuoteAsset): Promise<QuoteResult> {
  const symbol = yahooSymbols[asset.ticker] ?? asset.ticker;
  const response = asRecord(await fetchJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`,
  ));
  const chart = asRecord(response.chart);
  const result = Array.isArray(chart.result) ? asRecord(chart.result[0]) : {};
  const meta = asRecord(result.meta);
  if (Object.keys(result).length === 0 || chart.error) {
    throw new Error("Ticker non trovato da Yahoo Finance.");
  }

  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const indicators = asRecord(result.indicators);
  const quoteGroups = Array.isArray(indicators.quote) ? asRecord(indicators.quote[0]) : {};
  const closes = Array.isArray(quoteGroups.close) ? quoteGroups.close : [];
  const history = timestamps.flatMap((timestamp, index) => {
    const price = numberField(closes[index]);
    if (typeof timestamp !== "number" || price <= 0) return [];
    return [{ date: new Date(timestamp * 1000).toISOString().slice(0, 10), price }];
  });
  const price = numberField(meta.regularMarketPrice) || history[history.length - 1]?.price || 0;
  if (price <= 0) throw new Error("Prezzo non disponibile per questo ticker.");

  const previousClose =
    numberField(meta.chartPreviousClose) || numberField(meta.previousClose);
  return {
    assetId: asset.id,
    price,
    changePercent: previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : null,
    currency: stringField(meta.currency) || asset.currency,
    source: "Yahoo Finance",
    updatedAt: new Date().toISOString(),
    history,
  };
}

function parseCoinHistory(value: unknown): QuoteHistoryPoint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!Array.isArray(item) || typeof item[0] !== "number") return [];
    const price = numberField(item[1]);
    if (price <= 0) return [];
    return [{ date: new Date(item[0]).toISOString().slice(0, 10), price }];
  });
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "CAROL-finance-app/1.0" },
    });
    if (!response.ok) {
      throw new Error(`Provider quotazioni: risposta HTTP ${response.status}.`);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Provider quotazioni non raggiungibile: timeout.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function parseAsset(value: unknown): QuoteAsset | null {
  const asset = asRecord(value);
  if (
    typeof asset.id !== "string" ||
    !asset.id.trim() ||
    asset.id.trim().length > 128 ||
    typeof asset.ticker !== "string" ||
    !/^[A-Za-z0-9.^=_-]{1,32}$/.test(asset.ticker.trim()) ||
    typeof asset.type !== "string" ||
    typeof asset.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(asset.currency.trim())
  ) {
    return null;
  }
  return {
    id: asset.id.trim(),
    ticker: asset.ticker.trim().toUpperCase(),
    type: asset.type.trim(),
    currency: asset.currency.trim().toUpperCase(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function numberField(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
