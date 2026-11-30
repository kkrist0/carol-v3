import { Link } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MetricCard } from "./components/MetricCard";
import { TransactionRow } from "./components/TransactionRow";
import { currencyForState, formatMoney } from "./format";
import { useFinance } from "./FinanceProvider";

export function DashboardScreen() {
  const { state, dashboard } = useFinance();
  if (!state || !dashboard) return null;

  const accountsById = new Map(state.accounts.map((account) => [account.id, account]));
  const categoriesById = new Map(state.categories.map((category) => [category.id, category]));
  const transactions = dashboard.recentTransactions;
  const { income, expenses } = dashboard;
  const balance = income - expenses;
  const currency = currencyForState(state);
  const monthLabel = new Intl.DateTimeFormat("it-IT", {
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>PANORAMICA</Text>
          <Text style={styles.title}>Il tuo mese</Text>
          <Text style={styles.month}>{monthLabel}</Text>
        </View>
        <Link href="/transactions" asChild>
          <Pressable style={({ pressed }) => StyleSheet.flatten([styles.primaryButton, pressed && styles.pressed])}>
            <Text style={styles.primaryButtonText}>+ Nuovo movimento</Text>
          </Pressable>
        </Link>
      </View>

      <View style={styles.metrics}>
        <MetricCard
          helper="Entrate registrate"
          label="ENTRATE"
          tone="positive"
          value={formatMoney(income, currency)}
        />
        <MetricCard
          helper="Spese registrate"
          label="USCITE"
          tone="negative"
          value={formatMoney(expenses, currency)}
        />
        <MetricCard
          helper="Entrate meno uscite"
          label="SALDO DEL MESE"
          tone={balance >= 0 ? "neutral" : "negative"}
          value={formatMoney(balance, currency)}
        />
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionTitle}>Movimenti recenti</Text>
            <Text style={styles.sectionCaption}>Le registrazioni di questo mese</Text>
          </View>
          <Link href="/transactions" style={styles.textLink}>Vedi tutti</Link>
        </View>

        {transactions.length ? (
          <View style={styles.transactionList}>
            {transactions.slice(0, 5).map((transaction) => (
              <TransactionRow
                key={transaction.id}
                accountName={accountsById.get(transaction.conto)?.nome}
                categoryName={categoriesById.get(transaction.categoria ?? "")?.nome}
                currency={currency}
                transaction={transaction}
              />
            ))}
          </View>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyMark}><Text style={styles.emptyIcon}>＋</Text></View>
            <Text style={styles.emptyTitle}>Inizia dal primo movimento</Text>
            <Text style={styles.emptyText}>
              Le tue registrazioni compariranno qui. I dati saranno salvati nel tuo account cloud.
            </Text>
            <Link href="/transactions" asChild>
              <Pressable style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Aggiungi movimento</Text>
              </Pressable>
            </Link>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingBottom: 28,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 24,
  },
  eyebrow: {
    color: "#8B9DF9",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 27,
    fontWeight: "800",
    marginTop: 6,
  },
  month: {
    color: "#8694AA",
    fontSize: 12,
    textTransform: "capitalize",
    marginTop: 4,
  },
  primaryButton: {
    minHeight: 42,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#A5B4FC",
    paddingHorizontal: 15,
  },
  primaryButtonText: {
    color: "#0D1422",
    fontSize: 12,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.82,
  },
  metrics: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  section: {
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 18,
    backgroundColor: "#0D1422",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 6,
    marginTop: 24,
  },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 14,
  },
  sectionTitle: {
    color: "#F1F5F9",
    fontSize: 15,
    fontWeight: "700",
  },
  sectionCaption: {
    color: "#718098",
    fontSize: 11,
    marginTop: 5,
  },
  textLink: {
    color: "#A5B4FC",
    fontSize: 11,
    fontWeight: "700",
    textDecorationLine: "none",
  },
  transactionList: {
    borderTopWidth: 1,
    borderTopColor: "#202B40",
  },
  empty: {
    minHeight: 250,
    alignItems: "center",
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: "#202B40",
    paddingVertical: 28,
    paddingHorizontal: 12,
  },
  emptyMark: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: "#202A3F",
  },
  emptyIcon: {
    color: "#A5B4FC",
    fontSize: 23,
  },
  emptyTitle: {
    color: "#E8EDF6",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 14,
  },
  emptyText: {
    maxWidth: 360,
    color: "#8290A9",
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 7,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: "#465475",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginTop: 16,
  },
  secondaryButtonText: {
    color: "#D6DEFA",
    fontSize: 11,
    fontWeight: "700",
  },
});
