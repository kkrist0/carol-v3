import { useEffect, useState } from "react";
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
import type { ReactNode } from "react";
import type { Category } from "../model";

export interface CategoryDraft {
  nome: string;
  icona: string;
  colore: string;
  gruppi: string[];
  sottocategorie: string[];
  budget: string;
}

interface CategoryFormModalProps {
  visible: boolean;
  category: Category | null;
  initialBudget?: number;
  groups: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (draft: CategoryDraft) => Promise<boolean>;
}

const CATEGORY_ICONS = ["🏠", "💡", "🛒", "⛽", "❤️", "🚆", "🍜", "☕", "✈️", "🛍️", "📚", "🐾", "💊", "📈", "🎁", "💼"];
const CATEGORY_COLORS = ["#8B9DF9", "#A78BFA", "#F472B6", "#FB7185", "#38BDF8", "#4ADE80", "#FBBF24", "#2DD4BF"];

export function CategoryFormModal({
  visible,
  category,
  initialBudget,
  groups,
  saving,
  onClose,
  onSave,
}: CategoryFormModalProps) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("✨");
  const [color, setColor] = useState(CATEGORY_COLORS[0]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [subcategories, setSubcategories] = useState<string[]>([]);
  const [subcategoryInput, setSubcategoryInput] = useState("");
  const [budget, setBudget] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      setName(category?.nome ?? "");
      setIcon(category?.icona ?? "✨");
      setColor(category?.colore ?? CATEGORY_COLORS[0]);
      setSelectedGroups(
        category?.gruppi.length ? category.gruppi : groups[0] ? [groups[0]] : [],
      );
      setSubcategories(category ? [...category.sottocategorie] : []);
      setSubcategoryInput("");
      setBudget(initialBudget === undefined ? "" : String(initialBudget));
      setFormError("");
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, category, groups, initialBudget]);

  function toggleGroup(group: string) {
    setSelectedGroups((current) =>
      current.includes(group)
        ? current.filter((item) => item !== group)
        : [...current, group],
    );
  }

  function addSubcategory() {
    const value = subcategoryInput.trim();
    if (!value) return;
    if (subcategories.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setFormError("Questa sottocategoria esiste già.");
      return;
    }
    setFormError("");
    setSubcategories((current) => [...current, value]);
    setSubcategoryInput("");
  }

  async function submit() {
    const normalizedName = name.trim();
    if (!normalizedName) {
      setFormError("Inserisci il nome della categoria.");
      return;
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
      setFormError("Inserisci un colore esadecimale valido, ad esempio #8B9DF9.");
      return;
    }
    const normalizedBudget = budget.trim().replace(",", ".");
    if (normalizedBudget && (!Number.isFinite(Number(normalizedBudget)) || Number(normalizedBudget) <= 0)) {
      setFormError("Il budget mensile deve essere un importo maggiore di zero.");
      return;
    }
    setFormError("");
    await onSave({
      nome: normalizedName,
      icona: icon.trim() || "✨",
      colore: color,
      gruppi: selectedGroups,
      sottocategorie: subcategories,
      budget: normalizedBudget,
    });
  }

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <View style={styles.dialog}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.heading}>
              <View>
                <Text style={styles.eyebrow}>STRUTTURA FINANZIARIA</Text>
                <Text style={styles.title}>{category ? "Modifica categoria" : "Nuova categoria"}</Text>
              </View>
              <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={styles.closeButton}>
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>

            <Field label="NOME">
              <TextInput
                autoFocus
                editable={!saving}
                onChangeText={setName}
                placeholder="Es. Palestra"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={name}
              />
            </Field>

            <Field label="GRUPPI">
              <View style={styles.choiceRow}>
                {groups.map((group) => {
                  const active = selectedGroups.includes(group);
                  return (
                    <Pressable
                      key={group}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      disabled={saving}
                      onPress={() => toggleGroup(group)}
                      style={[styles.groupChoice, active && styles.groupChoiceActive]}
                    >
                      <Text style={[styles.groupChoiceText, active && styles.groupChoiceTextActive]}>
                        {group}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Field>

            <Field label="ICONA">
              <View style={styles.iconGrid}>
                {CATEGORY_ICONS.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: icon === value }}
                    disabled={saving}
                    onPress={() => setIcon(value)}
                    style={[styles.iconChoice, icon === value && styles.iconChoiceActive]}
                  >
                    <Text style={styles.iconText}>{value}</Text>
                  </Pressable>
                ))}
                <TextInput
                  editable={!saving}
                  maxLength={4}
                  onChangeText={setIcon}
                  style={[styles.iconChoice, styles.customIcon]}
                  value={icon}
                />
              </View>
            </Field>

            <Field label="COLORE">
              <View style={styles.colorRow}>
                {CATEGORY_COLORS.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: color === value }}
                    disabled={saving}
                    onPress={() => setColor(value)}
                    style={[
                      styles.colorChoice,
                      { backgroundColor: value },
                      color === value && styles.colorChoiceActive,
                    ]}
                  />
                ))}
                <TextInput
                  editable={!saving}
                  onChangeText={setColor}
                  style={styles.colorInput}
                  value={color}
                />
              </View>
            </Field>

            <Field label="SOTTOCATEGORIE">
              <View style={styles.subcategoryList}>
                {subcategories.map((subcategory) => (
                  <View key={subcategory} style={styles.subcategoryChip}>
                    <Text style={styles.subcategoryText}>{subcategory}</Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() =>
                        setSubcategories((current) => current.filter((item) => item !== subcategory))
                      }
                    >
                      <Text style={styles.removeSubcategory}>×</Text>
                    </Pressable>
                  </View>
                ))}
                {!subcategories.length ? (
                  <Text style={styles.hint}>Aggiungi sottocategorie facoltative.</Text>
                ) : null}
              </View>
              <View style={styles.addSubcategoryRow}>
                <TextInput
                  editable={!saving}
                  onChangeText={setSubcategoryInput}
                  onSubmitEditing={addSubcategory}
                  placeholder="Es. Bollette luce"
                  placeholderTextColor="#68758B"
                  style={styles.input}
                  value={subcategoryInput}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={saving || !subcategoryInput.trim()}
                  onPress={addSubcategory}
                  style={[styles.addButton, (saving || !subcategoryInput.trim()) && styles.disabled]}
                >
                  <Text style={styles.addButtonText}>Aggiungi</Text>
                </Pressable>
              </View>
            </Field>

            <Field label="BUDGET MENSILE (FACOLTATIVO)">
              <TextInput
                editable={!saving}
                keyboardType="decimal-pad"
                onChangeText={setBudget}
                placeholder="Es. 150"
                placeholderTextColor="#68758B"
                style={styles.input}
                value={budget}
              />
            </Field>

            {formError ? <Text style={styles.error}>{formError}</Text> : null}

            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Annulla</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void submit()}
                style={[styles.saveButton, saving && styles.disabled]}
              >
                <Text style={styles.saveButtonText}>
                  {saving ? "Salvataggio…" : category ? "Salva modifiche" : "Crea categoria"}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(2,6,16,0.84)", padding: 14 },
  dialog: { width: "100%", maxWidth: 560, maxHeight: "92%", borderRadius: 18, borderWidth: 1, borderColor: "#33415A", backgroundColor: "#111A2B", padding: 18 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.3 },
  title: { color: "#F8FAFC", fontSize: 18, fontWeight: "800", marginTop: 4 },
  closeButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#202A3F" },
  closeText: { color: "#CBD5E1", fontSize: 22 },
  field: { marginTop: 15 },
  fieldLabel: { color: "#8D9AB0", fontSize: 9, fontWeight: "800", letterSpacing: 1.1, marginBottom: 8 },
  input: { flex: 1, minHeight: 42, borderWidth: 1, borderColor: "#33415A", borderRadius: 10, color: "#F8FAFC", fontSize: 12, paddingHorizontal: 12 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  groupChoice: { borderWidth: 1, borderColor: "#33415A", backgroundColor: "#172134", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  groupChoiceActive: { borderColor: "#8B9DF9", backgroundColor: "rgba(139,157,249,0.18)" },
  groupChoiceText: { color: "#9AA7BD", fontSize: 10, fontWeight: "600" },
  groupChoiceTextActive: { color: "#EEF2FF" },
  iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  iconChoice: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#33415A", borderRadius: 10, backgroundColor: "#172134" },
  iconChoiceActive: { borderColor: "#8B9DF9", backgroundColor: "rgba(139,157,249,0.2)" },
  iconText: { fontSize: 17, color: "#F8FAFC" },
  customIcon: { color: "#F8FAFC", fontSize: 17, textAlign: "center", paddingHorizontal: 0 },
  colorRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 },
  colorChoice: { width: 25, height: 25, borderRadius: 13 },
  colorChoiceActive: { borderWidth: 2, borderColor: "#F8FAFC" },
  colorInput: { width: 80, height: 32, color: "#CBD5E1", borderWidth: 1, borderColor: "#33415A", borderRadius: 8, paddingHorizontal: 7, fontSize: 10 },
  subcategoryList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  subcategoryChip: { flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 16, borderWidth: 1, borderColor: "#33415A", backgroundColor: "#172134", paddingLeft: 10, paddingRight: 7, paddingVertical: 5 },
  subcategoryText: { color: "#CBD5E1", fontSize: 10 },
  removeSubcategory: { color: "#FDA4AF", fontSize: 15, paddingHorizontal: 2 },
  hint: { color: "#64748B", fontSize: 10 },
  addSubcategoryRow: { flexDirection: "row", gap: 8, marginTop: 9 },
  addButton: { minHeight: 42, justifyContent: "center", borderRadius: 9, backgroundColor: "#202A3F", paddingHorizontal: 12 },
  addButtonText: { color: "#CBD5E1", fontSize: 10, fontWeight: "700" },
  error: { color: "#FDA4AF", fontSize: 11, marginTop: 14 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 9, marginTop: 20 },
  cancelButton: { minHeight: 40, justifyContent: "center", borderWidth: 1, borderColor: "#33415A", borderRadius: 9, paddingHorizontal: 13 },
  cancelText: { color: "#CBD5E1", fontSize: 11, fontWeight: "700" },
  saveButton: { minHeight: 40, justifyContent: "center", borderRadius: 9, backgroundColor: "#A5B4FC", paddingHorizontal: 13 },
  saveButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  disabled: { opacity: 0.5 },
});
