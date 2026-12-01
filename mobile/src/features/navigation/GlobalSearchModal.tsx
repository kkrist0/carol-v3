import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Search, X } from "lucide-react-native";
import type { FinanceState } from "../finance/model";
import type { NavigationItem } from "./navItems";
import { currencyForState, formatMoney, formatTransactionDate } from "../finance/format";
import { NAV_ITEMS } from "./navItems";

interface GlobalSearchModalProps {
  visible: boolean;
  state: FinanceState;
  onClose: () => void;
  onNavigate: (item: NavigationItem) => void;
  onCreateTransaction: () => void;
}

export function GlobalSearchModal({ visible, state, onClose, onNavigate, onCreateTransaction }: GlobalSearchModalProps) {
  const [query, setQuery] = useState("");
  const normalizedQuery = normalize(query.trim());
  const categories = useMemo(() => new Map(state.categories.map((item) => [item.id, item.nome])), [state.categories]);
  const accounts = useMemo(() => new Map(state.accounts.map((item) => [item.id, item.nome])), [state.accounts]);
  const transactionResults = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    return state.transactions.filter((transaction) => {
      if (transaction.deletedAt) return false;
      const haystack = normalize([
        transaction.note,
        transaction.sottocategoria,
        categories.get(transaction.categoria ?? ""),
        accounts.get(transaction.conto),
        transaction.data,
        ...transaction.tags,
      ].filter(Boolean).join(" "));
      return haystack.includes(normalizedQuery);
    }).slice(0, 7);
  }, [state.transactions, categories, accounts, normalizedQuery]);
  const creditResults = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    return state.credits.filter((credit) => normalize([
      credit.persona,
      credit.descrizione,
      credit.note,
      credit.email,
      credit.scadenza ?? "",
    ].join(" ")).includes(normalizedQuery)).slice(0, 5);
  }, [state.credits, normalizedQuery]);

  function navigate(item: NavigationItem) {
    onClose();
    onNavigate(item);
  }

  const createActions = [
    { id: "movimenti", label: "Nuovo movimento", hint: "Registra una spesa o un’entrata", icon: "+" },
    { id: "conti", label: "Nuovo conto", hint: "Apri la sezione Conti", icon: "＋" },
    { id: "viaggi", label: "Nuovo viaggio", hint: "Apri la sezione Viaggi", icon: "＋" },
    { id: "crediti", label: "Nuovo credito", hint: "Apri la sezione Crediti", icon: "＋" },
    { id: "ricorrenti", label: "Nuovo pagamento ricorrente", hint: "Apri la sezione Ricorrenti", icon: "＋" },
    { id: "categorie", label: "Nuova categoria", hint: "Apri la sezione Categorie", icon: "＋" },
    { id: "obiettivi", label: "Nuovo obiettivo", hint: "Apri la sezione Obiettivi", icon: "＋" },
  ].filter((item) => !normalizedQuery || normalize(`${item.label} ${item.hint}`).includes(normalizedQuery));

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Chiudi ricerca" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.dialog}>
          <View style={styles.searchBox}>
            <Search size={19} color="#A5B4FC" />
            <TextInput
              autoFocus
              accessibilityLabel="Cerca in tutta l’app"
              onChangeText={setQuery}
              placeholder="Cerca movimenti, crediti o sezioni…"
              placeholderTextColor="#718096"
              style={styles.input}
              value={query}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Chiudi ricerca" onPress={onClose} style={styles.closeButton}>
              <X size={18} color="#CBD5E1" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.results} contentContainerStyle={styles.resultsContent}>
            {createActions.length ? <Section title={normalizedQuery ? "Azioni e sezioni" : "Azioni rapide"}>
              {createActions.map((action) => {
                const item = findNavigationItem(action.id);
                if (!item) return null;
                return <Pressable key={action.id} accessibilityRole="button" onPress={() => {
                  if (action.id === "movimenti") {
                    onClose();
                    onCreateTransaction();
                  } else {
                    navigate(item);
                  }
                }} style={styles.resultRow}>
                  <View style={styles.actionIcon}><Text style={styles.actionIconText}>{action.icon}</Text></View>
                  <View style={styles.resultInfo}><Text style={styles.resultTitle}>{action.label}</Text><Text style={styles.resultHint}>{action.hint}</Text></View>
                </Pressable>;
              })}
            </Section> : null}
            {transactionResults.length ? <Section title="Movimenti">
              {transactionResults.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => navigate(requireNavigationItem("movimenti"))} style={styles.resultRow}>
                <View style={[styles.actionIcon, styles.transactionIcon]}><Text style={styles.actionIconText}>{item.tipo === "entrata" ? "↑" : "↓"}</Text></View>
                <View style={styles.resultInfo}><Text numberOfLines={1} style={styles.resultTitle}>{item.note || categories.get(item.categoria ?? "") || "Movimento"}</Text><Text style={styles.resultHint}>{formatTransactionDate(item.data)} · {accounts.get(item.conto) || "Non associato"}</Text></View>
                <Text style={[styles.amount, item.tipo === "entrata" ? styles.income : styles.expense]}>{formatMoney(item.importo, currencyForState(state))}</Text>
              </Pressable>)}
            </Section> : null}
            {creditResults.length ? <Section title="Crediti">
              {creditResults.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => navigate(requireNavigationItem("crediti"))} style={styles.resultRow}>
                <View style={[styles.actionIcon, styles.creditIcon]}><Text style={styles.actionIconText}>↗</Text></View>
                <View style={styles.resultInfo}><Text numberOfLines={1} style={styles.resultTitle}>{item.persona}</Text><Text style={styles.resultHint}>{item.descrizione || "Credito personale"} · {item.importo <= item.riscosso ? "Archiviato" : "Aperto"}</Text></View>
                <Text style={styles.amount}>{formatMoney(item.importo, currencyForState(state))}</Text>
              </Pressable>)}
            </Section> : null}
            {normalizedQuery.length > 1 && !transactionResults.length && !creditResults.length && !createActions.length ? <Text style={styles.noResults}>Nessun risultato. Prova con un’altra parola chiave.</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{children}</View>;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

function findNavigationItem(id: string): NavigationItem | undefined {
  return NAV_ITEMS.find((item) => item.id === id);
}
function requireNavigationItem(id: string): NavigationItem {
  const item = findNavigationItem(id);
  if (!item) throw new Error(`Sezione di navigazione non configurata: ${id}`);
  return item;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.68)", padding: 14 },
  dialog: { width: "100%", maxWidth: 650, maxHeight: "82%", overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 22, backgroundColor: "#111827", padding: 12 },
  searchBox: { minHeight: 55, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#394661", borderRadius: 15, backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 13 },
  input: { flex: 1, color: "#F8FAFC", fontSize: 15, paddingVertical: 11 },
  closeButton: { width: 35, height: 35, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "rgba(255,255,255,0.06)" },
  results: { marginTop: 8, flexShrink: 1 },
  resultsContent: { paddingBottom: 8 },
  section: { marginTop: 11 },
  sectionTitle: { color: "#7F8CA3", fontSize: 9, fontWeight: "800", letterSpacing: 1.4, paddingHorizontal: 8, paddingBottom: 5 },
  resultRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, borderRadius: 12 },
  actionIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(129,140,248,0.12)" },
  transactionIcon: { backgroundColor: "rgba(52,211,153,0.12)" },
  creditIcon: { backgroundColor: "rgba(251,191,36,0.12)" },
  actionIconText: { color: "#C7D2FE", fontSize: 17, fontWeight: "700" },
  resultInfo: { flex: 1, minWidth: 0 },
  resultTitle: { color: "#E2E8F0", fontSize: 12, fontWeight: "700" },
  resultHint: { color: "#77869E", fontSize: 10, marginTop: 3 },
  amount: { color: "#CFD7E5", fontSize: 10, fontWeight: "700" },
  income: { color: "#5EEAD4" },
  expense: { color: "#FDA4AF" },
  noResults: { color: "#8491A6", fontSize: 12, textAlign: "center", paddingVertical: 24 },
});
