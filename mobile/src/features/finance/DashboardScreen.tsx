import { useEffect, useMemo, useState } from "react";
import { Link } from "expo-router";
import { ArrowDownRight, CalendarClock, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { MetricCard } from "./components/MetricCard";
import { TransactionRow } from "./components/TransactionRow";
import { currencyForState, formatMoney, formatTransactionDate, todayISO } from "./format";
import { useFinance } from "./FinanceProvider";
import type { MonthlyDashboard } from "../../services/financeData";
import type { MarketQuoteResponse } from "../../services/marketQuotes";
import type { FinanceState, JsonRecord } from "./model";

type PatrimonioKey = "liquidi" | "investimenti" | "tfr" | "crediti";
type PatrimonioToggles = Record<PatrimonioKey, boolean>;

export function DashboardScreen() {
  const {
    state,
    dashboard,
    monthlyBudgets,
    totalBalance,
    loadDashboardMonth,
    saveProfileState,
    refreshInvestmentQuotes,
    refreshingQuotes,
    saving,
  } = useFinance();
  const { width } = useWindowDimensions();
  const widePatrimonioLayout = width >= 1000;
  const currentMonth = currentMonthStart();
  const [monthStart, setMonthStart] = useState(currentMonth);
  const [chartRange, setChartRange] = useState<30 | 90 | 365 | "MTD" | "all">("MTD");
  const [periodData, setPeriodData] = useState<{
    monthStart: string;
    dashboard: MonthlyDashboard["dashboard"];
    monthlyBudgets: MonthlyDashboard["monthlyBudgets"];
  } | null>(null);
  const [periodError, setPeriodError] = useState<{ monthStart: string; message: string } | null>(null);
  const [patrimonioToggleOverride, setPatrimonioToggleOverride] = useState<PatrimonioToggles | null>(null);
  const [quoteRefreshError, setQuoteRefreshError] = useState("");

  useEffect(() => {
    if (monthStart === currentMonth) return;

    let active = true;
    void loadDashboardMonth(monthStart)
      .then((result) => {
        if (active) setPeriodData({ monthStart, ...result });
      })
      .catch((error: unknown) => {
        if (active) {
          setPeriodError({
            monthStart,
            message: error instanceof Error
              ? error.message
              : "Impossibile caricare il riepilogo del mese.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [currentMonth, loadDashboardMonth, monthStart]);

  useEffect(() => {
    if (!state) return;
    let active = true;
    void refreshInvestmentQuotes()
      .then((result) => {
        if (active) {
          setQuoteRefreshError(quoteRefreshSummary(result, state));
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setQuoteRefreshError(error instanceof Error
            ? error.message
            : "Aggiornamento delle quotazioni non riuscito.");
        }
      });
    return () => {
      active = false;
    };
  }, [refreshInvestmentQuotes, state]);

  const categoryById = useMemo(
    () => new Map((state?.categories ?? []).map((category) => [category.id, category])),
    [state?.categories],
  );
  if (!state || !dashboard) return null;
  const currentState = state;
  const periodLoading =
    monthStart !== currentMonth &&
    periodData?.monthStart !== monthStart &&
    periodError?.monthStart !== monthStart;
  const visiblePeriodError =
    periodError?.monthStart === monthStart ? periodError.message : "";
  const patrimonioToggles =
    patrimonioToggleOverride ?? readPatrimonioToggles(state.settings.patrimonioToggles);
  const monthData: MonthlyDashboard | null = monthStart === currentMonth
    ? { dashboard, monthlyBudgets }
    : periodData?.monthStart === monthStart
      ? periodData
      : null;

  const monthLabel = new Intl.DateTimeFormat("it-IT", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${monthStart}T12:00:00`));
  const currency = currencyForState(state);
  const monthTransactions = state.transactions.filter(
    (transaction) =>
      !transaction.deletedAt &&
      transaction.data.slice(0, 7) === monthStart.slice(0, 7),
  );
  const investmentCategoryIds = new Set(
    state.categories
      .filter((category) =>
        category.gruppi.includes("Investimenti") ||
        category.gruppo.split("|").includes("Investimenti"),
      )
      .map((category) => category.id),
  );
  const investmentSpend = monthTransactions
    .filter((transaction) =>
      transaction.tipo === "spesa" &&
      investmentCategoryIds.has(transaction.categoria ?? ""),
    )
    .reduce((sum, transaction) => sum + transaction.importo, 0);
  const savings = (monthData?.dashboard.income ?? 0) -
    (monthData?.dashboard.expenses ?? 0);
  const openCredits = state.credits
    .filter((credit) => credit.importo > credit.riscosso)
    .sort((left, right) =>
      (left.scadenza ?? "9999-12-31").localeCompare(right.scadenza ?? "9999-12-31"),
    );
  const creditsDue = openCredits.reduce(
    (sum, credit) => sum + credit.importo - credit.riscosso,
    0,
  );
  const recurringPayments = state.recurringPayments
    .filter((payment) =>
      payment.attivo && payment.prossimaData.slice(0, 7) === monthStart.slice(0, 7),
    )
    .sort((left, right) => left.prossimaData.localeCompare(right.prossimaData));
  const cashSeries = buildCashSeries(
    state.accounts.map((account) => account.saldoIniziale).reduce((sum, amount) => sum + amount, 0),
    state.transactions.filter((transaction) =>
      !transaction.deletedAt &&
      transaction.data <= (monthStart === currentMonth ? todayISO() : endOfMonth(monthStart)),
    ),
    monthStart === currentMonth ? todayISO() : endOfMonth(monthStart),
    chartRange === "MTD" && monthStart !== currentMonth ? 30 : chartRange,
  );
  const currentPortfolioValue = portfolioValueAtDate(state, todayISO(), currency);
  const patrimonioDate = monthStart === currentMonth ? todayISO() : endOfMonth(monthStart);
  const componentValues: Record<PatrimonioKey, number> = {
    liquidi: monthStart === currentMonth
      ? totalBalance
      : cashSeries[cashSeries.length - 1]?.value ?? 0,
    investimenti: portfolioValueAtDate(
      state,
      patrimonioDate,
      currency,
      monthStart === currentMonth ? currentPortfolioValue : undefined,
    ),
    tfr: tfrValueAtDate(state, patrimonioDate),
    crediti: creditValueAtDate(state, patrimonioDate),
  };
  const totalPatrimonio = Object.values(componentValues).reduce((sum, value) => sum + value, 0);
  const patrimonioComponents: { key: PatrimonioKey; label: string; color: string }[] = [
    { key: "liquidi", label: "Liquidità", color: "#38BDF8" },
    { key: "investimenti", label: "Investimenti", color: "#818CF8" },
    { key: "tfr", label: "TFR", color: "#FBBF24" },
    { key: "crediti", label: "Crediti", color: "#34D399" },
  ];
  const patrimonioSeries = cashSeries.map((point) => {
    const date = point.date;
    const values: Record<PatrimonioKey, number> = {
      liquidi: date === todayISO() && monthStart === currentMonth ? totalBalance : point.value,
      investimenti: portfolioValueAtDate(state, date, currency, currentPortfolioValue),
      tfr: tfrValueAtDate(state, date),
      crediti: creditValueAtDate(state, date),
    };
    return {
      ...point,
      value: patrimonioComponents.reduce(
        (sum, component) => sum + (patrimonioToggles[component.key] ? values[component.key] : 0),
        0,
      ),
    };
  });
  const firstPatrimonioPoint = patrimonioSeries[0]?.value ?? 0;
  const lastPatrimonioPoint = patrimonioSeries[patrimonioSeries.length - 1]?.value ?? 0;
  const patrimonioDelta = lastPatrimonioPoint - firstPatrimonioPoint;
  const hasVisiblePatrimonio = Object.values(patrimonioToggles).some(Boolean);

  async function togglePatrimonio(key: PatrimonioKey) {
    const next = { ...patrimonioToggles, [key]: !patrimonioToggles[key] };
    setPatrimonioToggleOverride(next);
    const saved = await saveProfileState({
      settings: { ...currentState.settings, patrimonioToggles: next },
    });
    if (!saved) {
      setPatrimonioToggleOverride(
        readPatrimonioToggles(currentState.settings.patrimonioToggles),
      );
    }
  }

  async function updateQuotes() {
    setQuoteRefreshError("");
    try {
      const result = await refreshInvestmentQuotes(true);
      setQuoteRefreshError(
        quoteRefreshSummary(result, currentState) ||
          "Nessuna posizione aperta da aggiornare.",
      );
    } catch (error) {
      setQuoteRefreshError(error instanceof Error
        ? error.message
        : "Aggiornamento delle quotazioni non riuscito.");
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>DASHBOARD</Text>
          <Text style={styles.title}>Monthly Recap</Text>
        </View>
        <View style={styles.monthNavigator}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mese precedente"
            onPress={() => setMonthStart((month) => shiftMonth(month, -1))}
            style={styles.monthButton}
          >
            <ChevronLeft size={18} color="#CBD5E1" />
          </Pressable>
          <Text accessibilityLiveRegion="polite" style={styles.monthLabel}>
            {monthLabel}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mese successivo"
            accessibilityState={{ disabled: monthStart === currentMonth }}
            disabled={monthStart === currentMonth}
            onPress={() => setMonthStart((month) => shiftMonth(month, 1))}
            style={[styles.monthButton, monthStart === currentMonth && styles.disabledButton]}
          >
            <ChevronRight size={18} color={monthStart === currentMonth ? "#56637A" : "#CBD5E1"} />
          </Pressable>
        </View>
      </View>

      <View style={styles.liquidityCard}>
        <View style={[styles.patrimonioLayout, widePatrimonioLayout && styles.patrimonioLayoutWide]}>
          <View style={[styles.patrimonioLeft, widePatrimonioLayout && styles.patrimonioLeftWide]}>
            <View style={styles.liquidityTop}>
              <View style={styles.patrimonioHeadline}>
                <View style={styles.patrimonioTotal}>
                  <Text style={styles.liquidityLabel}>Patrimonio finanziario</Text>
                  <Text style={styles.liquidityValue}>
                    {formatMoney(patrimonioComponents.reduce(
                      (sum, component) => sum + (patrimonioToggles[component.key] ? componentValues[component.key] : 0),
                      0,
                    ), currency)}
                  </Text>
                  <Text style={[styles.patrimonioDelta, patrimonioDelta < 0 && styles.patrimonioDeltaNegative]}>
                    {patrimonioDelta >= 0 ? "▲" : "▼"} {formatMoney(Math.abs(patrimonioDelta), currency)} nel periodo
                  </Text>
                </View>
                {monthStart === currentMonth && currentState.assets.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Aggiorna quotazioni investimenti"
                    accessibilityState={{ disabled: refreshingQuotes }}
                    disabled={refreshingQuotes}
                    onPress={() => void updateQuotes()}
                    style={styles.quoteRefreshButton}
                  >
                    <RefreshCw size={15} color={refreshingQuotes ? "#77869E" : "#CBD5E1"} />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.liquidityHint}>
                Liquidità {formatMoney(componentValues.liquidi, currency)} · totale patrimonio {formatMoney(totalPatrimonio, currency)}
              </Text>
            </View>
            {quoteRefreshError ? (
              <Text accessibilityRole="status" style={styles.quoteRefreshError}>{quoteRefreshError}</Text>
            ) : null}
            <View style={styles.allocation}>
              <Text style={styles.chartLabel}>Asset allocation · tocca per includere nel grafico</Text>
              {patrimonioComponents.map((component) => {
                const active = patrimonioToggles[component.key];
                const value = componentValues[component.key];
                const percent = totalPatrimonio > 0 ? (value / totalPatrimonio) * 100 : 0;
                return (
                  <Pressable
                    key={component.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: saving }}
                    disabled={saving}
                    onPress={() => void togglePatrimonio(component.key)}
                    style={[styles.allocationRow, !active && styles.allocationRowInactive]}
                  >
                    <View style={styles.allocationHeading}>
                      <View style={styles.allocationName}>
                        <View style={[styles.allocationDot, { backgroundColor: active ? component.color : "#64748B" }]} />
                        <Text style={[styles.allocationLabel, !active && styles.allocationLabelInactive]}>{component.label}</Text>
                      </View>
                      <Text style={styles.allocationValue}>
                        {formatMoney(value, currency)} · {percent.toFixed(1)}%
                      </Text>
                    </View>
                    <View style={styles.allocationTrack}>
                      <View style={[styles.allocationFill, { width: `${Math.min(100, percent)}%`, backgroundColor: active ? component.color : "#475569" }]} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={[styles.patrimonioRight, widePatrimonioLayout && styles.patrimonioRightWide]}>
            <View style={[styles.chartHeader, widePatrimonioLayout && styles.chartHeaderWide]}>
              <Text style={styles.chartLabel}>Andamento patrimonio</Text>
              <View style={styles.chartRanges}>
                {[
                  ...(monthStart === currentMonth ? [{ label: "MTD", value: "MTD" as const }] : []),
                  { label: "1M", value: 30 as const },
                  { label: "3M", value: 90 as const },
                  { label: "1Y", value: 365 as const },
                  { label: "All", value: "all" as const },
                ].map((range) => (
                  <Pressable
                    key={range.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: chartRange === range.value }}
                    onPress={() => setChartRange(range.value)}
                    style={[styles.rangeButton, chartRange === range.value && styles.rangeButtonActive]}
                  >
                    <Text style={[styles.rangeText, chartRange === range.value && styles.rangeTextActive]}>
                      {range.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {hasVisiblePatrimonio ? (
              <CashBalanceChart
                points={patrimonioSeries}
                currency={currency}
                height={widePatrimonioLayout ? 250 : 145}
              />
            ) : (
              <View style={[styles.chartEmpty, widePatrimonioLayout && styles.chartEmptyWide]}>
                <Text style={styles.chartEmptyTitle}>Nessun dato da mostrare</Text>
                <Text style={styles.empty}>Seleziona almeno una componente del patrimonio per visualizzare il grafico.</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {visiblePeriodError ? <Text accessibilityRole="alert" style={styles.error}>{visiblePeriodError}</Text> : null}
      <View style={styles.metrics}>
        <MetricCard
          helper="Entrate registrate"
          label="ENTRATE MESE"
          tone="positive"
          value={monthData ? formatMoney(monthData.dashboard.income, currency) : periodLoading ? "…" : "—"}
        />
        <MetricCard
          helper="Spese registrate"
          label="USCITE MESE"
          tone="negative"
          value={monthData ? formatMoney(monthData.dashboard.expenses, currency) : periodLoading ? "…" : "—"}
        />
        <MetricCard
          helper="Entrate meno uscite e investimenti"
          label="RISPARMIO"
          tone={savings >= 0 ? "positive" : "negative"}
          value={monthData ? formatMoney(savings, currency) : periodLoading ? "…" : "—"}
        />
        <MetricCard
          helper="Spese del gruppo Investimenti"
          label="INVESTIMENTI MESE"
          tone="neutral"
          value={formatMoney(investmentSpend, currency)}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Da tenere d’occhio · {monthLabel}</Text>
        <View style={styles.attentionGrid}>
          <Link href="/credits" asChild>
            <Pressable style={styles.attentionCard}>
              <View style={styles.attentionHeading}>
                <View>
                  <Text style={styles.muted}>Crediti da ricevere</Text>
                  <Text style={styles.creditAmount}>{formatMoney(creditsDue, currency)}</Text>
                </View>
                <ArrowDownRight size={20} color="#FCD34D" />
              </View>
              {openCredits.slice(0, 4).map((credit) => (
                <View key={credit.id} style={styles.attentionRow}>
                  <View style={styles.rowInfo}>
                    <Text numberOfLines={1} style={styles.rowTitle}>{credit.persona}</Text>
                    <Text numberOfLines={1} style={styles.rowSubtitle}>
                      {credit.descrizione || "Credito aperto"}
                      {credit.scadenza ? ` · entro ${formatTransactionDate(credit.scadenza)}` : ""}
                    </Text>
                  </View>
                  <Text style={styles.creditAmountSmall}>
                    {formatMoney(credit.importo - credit.riscosso, currency)}
                  </Text>
                </View>
              ))}
              {!openCredits.length ? <Text style={styles.empty}>Non hai crediti aperti.</Text> : null}
              {openCredits.length > 4 ? (
                <Text style={styles.textLink}>Vedi tutti i {openCredits.length} crediti →</Text>
              ) : null}
            </Pressable>
          </Link>

          <Link href="/recurring" asChild>
            <Pressable style={styles.attentionCard}>
              <View style={styles.attentionHeading}>
                <View>
                  <Text style={styles.muted}>Pagamenti ricorrenti in scadenza</Text>
                  <Text style={styles.recurringAmount}>
                    {recurringPayments.length} {recurringPayments.length === 1 ? "pagamento" : "pagamenti"}
                  </Text>
                </View>
                <CalendarClock size={20} color="#C7D2FE" />
              </View>
              {recurringPayments.slice(0, 4).map((payment) => (
                <View key={payment.id} style={styles.attentionRow}>
                  <View style={styles.rowInfo}>
                    <Text numberOfLines={1} style={styles.rowTitle}>{payment.nome}</Text>
                    <Text style={styles.rowSubtitle}>{formatTransactionDate(payment.prossimaData)}</Text>
                  </View>
                  <Text style={styles.recurringAmountSmall}>
                    {formatMoney(payment.importo, currency)}
                  </Text>
                </View>
              ))}
              {!recurringPayments.length ? (
                <Text style={styles.empty}>Nessun pagamento in scadenza questo mese.</Text>
              ) : null}
              {recurringPayments.length > 4 ? (
                <Text style={styles.textLink}>
                  Vedi tutti i {recurringPayments.length} pagamenti →
                </Text>
              ) : null}
            </Pressable>
          </Link>
        </View>
      </View>

      <View style={styles.contentGrid}>
        <View style={[styles.section, styles.transactionsSection]}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Movimenti di {monthLabel}</Text>
            <Link href="/transactions" style={styles.textLink}>Vedi tutti →</Link>
          </View>
          {monthTransactions.length ? (
            <View style={styles.transactionList}>
              {monthTransactions.slice(0, 6).map((transaction) => (
                <TransactionRow
                  key={transaction.id}
                  accountName={state.accounts.find((account) => account.id === transaction.conto)?.nome}
                  categoryName={categoryById.get(transaction.categoria ?? "")?.nome ?? transaction.categoriaNome}
                  currency={currency}
                  transaction={transaction}
                />
              ))}
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Nessun movimento a {monthLabel}.</Text>
              <Link href="/transactions" asChild>
                <Pressable style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Aggiungi movimento</Text>
                </Pressable>
              </Link>
            </View>
          )}
        </View>

        <View style={[styles.section, styles.budgetSection]}>
          <Text style={styles.sectionTitle}>Budget del mese</Text>
          {periodLoading ? <Text style={styles.empty}>Caricamento dei budget…</Text> : null}
          {!periodLoading && monthData?.monthlyBudgets.length ? (
            monthData.monthlyBudgets.map((budget) => {
              const progress = budget.limit > 0
                ? Math.min(100, (budget.spent / budget.limit) * 100)
                : 0;
              const over = budget.spent > budget.limit;
              return (
                <View key={budget.id} style={styles.budgetCard}>
                  <View style={styles.budgetHeading}>
                    <Text numberOfLines={1} style={styles.budgetName}>
                      {budget.categoryIcon} {budget.categoryName}
                      {budget.subcategory ? ` › ${budget.subcategory}` : ""}
                    </Text>
                    <Text style={[styles.budgetPercent, over && styles.overBudget]}>
                      {budget.limit > 0 ? `${Math.round((1 - budget.spent / budget.limit) * 100)}% rimasto` : "—"}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${progress}%`, backgroundColor: over ? "#FB7185" : progress > 80 ? "#FBBF24" : budget.categoryColor },
                      ]}
                    />
                  </View>
                  <Text style={[styles.budgetDetails, over && styles.overBudget]}>
                    {over
                      ? `Superato di ${formatMoney(budget.spent - budget.limit, currency)}`
                      : `${formatMoney(Math.max(0, budget.limit - budget.spent), currency)} di ${formatMoney(budget.limit, currency)} disponibili`}
                  </Text>
                </View>
              );
            })
          ) : null}
          {!periodLoading && !visiblePeriodError && !monthData?.monthlyBudgets.length ? (
            <Text style={styles.empty}>Nessun budget impostato.</Text>
          ) : null}
          <Link href="/budget" style={styles.textLink}>Gestisci i budget →</Link>
        </View>
      </View>
    </ScrollView>
  );
}

