import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { Account, AccountType } from "../model";

export interface AccountDraft {
  id?: string;
  nome: string;
  tipo: string;
  icona: string;
  colore: string;
  saldoIniziale: number;
  iban: string;
}

interface AccountFormModalProps {
  visible: boolean;
  account: Account | null;
  accountTypes: AccountType[];
  saving: boolean;
  onClose: () => void;
  onSave: (draft: AccountDraft) => Promise<boolean>;
}

const ACCOUNT_ICONS = ["🏦", "💳", "💵", "🏛️", "📈", "🪙", "💼", "🐖", "📱", "🌍", "🔒", "📲"];
const ACCOUNT_COLORS = [
  "#8B9DF9",
  "#5EEAD4",
  "#F472B6",
  "#FBBF24",
  "#60A5FA",
  "#C084FC",
  "#FB7185",
  "#A3E635",
];

export function AccountFormModal({
  visible,
  account,
  accountTypes,
  saving,
  onClose,
  onSave,
}: AccountFormModalProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState(accountTypes[0]?.tipo ?? "Conto corrente");
  const [icon, setIcon] = useState(accountTypes[0]?.icona ?? "🏦");
  const [color, setColor] = useState(ACCOUNT_COLORS[0]);
  const [initialBalance, setInitialBalance] = useState("");
  const [iban, setIban] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!visible) return;
    const defaultType = accountTypes[0];
    setName(account?.nome ?? "");
    setType(account?.tipo ?? defaultType?.tipo ?? "Conto corrente");
    setIcon(account?.icona ?? defaultType?.icona ?? "🏦");
    setColor(account?.colore ?? ACCOUNT_COLORS[0]);
    setInitialBalance(account ? String(account.saldoIniziale) : "");
    setIban(account?.iban ?? "");
    setFormError("");
  }, [visible, account, accountTypes]);

  function close() {
    if (saving) return;
    onClose();
  }

  async function submit() {
    const normalizedName = name.trim();
    if (!normalizedName) {
      setFormError("Inserisci il nome del conto.");
      return;
    }

    const parsedBalance = initialBalance.trim()
      ? Number(initialBalance.trim().replace(",", "."))
      : 0;
    if (!Number.isFinite(parsedBalance)) {
      setFormError("Inserisci un saldo iniziale valido.");
      return;
    }

    const saved = await onSave({
      ...(account ? { id: account.id } : {}),
      nome: normalizedName,
      tipo: type,
      icona: icon,
      colore: color,
      saldoIniziale: parsedBalance,
      iban: iban.trim().toUpperCase(),
    });
    if (saved) close();
  }

  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible={visible}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Chiudi finestra" onPress={close} style={StyleSheet.absoluteFill} />
        <View style={styles.dialog}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.heading}>
              <View>
                <Text style={styles.eyebrow}>GESTIONE FINANZIARIA</Text>
                <Text style={styles.title}>{account ? "Modifica conto" : "Nuovo conto"}</Text>
              </View>
              <Pressable accessibilityRole="button" disabled={saving} onPress={close} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>

            <Field label="NOME">
              <TextInput
                autoFocus
                onChangeText={setName}
                placeholder="Es. Conto principale"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={name}
              />
            </Field>

            <Field label="TIPO">
              <View style={styles.optionRow}>
                {accountTypes.map((option) => (
                  <Choice
                    key={option.tipo}
                    active={type === option.tipo}
                    label={option.tipo}
                    onPress={() => {
                      setType(option.tipo);
                      if (!account) setIcon(option.icona);
                    }}
                  />
                ))}
              </View>
            </Field>

            <Field label="SALDO INIZIALE">
              <TextInput
                keyboardType="decimal-pad"
                onChangeText={setInitialBalance}
                placeholder="0,00"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={initialBalance}
              />
            </Field>

            <Field label="IBAN (FACOLTATIVO)">
              <TextInput
                autoCapitalize="characters"
                autoCorrect={false}
                onChangeText={(value) => setIban(value.toUpperCase())}
                placeholder="IT00 0000 0000 0000 0000 0000 000"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={iban}
              />
            </Field>

            <Field label="ICONA">
              <View style={styles.iconGrid}>
                {ACCOUNT_ICONS.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: icon === value }}
                    onPress={() => setIcon(value)}
                    style={[styles.iconButton, icon === value && styles.iconButtonActive]}
                  >
                    <Text style={styles.iconText}>{value}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>

            <Field label="COLORE">
              <View style={styles.colorRow}>
                {ACCOUNT_COLORS.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={`Colore ${value}`}
                    accessibilityState={{ selected: color === value }}
                    onPress={() => setColor(value)}
                    style={[
                      styles.colorButton,
                      { backgroundColor: value },
                      color === value && styles.colorButtonActive,
                    ]}
                  />
                ))}
              </View>
            </Field>

            {Boolean(formError) && <Text style={styles.error}>{formError}</Text>}

            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={close} style={styles.cancel}>
                <Text style={styles.cancelText}>Annulla</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void submit()}
                style={({ pressed }) => [
                  styles.submit,
                  pressed && styles.pressed,
                  saving && styles.disabled,
                ]}
              >
                <Text style={styles.submitText}>
                  {saving ? "Salvataggio…" : account ? "Salva modifiche" : "Crea conto"}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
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

function Choice({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.choice, active && styles.choiceActive]}
    >
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(3, 7, 18, 0.78)",
    padding: 16,
  },
  dialog: {
    width: "100%",
    maxWidth: 560,
    maxHeight: "94%",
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
    marginBottom: 18,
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
  field: {
    marginTop: 14,
  },
  label: {
    color: "#B7C2D8",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 8,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 11,
    color: "#F8FAFC",
    paddingHorizontal: 13,
    fontSize: 13,
  },
  optionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  choice: {
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  choiceActive: {
    borderColor: "#A5B4FC",
    backgroundColor: "#273250",
  },
  choiceText: {
    color: "#9AA7BD",
    fontSize: 10,
    fontWeight: "600",
  },
  choiceTextActive: {
    color: "#E0E7FF",
  },
  iconGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  iconButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 10,
    backgroundColor: "#0D1422",
  },
  iconButtonActive: {
    borderColor: "#A5B4FC",
    backgroundColor: "#273250",
  },
  iconText: {
    fontSize: 18,
  },
  colorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingVertical: 4,
  },
  colorButton: {
    width: 25,
    height: 25,
    borderRadius: 13,
  },
  colorButtonActive: {
    borderWidth: 3,
    borderColor: "#F8FAFC",
  },
  error: {
    color: "#FDA4AF",
    fontSize: 12,
    marginTop: 14,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 9,
    marginTop: 22,
  },
  cancel: {
    minHeight: 40,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#465475",
    borderRadius: 10,
    paddingHorizontal: 13,
  },
  cancelText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "700",
  },
  submit: {
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#A5B4FC",
    paddingHorizontal: 15,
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
