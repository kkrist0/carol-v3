import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { RefreshCw } from "lucide-react-native";
import { useFinance } from "./FinanceProvider";
import { createTripId, type JsonRecord } from "./model";
import { currencyForState, formatNativeMoney, formatTransactionDate, todayISO } from "./format";
import type { MarketQuoteResponse } from "../../services/marketQuotes";

type AssetDraft = { id?: string; nome: string; ticker: string; tipo: string; valuta: string; price: string };
type TradeDraft = { id?: string; assetId: string; tipo: "acquisto" | "vendita" | "dividendo"; data: string; quantity: string; price: string; fees: string };
type Position = { id: string; name: string; ticker: string; type: string; currency: string; quantity: number; cost: number; price: number; value: number; pnl: number };

export function InvestmentsScreen() {
  const {
    state,
    saving,
    refreshingQuotes,
    refreshInvestmentQuotes,
    saveProfileState,
  } = useFinance();
  const [assetModal, setAssetModal] = useState(false);
  const [tradeModal, setTradeModal] = useState<TradeDraft | null>(null);
  const [quoteModal, setQuoteModal] = useState<{ assetId: string; price: string } | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<Position | null>(null);
  const [tradeToDelete, setTradeToDelete] = useState<JsonRecord | null>(null);
  const [assetDraft, setAssetDraft] = useState<AssetDraft>(emptyAsset());
  const [error, setError] = useState("");
  const [quoteRefreshMessage, setQuoteRefreshMessage] = useState("");

  const assets = state?.assets;
  const assetRecords = useMemo(() => (assets ?? []).map(asRecord), [assets]);
  const trades = useMemo(() => (state?.trades ?? []).map(asRecord), [state?.trades]);
  const quotes = state?.quotes;
  const quoteData = quotes ?? EMPTY_QUOTES;
  useEffect(() => {
    if (!state) return;
    let active = true;
    void refreshInvestmentQuotes()
      .then((result) => {
        if (active) {
          setQuoteRefreshMessage(quoteRefreshSummary(result, assetRecords));
        }
      })
      .catch((refreshError: unknown) => {
        if (active) {
          setQuoteRefreshMessage(refreshError instanceof Error
            ? refreshError.message
            : "Aggiornamento delle quotazioni non riuscito.");
        }
      });
    return () => {
      active = false;
    };
  }, [assetRecords, refreshInvestmentQuotes, state]);

  const positions = useMemo(() => assetRecords.map((asset): Position => {
    const id = stringField(asset.id);
    const operations = trades.filter((trade) => trade.assetId === id).sort((a, b) => stringField(a.data).localeCompare(stringField(b.data)));
    let quantity = 0;
    let cost = 0;
    for (const trade of operations) {
      const amount = numberField(trade.quantita);
      const price = numberField(trade.prezzo);
      const fees = numberField(trade.commissioni);
      if (trade.tipo === "acquisto") {
        quantity += amount;
        cost += amount * price + fees;
      } else if (trade.tipo === "vendita" && quantity > 0) {
        const average = cost / quantity;
        quantity -= amount;
        cost -= average * amount;
      }
    }
    const quote = asRecord(quoteData[id]);
    const price = numberField(quote.prezzo);
    const value = quantity * price;
    return {
      id,
      name: stringField(asset.nome) || "Strumento",
      ticker: stringField(asset.ticker),
      type: stringField(asset.tipo) || "Altro",
      currency: stringField(quote.valuta) || stringField(asset.valuta) || "EUR",
      quantity,
      cost,
      price,
      value,
      pnl: value - cost,
    };
  }), [assetRecords, trades, quoteData]);

  if (!state) return null;
  const currentState = state;
  const currency = currencyForState(currentState);
  const profileCurrency = currencyForState(currentState);
  const sameCurrency = positions.filter((position) => position.currency === profileCurrency);
  const invested = sameCurrency.reduce((sum, item) => sum + item.cost, 0);
  const marketValue = sameCurrency.reduce((sum, item) => sum + item.value, 0);
  const pnl = marketValue - invested;

  async function updateMarketQuotes() {
    setQuoteRefreshMessage("");
    try {
      const result = await refreshInvestmentQuotes(true);
      setQuoteRefreshMessage(
        quoteRefreshSummary(result, assetRecords) ||
          "Nessuna posizione aperta da aggiornare.",
      );
    } catch (refreshError) {
      setQuoteRefreshMessage(refreshError instanceof Error
        ? refreshError.message
        : "Aggiornamento delle quotazioni non riuscito.");
    }
  }

  async function addAsset() {
    const name = assetDraft.nome.trim();
    const price = parseAmount(assetDraft.price);
    const assetCurrency = assetDraft.valuta.trim().toUpperCase();
    if (!name || !Number.isFinite(price) || price < 0 || !/^[A-Z]{3}$/.test(assetCurrency)) {
      setError("Inserisci nome, valuta ISO a tre lettere e prezzo non negativo.");
      return;
    }
    const id = assetDraft.id ?? createTripId();
    const asset = {
      id,
      nome: name,
      ticker: assetDraft.ticker.trim().toUpperCase(),
      tipo: assetDraft.tipo.trim() || "Altro",
      valuta: assetCurrency,
    };
    const nextAssets = assetDraft.id
      ? currentState.assets.map((item) => asRecord(item).id === id ? asset : item)
      : [...currentState.assets, asset];
    const existingQuote = asRecord(quoteData[id]);
    const nextQuotes = price > 0
      ? { ...quoteData, [id]: { prezzo: price, valuta: asset.valuta, aggiornato: new Date().toISOString() } }
      : assetDraft.id && Object.keys(existingQuote).length
        ? { ...quoteData, [id]: { ...existingQuote, valuta: asset.valuta } }
        : quoteData;
    if (await saveProfileState({ assets: nextAssets, quotes: nextQuotes })) {
      setAssetModal(false);
      setAssetDraft(emptyAsset(currency));
      setError("");
    }
  }

  async function saveTrade() {
    if (!tradeModal) return;
    const quantity = parseAmount(tradeModal.quantity);
    const price = parseAmount(tradeModal.price);
    const fees = tradeModal.fees.trim() ? parseAmount(tradeModal.fees) : 0;
    const position = positions.find((item) => item.id === tradeModal.assetId);
    if (!position || !isValidDate(tradeModal.data) || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price < 0 || !Number.isFinite(fees) || fees < 0) {
      setError("Controlla strumento, data, quantità e importi dell’operazione.");
      return;
    }
    const availableQuantity = quantityAvailableAtDate(
      trades,
      position.id,
      tradeModal.data,
      tradeModal.id,
    );
    if (tradeModal.tipo === "vendita" && quantity > availableQuantity) {
      setError("La quantità venduta supera la posizione disponibile.");
      return;
    }
    const trade = {
      id: tradeModal.id ?? createTripId(),
      assetId: position.id,
      data: tradeModal.data,
      tipo: tradeModal.tipo,
      quantita: quantity,
      prezzo: price,
      commissioni: fees,
    };
    const nextTrades = tradeModal.id
      ? currentState.trades.map((item) => asRecord(item).id === tradeModal.id ? trade : item)
      : [...currentState.trades, trade];
    if (await saveProfileState({ trades: nextTrades })) {
      setTradeModal(null);
      setError("");
    }
  }

  async function saveQuote() {
    if (!quoteModal) return;
    const value = parseAmount(quoteModal.price);
    if (!Number.isFinite(value) || value <= 0) {
      setError("Inserisci un prezzo valido maggiore di zero.");
      return;
    }
    const position = positions.find((item) => item.id === quoteModal.assetId);
    const quote = { prezzo: value, valuta: position?.currency ?? profileCurrency, fonte: "Manuale", aggiornato: new Date().toISOString() };
    if (await saveProfileState({ quotes: { ...quoteData, [quoteModal.assetId]: quote } })) {
      setQuoteModal(null);
      setError("");
    }
  }

  async function removeAsset(position: Position) {
    const remaining = (assets ?? []).filter((asset) => asRecord(asset).id !== position.id);
    const remainingTrades = trades.filter((trade) => trade.assetId !== position.id);
    const remainingQuotes = { ...quoteData };
    delete remainingQuotes[position.id];
    await saveProfileState({
      assets: remaining,
      trades: remainingTrades,
      quotes: remainingQuotes,
    });
  }

  async function removeTrade(tradeId: string) {
    const saved = await saveProfileState({
      trades: currentState.trades.filter((trade) => asRecord(trade).id !== tradeId),
    });
    if (saved) setTradeToDelete(null);
  }

  function editAsset(position: Position) {
    const asset = assetRecords.find((item) => item.id === position.id);
    if (!asset) return;
    setAssetDraft({
      id: position.id,
      nome: stringField(asset.nome),
      ticker: stringField(asset.ticker),
      tipo: stringField(asset.tipo),
      valuta: stringField(asset.valuta) || profileCurrency,
      price: position.price ? String(position.price) : "",
    });
    setError("");
    setAssetModal(true);
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>INVESTIMENTI</Text>
          <Text style={styles.title}>Il tuo portafoglio</Text>
          <Text style={styles.subtitle}>Quotazioni automatiche quando disponibili, con modifica manuale · nessuna conversione valutaria.</Text>
        </View>
        <View style={styles.headingActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: refreshingQuotes || saving }}
            disabled={refreshingQuotes || saving}
            onPress={() => void updateMarketQuotes()}
            style={styles.refreshButton}
          >
            <RefreshCw size={14} color="#CBD5E1" />
            <Text style={styles.refreshText}>{refreshingQuotes ? "Aggiornamento…" : "Aggiorna quotazioni"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setError(""); setAssetDraft(emptyAsset(currency)); setAssetModal(true); }} style={styles.primary}>
            <Text style={styles.primaryText}>+ Strumento</Text>
          </Pressable>
        </View>
      </View>
      {quoteRefreshMessage ? (
        <Text accessibilityRole="status" style={styles.quoteRefreshMessage}>{quoteRefreshMessage}</Text>
      ) : null}

      <View style={styles.metrics}>
        <Metric label="Capitale investito" value={formatNativeMoney(invested, currency)} />
        <Metric label="Valore attuale" value={formatNativeMoney(marketValue, currency)} />
        <Metric label="Differenza stimata" value={formatNativeMoney(pnl, currency)} tone={pnl >= 0 ? "positive" : "negative"} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Portafoglio</Text>
        {!positions.length ? (
          <Text style={styles.empty}>Aggiungi il primo strumento per iniziare a tenere traccia del portafoglio.</Text>
        ) : positions.map((position) => (
          <View key={position.id} style={styles.position}>
            <View style={styles.positionInfo}>
              <Text style={styles.positionName}>{position.name}</Text>
              <Text style={styles.muted}>{[position.ticker, position.type].filter(Boolean).join(" · ")}</Text>
              <Text style={styles.muted}>{position.quantity.toLocaleString("it-IT")} quote · costo {formatNativeMoney(position.cost, position.currency)}</Text>
              <Pressable accessibilityRole="button" onPress={() => editAsset(position)} style={styles.smallButton}>
                <Text style={styles.smallButtonText}>Modifica strumento</Text>
              </Pressable>
            </View>
            <View style={styles.positionValue}>
              <Text style={styles.value}>{formatNativeMoney(position.value, position.currency)}</Text>
              <Text style={[styles.muted, position.pnl >= 0 ? styles.positive : styles.negative]}>{position.price ? formatNativeMoney(position.pnl, position.currency) : "Prezzo non disponibile"}</Text>
              <Pressable accessibilityRole="button" onPress={() => { setError(""); setTradeModal({ assetId: position.id, tipo: "acquisto", data: todayISO(), quantity: "", price: position.price ? String(position.price) : "", fees: "" }); }} style={styles.smallButton}>
                <Text style={styles.smallButtonText}>Operazione</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => { setError(""); setQuoteModal({ assetId: position.id, price: position.price ? String(position.price) : "" }); }} style={styles.smallButton}>
                <Text style={styles.smallButtonText}>Aggiorna prezzo</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setAssetToDelete(position)} disabled={saving} style={styles.removeButton}>
                <Text style={styles.removeText}>Rimuovi</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Ultime operazioni</Text>
        {!trades.length ? <Text style={styles.empty}>Non ci sono ancora operazioni registrate.</Text> : [...trades].sort((a, b) => stringField(b.data).localeCompare(stringField(a.data))).slice(0, 20).map((trade) => {
          const asset = assetRecords.find((item) => item.id === trade.assetId);
          return (
            <View key={stringField(trade.id)} style={styles.tradeRow}>
              <View style={styles.tradeInfo}>
                <Text style={styles.positionName}>{stringField(asset?.nome) || "Strumento rimosso"} · {stringField(trade.tipo)}</Text>
                <Text style={styles.muted}>{formatTransactionDate(stringField(trade.data))} · {numberField(trade.quantita).toLocaleString("it-IT")} quote</Text>
              </View>
              <View style={styles.tradeActions}>
                <Text style={styles.value}>{formatNativeMoney(numberField(trade.quantita) * numberField(trade.prezzo), stringField(asRecord(quotes?.[stringField(trade.assetId)]).valuta) || stringField(asRecord(asset).valuta) || profileCurrency)}</Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => {
                    setError("");
                    setTradeModal({
                      id: stringField(trade.id),
                      assetId: stringField(trade.assetId),
                      tipo: trade.tipo === "vendita" || trade.tipo === "dividendo" ? trade.tipo : "acquisto",
                      data: stringField(trade.data),
                      quantity: String(numberField(trade.quantita)),
                      price: String(numberField(trade.prezzo)),
                      fees: String(numberField(trade.commissioni)),
                    });
                  }}
                  style={styles.smallButton}
                >
                  <Text style={styles.smallButtonText}>Modifica</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => setTradeToDelete(trade)}
                  style={styles.removeButton}
                >
                  <Text style={styles.removeText}>Elimina</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <Modal animationType="fade" transparent visible={assetModal} onRequestClose={() => setAssetModal(false)}>
        <View style={styles.backdrop}><View style={styles.dialog}>
          <Text style={styles.sectionTitle}>{assetDraft.id ? "Modifica strumento" : "Nuovo strumento"}</Text>
          <Field label="NOME" value={assetDraft.nome} onChange={(nome) => setAssetDraft({ ...assetDraft, nome })} placeholder="Es. Fondo indicizzato" />
          <Field label="TICKER (FACOLTATIVO)" value={assetDraft.ticker} onChange={(ticker) => setAssetDraft({ ...assetDraft, ticker })} placeholder="Es. VWCE" />
          <Field label="TIPO" value={assetDraft.tipo} onChange={(tipo) => setAssetDraft({ ...assetDraft, tipo })} placeholder="ETF, azione, crypto…" />
          <Field label="VALUTA" value={assetDraft.valuta} onChange={(valuta) => setAssetDraft({ ...assetDraft, valuta: valuta.toUpperCase() })} placeholder="EUR" />
          <Field label={`PREZZO UNITARIO (${assetDraft.valuta || currency})`} value={assetDraft.price} onChange={(price) => setAssetDraft({ ...assetDraft, price })} placeholder="0,00" keyboardType="decimal-pad" />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ModalActions onCancel={() => setAssetModal(false)} onSave={() => void addAsset()} saving={saving} />
        </View></View>
      </Modal>

      <Modal animationType="fade" transparent visible={quoteModal !== null} onRequestClose={() => setQuoteModal(null)}>
        {quoteModal && <View style={styles.backdrop}><View style={styles.dialog}>
          <Text style={styles.sectionTitle}>Aggiorna prezzo manualmente</Text>
          <Text style={styles.muted}>{positions.find((item) => item.id === quoteModal.assetId)?.name}</Text>
          <Field label={`PREZZO UNITARIO (${positions.find((item) => item.id === quoteModal.assetId)?.currency ?? currency})`} value={quoteModal.price} onChange={(price) => setQuoteModal({ ...quoteModal, price })} placeholder="0,00" keyboardType="decimal-pad" />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ModalActions onCancel={() => setQuoteModal(null)} onSave={() => void saveQuote()} saving={saving} />
        </View></View>}
      </Modal>

      <Modal animationType="fade" transparent visible={assetToDelete !== null} onRequestClose={() => setAssetToDelete(null)}>
        {assetToDelete && <View style={styles.backdrop}><View style={styles.dialog}>
          <Text style={styles.sectionTitle}>Rimuovere lo strumento?</Text>
          <Text style={styles.muted}>“{assetToDelete.name}” e tutte le sue operazioni registrate saranno rimossi dall’archivio investimenti.</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => setAssetToDelete(null)} disabled={saving} style={styles.secondary}><Text style={styles.secondaryText}>Annulla</Text></Pressable>
            <Pressable onPress={async () => { await removeAsset(assetToDelete); setAssetToDelete(null); }} disabled={saving} style={styles.danger}><Text style={styles.primaryText}>{saving ? "Rimozione…" : "Rimuovi"}</Text></Pressable>
          </View>
        </View></View>}
      </Modal>

      <Modal animationType="fade" transparent visible={tradeToDelete !== null} onRequestClose={() => setTradeToDelete(null)}>
        {tradeToDelete && <View style={styles.backdrop}><View style={styles.dialog}>
          <Text style={styles.sectionTitle}>Eliminare l’operazione?</Text>
          <Text style={styles.muted}>La posizione verrà ricalcolata senza questa operazione.</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => setTradeToDelete(null)} disabled={saving} style={styles.secondary}><Text style={styles.secondaryText}>Annulla</Text></Pressable>
            <Pressable onPress={() => void removeTrade(stringField(tradeToDelete.id))} disabled={saving} style={styles.danger}><Text style={styles.primaryText}>{saving ? "Eliminazione…" : "Elimina"}</Text></Pressable>
          </View>
        </View></View>}
      </Modal>

      <Modal animationType="fade" transparent visible={tradeModal !== null} onRequestClose={() => setTradeModal(null)}>
        {tradeModal && <View style={styles.backdrop}><View style={styles.dialog}>
          <Text style={styles.sectionTitle}>{tradeModal.id ? "Modifica operazione" : "Nuova operazione"}</Text>
          <Text style={styles.muted}>{positions.find((item) => item.id === tradeModal.assetId)?.name}</Text>
          <View style={styles.choiceRow}>{(["acquisto", "vendita", "dividendo"] as const).map((tipo) => (
            <Pressable key={tipo} onPress={() => setTradeModal({ ...tradeModal, tipo })} style={[styles.choice, tradeModal.tipo === tipo && styles.choiceActive]}>
              <Text style={styles.choiceText}>{tipo}</Text>
            </Pressable>
          ))}</View>
          <Field label="DATA (AAAA-MM-GG)" value={tradeModal.data} onChange={(data) => setTradeModal({ ...tradeModal, data })} placeholder="2026-01-31" />
          <Field label="QUANTITÀ" value={tradeModal.quantity} onChange={(quantity) => setTradeModal({ ...tradeModal, quantity })} placeholder="0" keyboardType="decimal-pad" />
          <Field label={`PREZZO UNITARIO (${positions.find((item) => item.id === tradeModal.assetId)?.currency ?? currency})`} value={tradeModal.price} onChange={(price) => setTradeModal({ ...tradeModal, price })} placeholder="0,00" keyboardType="decimal-pad" />
          <Field label={`COMMISSIONI (${currency})`} value={tradeModal.fees} onChange={(fees) => setTradeModal({ ...tradeModal, fees })} placeholder="0,00" keyboardType="decimal-pad" />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ModalActions onCancel={() => setTradeModal(null)} onSave={() => void saveTrade()} saving={saving} />
        </View></View>}
      </Modal>
    </ScrollView>
  );
}