function currentMonthStart(): string {
  return `${todayISO().slice(0, 7)}-01`;
}

function shiftMonth(value: string, offset: number): string {
  const [year, month] = value.slice(0, 7).split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function endOfMonth(monthStart: string): string {
  const [year, month] = monthStart.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function readPatrimonioToggles(value: unknown): PatrimonioToggles {
  const saved = asRecord(value);
  return {
    liquidi: typeof saved.liquidi === "boolean" ? saved.liquidi : true,
    investimenti: typeof saved.investimenti === "boolean" ? saved.investimenti : true,
    tfr: typeof saved.tfr === "boolean" ? saved.tfr : false,
    crediti: typeof saved.crediti === "boolean" ? saved.crediti : false,
  };
}

function quoteRefreshSummary(result: MarketQuoteResponse, state: FinanceState): string {
  const updated = result.quotes.length
    ? `${result.quotes.length} quotazioni aggiornate.`
    : "";
  const failures = result.failures.map((failure) => {
    const asset = state.assets
      .map(asRecord)
      .find((record) => stringField(record.id) === failure.assetId);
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

function portfolioValueAtDate(
  state: FinanceState,
  date: string,
  currency: string,
  currentValue?: number,
): number {
  const currentMonth = todayISO().slice(0, 7);
  if (currentValue !== undefined && date.slice(0, 7) === currentMonth) return currentValue;

  if (date.slice(0, 7) !== currentMonth) {
    const snapshot = state.portfolioSnapshots
      .map(asRecord)
      .find((item) => item.mese === date.slice(0, 7));
    if (snapshot && typeof snapshot.valore === "number") return snapshot.valore;
  }

  return state.assets.reduce<number>((portfolioValue, assetValue) => {
    const asset = asRecord(assetValue);
    const assetId = stringField(asset.id);
    if (!assetId) return portfolioValue;
    const quote = asRecord(state.quotes[assetId]);
    const assetCurrency = stringField(quote.valuta) || stringField(asset.valuta) || currency;
    if (assetCurrency !== currency) return portfolioValue;

    let quantity = 0;
    for (const tradeValue of state.trades) {
      const trade = asRecord(tradeValue);
      if (trade.assetId !== assetId || typeof trade.data !== "string" || trade.data > date) continue;
      const tradeQuantity = numberField(trade.quantita);
      if (trade.tipo === "acquisto") quantity += tradeQuantity;
      if (trade.tipo === "vendita") quantity = Math.max(0, quantity - tradeQuantity);
    }
    if (quantity <= 0) return portfolioValue;

    const history = Array.isArray(quote.storico)
      ? quote.storico.map(asRecord)
        .filter((entry) => typeof entry.data === "string" && entry.data <= date)
        .sort((left, right) => stringField(left.data).localeCompare(stringField(right.data)))
      : [];
    const historicalPrice = history.length
      ? numberField(history[history.length - 1].prezzo)
      : 0;
    const price = date.slice(0, 7) === currentMonth
      ? numberField(quote.prezzo) || historicalPrice
      : historicalPrice;
    return portfolioValue + quantity * price;
  }, 0);
}

function tfrValueAtDate(state: FinanceState, date: string): number {
  const month = date.slice(0, 7);
  return state.tfrEntries
    .map(asRecord)
    .filter((entry) => stringField(entry.mese) <= month)
    .reduce(
      (total, entry) =>
        total +
        numberField(entry.maturato) +
        numberField(entry.rivalutazione) -
        numberField(entry.anticipo) -
        numberField(entry.liquidazione),
      0,
    );
}

function creditValueAtDate(state: FinanceState, date: string): number {
  const today = todayISO();
  const transactionDates = new Map(
    state.transactions.map((transaction) => [transaction.id, transaction.data]),
  );
  return state.credits.reduce((total, credit) => {
    const remaining = Math.max(0, credit.importo - credit.riscosso);
    if (!remaining) return total;
    if (credit.movimentoId) {
      const movementDate = transactionDates.get(credit.movimentoId);
      return movementDate && movementDate <= date ? total + remaining : total;
    }
    return date === today ? total + remaining : total;
  }, 0);
}

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberField(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

interface CashPoint {
  date: string;
  value: number;
}

function buildCashSeries(
  openingBalance: number,
  transactions: { data: string; tipo: string; importo: number }[],
  endDate: string,
  range: 30 | 90 | 365 | "MTD" | "all",
): CashPoint[] {
  const end = new Date(`${endDate}T12:00:00`);
  const oldest = transactions.reduce(
    (value, transaction) => transaction.data < value ? transaction.data : value,
    endDate,
  );
  const days = range === "MTD"
    ? end.getDate() - 1
    : range === "all"
      ? Math.max(29, Math.ceil((end.getTime() - new Date(`${oldest}T12:00:00`).getTime()) / 86400000))
      : range;
  const start = new Date(end);
  start.setDate(start.getDate() - Math.max(days, 1));
  const startDate = start.toISOString().slice(0, 10);
  const events = transactions
    .filter((transaction) => transaction.tipo === "entrata" || transaction.tipo === "spesa")
    .slice()
    .sort((left, right) => left.data.localeCompare(right.data));
  let runningBalance = openingBalance;
  let eventIndex = 0;
  while (eventIndex < events.length && events[eventIndex].data < startDate) {
    const event = events[eventIndex];
    runningBalance += event.tipo === "entrata" ? event.importo : -event.importo;
    eventIndex += 1;
  }
  const points: CashPoint[] = [];
  const step = Math.max(1, Math.ceil(Math.max(days, 1) / 40));
  for (let offset = 0; offset <= Math.max(days, 1); offset += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + offset);
    const isoDate = date.toISOString().slice(0, 10);
    while (eventIndex < events.length && events[eventIndex].data <= isoDate) {
      const event = events[eventIndex];
      runningBalance += event.tipo === "entrata" ? event.importo : -event.importo;
      eventIndex += 1;
    }
    if (offset % step === 0 || offset === Math.max(days, 1)) {
      points.push({ date: isoDate, value: runningBalance });
    }
  }
  return points;
}

function CashBalanceChart({
  points,
  currency,
  height,
}: {
  points: CashPoint[];
  currency: string;
  height: number;
}) {
  const width = 660;
  const padding = 8;
  const values = points.map((point) => point.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const span = max - min || 1;
  const coordinates = points.map((point, index) => ({
    x: padding + (index / Math.max(points.length - 1, 1)) * (width - padding * 2),
    y: padding + ((max - point.value) / span) * (height - padding * 2),
  }));
  const line = coordinates.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  const area = `${line} L${width - padding},${height - padding} L${padding},${height - padding} Z`;
  const firstDate = points[0]?.date;
  const lastDate = points[points.length - 1]?.date;
  return (
    <View style={styles.chartContainer}>
      <Svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#8B9DF9" stopOpacity="0.34" />
            <Stop offset="1" stopColor="#8B9DF9" stopOpacity="0.01" />
          </LinearGradient>
        </Defs>
        <Path d={area} fill="url(#cashFill)" />
        <Path d={line} fill="none" stroke="#8B9DF9" strokeWidth="2.5" />
      </Svg>
      <View style={styles.chartFooter}>
        <Text style={styles.chartDate}>{firstDate ? formatTransactionDate(firstDate) : "—"}</Text>
        <Text style={styles.chartValue}>
          {formatMoney(points[points.length - 1]?.value ?? 0, currency)}
        </Text>
        <Text style={styles.chartDate}>{lastDate ? formatTransactionDate(lastDate) : "—"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28, gap: 18 },
  heading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  eyebrow: { color: "#7C8BA4", fontSize: 10, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: "#F8FAFC", fontSize: 27, fontWeight: "800", marginTop: 4 },
  monthNavigator: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: "#263249", borderRadius: 13, backgroundColor: "#111A2A", padding: 4 },
  monthButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "rgba(255,255,255,0.06)" },
  disabledButton: { opacity: 0.55 },
  monthLabel: { minWidth: 115, color: "#E2E8F0", textAlign: "center", textTransform: "capitalize", fontSize: 12, fontWeight: "700" },
  liquidityCard: { borderWidth: 1, borderColor: "#303A59", borderRadius: 20, backgroundColor: "#111A2A", padding: 19, overflow: "hidden" },
  patrimonioLayout: { gap: 16 },
  patrimonioLayoutWide: { flexDirection: "row", alignItems: "stretch" },
  patrimonioLeft: { minWidth: 0 },
  patrimonioLeftWide: { width: "42%", paddingRight: 16, borderRightWidth: 1, borderRightColor: "rgba(255,255,255,0.07)" },
  patrimonioRight: { minWidth: 0 },
  patrimonioRightWide: { flex: 1 },
  liquidityTop: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  patrimonioHeadline: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  patrimonioTotal: { flex: 1, minWidth: 0 },
  quoteRefreshButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#344158", borderRadius: 9, backgroundColor: "rgba(255,255,255,0.03)" },
  quoteRefreshError: { color: "#97A5BB", fontSize: 10, lineHeight: 15, marginTop: 9 },
  liquidityLabel: { color: "#97A5BB", fontSize: 10, fontWeight: "700", letterSpacing: 1.2, textTransform: "uppercase" },
  liquidityValue: { color: "#F8FAFC", fontSize: 27, fontWeight: "800", marginTop: 5 },
  patrimonioDelta: { color: "#5EEAD4", fontSize: 10, fontWeight: "700", marginTop: 5 },
  patrimonioDeltaNegative: { color: "#FDA4AF" },
  liquidityHint: { maxWidth: 340, color: "#77869E", fontSize: 10, textAlign: "left", lineHeight: 15, marginTop: 8 },
  chartHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 18, marginBottom: 8 },
  chartHeaderWide: { marginTop: 0 },
  chartLabel: { color: "#8996AC", fontSize: 9, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase" },
  chartEmpty: { minHeight: 220, justifyContent: "center", alignItems: "center", borderWidth: 1, borderStyle: "dashed", borderColor: "#33415A", borderRadius: 14, padding: 18, marginTop: 12 },
  chartEmptyWide: { minHeight: 290 },
  chartEmptyTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "700", marginBottom: 5 },
  allocation: { gap: 7, marginTop: 20 },
  allocationRow: { borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.025)", paddingHorizontal: 10, paddingVertical: 8 },
  allocationRowInactive: { opacity: 0.62 },
  allocationHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 7 },
  allocationName: { flexDirection: "row", alignItems: "center", gap: 7 },
  allocationDot: { width: 8, height: 8, borderRadius: 4 },
  allocationLabel: { color: "#E2E8F0", fontSize: 10, fontWeight: "600" },
  allocationLabelInactive: { color: "#8996AC" },
  allocationValue: { color: "#CBD5E1", fontSize: 9, fontWeight: "700" },
  allocationTrack: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.07)", overflow: "hidden" },
  allocationFill: { height: "100%", borderRadius: 2 },
  chartRanges: { flexDirection: "row", gap: 3, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.04)", padding: 3 },
  rangeButton: { paddingHorizontal: 7, paddingVertical: 5, borderRadius: 6 },
  rangeButtonActive: { backgroundColor: "rgba(255,255,255,0.12)" },
  rangeText: { color: "#77869E", fontSize: 8, fontWeight: "700" },
  rangeTextActive: { color: "#E2E8F0" },
  chartContainer: { width: "100%", minHeight: 165 },
  chartFooter: { flexDirection: "row", justifyContent: "space-between", gap: 5, marginTop: 5 },
  chartDate: { color: "#718098", fontSize: 8 },
  chartValue: { color: "#CBD5E1", fontSize: 9, fontWeight: "700" },
  error: { color: "#FDA4AF", fontSize: 11 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  section: { minWidth: 0, borderWidth: 1, borderColor: "#253148", borderRadius: 18, backgroundColor: "#0D1422", padding: 16 },
  sectionTitle: { color: "#F1F5F9", fontSize: 14, fontWeight: "700" },
  attentionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  attentionCard: { flex: 1, minWidth: 270, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 14, backgroundColor: "rgba(255,255,255,0.025)", padding: 13 },
  attentionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingBottom: 10 },
  muted: { color: "#8996AC", fontSize: 10 },
  creditAmount: { color: "#FDE68A", fontSize: 20, fontWeight: "800", marginTop: 4 },
  recurringAmount: { color: "#C7D2FE", fontSize: 19, fontWeight: "800", marginTop: 4 },
  attentionRow: { minHeight: 43, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)", paddingVertical: 7 },
  rowInfo: { flex: 1, minWidth: 0 },
  rowTitle: { color: "#E2E8F0", fontSize: 11, fontWeight: "600" },
  rowSubtitle: { color: "#748198", fontSize: 9, marginTop: 3 },
  creditAmountSmall: { color: "#FDE68A", fontSize: 10, fontWeight: "700" },
  recurringAmountSmall: { color: "#C7D2FE", fontSize: 10, fontWeight: "700" },
  empty: { color: "#7F8CA3", fontSize: 11, lineHeight: 17, paddingVertical: 12 },
  textLink: { color: "#A5B4FC", fontSize: 10, fontWeight: "700", textDecorationLine: "none", marginTop: 10 },
  contentGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 14 },
  transactionsSection: { flex: 3, minWidth: 300 },
  budgetSection: { flex: 2, minWidth: 270 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 },
  transactionList: { borderTopWidth: 1, borderTopColor: "#202B40" },
  emptyState: { minHeight: 150, alignItems: "center", justifyContent: "center", borderTopWidth: 1, borderTopColor: "#202B40", paddingVertical: 20, gap: 12 },
  emptyTitle: { color: "#AAB5C7", fontSize: 11 },
  secondaryButton: { borderWidth: 1, borderColor: "#465475", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 },
  secondaryButtonText: { color: "#D6DEFA", fontSize: 10, fontWeight: "700" },
  budgetCard: { borderWidth: 1, borderColor: "rgba(255,255,255,0.06)", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.025)", padding: 11, marginTop: 10 },
  budgetHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  budgetName: { flex: 1, color: "#E2E8F0", fontSize: 10, fontWeight: "600" },
  budgetPercent: { color: "#5EEAD4", fontSize: 9, fontWeight: "700" },
  overBudget: { color: "#FDA4AF" },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.07)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 3 },
  budgetDetails: { color: "#77869E", fontSize: 9, marginTop: 6 },
});
