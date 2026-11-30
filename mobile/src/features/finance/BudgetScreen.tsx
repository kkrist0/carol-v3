import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney, todayISO } from "./format";

export function BudgetScreen() {
  const { state, monthlyBudgets, saveBudget, removeBudget, saving } = useFinance();
  const [categoryId, setCategoryId] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [limit, setLimit] = useState("");
  const [formError, setFormError] = useState("");

  const expenseCategories = useMemo(
    () =>
      (state?.categories ?? [])
        .filter((category) => !category.gruppi.includes("Entrate"))
        .sort((left, right) => left.ordine - right.ordine),
    [state?.categories],
  );
  const selectedCategory = expenseCategories.find((category) => category.id === categoryId);

  useEffect(() => {
    if (!expenseCategories.some((category) => category.id === categoryId)) {
      setCategoryId(expenseCategories[0]?.id ?? "");
      setSubcategory("");
    } else if (subcategory && !selectedCategory?.sottocategorie.includes(subcategory)) {
      setSubcategory("");
    }
  }, [categoryId, expenseCategories, selectedCategory, subcategory]);

  if (!state) return null;
  const currentState = state;

  const currency = currencyForState(currentState);
  const monthStart = `${todayISO().slice(0, 7)}-01`;
  const monthLabel = new Intl.DateTimeFormat("it-IT", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${monthStart}T12:00:00`));

  async function submitBudget(): Promise<void> {
    if (!selectedCategory) {
      setFormError("Crea prima una categoria di spesa.");
      return;
    }
    const parsedLimit = Number(limit.trim().replace(",", "."));
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setFormError("Inserisci un limite mensile maggiore di zero.");
      return;
    }

    setFormError("");
    const budgetId = subcategory
      ? `${selectedCategory.id}::${subcategory}`
      : selectedCategory.id;
    const saved = await saveBudget(
      budgetId,
      selectedCategory.id,
      subcategory,
      parsedLimit,
      Object.prototype.hasOwnProperty.call(currentState.budgets, budgetId),
    );
    if (saved) setLimit("");
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>CONTROLLO SPESE</Text>
          <Text style={styles.title}>Budget mensili</Text>
          <Text style={styles.caption}>Spesa del mese · {monthLabel}</Text>
        </View>
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionTitle}>Imposta un limite</Text>
        {expenseCategories.length ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceRow}>
              {expenseCategories.map((category) => (
                <Pressable
                  key={category.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: categoryId === category.id }}
                  onPress={() => {
                    setCategoryId(category.id);
                    setSubcategory("");
                    setFormError("");
                  }}
                  style={[
                    styles.categoryChoice,
                    categoryId === category.id && styles.categoryChoiceActive,
                  ]}
                >
                  <Text style={styles.choiceIcon}>{category.icona}</Text>
                  <Text style={[styles.choiceName, categoryId === category.id && styles.choiceNameActive]}>
                    {category.nome}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {selectedCategory?.sottocategorie.length ? (
              <View style={styles.subcategoryOptions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: !subcategory }}
                  onPress={() => setSubcategory("")}
                  style={[styles.subcategoryChoice, !subcategory && styles.subcategoryChoiceActive]}
                >
                  <Text style={styles.subcategoryChoiceText}>Tutta la categoria</Text>
                </Pressable>
                {selectedCategory.sottocategorie.map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityState={{ selected: subcategory === item }}
                    onPress={() => setSubcategory(item)}
                    style={[
                      styles.subcategoryChoice,
                      subcategory === item && styles.subcategoryChoiceActive,
                    ]}
                  >
                    <Text style={styles.subcategoryChoiceText}>{item}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.limitRow}>
              <TextInput
                keyboardType="decimal-pad"
                onChangeText={setLimit}
                placeholder={`Limite ${currency}`}
                placeholderTextColor="#68758B"
                style={styles.limitInput}
                value={limit}
              />
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void submitBudget()}
                style={[styles.primaryButton, saving && styles.disabled]}
              >
                <Text style={styles.primaryButtonText}>{saving ? "Salvataggio…" : "Imposta"}</Text>
              </Pressable>
            </View>
            {formError ? <Text style={styles.error}>{formError}</Text> : null}
          </>
        ) : (
          <Text style={styles.emptyText}>Crea una categoria non appartenente al gruppo Entrate per impostare un budget.</Text>
        )}
      </View>

      <View style={styles.budgetList}>
        {monthlyBudgets.map((budget) => {
          const percentage = budget.limit > 0
            ? Math.min(100, (budget.spent / budget.limit) * 100)
            : 0;
          const exceeded = budget.spent > budget.limit;
          const remaining = budget.limit - budget.spent;
          return (
            <View key={budget.id} style={styles.budgetCard}>
              <View style={styles.budgetHeading}>
                <View style={[styles.budgetIcon, { backgroundColor: `${budget.categoryColor}22`, borderColor: `${budget.categoryColor}55` }]}>
                  <Text style={styles.budgetIconText}>{budget.categoryIcon}</Text>
                </View>
                <View style={styles.budgetIdentity}>
                  <Text numberOfLines={1} style={styles.budgetName}>
                    {budget.categoryName}{budget.subcategory ? ` · ${budget.subcategory}` : ""}
                  </Text>
                  <Text style={styles.budgetPeriod}>Questo mese</Text>
                </View>
                <View style={styles.amounts}>
                  <Text style={styles.spent}>{formatMoney(budget.spent, currency)}</Text>
                  <Text style={styles.limitAmount}>/ {formatMoney(budget.limit, currency)}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Elimina budget ${budget.categoryName}`}
                  disabled={saving}
                  onPress={() => void removeBudget(budget.id)}
                  style={styles.removeButton}
                >
                  <Text style={styles.removeText}>×</Text>
                </Pressable>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.progress,
                    {
                      width: `${percentage}%`,
                      backgroundColor: exceeded ? "#F43F5E" : percentage > 80 ? "#F59E0B" : budget.categoryColor,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.remaining, exceeded && styles.exceeded]}>
                {exceeded
                  ? `Superato di ${formatMoney(-remaining, currency)}`
                  : `Restano ${formatMoney(remaining, currency)}`}
              </Text>
            </View>
          );
        })}
        {!monthlyBudgets.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Nessun budget impostato</Text>
            <Text style={styles.emptyText}>Scegli una categoria e stabilisci un limite mensile.</Text>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1180, alignSelf: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  heading: { marginBottom: 5 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  caption: { color: "#8694AA", fontSize: 12, marginTop: 5, textTransform: "capitalize" },
  formCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 16, backgroundColor: "#0D1422", padding: 15 },
  sectionTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "800", marginBottom: 12 },
  choiceRow: { gap: 8, paddingVertical: 2 },
  categoryChoice: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: "#33415A", borderRadius: 22, backgroundColor: "#172134", paddingHorizontal: 11, paddingVertical: 8 },
  categoryChoiceActive: { borderColor: "#8B9DF9", backgroundColor: "rgba(139,157,249,0.17)" },
  choiceIcon: { fontSize: 13 },
  choiceName: { color: "#9AA7BD", fontSize: 10, fontWeight: "600" },
  choiceNameActive: { color: "#F8FAFC" },
  subcategoryOptions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10 },
  subcategoryChoice: { borderWidth: 1, borderColor: "#33415A", borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6 },
  subcategoryChoiceActive: { borderColor: "#5EEAD4", backgroundColor: "rgba(94,234,212,0.1)" },
  subcategoryChoiceText: { color: "#C2CCDA", fontSize: 10 },
  limitRow: { flexDirection: "row", gap: 9, marginTop: 13 },
  limitInput: { flex: 1, minHeight: 42, borderWidth: 1, borderColor: "#33415A", borderRadius: 10, color: "#F8FAFC", fontSize: 12, paddingHorizontal: 12 },
  primaryButton: { minHeight: 42, justifyContent: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 15 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  error: { color: "#FDA4AF", fontSize: 11, marginTop: 9 },
  budgetList: { gap: 10 },
  budgetCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 14 },
  budgetHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  budgetIcon: { width: 34, height: 34, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  budgetIconText: { fontSize: 16 },
  budgetIdentity: { flex: 1, minWidth: 0 },
  budgetName: { color: "#E8EDF6", fontSize: 12, fontWeight: "700" },
  budgetPeriod: { color: "#68758B", fontSize: 9, marginTop: 3 },
  amounts: { flexDirection: "row", gap: 4, alignItems: "baseline" },
  spent: { color: "#E2E8F0", fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  limitAmount: { color: "#7F8AA3", fontSize: 10, fontVariant: ["tabular-nums"] },
  removeButton: { width: 28, height: 30, alignItems: "center", justifyContent: "center", marginLeft: 2 },
  removeText: { color: "#FDA4AF", fontSize: 18 },
  track: { height: 7, overflow: "hidden", borderRadius: 4, backgroundColor: "#202B40", marginTop: 12 },
  progress: { height: "100%", borderRadius: 4 },
  remaining: { color: "#7F8AA3", fontSize: 10, marginTop: 7 },
  exceeded: { color: "#FDA4AF" },
  emptyCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 18 },
  emptyTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "700" },
  emptyText: { color: "#7F8AA3", fontSize: 11, lineHeight: 17, marginTop: 5 },
  disabled: { opacity: 0.5 },
});
