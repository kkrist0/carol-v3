import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney, formatTransactionDate } from "./format";
import type { FinanceState } from "./model";

type ReportMode = "mese" | "anno" | "intervallo";
type MonthSummary = { month: string; income: number; expense: number; investment: number; transfer: number };

export function ReportsScreen() {
  const { state, saveProfileState } = useFinance();
  const saveSettings = useCallback(
    (settings: FinanceState["settings"]) => saveProfileState({ settings }),
    [saveProfileState],
  );
  if (!state) return null;
  return (
    <ReportsContent
      state={state}
      saveSettings={saveSettings}
    />
  );
}

function ReportsContent({
  state,
  saveSettings,
}: {
  state: FinanceState;
  saveSettings: (settings: FinanceState["settings"]) => Promise<boolean>;
}) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthNumber = now.getMonth() + 1;
  const currentDay = now.getDate();
  const currentMonth = toMonth(now);
  const savedPeriod = getSavedReportPeriod(state.settings);
  const [mode, setMode] = useState<ReportMode>(savedPeriod.mode ?? "mese");
  const [month, setMonth] = useState(savedPeriod.pMk ?? currentMonth);
  const [year, setYear] = useState(savedPeriod.pYear ?? currentYear);
  const [fromMonth, setFromMonth] = useState(savedPeriod.pFrom ?? `${currentYear}-01`);
  const [toMonthValue, setToMonthValue] = useState(savedPeriod.pTo ?? currentMonth);
  const [showTransfers, setShowTransfers] = useState(false);
  const [compareYear, setCompareYear] = useState(false);
  const transactions = state.transactions.filter((item) => !item.deletedAt);
  const financeCategories = state.categories;
  useEffect(() => {
    const period = { mode, pMk: month, pYear: year, pFrom: fromMonth, pTo: toMonthValue };
    const previous = getSavedReportPeriod(state.settings);
    if (
      previous.mode === period.mode &&
      previous.pMk === period.pMk &&
      previous.pYear === period.pYear &&
      previous.pFrom === period.pFrom &&
      previous.pTo === period.pTo
    ) return;
    const timer = setTimeout(() => {
      void saveSettings({ ...state.settings, lastReportPeriod: period });
    }, 250);
    return () => clearTimeout(timer);
  }, [mode, month, year, fromMonth, toMonthValue, state.settings, saveSettings]);
  const investmentCategoryIds = useMemo(
    () => new Set((financeCategories ?? []).filter((category) =>
      category.gruppi.includes("Investimenti") || category.gruppo.split("|").includes("Investimenti"),
    ).map((category) => category.id)),
    [financeCategories],
  );
  const isInvestment = useCallback(
    (item: (typeof transactions)[number]) =>
      item.tipo === "investimento" ||
      item.tags.includes("investimento") ||
      Boolean(item.categoria && investmentCategoryIds.has(item.categoria)),
    [investmentCategoryIds],
  );
  const periodMonths = useMemo(() => {
    if (mode === "mese") return [month];
    if (mode === "anno") return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
    const start = isMonth(fromMonth) ? fromMonth : currentMonth;
    const end = isMonth(toMonthValue) ? toMonthValue : currentMonth;
    return monthsBetween(start <= end ? start : end, start <= end ? end : start, 72);
  }, [mode, month, year, fromMonth, toMonthValue, currentMonth]);
  const periodSet = useMemo(() => new Set(periodMonths), [periodMonths]);
  const monthly = useMemo(() => periodMonths.map((value): MonthSummary => {
    const entries = transactions.filter((item) => item.data.slice(0, 7) === value);
    return {
      month: value,
      income: entries.filter((item) => item.tipo === "entrata").reduce((sum, item) => sum + item.importo, 0),
      expense: entries.filter((item) => item.tipo === "spesa" && !isInvestment(item)).reduce((sum, item) => sum + item.importo, 0),
      investment: entries.filter(isInvestment).reduce((sum, item) => sum + item.importo, 0),
      transfer: entries.filter((item) => item.tipo === "trasferimento").reduce((sum, item) => sum + item.importo, 0),
    };
  }), [periodMonths, transactions, isInvestment]);
  const income = monthly.reduce((sum, item) => sum + item.income, 0);
  const expense = monthly.reduce((sum, item) => sum + item.expense, 0);
  const investment = monthly.reduce((sum, item) => sum + item.investment, 0);
  const savings = income - expense - investment;
  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    transactions.filter((item) => item.tipo === "spesa" && !isInvestment(item) && periodSet.has(item.data.slice(0, 7))).forEach((item) => {
      const key = item.categoria ?? "";
      totals.set(key, (totals.get(key) ?? 0) + item.importo);
    });
    return [...totals.entries()].map(([id, value]) => ({
      id,
      name: financeCategories?.find((category) => category.id === id)?.nome ?? "Senza categoria",
      color: financeCategories?.find((category) => category.id === id)?.colore ?? "#8B9DF9",
      value,
    })).sort((a, b) => b.value - a.value).slice(0, 10);
  }, [transactions, periodSet, financeCategories, isInvestment]);
  const daily = useMemo(() => {
    if (mode !== "mese") return [];
    return transactions.filter((item) => item.tipo === "spesa" && !isInvestment(item) && item.data.slice(0, 7) === month)
      .sort((a, b) => b.data.localeCompare(a.data)).slice(0, 12);
  }, [mode, month, transactions, isInvestment]);
  const dailySpending = useMemo(() => {
    if (mode !== "mese") return [];
    const [selectedYear, selectedMonth] = month.split("-").map(Number);
    const days = new Date(selectedYear, selectedMonth, 0).getDate();
    const spendingByDay = new Map<number, number>();
    transactions
      .filter((item) => item.tipo === "spesa" && !isInvestment(item) && item.data.slice(0, 7) === month)
      .forEach((item) => {
        const day = Number(item.data.slice(8, 10));
        spendingByDay.set(day, (spendingByDay.get(day) ?? 0) + item.importo);
      });
    return Array.from({ length: days }, (_, index) => ({
      day: index + 1,
      amount: spendingByDay.get(index + 1) ?? 0,
    }));
  }, [mode, month, transactions, isInvestment]);
  const annualSummary = useMemo(() => {
    if (mode !== "anno") return null;
    const monthsWithTransactions = monthly.filter((item) => item.month <= currentMonth && (item.income || item.expense || item.investment));
    const monthsElapsed = year < currentYear ? 12 : year === currentYear ? currentMonthNumber : 0;
    const expenseTotal = monthly
      .filter((item) => item.month <= currentMonth)
      .reduce((sum, item) => sum + item.expense, 0);
    const costliest = monthsWithTransactions.reduce<MonthSummary | null>(
      (best, item) => !best || item.expense > best.expense ? item : best,
      null,
    );
    const bestSavings = monthsWithTransactions.reduce<MonthSummary | null>(
      (best, item) => !best || item.income - item.expense - item.investment > best.income - best.expense - best.investment
        ? item
        : best,
      null,
    );
    const categoryTotals = new Map<string, { amount: number; count: number }>();
    transactions
    .filter((item) => item.tipo === "spesa" && !isInvestment(item) && item.data.startsWith(String(year)) && item.data <= todayDate(currentMonth, currentDay))
      .forEach((item) => {
        const key = item.categoria ?? "";
        const current = categoryTotals.get(key) ?? { amount: 0, count: 0 };
        categoryTotals.set(key, { amount: current.amount + item.importo, count: current.count + 1 });
      });
    const topCategory = [...categoryTotals.entries()].sort((left, right) => right[1].amount - left[1].amount)[0];
    const mostUsedCategory = [...categoryTotals.entries()].sort((left, right) => right[1].count - left[1].count)[0];
    return {
      costliest,
      bestSavings,
      topCategory,
      mostUsedCategory,
      averageExpense: expenseTotal / Math.max(1, monthsElapsed),
    };
  }, [mode, monthly, transactions, year, isInvestment, currentMonth, currentYear, currentMonthNumber, currentDay]);
  const previousMonthSummary = useMemo(() => {
    if (mode !== "mese") return null;
    const previousMonth = shiftMonth(month, -12);
    const entries = transactions.filter((item) => item.data.slice(0, 7) === previousMonth);
    if (!entries.length) return null;
    return {
      month: previousMonth,
      income: entries.filter((item) => item.tipo === "entrata").reduce((sum, item) => sum + item.importo, 0),
      expense: entries.filter((item) => item.tipo === "spesa" && !isInvestment(item)).reduce((sum, item) => sum + item.importo, 0),
    };
  }, [mode, month, transactions, isInvestment]);
  const averageDailyExpense = useMemo(() => {
    if (mode !== "mese") return 0;
    const [selectedYear, selectedMonth] = month.split("-").map(Number);
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const elapsedDays = month === currentMonth ? new Date().getDate() : daysInMonth;
    return expense / Math.max(1, elapsedDays);
  }, [mode, month, currentMonth, expense]);
  const annualBalances = useMemo(() => {
    if (mode !== "anno" || !state) return [];
    const initialBalance = state.accounts.reduce((sum, account) => sum + account.saldoIniziale, 0);
    const yearStartBalance = balanceAtDate(initialBalance, transactions, endOfMonth(shiftMonth(`${year}-01`, -1)));
    return monthly.map((summary) => {
      if (summary.month > currentMonth) {
        return { month: summary.month, balance: null, previousYearBalance: null, savingsAccumulated: null };
      }
      const endDate = endOfMonth(summary.month);
      const balance = balanceAtDate(initialBalance, transactions, endDate);
      const previousMonth = shiftMonth(summary.month, -12);
      const previousYearBalance = compareYear && previousMonth <= currentMonth
        ? balanceAtDate(initialBalance, transactions, endOfMonth(previousMonth))
        : null;
      return { month: summary.month, balance, previousYearBalance, savingsAccumulated: balance - yearStartBalance };
    });
  }, [mode, state, monthly, transactions, compareYear, currentMonth, year]);
  const annualGrowth = useMemo(() => {
    if (mode !== "anno" || year > currentYear) return null;
    const initialBalance = state.accounts.reduce((sum, account) => sum + account.saldoIniziale, 0);
    const endDate = year === currentYear ? todayDate(currentMonth, currentDay) : `${year}-12-31`;
    const endBalance = balanceAtDate(initialBalance, transactions, endDate);
    const previousYearBalance = balanceAtDate(initialBalance, transactions, `${year - 1}-12-31`);
    const change = endBalance - previousYearBalance;
    return {
      change,
      percent: previousYearBalance !== 0 ? (change / Math.abs(previousYearBalance)) * 100 : null,
    };
  }, [mode, year, currentYear, currentMonth, currentDay, state.accounts, transactions]);

  const currency = currencyForState(state);
  const periodLabel = mode === "mese" ? labelMonth(month) : mode === "anno" ? `Anno ${year}` : `${labelMonth(periodMonths[0])} – ${labelMonth(periodMonths[periodMonths.length - 1])}`;
  const maxFlow = Math.max(1, ...monthly.flatMap((item) => [item.income, item.expense, ...(showTransfers ? [item.transfer] : [])]));
  const endingDate = `${periodMonths[periodMonths.length - 1] ?? currentMonth}-31`;
  const balanceAtEnd = state.accounts.reduce((total, account) => total + account.saldoIniziale, 0)
    + transactions.filter((item) => item.data <= endingDate && item.tipo !== "trasferimento")
      .reduce((total, item) => total + (item.tipo === "entrata" ? item.importo : item.tipo === "spesa" ? -item.importo : 0), 0);
  const maxCategory = Math.max(1, ...categories.map((category) => category.value));
  const maxDaily = Math.max(1, ...dailySpending.map((item) => item.amount));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.eyebrow}>ANALISI</Text>
        <Text style={styles.title}>Report e tendenze</Text>
        <Text style={styles.subtitle}>Riepiloghi calcolati sui movimenti del tuo account.</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.tabs}>{(["mese", "anno", "intervallo"] as ReportMode[]).map((value) => <Pressable key={value} onPress={() => setMode(value)} style={[styles.tab, mode === value && styles.activeTab]}><Text style={[styles.tabText, mode === value && styles.activeTabText]}>{value === "mese" ? "Mese" : value === "anno" ? "Anno" : "Intervallo"}</Text></Pressable>)}</View>
        {mode === "mese" ? <View style={styles.periodRow}><Pressable onPress={() => setMonth((value) => shiftMonth(value, -1))} style={styles.arrow}><Text style={styles.arrowText}>‹</Text></Pressable><Text style={styles.periodLabel}>{labelMonth(month)}</Text><Pressable onPress={() => setMonth((value) => shiftMonth(value, 1))} style={styles.arrow}><Text style={styles.arrowText}>›</Text></Pressable></View> : null}
        {mode === "anno" ? <View style={styles.periodRow}><Pressable onPress={() => setYear((value) => value - 1)} style={styles.arrow}><Text style={styles.arrowText}>‹</Text></Pressable><Text style={styles.periodLabel}>{year}</Text><Pressable onPress={() => setYear((value) => value + 1)} style={styles.arrow}><Text style={styles.arrowText}>›</Text></Pressable></View> : null}
        {mode === "intervallo" ? <View style={styles.rangeRow}><MonthField label="DA" value={fromMonth} onChange={setFromMonth} /><MonthField label="A" value={toMonthValue} onChange={setToMonthValue} /></View> : null}
      </View>

      <View style={styles.metrics}>
        <Metric label="Entrate" value={formatMoney(income, currency)} color="#5EEAD4" />
        <Metric label="Uscite" value={formatMoney(expense, currency)} color="#FDA4AF" />
        <Metric label="Investimenti registrati" value={formatMoney(investment, currency)} color="#A78BFA" />
        <Metric label="Risparmio netto" value={formatMoney(savings, currency)} color={savings >= 0 ? "#5EEAD4" : "#FDA4AF"} />
        <Metric label={mode === "mese" ? "Media spesa giornaliera" : "Patrimonio stimato a fine periodo"} value={formatMoney(mode === "mese" ? averageDailyExpense : balanceAtEnd, currency)} color={mode === "mese" ? "#A5B4FC" : "#A5B4FC"} />
      </View>
      {previousMonthSummary ? (
        <View style={styles.comparison}>
          <Text style={styles.comparisonText}>
            Rispetto a {labelMonth(previousMonthSummary.month).toLowerCase()}: spese {expense >= previousMonthSummary.expense ? "aumentate" : "diminuite"} di{" "}
            <Text style={[styles.comparisonStrong, { color: expense >= previousMonthSummary.expense ? "#FDA4AF" : "#5EEAD4" }]}>{formatMoney(Math.abs(expense - previousMonthSummary.expense), currency)}</Text>
            {previousMonthSummary.expense > 0 ? ` (${expense >= previousMonthSummary.expense ? "+" : "−"}${Math.abs(((expense - previousMonthSummary.expense) / previousMonthSummary.expense) * 100).toFixed(0)}%)` : ""}
            , entrate {income >= previousMonthSummary.income ? "in crescita" : "in calo"} di{" "}
            <Text style={[styles.comparisonStrong, { color: income >= previousMonthSummary.income ? "#5EEAD4" : "#FDA4AF" }]}>{formatMoney(Math.abs(income - previousMonthSummary.income), currency)}</Text>.
          </Text>
        </View>
      ) : null}
      {annualSummary ? (
        <View style={styles.metrics}>
          <Metric
            label="Mese più costoso"
            value={annualSummary.costliest ? `${labelMonth(annualSummary.costliest.month, true)} · ${formatMoney(annualSummary.costliest.expense, currency)}` : "—"}
            color="#FDA4AF"
          />
          <Metric
            label="Miglior risparmio"
            value={annualSummary.bestSavings ? `${labelMonth(annualSummary.bestSavings.month, true)} · ${formatMoney(annualSummary.bestSavings.income - annualSummary.bestSavings.expense - annualSummary.bestSavings.investment, currency)}` : "—"}
            color="#5EEAD4"
          />
          <Metric
            label="Categoria più costosa"
            value={annualSummary.topCategory ? `${financeCategories?.find((category) => category.id === annualSummary.topCategory?.[0])?.nome ?? "Senza categoria"} · ${formatMoney(annualSummary.topCategory[1].amount, currency)}` : "—"}
            color="#A5B4FC"
          />
          <Metric
            label="Categoria più usata"
            value={annualSummary.mostUsedCategory ? `${financeCategories?.find((category) => category.id === annualSummary.mostUsedCategory?.[0])?.nome ?? "Senza categoria"} · ${annualSummary.mostUsedCategory[1].count} volte` : "—"}
            color="#C7D2FE"
          />
          <Metric label="Media spese / mese" value={formatMoney(annualSummary.averageExpense, currency)} color="#A5B4FC" />
        </View>
      ) : null}
      {annualGrowth ? (
        <View style={styles.comparison}>
          <Text style={styles.comparisonText}>
            Patrimonio {annualGrowth.change >= 0 ? "cresciuto" : "diminuito"} di{" "}
            <Text style={[styles.comparisonStrong, { color: annualGrowth.change >= 0 ? "#5EEAD4" : "#FDA4AF" }]}>
              {formatMoney(Math.abs(annualGrowth.change), currency)}
            </Text>
            {annualGrowth.percent !== null
              ? ` (${annualGrowth.change >= 0 ? "+" : "−"}${Math.abs(annualGrowth.percent).toFixed(1)}%)`
              : ""} rispetto a fine {year - 1}.
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.cardHeading}>
          <Text style={styles.sectionTitle}>Entrate e uscite · {periodLabel}</Text>
          <Pressable accessibilityRole="button" onPress={() => setShowTransfers((value) => !value)} style={[styles.toggle, showTransfers && styles.toggleActive]}>
            <Text style={[styles.toggleText, showTransfers && styles.toggleTextActive]}>Trasferimenti {showTransfers ? "visibili" : "esclusi"}</Text>
          </Pressable>
        </View>
        {!monthly.some((item) => item.income || item.expense) ? <Text style={styles.empty}>Nessun movimento nel periodo selezionato.</Text> : monthly.map((item) => (
          <View key={item.month} style={styles.chartRow}>
            <Text style={styles.month}>{labelMonth(item.month, true)}</Text>
            <View style={styles.bars}>
              <Bar label="Entrate" amount={item.income} max={maxFlow} color="#34D399" />
              <Bar label="Uscite" amount={item.expense} max={maxFlow} color="#FB7185" />
              {showTransfers ? <Bar label="Trasferiti" amount={item.transfer} max={maxFlow} color="#94A3B8" /> : null}
            </View>
            <View style={styles.amountPair}><Text style={styles.incomeText}>{formatMoney(item.income, currency)}</Text><Text style={styles.expenseText}>{formatMoney(item.expense, currency)}</Text></View>
          </View>
        ))}
        <Text style={styles.hint}>I trasferimenti tra conti non incidono su entrate, uscite o risparmio. Totale trasferito nel periodo: {formatMoney(monthly.reduce((sum, item) => sum + item.transfer, 0), currency)}.</Text>
      </View>

      {mode === "anno" ? (
        <View style={styles.card}>
          <View style={styles.cardHeading}>
            <Text style={styles.sectionTitle}>Evoluzione del patrimonio · {year}</Text>
            <Pressable accessibilityRole="button" onPress={() => setCompareYear((value) => !value)} style={[styles.toggle, compareYear && styles.toggleActive]}>
              <Text style={[styles.toggleText, compareYear && styles.toggleTextActive]}>Confronta con {year - 1}</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>Stima basata su saldi iniziali e movimenti registrati; i trasferimenti interni non cambiano il totale.</Text>
          {annualBalances.map((item) => {
            const maxBalance = Math.max(1, ...annualBalances.flatMap((row) => [Math.abs(row.balance ?? 0), Math.abs(row.previousYearBalance ?? 0)]));
            return (
              <View key={item.month} style={styles.balanceRow}>
                <Text style={styles.month}>{labelMonth(item.month, true)}</Text>
                <View style={styles.balanceBars}>
                  <View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.min(100, (Math.abs(item.balance ?? 0) / maxBalance) * 100)}%`, backgroundColor: "#A5B4FC" }]} /></View>
                  {compareYear && item.previousYearBalance !== null ? <View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.min(100, (Math.abs(item.previousYearBalance) / maxBalance) * 100)}%`, backgroundColor: "#64748B" }]} /></View> : null}
                </View>
                <View style={styles.balanceLabels}>
                  <Text style={styles.balanceValue}>{item.balance === null ? "—" : formatMoney(item.balance, currency)}</Text>
                  {item.savingsAccumulated !== null ? <Text style={styles.balanceSavings}>Anno {formatMoney(item.savingsAccumulated, currency)}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {mode === "anno" ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Riepilogo mese per mese · {year}</Text>
          {monthly.map((item) => {
            const future = item.month > currentMonth;
            const monthlySavings = item.income - item.expense - item.investment;
            return (
              <View key={item.month} style={[styles.annualRow, future && styles.futureRow]}>
                <Text style={styles.month}>{labelMonth(item.month, true)}</Text>
                <View style={styles.annualValues}>
                  <Text style={styles.incomeText}>Entrate {formatMoney(item.income, currency)}</Text>
                  <Text style={styles.expenseText}>Spese {formatMoney(item.expense, currency)}</Text>
                  <Text style={styles.annualDetail}>Investiti {formatMoney(item.investment, currency)}</Text>
                  <Text style={[styles.annualSavings, monthlySavings < 0 && styles.negativeSavings]}>Risparmio {formatMoney(monthlySavings, currency)}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Spese per categoria</Text>
        {!categories.length ? <Text style={styles.empty}>Nessuna spesa categorizzata nel periodo.</Text> : categories.map((item) => (
          <View key={item.id || item.name} style={styles.categoryRow}>
            <View style={styles.categoryLabel}><View style={[styles.dot, { backgroundColor: item.color }]} /><Text numberOfLines={1} style={styles.categoryName}>{item.name}</Text></View>
            <View style={styles.categoryBarTrack}><View style={[styles.categoryBar, { width: `${Math.max(3, (item.value / maxCategory) * 100)}%`, backgroundColor: item.color }]} /></View>
            <Text style={styles.categoryAmount}>{formatMoney(item.value, currency)}</Text>
          </View>
        ))}
      </View>

      {mode === "mese" ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Intensità di spesa · {labelMonth(month)}</Text>
          <View style={styles.heatGrid}>
            {dailySpending.map(({ day, amount }) => {
              const opacity = amount ? 0.15 + 0.75 * (amount / maxDaily) : 0.04;
              return (
                <View
                  key={day}
                  accessible
                  accessibilityLabel={`Giorno ${day}: ${formatMoney(amount, currency)}`}
                  style={[styles.heatCell, { backgroundColor: `rgba(139,157,249,${opacity})` }]}
                >
                  <Text style={styles.heatDay}>{day}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {daily.length ? <View style={styles.card}><Text style={styles.sectionTitle}>Spese recenti · {labelMonth(month)}</Text>
        {daily.map((item) => <View key={item.id} style={styles.dailyRow}>        <View><Text style={styles.rowTitle}>{item.note || financeCategories?.find((category) => category.id === item.categoria)?.nome || "Spesa"}</Text><Text style={styles.muted}>{formatTransactionDate(item.data)}</Text></View><Text style={styles.expenseText}>{formatMoney(item.importo, currency)}</Text></View>)}
      </View> : null}
      <Text style={styles.footnote}>Il patrimonio è una stima basata sui saldi iniziali e sui movimenti registrati; non include valutazioni di investimento non sincronizzate con i conti.</Text>
    </ScrollView>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color: string }) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, { color }]}>{value}</Text></View>;
}

function Bar({ label, amount, max, color }: { label: string; amount: number; max: number; color: string }) {
  return <View style={styles.barRow}><Text style={styles.barLabel}>{label}</Text><View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.max(amount ? 2 : 0, (amount / max) * 100)}%`, backgroundColor: color }]} /></View></View>;
}

function MonthField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <View style={styles.monthField}><Text style={styles.fieldLabel}>{label}</Text><TextInput onChangeText={onChange} placeholder="AAAA-MM" placeholderTextColor="#68758B" style={styles.input} value={value} /></View>;
}

function toMonth(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`; }
function todayDate(month: string, day: number): string { return `${month}-${String(day).padStart(2, "0")}`; }
function getSavedReportPeriod(settings: FinanceState["settings"]): {
  mode?: ReportMode;
  pMk?: string;
  pYear?: number;
  pFrom?: string;
  pTo?: string;
} {
  const value = settings.lastReportPeriod;
  if (!isRecord(value)) return {};
  return {
    mode: value.mode === "mese" || value.mode === "anno" || value.mode === "intervallo" ? value.mode : undefined,
    pMk: typeof value.pMk === "string" && isMonth(value.pMk) ? value.pMk : undefined,
    pYear: typeof value.pYear === "number" && Number.isInteger(value.pYear) ? value.pYear : undefined,
    pFrom: typeof value.pFrom === "string" && isMonth(value.pFrom) ? value.pFrom : undefined,
    pTo: typeof value.pTo === "string" && isMonth(value.pTo) ? value.pTo : undefined,
  };
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function endOfMonth(value: string): string {
  if (!isMonth(value)) return `${value}-31`;
  const [year, month] = value.split("-").map(Number);
  return `${value}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;
}
function balanceAtDate(initialBalance: number, transactions: FinanceState["transactions"], endDate: string): number {
  return initialBalance + transactions
    .filter((item) => !item.deletedAt && item.data <= endDate && item.tipo !== "trasferimento")
    .reduce((sum, item) => sum + (item.tipo === "entrata" ? item.importo : item.tipo === "spesa" ? -item.importo : 0), 0);
}
function shiftMonth(value: string, delta: number): string {
  const [year, month] = value.split("-").map(Number);
  return toMonth(new Date(year, month - 1 + delta, 1));
}
function isMonth(value: string): boolean { return /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }
function monthsBetween(start: string, end: string, limit: number): string[] {
  const months = [];
  let current = start;
  while (current <= end && months.length < limit) {
    months.push(current);
    current = shiftMonth(current, 1);
  }
  return months;
}
function labelMonth(value: string, short = false): string {
  if (!isMonth(value)) return value;
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("it-IT", { month: short ? "short" : "long", ...(short ? {} : { year: "numeric" }) });
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, paddingBottom: 48, gap: 16 },
  eyebrow: { color: "#77869E", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F8FAFC", fontSize: 25, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8491A6", fontSize: 12, marginTop: 6 },
  card: { backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 16, padding: 17, gap: 10 },
  sectionTitle: { color: "#F8FAFC", fontSize: 15, fontWeight: "800" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  tab: { borderWidth: 1, borderColor: "#33415A", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  activeTab: { borderColor: "#7185F1", backgroundColor: "#202A3F" },
  tabText: { color: "#9AA7BD", fontSize: 11, fontWeight: "700" },
  activeTabText: { color: "#F8FAFC" },
  periodRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20, paddingTop: 4 },
  arrow: { width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: "#1B2639", borderRadius: 9 },
  arrowText: { color: "#DCE4F1", fontSize: 24, lineHeight: 28 },
  periodLabel: { color: "#F8FAFC", fontSize: 16, fontWeight: "800", minWidth: 150, textAlign: "center" },
  cardHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  toggle: { borderWidth: 1, borderColor: "#33415A", borderRadius: 20, paddingVertical: 6, paddingHorizontal: 10 },
  toggleActive: { borderColor: "#7185F1", backgroundColor: "#202A3F" },
  toggleText: { color: "#8290A9", fontSize: 10, fontWeight: "700" },
  toggleTextActive: { color: "#DCE4F1" },
  comparison: { borderWidth: 1, borderColor: "#253148", backgroundColor: "#111A2A", borderRadius: 12, padding: 14 },
  comparisonText: { color: "#A6B2C5", fontSize: 12, lineHeight: 19 },
  comparisonStrong: { fontWeight: "800" },
  rangeRow: { flexDirection: "row", gap: 10, paddingTop: 6 },
  monthField: { flex: 1, gap: 5 },
  fieldLabel: { color: "#A6B2C5", fontSize: 9, fontWeight: "800" },
  input: { borderWidth: 1, borderColor: "#33415A", borderRadius: 8, color: "#F8FAFC", paddingHorizontal: 10, paddingVertical: 8, fontSize: 12 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metric: { flex: 1, minWidth: 160, backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 14, padding: 14 },
  metricLabel: { color: "#8290A9", fontSize: 10, lineHeight: 15 },
  metricValue: { fontSize: 18, fontWeight: "800", marginTop: 9 },
  empty: { color: "#8491A6", fontSize: 12, lineHeight: 18, paddingVertical: 5 },
  chartRow: { borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 10, gap: 8 },
  month: { color: "#CFD7E5", fontSize: 11, fontWeight: "700" },
  bars: { gap: 4 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  barLabel: { color: "#8290A9", fontSize: 9, width: 48 },
  barTrack: { height: 7, flex: 1, borderRadius: 4, backgroundColor: "#202B40", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 4 },
  balanceRow: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 9 },
  balanceBars: { flex: 1, gap: 4 },
  balanceLabels: { width: 108, alignItems: "flex-end", gap: 2 },
  balanceValue: { textAlign: "right", color: "#CFD7E5", fontSize: 10 },
  balanceSavings: { textAlign: "right", color: "#5EEAD4", fontSize: 8 },
  annualRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 10 },
  futureRow: { opacity: 0.45 },
  annualValues: { flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  annualDetail: { color: "#A6B2C5", fontSize: 10 },
  annualSavings: { color: "#5EEAD4", fontSize: 10, fontWeight: "700" },
  negativeSavings: { color: "#FDA4AF" },
  amountPair: { flexDirection: "row", justifyContent: "space-between" },
  incomeText: { color: "#5EEAD4", fontSize: 10, fontWeight: "700" },
  expenseText: { color: "#FDA4AF", fontSize: 10, fontWeight: "700" },
  hint: { color: "#64748B", fontSize: 10, lineHeight: 15, marginTop: 4 },
  categoryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  categoryLabel: { width: 105, flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  categoryName: { flex: 1, color: "#CBD5E1", fontSize: 10 },
  categoryBarTrack: { flex: 1, height: 7, backgroundColor: "#202B40", borderRadius: 4, overflow: "hidden" },
  categoryBar: { height: "100%", borderRadius: 4 },
  categoryAmount: { minWidth: 66, textAlign: "right", color: "#CFD7E5", fontSize: 10 },
  heatGrid: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 4 },
  heatCell: { width: 30, aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  heatDay: { color: "#AAB5C7", fontSize: 9 },
  dailyRow: { borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowTitle: { color: "#E2E8F0", fontSize: 11, fontWeight: "700" },
  muted: { color: "#8290A9", fontSize: 10, marginTop: 3 },
  footnote: { color: "#64748B", fontSize: 10, lineHeight: 15, paddingHorizontal: 2 },
});
