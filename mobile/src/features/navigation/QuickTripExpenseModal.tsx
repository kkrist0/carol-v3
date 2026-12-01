import { useState } from "react";
import type { ReactNode } from "react";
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
import { createTripId, type Account, type Trip } from "../finance/model";
import { todayISO } from "../finance/format";

const EXPENSE_CATEGORIES = ["trasporti", "alloggio", "ristoranti", "attivita", "shopping", "altro"];

interface QuickTripExpenseModalProps {
  visible: boolean;
  trip: Trip | null;
  accounts: Account[];
  saving: boolean;
  onClose: () => void;
  onSave: (expense: {
    id: string;
    tripId: string;
    data: string;
    categoria: string;
    importo: number;
    descrizione: string;
    metodo: string;
    conto: string;
    note: string;
    ricevuta: string;
  }) => Promise<boolean>;
}

export function QuickTripExpenseModal({ visible, trip, accounts, saving, onClose, onSave }: QuickTripExpenseModalProps) {
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState("ristoranti");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [method, setMethod] = useState("Carta");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    if (!trip) {
      setError("Il viaggio attivo non è più disponibile.");
      return;
    }
    const parsedAmount = Number(amount.trim().replace(",", "."));
    if (!isValidDate(date) || date < trip.partenza || (trip.ritorno && date > trip.ritorno)) {
      setError("La data deve ricadere nel periodo del viaggio.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Inserisci un importo maggiore di zero.");
      return;
    }
    if (trip.syncFinanza && !accountId) {
      setError("Seleziona un conto per registrare la spesa nel bilancio.");
      return;
    }
    const saved = await onSave({
      id: createTripId(),
      tripId: trip.id,
      data: date,
      categoria: category,
      importo: parsedAmount,
      descrizione: description.trim(),
      metodo: method.trim(),
      conto: accountId,
      note: note.trim(),
      ricevuta: "",
    });
    if (saved) {
      setAmount("");
      setDescription("");
      setNote("");
      setDate(todayISO());
      setCategory("ristoranti");
      setError("");
      onClose();
    }
  }

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Chiudi spesa rapida" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.dialog}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.heading}>
              <View><Text style={styles.eyebrow}>VIAGGIO ATTIVO</Text><Text style={styles.title}>Aggiungi spesa</Text><Text style={styles.subtitle}>{trip?.nome}</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Chiudi" onPress={onClose} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable>
            </View>
            <Field label="IMPORTO"><TextInput keyboardType="decimal-pad" onChangeText={setAmount} placeholder="0,00" placeholderTextColor="#68758B" style={styles.input} value={amount} /></Field>
            <Field label="DESCRIZIONE"><TextInput onChangeText={setDescription} placeholder="Es. Cena" placeholderTextColor="#68758B" style={styles.input} value={description} /></Field>
            <Field label="CATEGORIA"><View style={styles.chips}>{EXPENSE_CATEGORIES.map((item) => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}><Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text></Pressable>)}</View></Field>
            <Field label="DATA (AAAA-MM-GG)"><TextInput onChangeText={setDate} placeholder="AAAA-MM-GG" placeholderTextColor="#68758B" style={styles.input} value={date} /></Field>
            <Field label="CONTO">
              <View style={styles.chips}>
                {accounts.map((item) => <Pressable key={item.id} onPress={() => setAccountId(item.id)} style={[styles.chip, accountId === item.id && styles.chipActive]}><Text style={[styles.chipText, accountId === item.id && styles.chipTextActive]}>{item.nome}</Text></Pressable>)}
              </View>
              {!accounts.length ? <Text style={styles.hint}>{trip?.syncFinanza ? "Crea un conto per sincronizzare questa spesa con il bilancio." : "Nessun conto selezionato."}</Text> : null}
            </Field>
            <Field label="METODO"><TextInput onChangeText={setMethod} placeholder="Carta, contanti…" placeholderTextColor="#68758B" style={styles.input} value={method} /></Field>
            <Field label="NOTE"><TextInput onChangeText={setNote} placeholder="Facoltative" placeholderTextColor="#68758B" style={styles.input} value={note} /></Field>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={styles.cancel}><Text style={styles.cancelText}>Annulla</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void submit()} style={styles.save}><Text style={styles.saveText}>{saving ? "Salvataggio…" : "Salva spesa"}</Text></Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>{children}</View>;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.68)", padding: 16 },
  dialog: { width: "100%", maxWidth: 520, maxHeight: "88%", alignSelf: "center", backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#33415A", borderRadius: 19, padding: 18 },
  heading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 15 },
  eyebrow: { color: "#5EEAD4", fontSize: 9, fontWeight: "800", letterSpacing: 1.7 },
  title: { color: "#F8FAFC", fontSize: 20, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8794AA", fontSize: 11, marginTop: 4 },
  close: { width: 35, height: 35, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center" },
  closeText: { color: "#CBD5E1", fontSize: 22 },
  field: { gap: 6, marginBottom: 12 },
  label: { color: "#A6B2C5", fontSize: 9, fontWeight: "800", letterSpacing: 0.6 },
  input: { borderWidth: 1, borderColor: "#33415A", borderRadius: 9, color: "#F8FAFC", paddingHorizontal: 11, paddingVertical: 10, fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: "#33415A", borderRadius: 16, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: "#182337" },
  chipActive: { backgroundColor: "#203942", borderColor: "#2DD4BF" },
  chipText: { color: "#AAB5C7", fontSize: 10, textTransform: "capitalize" },
  chipTextActive: { color: "#99F6E4" },
  hint: { color: "#8290A9", fontSize: 10, lineHeight: 15 },
  error: { color: "#FDA4AF", fontSize: 11, marginBottom: 8 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  cancel: { borderWidth: 1, borderColor: "#33415A", borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13 },
  cancelText: { color: "#CBD5E1", fontSize: 11, fontWeight: "700" },
  save: { borderRadius: 9, backgroundColor: "#0F766E", paddingVertical: 10, paddingHorizontal: 13 },
  saveText: { color: "#F0FDFA", fontSize: 11, fontWeight: "800" },
});
