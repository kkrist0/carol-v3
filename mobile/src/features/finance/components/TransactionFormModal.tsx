import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { Account, Category, Transaction } from "../model";
import { createTransactionId } from "../model";
import { todayISO } from "../format";

interface TransactionFormModalProps {
  visible: boolean;
  saving: boolean;
  accounts: Account[];
  categories: Category[];
  initialType?: "spesa" | "entrata" | "trasferimento";
  transaction?: Transaction | null;
  onClose: () => void;
  onSave: (transaction: Transaction) => Promise<boolean>;
}

export function TransactionFormModal({
  visible,
  saving,
  accounts,
  categories,
  initialType = "spesa",
  transaction = null,
  onClose,
  onSave,
}: TransactionFormModalProps) {
  const [type, setType] = useState<"spesa" | "entrata" | "trasferimento">(() =>
    transaction?.tipo === "entrata" || transaction?.tipo === "trasferimento"
      ? transaction.tipo
      : initialType,
  );
  const [amount, setAmount] = useState(() => transaction ? String(transaction.importo) : "");
  const [note, setNote] = useState(() => transaction?.note ?? "");
  const [category, setCategory] = useState(() => transaction?.categoria ?? "");
  const [subcategory, setSubcategory] = useState(() => transaction?.sottocategoria ?? "");
  const [accountId, setAccountId] = useState(() =>
    accounts.some((account) => account.id === transaction?.conto)
      ? transaction?.conto ?? ""
      : accounts[0]?.id ?? "",
  );
  const [destinationAccountId, setDestinationAccountId] = useState(() => {
    const destination = transaction?.contoDest;
    return typeof destination === "string" && accounts.some((account) => account.id === destination)
      ? destination
      : "";
  });
  const [date, setDate] = useState(() => transaction?.data ?? todayISO());
  const [method, setMethod] = useState(() => transaction?.metodo ?? "Carta");
  const [formError, setFormError] = useState("");
  const selectedCategory = categories.find(
    (item) => item.nome.toLocaleLowerCase() === category.trim().toLocaleLowerCase(),
  );

  function close() {
    if (saving) return;
    setFormError("");
    setAmount("");
    setNote("");
    setCategory("");
    setSubcategory("");
    setAccountId(accounts[0]?.id ?? "");
    setDestinationAccountId("");
    setDate(todayISO());
    setType("spesa");
    setMethod("Carta");
    onClose();
  }

  async function submit() {
    setFormError("");
    const parsedAmount = Number(amount.trim().replace(",", "."));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Inserisci un importo maggiore di zero.");
      return;
    }
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const parsedDate = dateMatch ? new Date(`${date}T12:00:00`) : null;
    const validDate = Boolean(
      dateMatch &&
      parsedDate &&
      !Number.isNaN(parsedDate.getTime()) &&
      parsedDate.getFullYear() === Number(dateMatch[1]) &&
      parsedDate.getMonth() + 1 === Number(dateMatch[2]) &&
      parsedDate.getDate() === Number(dateMatch[3]),
    );
    if (!validDate) {
      setFormError("Inserisci una data valida nel formato AAAA-MM-GG.");
      return;
    }
    if (type === "trasferimento" && (!destinationAccountId || destinationAccountId === accountId)) {
      setFormError("Seleziona due conti diversi per il trasferimento.");
      return;
    }

    const saved = await onSave({
      ...transaction,
      id: transaction?.id ?? createTransactionId(),
      data: date,
      tipo: type,
      importo: parsedAmount,
      categoria: type === "trasferimento" ? null : category.trim() || null,
      sottocategoria: type === "trasferimento" ? "" : subcategory,
      conto: accountId,
      contoDest: type === "trasferimento" ? destinationAccountId : "",
      metodo: method.trim(),
      note: note.trim(),
      tags: transaction?.tags ?? [],
    });

    if (saved) close();
  }

  return (
    <Modal
      animationType="fade"
      onRequestClose={close}
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <Pressable accessibilityLabel="Chiudi finestra" onPress={close} style={StyleSheet.absoluteFill} />
        <View style={styles.dialog}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.heading}>
              <View>
                <Text style={styles.eyebrow}>{transaction ? "MODIFICA DATO" : "NUOVO DATO"}</Text>
                <Text style={styles.title}>{transaction ? "Modifica movimento" : "Aggiungi movimento"}</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={close} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>

            <View style={styles.typeRow}>
              <TypeButton active={type === "spesa"} label="Spesa" onPress={() => setType("spesa")} />
              <TypeButton active={type === "entrata"} label="Entrata" onPress={() => setType("entrata")} />
              <TypeButton active={type === "trasferimento"} label="Trasferimento" onPress={() => setType("trasferimento")} />
            </View>

            <Field label="IMPORTO">
              <TextInput
                autoFocus
                keyboardType="decimal-pad"
                onChangeText={setAmount}
                placeholder="0,00"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={amount}
              />
            </Field>
            <Field label="DESCRIZIONE">
              <TextInput
                onChangeText={setNote}
                placeholder="Es. Spesa settimanale"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={note}
              />
            </Field>
            <Field label={type === "trasferimento" ? "DA CONTO" : "CONTO"}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accountChoices}>
                <TypeButton active={!accountId} label="Non associato" onPress={() => setAccountId("")} />
                {accounts.map((account) => (
                  <TypeButton
                    key={account.id}
                    active={accountId === account.id}
                    label={`${account.icona} ${account.nome}`}
                    onPress={() => setAccountId(account.id)}
                  />
                ))}
              </ScrollView>
              {!accounts.length && (
                <Text style={styles.accountHint}>Puoi associare il movimento a un conto dopo averne creato uno.</Text>
              )}
            </Field>
            {type === "trasferimento" ? (
              <Field label="A CONTO">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accountChoices}>
                  {accounts.filter((account) => account.id !== accountId).map((account) => (
                    <TypeButton
                      key={account.id}
                      active={destinationAccountId === account.id}
                      label={`${account.icona} ${account.nome}`}
                      onPress={() => setDestinationAccountId(account.id)}
                    />
                  ))}
                </ScrollView>
              </Field>
            ) : null}
            {type !== "trasferimento" ? <Field label="CATEGORIA">
              <TextInput
                onChangeText={(value) => {
                  setCategory(value);
                  setSubcategory("");
                }}
                placeholder="Es. Alimentari"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={category}
              />
              {categories.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.accountChoices}
                >
                  {categories.map((item) => (
                    <TypeButton
                      key={item.id}
                      active={selectedCategory?.id === item.id}
                      label={`${item.icona} ${item.nome}`}
                      onPress={() => {
                        setCategory(item.nome);
                        setSubcategory("");
                      }}
                    />
                  ))}
                </ScrollView>
              )}
              {selectedCategory?.sottocategorie.length ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.accountChoices}
                >
                  <TypeButton
                    active={!subcategory}
                    label="Tutta la categoria"
                    onPress={() => setSubcategory("")}
                  />
                  {selectedCategory.sottocategorie.map((item) => (
                    <TypeButton
                      key={item}
                      active={subcategory === item}
                      label={item}
                      onPress={() => setSubcategory(item)}
                    />
                  ))}
                </ScrollView>
              ) : null}
            </Field> : null}
            <View style={styles.splitFields}>
              <View style={styles.splitField}>
                <Field label="DATA">
                  <TextInput
                    onChangeText={setDate}
                    placeholder="AAAA-MM-GG"
                    placeholderTextColor="#68758B"
                    style={styles.input}
                    value={date}
                  />
                </Field>
              </View>
              <View style={styles.splitField}>
                <Field label="METODO">
                  <TextInput
                    onChangeText={setMethod}
                    placeholder="Carta"
                    placeholderTextColor="#68758B"
                    style={styles.input}
                    value={method}
                  />
                </Field>
              </View>
            </View>

            {Boolean(formError) && <Text style={styles.error}>{formError}</Text>}

            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={close} style={styles.cancel}>
                <Text style={styles.cancelText}>Annulla</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void submit()}
                style={({ pressed }) => [styles.submit, pressed && styles.pressed, saving && styles.disabled]}
              >
                <Text style={styles.submitText}>
                  {saving ? "Salvataggio…" : transaction ? "Salva modifiche" : "Salva movimento"}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function TypeButton({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.typeButton, active && styles.typeButtonActive]}
    >
      <Text style={[styles.typeLabel, active && styles.typeLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(3, 7, 18, 0.78)",
    padding: 16,
  },
  dialog: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "92%",
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 22,
    backgroundColor: "#111A2A",
    padding: 22,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  eyebrow: {
    color: "#8B9DF9",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 20,
    fontWeight: "800",
    marginTop: 6,
  },
  closeButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#202B40",
  },
  closeText: {
    color: "#CBD5E1",
    fontSize: 22,
  },
  typeRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 20,
  },
  accountChoices: {
    gap: 8,
  },
  accountHint: {
    color: "#718098",
    fontSize: 10,
    lineHeight: 15,
    marginTop: 7,
  },
  typeButton: {
    flex: 1,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 10,
    paddingVertical: 10,
  },
  typeButtonActive: {
    borderColor: "#8B9DF9",
    backgroundColor: "#28324C",
  },
  typeLabel: {
    color: "#9AA7BD",
    fontSize: 13,
    fontWeight: "600",
  },
  typeLabelActive: {
    color: "#E0E7FF",
  },
  field: {
    flex: 1,
    marginBottom: 14,
  },
  label: {
    color: "#AEB9CC",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 7,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 10,
    color: "#F8FAFC",
    fontSize: 14,
    paddingHorizontal: 12,
  },
  splitFields: {
    flexDirection: "row",
    gap: 12,
  },
  splitField: {
    flex: 1,
    minWidth: 0,
  },
  error: {
    color: "#FDA4AF",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 8,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 9,
    marginTop: 8,
  },
  cancel: {
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  cancelText: {
    color: "#9AA7BD",
    fontSize: 12,
    fontWeight: "600",
  },
  submit: {
    minHeight: 42,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#A5B4FC",
    paddingHorizontal: 16,
  },
  submitText: {
    color: "#0D1422",
    fontSize: 12,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: {
    opacity: 0.55,
  },
});
