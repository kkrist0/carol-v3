import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney, formatTransactionDate, todayISO } from "./format";
import type { RecurringFrequency, RecurringPayment } from "./model";

const FREQUENCIES: { value: RecurringFrequency; label: string }[] = [
  { value: "weekly", label: "Ogni settimana" },
  { value: "every28Days", label: "Ogni 28 giorni" },
  { value: "monthly", label: "Ogni mese" },
  { value: "quarterly", label: "Ogni 3 mesi" },
  { value: "yearly", label: "Ogni anno" },
];

type PaymentForm = {
  id: string;
  nome: string;
  importo: string;
  frequenza: RecurringFrequency;
  prossimaData: string;
  categoria: string;
  sottocategoria: string;
  compagnia: string;
  conto: string;
  rateRimanenti: string;
  attivo: boolean;
};

type EditorState = { form: PaymentForm; existing: boolean } | null;

export function RecurringPaymentsScreen() {
  const {
    state,
    saving,
    saveRecurringPayment,
    toggleRecurringPayment,
    removeRecurringPayment,
    recordRecurringPayment,
    pendingMigrations,
  } = useFinance();
  const [editor, setEditor] = useState<EditorState>(null);
  const [formError, setFormError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const items = useMemo(
    () => [...(state?.recurringPayments ?? [])].sort((a, b) => a.prossimaData.localeCompare(b.prossimaData)),
    [state?.recurringPayments],
  );

  if (!state) return null;

  const currentState = state;
  const currency = currencyForState(currentState);
  const migrationPending = pendingMigrations.includes("20261130142000");
  const activeItems = items.filter((item) => item.attivo);
  const monthlyTotal = activeItems.reduce((sum, item) => {
    const monthlyAmount = item.frequenza === "weekly" ? item.importo * 52 / 12
      : item.frequenza === "every28Days" ? item.importo * 365 / 28 / 12
      : item.frequenza === "quarterly" ? item.importo / 3
      : item.frequenza === "yearly" ? item.importo / 12
      : item.importo;
    return sum + monthlyAmount;
  }, 0);

  function startNewPayment(): void {
    setFormError("");
    setEditor({
      existing: false,
      form: {
        id: createId(),
        nome: "",
        importo: "",
        frequenza: "monthly",
        prossimaData: todayISO(),
        categoria: "",
        sottocategoria: "",
        compagnia: "",
        conto: currentState.accounts[0]?.id ?? "",
        rateRimanenti: "",
        attivo: true,
      },
    });
  }

  function editPayment(payment: RecurringPayment): void {
    setFormError("");
    setEditor({
      existing: true,
      form: {
        id: payment.id,
        nome: payment.nome,
        importo: String(payment.importo),
        frequenza: payment.frequenza,
        prossimaData: payment.prossimaData,
        categoria: payment.categoria ?? "",
        sottocategoria: payment.sottocategoria,
        compagnia: payment.compagnia ?? "",
        conto: payment.conto,
        rateRimanenti: payment.rateRimanenti === null ? "" : String(payment.rateRimanenti),
        attivo: payment.attivo,
      },
    });
  }

  async function submitPayment(): Promise<void> {
    if (!editor) return;
    const amount = Number(editor.form.importo.trim().replace(",", "."));
    const remaining = editor.form.rateRimanenti.trim() === ""
      ? null
      : Number(editor.form.rateRimanenti);
    if (!editor.form.nome.trim()) {
      setFormError("Inserisci il nome del pagamento.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Inserisci un importo maggiore di zero.");
      return;
    }
    if (!editor.form.conto) {
      setFormError("Seleziona un conto.");
      return;
    }
    if (!isValidDate(editor.form.prossimaData)) {
      setFormError("Inserisci una prossima scadenza valida nel formato AAAA-MM-GG.");
      return;
    }
    if (remaining !== null && (!Number.isInteger(remaining) || remaining < 0)) {
      setFormError("Le rate rimanenti devono essere un numero intero non negativo.");
      return;
    }
    if (remaining === 0 && (!editor.existing || currentState.recurringPayments.find((payment) => payment.id === editor.form.id)?.rateRimanenti !== 0)) {
      setFormError("Il pagamento può essere completato solo registrando l’ultima rata.");
      return;
    }
    const previous = currentState.recurringPayments.find((payment) => payment.id === editor.form.id);
    const payment: RecurringPayment = {
      id: editor.form.id,
      nome: editor.form.nome.trim(),
      importo: amount,
      frequenza: editor.form.frequenza,
      prossimaData: editor.form.prossimaData,
      categoria: editor.form.categoria || null,
      sottocategoria: editor.form.sottocategoria,
      compagnia: editor.form.compagnia.trim() || undefined,
      conto: editor.form.conto,
      rateRimanenti: remaining,
      attivo: previous?.rateRimanenti === 0 && remaining !== 0 ? true : editor.form.attivo,
    };
    setFormError("");
    if (await saveRecurringPayment(payment, editor.existing)) setEditor(null);
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.heading}>
        <View style={styles.headingText}>
          <Text style={styles.eyebrow}>SPESE PROGRAMMATE</Text>
          <Text style={styles.title}>Pagamenti ricorrenti</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={migrationPending}
          onPress={startNewPayment}
          style={[styles.primaryButton, migrationPending && styles.disabled]}
        >
          <Text style={styles.primaryButtonText}>Nuovo</Text>
        </Pressable>
      </View>
      {migrationPending ? (
        <View style={styles.migrationNotice}>
          <Text style={styles.migrationNoticeText}>
            I pagamenti salvati restano visibili, ma le modifiche saranno disponibili dopo l’aggiornamento del database Supabase.
          </Text>
        </View>
      ) : null}

      <View style={styles.summaryCard}>
        <View>
          <Text style={styles.summaryLabel}>Impegno mensile stimato</Text>
          <Text style={styles.summaryAmount}>{formatMoney(monthlyTotal, currency)}</Text>
        </View>
        <Text style={styles.summaryIcon}>◷</Text>
      </View>

      <View style={styles.paymentList}>
        {items.map((payment) => {
          const frequencyLabel = FREQUENCIES.find(({ value }) => value === payment.frequenza)?.label ?? "Mensile";
          const accountName = state.accounts.find((account) => account.id === payment.conto)?.nome;
          const completed = payment.rateRimanenti === 0;
          const overdue = payment.attivo && payment.prossimaData < todayISO();
          const termDate = payment.rateRimanenti && payment.rateRimanenti > 0
            ? finalOccurrence(payment.prossimaData, payment.frequenza, payment.rateRimanenti)
            : null;
          return (
            <View key={payment.id} style={styles.paymentCard}>
              <View style={styles.paymentHeading}>
                <View style={styles.paymentIdentity}>
                  <Text numberOfLines={1} style={styles.paymentName}>{payment.nome}</Text>
                  <Text style={styles.paymentDetails}>{frequencyLabel} · {accountName ?? "Conto non disponibile"}</Text>
                </View>
                <Text style={styles.paymentAmount}>{formatMoney(payment.importo, currency)}</Text>
              </View>
              {payment.rateRimanenti !== null && payment.rateRimanenti > 0 ? (
                <View style={styles.installmentDetails}>
                  <Text style={styles.installments}>
                    {payment.rateRimanenti} {payment.rateRimanenti === 1 ? "rata rimanente" : "rate rimanenti"}
                  </Text>
                  <Text style={styles.installmentTotal}>· {formatMoney(payment.importo * payment.rateRimanenti, currency)}</Text>
                </View>
              ) : null}
              <View style={styles.scheduleInfo}>
                <Text style={[styles.dueDate, overdue && styles.overdue]}>
                  {payment.attivo
                    ? `${overdue ? "Scaduto · " : "Prossimo · "}${formatTransactionDate(payment.prossimaData)}`
                    : completed ? "Finanziamento completato" : "In pausa"}
                </Text>
                {payment.rateRimanenti !== null && payment.rateRimanenti > 0 ? (
                  <Text style={styles.endDate}>
                    Termine · {termDate ? formatTransactionDate(termDate) : "—"}
                  </Text>
                ) : null}
              </View>
              <View style={styles.actions}>
                {payment.attivo ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || migrationPending}
                    onPress={() => void recordRecurringPayment(payment.id)}
                    style={[styles.actionButton, styles.recordButton, saving && styles.disabled]}
                  >
                    <Text style={styles.recordText}>Segna pagato</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={saving || migrationPending}
                  onPress={() => editPayment(payment)}
                  style={styles.actionButton}
                >
                  <Text style={styles.actionText}>Modifica</Text>
                </Pressable>
                {!completed ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || migrationPending}
                    onPress={() => void toggleRecurringPayment(payment.id, !payment.attivo)}
                    style={styles.actionButton}
                  >
                    <Text style={styles.actionText}>{payment.attivo ? "Pausa" : "Riattiva"}</Text>
                  </Pressable>
                ) : null}
                {confirmDeleteId === payment.id ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving || migrationPending}
                      onPress={() => void removeRecurringPayment(payment.id).then((removed) => {
                        if (removed) setConfirmDeleteId(null);
                      })}
                      style={styles.actionButton}
                    >
                      <Text style={styles.deleteText}>Conferma eliminazione</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setConfirmDeleteId(null)} style={styles.actionButton}>
                      <Text style={styles.actionText}>Annulla</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || migrationPending}
                    onPress={() => setConfirmDeleteId(payment.id)}
                    style={[styles.actionButton, styles.deleteAction]}
                  >
                    <Text style={styles.deleteText}>Elimina</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
        {!items.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Nessun pagamento ricorrente</Text>
            <Text style={styles.emptyText}>Aggiungi abbonamenti, bollette o altre spese periodiche.</Text>
          </View>
        ) : null}
      </View>

      {editor ? (
        <Modal animationType="fade" transparent visible onRequestClose={() => setEditor(null)}>
          <View style={styles.modalBackdrop}>
            <Pressable accessibilityLabel="Chiudi finestra" onPress={() => setEditor(null)} style={StyleSheet.absoluteFill} />
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.formCard}>
                <View style={styles.formHeading}>
                  <Text style={styles.sectionTitle}>{editor.existing ? "Modifica pagamento" : "Nuovo pagamento"}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setEditor(null)}>
                    <Text style={styles.actionText}>Chiudi</Text>
                  </Pressable>
                </View>
                <TextInput
                  onChangeText={(value) => setEditor((current) => current && ({ ...current, form: { ...current.form, nome: value } }))}
                  placeholder="Nome (es. Abbonamento palestra)"
                  placeholderTextColor="#68758B"
                  style={styles.input}
                  value={editor.form.nome}
                />
                <View style={styles.formRow}>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={(value) => setEditor((current) => current && ({ ...current, form: { ...current.form, importo: value } }))}
                    placeholder={`Importo ${currency}`}
                    placeholderTextColor="#68758B"
                    style={[styles.input, styles.flexInput]}
                    value={editor.form.importo}
                  />
                  <TextInput
                    keyboardType="numbers-and-punctuation"
                    onChangeText={(value) => setEditor((current) => current && ({ ...current, form: { ...current.form, prossimaData: value } }))}
                    placeholder="AAAA-MM-GG"
                    placeholderTextColor="#68758B"
                    style={[styles.input, styles.flexInput]}
                    value={editor.form.prossimaData}
                  />
                </View>
                <Text style={styles.fieldLabel}>Frequenza</Text>
                <View style={styles.choiceRow}>
                  {FREQUENCIES.map((frequency) => (
                    <Choice
                      key={frequency.value}
                      label={frequency.label}
                      selected={editor.form.frequenza === frequency.value}
                      onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, frequenza: frequency.value } }))}
                    />
                  ))}
                </View>
                <Text style={styles.fieldLabel}>Rate rimanenti · vuoto per continuativo</Text>
                <TextInput
                  keyboardType="number-pad"
                  onChangeText={(value) => setEditor((current) => current && ({ ...current, form: { ...current.form, rateRimanenti: value } }))}
                  placeholder="Es. 24"
                  placeholderTextColor="#68758B"
                  style={styles.input}
                  value={editor.form.rateRimanenti}
                />
                <Text style={styles.fieldLabel}>Conto</Text>
                <View style={styles.choiceRow}>
                  {state.accounts.map((account) => (
                    <Choice
                      key={account.id}
                      label={`${account.icona} ${account.nome}`}
                      selected={editor.form.conto === account.id}
                      onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, conto: account.id } }))}
                    />
                  ))}
                </View>
                {!state.accounts.length ? <Text style={styles.error}>Crea prima un conto per registrare i pagamenti.</Text> : null}
                <Text style={styles.fieldLabel}>Categoria</Text>
                <View style={styles.choiceRow}>
                  <Choice
                    label="Nessuna"
                    selected={!editor.form.categoria}
                    onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, categoria: "", sottocategoria: "" } }))}
                  />
                  {state.categories.map((category) => (
                    <Choice
                      key={category.id}
                      label={`${category.icona} ${category.nome}`}
                      selected={editor.form.categoria === category.id}
                      onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, categoria: category.id, sottocategoria: "" } }))}
                    />
                  ))}
                </View>
                {state.categories.find((category) => category.id === editor.form.categoria)?.sottocategorie.length ? (
                  <>
                    <Text style={styles.fieldLabel}>Sottocategoria</Text>
                    <View style={styles.choiceRow}>
                      <Choice
                        label="Nessuna"
                        selected={!editor.form.sottocategoria}
                        onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, sottocategoria: "" } }))}
                      />
                      {state.categories.find((category) => category.id === editor.form.categoria)?.sottocategorie.map((subcategory) => (
                        <Choice
                          key={subcategory}
                          label={subcategory}
                          selected={editor.form.sottocategoria === subcategory}
                          onPress={() => setEditor((current) => current && ({ ...current, form: { ...current.form, sottocategoria: subcategory } }))}
                        />
                      ))}
                    </View>
                  </>
                ) : null}
                <Text style={styles.fieldLabel}>Compagnia (facoltativa)</Text>
                <TextInput
                  onChangeText={(value) => setEditor((current) => current && ({ ...current, form: { ...current.form, compagnia: value } }))}
                  placeholder="Es. Netflix"
                  placeholderTextColor="#68758B"
                  style={styles.input}
                  value={editor.form.compagnia}
                />
                {formError ? <Text style={styles.error}>{formError}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={saving || migrationPending || !state.accounts.length}
                  onPress={() => void submitPayment()}
                  style={[styles.primaryButton, styles.saveButton, (saving || !state.accounts.length) && styles.disabled]}
                >
                  <Text style={styles.primaryButtonText}>{saving ? "Salvataggio…" : "Salva pagamento"}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </Modal>
      ) : null}
    </ScrollView>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function finalOccurrence(
  date: string,
  frequency: RecurringFrequency,
  remainingRates: number,
): string | null {
  if (!Number.isSafeInteger(remainingRates) || remainingRates < 1 || remainingRates > 10000) {
    return null;
  }
  let occurrence = date;
  for (let rate = 1; rate < remainingRates; rate += 1) {
    occurrence = nextOccurrence(occurrence, frequency);
    if (!occurrence) return null;
  }
  return occurrence;
}

