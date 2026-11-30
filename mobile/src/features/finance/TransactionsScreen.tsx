import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { currencyForState } from "./format";
import type { Transaction } from "./model";
import { TransactionFormModal } from "./components/TransactionFormModal";
import { TransactionRow } from "./components/TransactionRow";

export function TransactionsScreen() {
  const {
    state,
    addTransaction: createTransactionInBackend,
    removeTransaction,
    saving,
  } = useFinance();
  const [formVisible, setFormVisible] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  if (!state) return null;
  const currentState = state;
  const accountsById = new Map(currentState.accounts.map((account) => [account.id, account]));
  const categoriesById = new Map(currentState.categories.map((category) => [category.id, category]));
  const currency = currencyForState(currentState);
  const transactions = currentState.transactions;

  async function addTransaction(transaction: Transaction): Promise<boolean> {
    return createTransactionInBackend(transaction);
  }

  function confirmDelete(transaction: Transaction) {
    setPendingDelete(transaction);
  }

  async function deletePendingTransaction() {
    if (!pendingDelete) return;
    const saved = await removeTransaction(pendingDelete.id);
    if (saved) setPendingDelete(null);
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.heading}>
          <View>
            <Text style={styles.eyebrow}>GESTIONE QUOTIDIANA</Text>
            <Text style={styles.title}>Movimenti</Text>
            <Text style={styles.caption}>
              {transactions.length} {transactions.length === 1 ? "movimento" : "movimenti"} nel tuo account
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => setFormVisible(true)}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, saving && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>+ Aggiungi</Text>
          </Pressable>
        </View>

        <View style={styles.listCard}>
          {transactions.length ? (
            transactions.map((transaction) => (
              <TransactionRow
                key={transaction.id}
                accountName={accountsById.get(transaction.conto)?.nome}
                categoryName={categoriesById.get(transaction.categoria ?? "")?.nome}
                currency={currency}
                disabled={saving}
                onDelete={() => confirmDelete(transaction)}
                transaction={transaction}
              />
            ))
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Nessun movimento registrato</Text>
              <Text style={styles.emptyText}>
                Aggiungi una spesa o un’entrata per iniziare il tuo riepilogo.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setFormVisible(true)}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Aggiungi il primo movimento</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>

      <TransactionFormModal
        accounts={currentState.accounts}
        categories={currentState.categories}
        onClose={() => setFormVisible(false)}
        onSave={addTransaction}
        saving={saving}
        visible={formVisible}
      />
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
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setPendingDelete(null)}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelButtonText}>Annulla</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void deletePendingTransaction()}
                style={[styles.deleteConfirmButton, saving && styles.disabled]}
              >
                <Text style={styles.deleteConfirmText}>Elimina</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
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
  caption: {
    color: "#8694AA",
    fontSize: 12,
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
  disabled: {
    opacity: 0.55,
  },
  listCard: {
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 18,
    backgroundColor: "#0D1422",
    paddingHorizontal: 18,
    paddingVertical: 4,
  },
  empty: {
    minHeight: 270,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyTitle: {
    color: "#E8EDF6",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyText: {
    maxWidth: 340,
    color: "#8290A9",
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 8,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: "#465475",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 16,
  },
  secondaryButtonText: {
    color: "#D6DEFA",
    fontSize: 11,
    fontWeight: "700",
  },
  deleteBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(3, 7, 18, 0.78)",
    padding: 20,
  },
  deleteDialog: {
    width: "100%",
    maxWidth: 420,
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 18,
    backgroundColor: "#111A2A",
    padding: 22,
  },
  deleteTitle: {
    color: "#F8FAFC",
    fontSize: 17,
    fontWeight: "800",
  },
  deleteDescription: {
    color: "#9AA7BD",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 10,
  },
  deleteActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 9,
    marginTop: 22,
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: "#465475",
    borderRadius: 10,
    justifyContent: "center",
    paddingHorizontal: 13,
    minHeight: 40,
  },
  cancelButtonText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "700",
  },
  deleteConfirmButton: {
    borderRadius: 10,
    justifyContent: "center",
    backgroundColor: "#BE123C",
    paddingHorizontal: 15,
    minHeight: 40,
  },
  deleteConfirmText: {
    color: "#FFF1F2",
    fontSize: 12,
    fontWeight: "800",
  },
});
