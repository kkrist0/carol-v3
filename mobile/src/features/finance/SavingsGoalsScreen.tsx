import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney } from "./format";

const CONTRIBUTION_AMOUNTS = [50, 100, 250];

export function SavingsGoalsScreen() {
  const {
    state,
    createGoal,
    contributeToGoal,
    removeGoal,
    saving,
    pendingMigrations,
  } = useFinance();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [formError, setFormError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!state) return null;

  const currency = currencyForState(state);
  const migrationPending = pendingMigrations.includes("20261130141000");

  async function submitGoal(): Promise<void> {
    const parsedTarget = Number(target.trim().replace(",", "."));
    if (!name.trim()) {
      setFormError("Inserisci il nome dell’obiettivo.");
      return;
    }
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      setFormError("Inserisci un traguardo maggiore di zero.");
      return;
    }
    setFormError("");
    if (await createGoal(name.trim(), parsedTarget)) {
      setName("");
      setTarget("");
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>OBIETTIVI DI RISPARMIO</Text>
        <Text style={styles.title}>Ogni euro ha una destinazione</Text>
        <Text style={styles.caption}>Definisci un traguardo e registra i tuoi progressi.</Text>
      </View>
      {migrationPending ? (
        <View style={styles.migrationNotice}>
          <Text style={styles.migrationNoticeText}>
            Gli obiettivi salvati restano visibili, ma le modifiche saranno disponibili dopo l’aggiornamento del database Supabase.
          </Text>
        </View>
      ) : null}

      <View style={styles.goalList}>
        {state.goals
          .slice()
          .sort((left, right) => left.ordine - right.ordine)
          .map((goal) => {
            const percentage = Math.min(100, (goal.salvato / goal.target) * 100);
            const remaining = Math.max(0, goal.target - goal.salvato);
            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.goalHeading}>
                  <Text style={styles.goalName}>{goal.nome}</Text>
                  <Text style={styles.goalPercentage}>{Math.round(percentage)}%</Text>
                </View>
                <Text style={styles.goalAmounts}>
                  {formatMoney(goal.salvato, currency)} / {formatMoney(goal.target, currency)}
                </Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.progress,
                      { width: `${percentage}%`, backgroundColor: goal.colore },
                    ]}
                  />
                </View>
                <Text style={styles.remaining}>
                  {remaining > 0
                    ? `Mancano ${formatMoney(remaining, currency)}`
                    : "Traguardo raggiunto"}
                </Text>
                <View style={styles.actions}>
                  {CONTRIBUTION_AMOUNTS.map((amount) => (
                    <Pressable
                      key={amount}
                      accessibilityRole="button"
                      disabled={saving || migrationPending}
                      onPress={() => void contributeToGoal(goal.id, amount)}
                      style={[styles.contributionButton, (saving || migrationPending) && styles.disabled]}
                    >
                      <Text style={styles.contributionText}>+{formatMoney(amount, currency)}</Text>
                    </Pressable>
                  ))}
                  {confirmDeleteId === goal.id ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={saving || migrationPending}
                        onPress={() => void removeGoal(goal.id).then((removed) => {
                          if (removed) setConfirmDeleteId(null);
                        })}
                        style={[styles.confirmButton, (saving || migrationPending) && styles.disabled]}
                      >
                        <Text style={styles.confirmText}>Conferma</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setConfirmDeleteId(null)}
                        style={styles.cancelButton}
                      >
                        <Text style={styles.cancelText}>Annulla</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving || migrationPending}
                      onPress={() => setConfirmDeleteId(goal.id)}
                      style={styles.deleteButton}
                    >
                      <Text style={styles.deleteText}>Elimina</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        {!state.goals.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Nessun obiettivo ancora</Text>
            <Text style={styles.emptyText}>Crea il tuo primo traguardo di risparmio.</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionTitle}>Nuovo obiettivo</Text>
        <TextInput
          autoCapitalize="sentences"
          onChangeText={setName}
          placeholder="Nome (es. Viaggio in Giappone)"
          placeholderTextColor="#68758B"
          style={styles.input}
          value={name}
        />
        <View style={styles.formRow}>
          <TextInput
            keyboardType="decimal-pad"
            onChangeText={setTarget}
            placeholder={`Traguardo ${currency}`}
            placeholderTextColor="#68758B"
            style={[styles.input, styles.targetInput]}
            value={target}
          />
          <Pressable
            accessibilityRole="button"
            disabled={saving || migrationPending}
            onPress={() => void submitGoal()}
            style={[styles.primaryButton, (saving || migrationPending) && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>{saving ? "Salvataggio…" : "Crea"}</Text>
          </Pressable>
        </View>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1180, alignSelf: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  heading: { marginBottom: 5 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  caption: { color: "#8694AA", fontSize: 12, marginTop: 5 },
  goalList: { gap: 10 },
  goalCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 15 },
  goalHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  goalName: { flex: 1, color: "#E8EDF6", fontSize: 13, fontWeight: "700" },
  goalPercentage: { color: "#5EEAD4", fontSize: 12, fontWeight: "800" },
  goalAmounts: { color: "#AAB5C7", fontSize: 11, marginTop: 6, fontVariant: ["tabular-nums"] },
  track: { height: 8, overflow: "hidden", borderRadius: 5, backgroundColor: "#202B40", marginTop: 12 },
  progress: { height: "100%", borderRadius: 5 },
  remaining: { color: "#7F8AA3", fontSize: 10, marginTop: 7 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7, marginTop: 13 },
  contributionButton: { borderWidth: 1, borderColor: "#384666", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 },
  contributionText: { color: "#C7D2FE", fontSize: 10, fontWeight: "700" },
  deleteButton: { marginLeft: "auto", paddingHorizontal: 8, paddingVertical: 8 },
  deleteText: { color: "#FDA4AF", fontSize: 10 },
  confirmButton: { marginLeft: "auto", borderRadius: 9, backgroundColor: "#9F1239", paddingHorizontal: 10, paddingVertical: 8 },
  confirmText: { color: "#FFF1F2", fontSize: 10, fontWeight: "700" },
  cancelButton: { paddingHorizontal: 8, paddingVertical: 8 },
  cancelText: { color: "#9AA7BD", fontSize: 10 },
  emptyCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 18 },
  emptyTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "700" },
  emptyText: { color: "#7F8AA3", fontSize: 11, lineHeight: 17, marginTop: 5 },
  formCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 15 },
  sectionTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "800", marginBottom: 11 },
  input: { minHeight: 42, borderWidth: 1, borderColor: "#33415A", borderRadius: 10, color: "#F8FAFC", fontSize: 12, paddingHorizontal: 12 },
  formRow: { flexDirection: "row", gap: 9, marginTop: 9 },
  targetInput: { flex: 1 },
  primaryButton: { minHeight: 42, justifyContent: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 16 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  error: { color: "#FDA4AF", fontSize: 11, marginTop: 9 },
  disabled: { opacity: 0.5 },
  migrationNotice: { borderWidth: 1, borderColor: "#785B23", borderRadius: 12, backgroundColor: "#352812", padding: 12 },
  migrationNoticeText: { color: "#FDE68A", fontSize: 11, lineHeight: 16 },
});
