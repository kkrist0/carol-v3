import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, ChevronRight, Search } from "lucide-react-native";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney } from "./format";
import type { Transaction } from "./model";
import { TransactionFormModal } from "./components/TransactionFormModal";
import { TransactionRow } from "./components/TransactionRow";

type PeriodMode = "tutto" | "mese" | "anno" | "intervallo";
type ListMode = "gruppi" | "lista";

export function TransactionsScreen() {
  const router = useRouter();
  const { create } = useLocalSearchParams<{ create?: string }>();
  const {
    state,
    addTransaction: createTransactionInBackend,
    updateTransaction: updateTransactionInBackend,
    removeTransaction,
    saving,
  } = useFinance();
  const [formVisible, setFormVisible] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [newTransactionType, setNewTransactionType] = useState<"spesa" | "entrata" | "trasferimento">("spesa");
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  useEffect(() => {
    if (create !== "transfer") return;
    const timer = setTimeout(() => {
      setEditingTransaction(null);
      setNewTransactionType("trasferimento");
      setFormVisible(true);
      router.setParams({ create: "" });
    }, 0);
    return () => clearTimeout(timer);
  }, [create, router]);
  const currentMonth = currentMonthKey();
  const currentYear = Number(currentMonth.slice(0, 4));
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [periodMode, setPeriodMode] = useState<PeriodMode>("tutto");
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [fromMonth, setFromMonth] = useState(currentMonth);
  const [toMonth, setToMonth] = useState(currentMonth);
  const [listMode, setListMode] = useState<ListMode>("gruppi");
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(
    () => new Set([currentMonth]),
  );

  const transactions = useMemo(() => state?.transactions ?? [], [state?.transactions]);
  const accountsById = useMemo(
    () => new Map((state?.accounts ?? []).map((account) => [account.id, account])),
    [state?.accounts],
  );
  const categoriesById = useMemo(
    () => new Map((state?.categories ?? []).map((category) => [category.id, category])),
    [state?.categories],
  );
  const currency = state ? currencyForState(state) : "EUR";
  const [periodStart, periodEnd] = useMemo(() => {
    if (periodMode === "mese") return [selectedMonth, selectedMonth];
    if (periodMode === "anno") return [`${selectedYear}-01`, `${selectedYear}-12`];
    if (periodMode === "intervallo") {
      return fromMonth <= toMonth ? [fromMonth, toMonth] : [toMonth, fromMonth];
    }
    return ["", ""];
  }, [periodMode, selectedMonth, selectedYear, fromMonth, toMonth]);
  const periodLabel = periodMode === "tutto"
    ? "Tutto lo storico"
    : periodMode === "mese"
      ? formatMonth(selectedMonth)
      : periodMode === "anno"
        ? `Anno ${selectedYear}`
        : `${formatMonth(periodStart)} → ${formatMonth(periodEnd)}`;

  const filtered = useMemo(() => {
    const query = normalize(search.trim());
    return transactions.filter((transaction) => {
      const month = transaction.data.slice(0, 7);
      if (periodStart && (month < periodStart || month > periodEnd)) return false;
      if (typeFilter && transaction.tipo !== typeFilter) return false;
      if (categoryFilter && transaction.categoria !== categoryFilter) return false;
      if (
        accountFilter &&
        transaction.conto !== accountFilter &&
        transaction.contoDest !== accountFilter
      ) return false;
      if (query) {
        const category = categoriesById.get(transaction.categoria ?? "");
        const account = accountsById.get(transaction.conto);
        const haystack = normalize([
          transaction.note,
          transaction.compagnia,
          category?.nome,
          category?.gruppo,
          transaction.sottocategoria,
          account?.nome,
          transaction.data,
          ...transaction.tags,
        ].filter(Boolean).join(" "));
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [
    transactions,
    search,
    typeFilter,
    categoryFilter,
    accountFilter,
    periodStart,
    periodEnd,
    categoriesById,
    accountsById,
  ]);
  const expenses = filtered
    .filter((transaction) => transaction.tipo === "spesa")
    .reduce((sum, transaction) => sum + transaction.importo, 0);
  const income = filtered
    .filter((transaction) => transaction.tipo === "entrata")
    .reduce((sum, transaction) => sum + transaction.importo, 0);
  const groups = useMemo(() => {
    const grouped = new Map<string, Transaction[]>();
    for (const transaction of filtered) {
      const month = transaction.data.slice(0, 7);
      const existing = grouped.get(month) ?? [];
      existing.push(transaction);
      grouped.set(month, existing);
    }
    return [...grouped.entries()]
      .sort(([left], [right]) => right.localeCompare(left))
      .map(([month, rows]) => ({
        month,
        rows,
        expenses: rows
          .filter((transaction) => transaction.tipo === "spesa")
          .reduce((sum, transaction) => sum + transaction.importo, 0),
        income: rows
          .filter((transaction) => transaction.tipo === "entrata")
          .reduce((sum, transaction) => sum + transaction.importo, 0),
      }));
  }, [filtered]);
  const monthlyChart = useMemo(() => {
    if (periodMode === "tutto" || periodMode === "mese") return [];
    const months: string[] = [];
    let month = periodStart;
    while (month && month <= periodEnd && months.length < 72) {
      months.push(month);
      month = addMonth(month, 1);
    }
    return months.map((key) => {
      const rows = filtered.filter((transaction) => transaction.data.startsWith(key));
      return {
        month: key,
        label: formatMonthShort(key),
        expense: rows
          .filter((transaction) => transaction.tipo === "spesa")
          .reduce((sum, transaction) => sum + transaction.importo, 0),
        income: rows
          .filter((transaction) => transaction.tipo === "entrata")
          .reduce((sum, transaction) => sum + transaction.importo, 0),
      };
    });
  }, [filtered, periodEnd, periodMode, periodStart]);
  const categoryDistribution = useMemo(() => {
    const totals = new Map<string, number>();
    for (const transaction of filtered) {
      if (transaction.tipo !== "spesa") continue;
      const key = transaction.categoria ?? "";
      totals.set(key, (totals.get(key) ?? 0) + transaction.importo);
    }
    return [...totals.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 6);
  }, [filtered]);
  const maxCategorySpend = Math.max(1, ...categoryDistribution.map(([, value]) => value));

  if (!state) return null;

  async function addTransaction(transaction: Transaction): Promise<boolean> {
    return editingTransaction
      ? updateTransactionInBackend(transaction)
      : createTransactionInBackend(transaction);
  }

  function openCreateForm() {
    setEditingTransaction(null);
    setNewTransactionType("spesa");
    setFormVisible(true);
  }

  async function deletePendingTransaction() {
    if (!pendingDelete) return;
    if (await removeTransaction(pendingDelete.id)) setPendingDelete(null);
  }

  function resetFilters() {
    setSearch("");
    setTypeFilter("");
    setCategoryFilter("");
    setAccountFilter("");
  }

  function toggleMonth(month: string) {
    setExpandedMonths((current) => {
      const next = new Set(current);
      if (next.has(month)) next.delete(month);
      else next.add(month);
      return next;
    });
  }

  function moveRangeMonth(target: "selected" | "from" | "to", delta: number) {
    const setter = target === "selected"
      ? setSelectedMonth
      : target === "from"
        ? setFromMonth
        : setToMonth;
    setter((month) => addMonth(month, delta));
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.heading}>
          <View>
            <Text style={styles.eyebrow}>MOVIMENTI</Text>
            <Text style={styles.title}>Spese ed entrate nel tempo</Text>
            <Text style={styles.caption}>
              {filtered.length} {filtered.length === 1 ? "movimento" : "movimenti"} · {periodLabel}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={openCreateForm}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, saving && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>+ Nuovo</Text>
          </Pressable>
        </View>

        <View style={styles.filterCard}>
          <View style={styles.periodModes}>
            {([
              ["tutto", "Tutto"],
              ["mese", "Mese"],
              ["anno", "Anno"],
              ["intervallo", "Intervallo"],
            ] as const).map(([value, label]) => (
              <FilterChip key={value} active={periodMode === value} label={label} onPress={() => setPeriodMode(value)} />
            ))}
          </View>
          {periodMode === "mese" ? (
            <MonthPicker
              month={selectedMonth}
              onChange={(delta) => moveRangeMonth("selected", delta)}
              label={formatMonth(selectedMonth)}
            />
          ) : null}
          {periodMode === "anno" ? (
            <MonthPicker
              month={`${selectedYear}-01`}
              label={String(selectedYear)}
              onChange={(delta) => setSelectedYear((year) => Math.min(currentYear, Math.max(2000, year + delta)))}
            />
          ) : null}
          {periodMode === "intervallo" ? (
            <View style={styles.rangeControls}>
              <MonthPicker month={fromMonth} label={`Da ${formatMonthShort(fromMonth)}`} onChange={(delta) => moveRangeMonth("from", delta)} />
              <Text style={styles.rangeArrow}>→</Text>
              <MonthPicker month={toMonth} label={`A ${formatMonthShort(toMonth)}`} onChange={(delta) => moveRangeMonth("to", delta)} />
            </View>
          ) : null}

          <View style={styles.filterFields}>
            <View style={styles.searchBox}>
              <Search size={16} color="#8794AA" />
              <TextInput
                accessibilityLabel="Cerca movimenti"
                onChangeText={(value) => { setSearch(value); setVisibleLimit(60); }}
                placeholder="Cerca note, categorie, tag…"
                placeholderTextColor="#718098"
                style={styles.searchInput}
                value={search}
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
              <FilterChip active={!typeFilter} label="Tutti i tipi" onPress={() => setTypeFilter("")} />
              <FilterChip active={typeFilter === "spesa"} label="Spese" onPress={() => setTypeFilter(typeFilter === "spesa" ? "" : "spesa")} />
              <FilterChip active={typeFilter === "entrata"} label="Entrate" onPress={() => setTypeFilter(typeFilter === "entrata" ? "" : "entrata")} />
              <FilterChip active={typeFilter === "trasferimento"} label="Trasferimenti" onPress={() => setTypeFilter(typeFilter === "trasferimento" ? "" : "trasferimento")} />
            </ScrollView>
          </View>
          <View style={styles.selectionFilters}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
              <FilterChip active={!categoryFilter} label="Tutte le categorie" onPress={() => setCategoryFilter("")} />
              {[...state.categories].sort((left, right) => left.ordine - right.ordine).map((category) => (
                <FilterChip
                  key={category.id}
                  active={categoryFilter === category.id}
                  label={`${category.icona} ${category.nome}`}
                  onPress={() => setCategoryFilter(categoryFilter === category.id ? "" : category.id)}
                />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
              <FilterChip active={!accountFilter} label="Tutti i conti" onPress={() => setAccountFilter("")} />
              {state.accounts.map((account) => (
                <FilterChip
                  key={account.id}
                  active={accountFilter === account.id}
                  label={`${account.icona} ${account.nome}`}
                  onPress={() => setAccountFilter(accountFilter === account.id ? "" : account.id)}
                />
              ))}
            </ScrollView>
          </View>
          <Pressable accessibilityRole="button" onPress={resetFilters} style={styles.resetButton}>
            <Text style={styles.resetText}>✕ Azzera filtri</Text>
          </Pressable>
        </View>

        <View style={styles.summaryGrid}>
          <SummaryCard label={`Spese · ${periodLabel}`} value={expenses} currency={currency} tone="negative" />
          <SummaryCard label="Entrate" value={income} currency={currency} tone="positive" />
          <SummaryCard label="Saldo" value={income - expenses} currency={currency} tone={income >= expenses ? "positive" : "negative"} />
        </View>

        {monthlyChart.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Spese mese per mese · {periodLabel}</Text>
            <View style={styles.chart}>
              {monthlyChart.map((month) => {
                const max = Math.max(1, ...monthlyChart.map((item) => item.expense));
                return (
                  <View key={month.month} style={styles.chartColumn}>
                    <View style={styles.chartBarTrack}>
                      <View style={[styles.chartBar, { height: `${Math.max(3, (month.expense / max) * 100)}%` }]} />
                    </View>
                    <Text numberOfLines={1} style={styles.chartLabel}>{month.label}</Text>
                  </View>
                );
              })}
            </View>
            {categoryDistribution.length ? (
              <View style={styles.distribution}>
                <Text style={styles.distributionTitle}>Distribuzione categorie</Text>
                {categoryDistribution.map(([categoryId, amount]) => {
                  const category = categoriesById.get(categoryId);
                  return (
                    <View key={categoryId || "uncategorized"} style={styles.distributionRow}>
                      <Text style={styles.categoryIcon}>{category?.icona ?? "•"}</Text>
                      <Text numberOfLines={1} style={styles.distributionName}>{category?.nome ?? "Senza categoria"}</Text>
                      <View style={styles.distributionTrack}>
                        <View style={[styles.distributionFill, { width: `${(amount / maxCategorySpend) * 100}%`, backgroundColor: category?.colore ?? "#8B9DF9" }]} />
                      </View>
                      <Text style={styles.distributionAmount}>{formatMoney(amount, currency)}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.listToolbar}>
          <Text style={styles.caption}>{filtered.length} movimenti</Text>
          <View style={styles.listModes}>
            <FilterChip active={listMode === "gruppi"} label="Per mese" onPress={() => setListMode("gruppi")} />
            <FilterChip active={listMode === "lista"} label="Lista" onPress={() => setListMode("lista")} />
          </View>
        </View>

        {listMode === "gruppi" ? (
          <View style={styles.groups}>
            {groups.map((group) => {
              const expanded = Boolean(search.trim()) || expandedMonths.has(group.month);
              const balance = group.income - group.expenses;
              return (
                <View key={group.month} style={styles.groupCard}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    onPress={() => toggleMonth(group.month)}
                    style={styles.groupHeading}
                  >
                    <Text style={styles.groupTitle}>{expanded ? "⌄" : "›"} {formatMonth(group.month)}</Text>
                    <Text style={[styles.groupBalance, balance < 0 && styles.negativeText]}>
                      {balance >= 0 ? "+" : "−"}{formatMoney(Math.abs(balance), currency)}
                    </Text>
                  </Pressable>
                  {expanded ? (
                    <>
                      {group.rows.map((transaction) => (
                        <TransactionRow
                          key={transaction.id}
                          accountName={accountsById.get(transaction.conto)?.nome}
                          categoryName={categoriesById.get(transaction.categoria ?? "")?.nome}
                          currency={currency}
                          disabled={saving}
                          onEdit={() => { setEditingTransaction(transaction); setFormVisible(true); }}
                          onDelete={() => setPendingDelete(transaction)}
                          transaction={transaction}
                        />
                      ))}
                      <Text style={styles.groupFooter}>
                        Totale {formatMonthShort(group.month)}: {formatMoney(group.expenses, currency)} di spese
                        {group.income > 0 ? ` · ${formatMoney(group.income, currency)} di entrate` : ""}
                      </Text>
                    </>
                  ) : null}
                </View>
              );
            })}
            {!groups.length ? <EmptyState text="Nessun movimento con questi filtri." /> : null}
          </View>
        ) : (
          <View style={styles.listCard}>
            {filtered.slice(0, visibleLimit).map((transaction) => (
              <TransactionRow
                key={transaction.id}
                accountName={accountsById.get(transaction.conto)?.nome}
                categoryName={categoriesById.get(transaction.categoria ?? "")?.nome}
                currency={currency}
                disabled={saving}
                onEdit={() => { setEditingTransaction(transaction); setFormVisible(true); }}
                onDelete={() => setPendingDelete(transaction)}
                transaction={transaction}
              />
            ))}
            {!filtered.length ? <EmptyState text="Nessun risultato con questi filtri." /> : null}
            {filtered.length > visibleLimit ? (
              <Pressable accessibilityRole="button" onPress={() => setVisibleLimit((limit) => limit + 100)} style={styles.loadMore}>
                <Text style={styles.loadMoreText}>Mostra altri {Math.min(100, filtered.length - visibleLimit)}</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </ScrollView>

      {formVisible ? (
        <TransactionFormModal
          key={`${editingTransaction?.id ?? "new"}-${newTransactionType}`}
          accounts={state.accounts}
          categories={state.categories}
          initialType={newTransactionType}
          onClose={() => { setFormVisible(false); setEditingTransaction(null); }}
          onSave={addTransaction}
          saving={saving}
          transaction={editingTransaction}
          visible
        />
      ) : null}
      <Modal
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
        transparent
        visible={pendingDelete !== null}
      >
        <View style={styles.deleteBackdrop}>
          <View style={styles.deleteDialog}>
            <Text style={styles.deleteTitle}>Eliminare il movimento?</Text>
            <Text style={styles.deleteDescription}>
              “{pendingDelete?.note.trim() || pendingDelete?.categoria || "Movimento"}” non sarà più mostrato tra i movimenti attivi.
            </Text>
            <View style={styles.deleteActions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => setPendingDelete(null)} style={styles.cancelButton}>
                <Text style={styles.cancelButtonText}>Annulla</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void deletePendingTransaction()} style={[styles.deleteConfirmButton, saving && styles.disabled]}>
                <Text style={styles.deleteConfirmText}>{saving ? "Eliminazione…" : "Elimina"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function MonthPicker({ month, label, onChange }: { month: string; label: string; onChange: (delta: number) => void }) {
  const isCurrent = month >= currentMonthKey();
  return (
    <View style={styles.monthPicker}>
      <Pressable accessibilityRole="button" accessibilityLabel="Periodo precedente" onPress={() => onChange(-1)} style={styles.monthButton}>
        <ChevronLeft size={16} color="#CBD5E1" />
      </Pressable>
      <Text style={styles.monthLabel}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Periodo successivo" accessibilityState={{ disabled: isCurrent }} disabled={isCurrent} onPress={() => onChange(1)} style={[styles.monthButton, isCurrent && styles.disabled]}>
        <ChevronRight size={16} color={isCurrent ? "#56637A" : "#CBD5E1"} />
      </Pressable>
    </View>
  );
}

function FilterChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[styles.filterChip, active && styles.filterChipActive]}>
      <Text numberOfLines={1} style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function SummaryCard({ label, value, currency, tone }: { label: string; value: number; currency: string; tone: "positive" | "negative" }) {
  return (
    <View style={styles.summaryCard}>
      <Text numberOfLines={1} style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, tone === "positive" ? styles.positiveText : styles.negativeText]}>{formatMoney(value, currency)}</Text>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function currentMonthKey(): string {
  return `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
}

function addMonth(month: string, delta: number): string {
  const [year, value] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, value - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(month: string): string {
  if (!month) return "";
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" })
    .format(new Date(year, value - 1, 15));
}

function formatMonthShort(month: string): string {
  if (!month) return "";
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("it-IT", { month: "short", year: "2-digit" })
    .format(new Date(year, value - 1, 15));
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28, gap: 14 },
  heading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 3 },
  eyebrow: { color: "#7C8BA4", fontSize: 9, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: "#F8FAFC", fontSize: 24, fontWeight: "800", marginTop: 4 },
  caption: { color: "#8694AA", fontSize: 10, marginTop: 5 },
  primaryButton: { minHeight: 40, justifyContent: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 14 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.55 },
  filterCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 13, gap: 11 },
  periodModes: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  filterChip: { minHeight: 32, justifyContent: "center", borderRadius: 9, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 10 },
  filterChipActive: { backgroundColor: "rgba(255,255,255,0.14)" },
  filterChipText: { color: "#9AA7BD", fontSize: 9, fontWeight: "600" },
  filterChipTextActive: { color: "#F1F5F9" },
  monthPicker: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 7, borderWidth: 1, borderColor: "#263249", borderRadius: 10, backgroundColor: "#111A2A", padding: 3 },
  monthButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 7, backgroundColor: "rgba(255,255,255,0.05)" },
  monthLabel: { minWidth: 85, color: "#E2E8F0", textAlign: "center", textTransform: "capitalize", fontSize: 10, fontWeight: "700" },
  rangeControls: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  rangeArrow: { color: "#718098", fontSize: 12 },
  filterFields: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 9 },
  searchBox: { minHeight: 38, flex: 1, minWidth: 190, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#2A354A", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.035)", paddingHorizontal: 10 },
  searchInput: { flex: 1, minWidth: 0, color: "#E2E8F0", fontSize: 11, paddingVertical: 8 },
  filterChips: { flexDirection: "row", gap: 5, paddingRight: 3 },
  selectionFilters: { gap: 8 },
  resetButton: { alignSelf: "flex-end", paddingVertical: 3, paddingHorizontal: 5 },
  resetText: { color: "#FDA4AF", fontSize: 9, fontWeight: "700" },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  summaryCard: { flex: 1, minWidth: 155, borderWidth: 1, borderColor: "#253148", borderRadius: 13, backgroundColor: "#111A2A", padding: 13 },
  summaryLabel: { color: "#8794AA", fontSize: 9 },
  summaryValue: { fontSize: 17, fontWeight: "800", marginTop: 6 },
  positiveText: { color: "#5EEAD4" },
  negativeText: { color: "#FDA4AF" },
  card: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 15 },
  sectionTitle: { color: "#F1F5F9", fontSize: 13, fontWeight: "700" },
  chart: { height: 145, flexDirection: "row", alignItems: "flex-end", gap: 3, marginTop: 14, borderBottomWidth: 1, borderBottomColor: "#253148", paddingHorizontal: 3 },
  chartColumn: { flex: 1, minWidth: 3, height: "100%", justifyContent: "flex-end", alignItems: "center", gap: 4 },
  chartBarTrack: { width: "100%", flex: 1, justifyContent: "flex-end", alignItems: "center" },
  chartBar: { width: "70%", minHeight: 2, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: "#FB7185" },
  chartLabel: { maxWidth: "100%", color: "#718098", fontSize: 7 },
  distribution: { gap: 8, marginTop: 16 },
  distributionTitle: { color: "#718098", fontSize: 9, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  distributionRow: { minHeight: 22, flexDirection: "row", alignItems: "center", gap: 7 },
  categoryIcon: { width: 18, color: "#CBD5E1", fontSize: 11, textAlign: "center" },
  distributionName: { width: 90, color: "#CBD5E1", fontSize: 9 },
  distributionTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.06)", overflow: "hidden" },
  distributionFill: { height: "100%", borderRadius: 3 },
  distributionAmount: { width: 75, color: "#9AA7BD", textAlign: "right", fontSize: 8 },
  listToolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 3 },
  listModes: { flexDirection: "row", gap: 4 },
  groups: { gap: 11 },
  groupCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", paddingHorizontal: 14, paddingVertical: 5 },
  groupHeading: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  groupTitle: { color: "#F1F5F9", fontSize: 12, fontWeight: "700", textTransform: "capitalize" },
  groupBalance: { color: "#5EEAD4", fontSize: 10, fontWeight: "700" },
  groupFooter: { color: "#718098", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)", textAlign: "right", fontSize: 9, paddingVertical: 9 },
  listCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", paddingHorizontal: 14, paddingVertical: 4 },
  empty: { minHeight: 120, alignItems: "center", justifyContent: "center", padding: 18 },
  emptyText: { color: "#8290A9", fontSize: 11, textAlign: "center" },
  loadMore: { minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.04)", marginVertical: 10 },
  loadMoreText: { color: "#CBD5E1", fontSize: 10, fontWeight: "700" },
  deleteBackdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(3, 7, 18, 0.78)", padding: 20 },
  deleteDialog: { width: "100%", maxWidth: 420, borderWidth: 1, borderColor: "#33415A", borderRadius: 18, backgroundColor: "#111A2A", padding: 22 },
  deleteTitle: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
  deleteDescription: { color: "#9AA7BD", fontSize: 13, lineHeight: 20, marginTop: 10 },
  deleteActions: { flexDirection: "row", justifyContent: "flex-end", gap: 9, marginTop: 22 },
  cancelButton: { borderWidth: 1, borderColor: "#465475", borderRadius: 10, justifyContent: "center", paddingHorizontal: 13, minHeight: 40 },
  cancelButtonText: { color: "#CBD5E1", fontSize: 12, fontWeight: "700" },
  deleteConfirmButton: { borderRadius: 10, justifyContent: "center", backgroundColor: "#BE123C", paddingHorizontal: 15, minHeight: 40 },
  deleteConfirmText: { color: "#FFF1F2", fontSize: 12, fontWeight: "800" },
});