function Metric({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "positive" | "negative" }) {
  return <View style={styles.metric}><Text style={styles.muted}>{label}</Text><Text style={[styles.metricValue, tone === "positive" && styles.positive, tone === "negative" && styles.negative]}>{value}</Text></View>;
}

function Field({ label, value, onChange, placeholder, keyboardType }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; keyboardType?: "default" | "decimal-pad" }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput keyboardType={keyboardType} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#68758B" style={styles.input} value={value} /></View>;
}

function ModalActions({ onCancel, onSave, saving }: { onCancel: () => void; onSave: () => void; saving: boolean }) {
  return <View style={styles.actions}><Pressable onPress={onCancel} disabled={saving} style={styles.secondary}><Text style={styles.secondaryText}>Annulla</Text></Pressable><Pressable onPress={onSave} disabled={saving} style={styles.primary}><Text style={styles.primaryText}>{saving ? "Salvataggio…" : "Salva"}</Text></Pressable></View>;
}

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function quoteRefreshSummary(
  result: MarketQuoteResponse,
  assets: JsonRecord[],
): string {
  const updated = result.quotes.length
    ? `${result.quotes.length} quotazioni aggiornate.`
    : "";
  const failures = result.failures.map((failure) => {
    const asset = assets.find((record) => record.id === failure.assetId);
    const label =
      stringField(asset?.ticker) ||
      stringField(asset?.nome) ||
      failure.assetId;
    return `${label}: ${failure.reason}`;
  });
  return [updated, failures.length ? `Non aggiornate: ${failures.join(" · ")}` : ""]
    .filter(Boolean)
    .join(" ");
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberField(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function quantityAvailableAtDate(
  trades: JsonRecord[],
  assetId: string,
  date: string,
  excludedTradeId?: string,
): number {
  const operations = trades
    .filter((trade) =>
      trade.assetId === assetId &&
      trade.id !== excludedTradeId &&
      stringField(trade.data) <= date,
    )
    .sort((left, right) => stringField(left.data).localeCompare(stringField(right.data)));
  let quantity = 0;
  for (const trade of operations) {
    if (trade.tipo === "acquisto") quantity += numberField(trade.quantita);
    if (trade.tipo === "vendita") quantity -= numberField(trade.quantita);
  }
  return Math.max(0, quantity);
}

function parseAmount(value: string): number {
  return Number(value.trim().replace(/\s/g, "").replace(",", "."));
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function emptyAsset(currency = "EUR"): AssetDraft {
  return { nome: "", ticker: "", tipo: "ETF", valuta: currency, price: "" };
}

const EMPTY_QUOTES: JsonRecord = {};

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, paddingBottom: 48, gap: 16 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  headingActions: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  eyebrow: { color: "#77869E", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F8FAFC", fontSize: 25, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8491A6", fontSize: 12, marginTop: 6 },
  refreshButton: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: "#344158", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  refreshText: { color: "#CBD5E1", fontSize: 11, fontWeight: "700" },
  quoteRefreshMessage: { color: "#97A5BB", fontSize: 11 },
  primary: { backgroundColor: "#697BE4", borderRadius: 10, paddingHorizontal: 15, paddingVertical: 11 },
  danger: { backgroundColor: "#9F3447", borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13 },
  primaryText: { color: "#FFF", fontSize: 12, fontWeight: "800" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flex: 1, minWidth: 150, backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 14, padding: 15 },
  metricValue: { color: "#F8FAFC", fontSize: 19, fontWeight: "800", marginTop: 8 },
  card: { backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 16, padding: 17 },
  sectionTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800", marginBottom: 10 },
  empty: { color: "#8491A6", fontSize: 13, lineHeight: 20, paddingVertical: 12 },
  position: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 13 },
  positionInfo: { flex: 1, gap: 4 },
  positionValue: { alignItems: "flex-end", gap: 4 },
  positionName: { color: "#E2E8F0", fontSize: 13, fontWeight: "700" },
  muted: { color: "#8290A9", fontSize: 11 },
  value: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  positive: { color: "#5EEAD4" },
  negative: { color: "#FDA4AF" },
  smallButton: { backgroundColor: "#202A3F", borderRadius: 7, paddingHorizontal: 9, paddingVertical: 6, marginTop: 4 },
  smallButtonText: { color: "#CFD7E5", fontSize: 10, fontWeight: "700" },
  removeButton: { paddingVertical: 4, paddingHorizontal: 6 },
  removeText: { color: "#FDA4AF", fontSize: 10 },
  tradeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 11 },
  tradeInfo: { flex: 1, gap: 4 },
  tradeActions: { alignItems: "flex-end", gap: 3 },
  backdrop: { flex: 1, backgroundColor: "#050914E8", justifyContent: "center", padding: 18 },
  dialog: { width: "100%", maxWidth: 520, alignSelf: "center", backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#33415A", borderRadius: 18, padding: 19, gap: 12 },
  field: { gap: 6 },
  label: { color: "#A6B2C5", fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  input: { borderWidth: 1, borderColor: "#33415A", borderRadius: 9, color: "#F8FAFC", paddingHorizontal: 11, paddingVertical: 10, fontSize: 13 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { backgroundColor: "#182337", borderColor: "#33415A", borderWidth: 1, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10 },
  choiceActive: { backgroundColor: "#2B3654", borderColor: "#8B9DF9" },
  choiceText: { color: "#D7DFEB", fontSize: 11 },
  error: { color: "#FDA4AF", fontSize: 12 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  secondary: { borderWidth: 1, borderColor: "#33415A", borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13 },
  secondaryText: { color: "#CBD5E1", fontSize: 12, fontWeight: "700" },
});