function nextOccurrence(date: string, frequency: RecurringFrequency): string {
  const next = new Date(`${date}T12:00:00`);
  if (frequency === "weekly" || frequency === "every28Days") {
    next.setDate(next.getDate() + (frequency === "weekly" ? 7 : 28));
  } else {
    const months = frequency === "quarterly" ? 3 : frequency === "yearly" ? 12 : 1;
    const day = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + months);
    const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(day, lastDay));
  }
  if (Number.isNaN(next.getTime())) return "";
  return next.toISOString().slice(0, 10);
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1180, alignSelf: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  heading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  headingText: { flex: 1 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  primaryButton: { minHeight: 40, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 15 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  summaryCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 15 },
  summaryLabel: { color: "#8694AA", fontSize: 11 },
  summaryAmount: { color: "#F8FAFC", fontSize: 22, fontWeight: "800", marginTop: 5, fontVariant: ["tabular-nums"] },
  summaryIcon: { color: "#A5B4FC", fontSize: 28 },
  paymentList: { gap: 10 },
  paymentCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 14 },
  paymentHeading: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  paymentIdentity: { flex: 1 },
  paymentName: { color: "#E8EDF6", fontSize: 13, fontWeight: "700" },
  paymentDetails: { color: "#7F8AA3", fontSize: 10, marginTop: 4 },
  paymentAmount: { color: "#F8FAFC", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  installments: { color: "#A5B4FC", fontSize: 10, marginTop: 8 },
  installmentDetails: { flexDirection: "row", alignItems: "baseline", gap: 5, marginTop: 8 },
  installmentTotal: { color: "#8996AC", fontSize: 10 },
  scheduleInfo: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  dueDate: { color: "#8694AA", fontSize: 10, marginTop: 10 },
  endDate: { color: "#8694AA", fontSize: 10, marginTop: 10 },
  overdue: { color: "#FDA4AF" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7, marginTop: 12 },
  actionButton: { borderWidth: 1, borderColor: "#34415A", borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 },
  actionText: { color: "#AAB5C7", fontSize: 10 },
  recordButton: { backgroundColor: "#A5B4FC", borderColor: "#A5B4FC" },
  recordText: { color: "#0D1422", fontSize: 10, fontWeight: "800" },
  deleteAction: { marginLeft: "auto" },
  deleteText: { color: "#FDA4AF", fontSize: 10 },
  emptyCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 18 },
  emptyTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "700" },
  emptyText: { color: "#7F8AA3", fontSize: 11, lineHeight: 17, marginTop: 5 },
  formCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 15, gap: 9 },
  modalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(2,6,15,0.78)" },
  modalContent: { flexGrow: 1, justifyContent: "center", padding: 18 },
  formHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "800" },
  input: { minHeight: 42, borderWidth: 1, borderColor: "#33415A", borderRadius: 10, color: "#F8FAFC", fontSize: 12, paddingHorizontal: 12 },
  formRow: { flexDirection: "row", gap: 8 },
  flexInput: { flex: 1, minWidth: 0 },
  fieldLabel: { color: "#9AA7BD", fontSize: 10, fontWeight: "700", marginTop: 3 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { borderWidth: 1, borderColor: "#33415A", borderRadius: 16, paddingHorizontal: 9, paddingVertical: 7 },
  choiceSelected: { borderColor: "#8B9DF9", backgroundColor: "rgba(139,157,249,0.15)" },
  choiceText: { color: "#9AA7BD", fontSize: 10 },
  choiceTextSelected: { color: "#F8FAFC" },
  error: { color: "#FDA4AF", fontSize: 11 },
  saveButton: { marginTop: 3 },
  disabled: { opacity: 0.5 },
  migrationNotice: { borderWidth: 1, borderColor: "#785B23", borderRadius: 12, backgroundColor: "#352812", padding: 12 },
  migrationNoticeText: { color: "#FDE68A", fontSize: 11, lineHeight: 16 },
});
