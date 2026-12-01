import { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney } from "./format";
import { createAccountId, type Account } from "./model";
import { AccountFormModal, type AccountDraft } from "./components/AccountFormModal";

export function AccountsScreen() {
  const router = useRouter();
  const {
    state,
    accountBalances,
    totalBalance,
    saveAccount: persistAccount,
    removeAccount,
    saving,
  } = useFinance();
  const [formVisible, setFormVisible] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Account | null>(null);
  if (!state) return null;

  const currentState = state;
  const currency = currencyForState(currentState);

  async function saveAccount(draft: AccountDraft): Promise<boolean> {
    const nextAccount: Account = {
      id: draft.id ?? createAccountId(),
      nome: draft.nome,
      tipo: draft.tipo,
      icona: draft.icona,
      colore: draft.colore,
      saldoIniziale: draft.saldoIniziale,
      iban: draft.iban,
    };
    return persistAccount(nextAccount, Boolean(draft.id));
  }

  async function deletePendingAccount(): Promise<void> {
    if (!pendingDelete) return;
    const saved = await removeAccount(pendingDelete.id);
    if (saved) setPendingDelete(null);
  }

  function linkedTransactions(accountId: string): number {
    return accountBalances[accountId]?.transactionCount ?? 0;
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={styles.eyebrow}>PATRIMONIO</Text>
            <Text style={styles.title}>Dove vivono i tuoi soldi</Text>
            <Text style={styles.caption}>Gestisci i conti e i saldi collegati ai tuoi movimenti</Text>
          </View>
          <View style={styles.headingActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/transactions", params: { create: "transfer" } })}
              style={({ pressed }) => [styles.transferButton, pressed && styles.pressed]}
            >
              <Text style={styles.transferButtonText}>⇄ Trasferisci</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => {
                setEditingAccount(null);
                setFormVisible(true);
              }}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed, saving && styles.disabled]}
            >
              <Text style={styles.primaryButtonText}>+ Nuovo</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.totalCard}>
          <View style={styles.totalIcon}><Text style={styles.totalIconText}>◈</Text></View>
          <View style={styles.totalDetails}>
            <Text style={styles.totalLabel}>SALDO COMPLESSIVO</Text>
            <Text style={styles.totalValue}>{formatMoney(totalBalance, currency)}</Text>
          </View>
          <Text style={styles.accountCount}>
            {currentState.accounts.length} {currentState.accounts.length === 1 ? "conto" : "conti"}
          </Text>
        </View>

        {currentState.accounts.length ? (
          <View style={styles.accountList}>
            {currentState.accounts.map((account) => {
              const balance = accountBalances[account.id]?.balance ?? account.saldoIniziale;
              const transactionCount = linkedTransactions(account.id);
              return (
                <View key={account.id} style={styles.accountCard}>
                  <View style={styles.accountHeader}>
                    <View style={[styles.accountIcon, { backgroundColor: `${account.colore}22`, borderColor: `${account.colore}55` }]}>
                      <Text style={styles.accountIconText}>{account.icona}</Text>
                    </View>
                    <View style={styles.accountIdentity}>
                      <Text numberOfLines={1} style={styles.accountName}>{account.nome}</Text>
                      <Text style={styles.accountType}>
                        {account.tipo}{transactionCount ? ` · ${transactionCount} movimenti` : ""}
                      </Text>
                    </View>
                    <Text style={styles.balance}>{formatMoney(balance, currency)}</Text>
                  </View>
                  <View style={styles.accountMeta}>
                    <Text style={styles.metaText}>
                      Saldo iniziale · {formatMoney(account.saldoIniziale, currency)}
                    </Text>
                    {account.iban ? <Text numberOfLines={1} style={styles.metaText}>IBAN · {account.iban}</Text> : null}
                  </View>
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() => {
                        setEditingAccount(account);
                        setFormVisible(true);
                      }}
                      style={styles.actionButton}
                    >
                      <Text style={styles.actionText}>Modifica</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() => setPendingDelete(account)}
                      style={styles.actionButton}
                    >
                      <Text style={styles.deleteText}>Elimina</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Text style={styles.emptyIconText}>◈</Text></View>
            <Text style={styles.emptyTitle}>Aggiungi il tuo primo conto</Text>
            <Text style={styles.emptyDescription}>
              I conti permettono di calcolare i saldi e associare ogni movimento al posto giusto.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setEditingAccount(null);
                setFormVisible(true);
              }}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Crea un conto</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <AccountFormModal
        account={editingAccount}
        accountTypes={currentState.accountTypes}
        onClose={() => setFormVisible(false)}
        onSave={saveAccount}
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
            <Text style={styles.deleteTitle}>Eliminare questo conto?</Text>
            <Text style={styles.deleteDescription}>
              {pendingDelete && linkedTransactions(pendingDelete.id) > 0
                ? `“${pendingDelete.nome}” è collegato a ${linkedTransactions(pendingDelete.id)} movimenti. I movimenti resteranno nello storico, ma non saranno più inclusi nei saldi.`
                : `Il conto “${pendingDelete?.nome ?? ""}” verrà rimosso.`}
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
                onPress={() => void deletePendingAccount()}
                style={[styles.deleteConfirmButton, saving && styles.disabled]}
              >
                <Text style={styles.deleteConfirmText}>Elimina conto</Text>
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
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 22,
  },
  headingCopy: {
    flex: 1,
    minWidth: 170,
  },
  headingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  eyebrow: {
    color: "#8B9DF9",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 24,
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
  transferButton: {
    minHeight: 42,
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#465475",
    paddingHorizontal: 10,
  },
  transferButtonText: {
    color: "#D6DEFA",
    fontSize: 10,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: {
    opacity: 0.55,
  },
  totalCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#303B5B",
    borderRadius: 17,
    backgroundColor: "#151D33",
    padding: 18,
  },
  totalIcon: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: "#283354",
  },
  totalIconText: {
    color: "#A5B4FC",
    fontSize: 23,
  },
  totalDetails: {
    flex: 1,
    marginLeft: 13,
  },
  totalLabel: {
    color: "#91A0B7",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  totalValue: {
    color: "#F8FAFC",
    fontSize: 22,
    fontWeight: "800",
    marginTop: 5,
  },
  accountCount: {
    color: "#8290A9",
    fontSize: 11,
  },
  accountList: {
    gap: 12,
    marginTop: 18,
  },
  accountCard: {
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 16,
    backgroundColor: "#0D1422",
    padding: 16,
  },
  accountHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  accountIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 12,
  },
  accountIconText: {
    fontSize: 18,
  },
  accountIdentity: {
    flex: 1,
    minWidth: 0,
  },
  accountName: {
    color: "#F1F5F9",
    fontSize: 13,
    fontWeight: "700",
  },
  accountType: {
    color: "#718098",
    fontSize: 10,
    marginTop: 4,
  },
  balance: {
    color: "#F8FAFC",
    fontSize: 15,
    fontWeight: "800",
  },
  accountMeta: {
    gap: 5,
    borderTopWidth: 1,
    borderTopColor: "#202B40",
    paddingTop: 11,
    marginTop: 13,
  },
  metaText: {
    color: "#718098",
    fontSize: 10,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 16,
    marginTop: 13,
  },
  actionButton: {
    minHeight: 30,
    justifyContent: "center",
  },
  actionText: {
    color: "#A5B4FC",
    fontSize: 11,
    fontWeight: "700",
  },
  deleteText: {
    color: "#FDA4AF",
    fontSize: 11,
    fontWeight: "700",
  },
  empty: {
    minHeight: 280,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 17,
    backgroundColor: "#0D1422",
    padding: 24,
    marginTop: 18,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: "#202A3F",
  },
  emptyIconText: {
    color: "#A5B4FC",
    fontSize: 24,
  },
  emptyTitle: {
    color: "#E8EDF6",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 14,
  },
  emptyDescription: {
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
