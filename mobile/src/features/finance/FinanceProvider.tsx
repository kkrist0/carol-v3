import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PropsWithChildren } from "react";
import { useAuth } from "../auth/AuthProvider";
import {
  AppStateConflictError,
  loadAppState,
  saveAppState,
} from "../../services/appState";
import {
  createInitialFinanceState,
  normalizeFinanceState,
  type Account,
  type Category,
  type Credit,
  type FinanceState,
  type RecurringPayment,
  type Transaction,
} from "./model";
import {
  createTransaction,
  collectCredit as collectCreditRecord,
  deleteCredit as deleteCreditRecord,
  createFinanceGroup,
  deleteBudget,
  deleteAccount,
  deleteCategory,
  deleteFinanceGroup,
  addSavingsGoalContribution,
  createSavingsGoal,
  deleteRecurringPayment,
  deleteSavingsGoal,
  loadFinanceReadModel,
  recordRecurringPayment,
  saveCredit as saveCreditRecord,
  saveRecurringPayment as saveRecurringPaymentRecord,
  saveBudget as saveBudgetRecord,
  saveCategory as saveCategoryRecord,
  softDeleteTransaction,
  toggleRecurringPayment,
  type AccountBalance,
  type DashboardSummary,
  type MonthlyBudget,
  saveAccount as saveAccountRecord,
} from "../../services/financeData";
import { todayISO } from "./format";

interface FinanceContextValue {
  state: FinanceState | null;
  accountBalances: Record<string, AccountBalance>;
  totalBalance: number;
  dashboard: DashboardSummary | null;
  monthlyBudgets: MonthlyBudget[];
  pendingMigrations: string[];
  loading: boolean;
  saving: boolean;
  error: string;
  clearError: () => void;
  reload: () => void;
  saveAccount: (account: Account, existing: boolean) => Promise<boolean>;
  removeAccount: (accountId: string) => Promise<boolean>;
  saveCategory: (category: Category) => Promise<boolean>;
  removeCategory: (categoryId: string) => Promise<boolean>;
  createGroup: (name: string) => Promise<boolean>;
  removeGroup: (name: string) => Promise<boolean>;
  saveBudget: (
    budgetId: string,
    categoryId: string,
    subcategory: string,
    monthlyLimit: number,
    existing: boolean,
  ) => Promise<boolean>;
  removeBudget: (budgetId: string) => Promise<boolean>;
  addTransaction: (transaction: Transaction) => Promise<boolean>;
  removeTransaction: (transactionId: string) => Promise<boolean>;
  createGoal: (name: string, target: number) => Promise<boolean>;
  contributeToGoal: (goalId: string, amount: number) => Promise<boolean>;
  removeGoal: (goalId: string) => Promise<boolean>;
  saveRecurringPayment: (payment: RecurringPayment, existing: boolean) => Promise<boolean>;
  toggleRecurringPayment: (paymentId: string, active: boolean) => Promise<boolean>;
  removeRecurringPayment: (paymentId: string) => Promise<boolean>;
  recordRecurringPayment: (paymentId: string) => Promise<boolean>;
  saveCredit: (credit: Credit) => Promise<boolean>;
  removeCredit: (creditId: string) => Promise<boolean>;
  collectCredit: (
    credit: Credit,
    amount: number,
    collectionDate: string,
    accountId: string | null,
  ) => Promise<boolean>;
}

interface FinanceSnapshot {
  state: FinanceState;
  accountBalances: Record<string, AccountBalance>;
  totalBalance: number;
  dashboard: DashboardSummary;
  monthlyBudgets: MonthlyBudget[];
  pendingMigrations: string[];
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  return (
    <FinanceSessionProvider key={session?.user.id ?? "signed-out"}>
      {children}
    </FinanceSessionProvider>
  );
}

function FinanceSessionProvider({ children }: PropsWithChildren) {
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const savingRef = useRef(false);

  const loadSnapshot = useCallback(async (): Promise<FinanceSnapshot> => {
    let appState = await loadAppState();
    if (!appState) {
      try {
        appState = await saveAppState(createInitialFinanceState(), 0);
      } catch (saveError) {
        if (!(saveError instanceof AppStateConflictError)) throw saveError;
        appState = await loadAppState();
        if (!appState) throw saveError;
      }
    }

    const state = normalizeFinanceState(appState.data);
    const monthStart = `${todayISO().slice(0, 7)}-01`;
    const financeData = await loadFinanceReadModel(monthStart, {
      goals: state.goals,
      recurringPayments: state.recurringPayments,
      credits: state.credits,
    });
    return {
      state: {
        ...state,
        accounts: financeData.accounts,
        categories: financeData.categories,
        goals: financeData.goals,
        recurringPayments: financeData.recurringPayments,
        credits: financeData.credits,
        groups: financeData.groups,
        budgets: financeData.budgets,
        transactions: financeData.transactions,
      },
      accountBalances: financeData.accountBalances,
      totalBalance: financeData.totalBalance,
      dashboard: financeData.dashboard,
      monthlyBudgets: financeData.monthlyBudgets,
      pendingMigrations: financeData.pendingMigrations,
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const loadedSnapshot = await loadSnapshot();
        if (active) setSnapshot(loadedSnapshot);
      } catch (loadError) {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossibile caricare i dati dell’account.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, [loadVersion, loadSnapshot]);

  const clearError = useCallback(() => setError(""), []);
  const reload = useCallback(() => {
    setError("");
    setLoading(true);
    setLoadVersion((version) => version + 1);
  }, []);

  const runMutation = useCallback(async (operation: () => Promise<void>): Promise<boolean> => {
    if (savingRef.current) {
      setError("Attendi il completamento del salvataggio in corso.");
      return false;
    }

    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await operation();
      try {
        setSnapshot(await loadSnapshot());
      } catch (refreshError) {
        setSnapshot(null);
        setLoading(false);
        setError(
          refreshError instanceof Error
            ? `Modifica salvata, ma non riesco ad aggiornare i dati: ${refreshError.message}`
            : "Modifica salvata, ma non riesco ad aggiornare i dati. Ricarica la pagina.",
        );
      }
      return true;
    } catch (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : "Salvataggio cloud non riuscito.",
      );
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [loadSnapshot]);

  const saveAccount = useCallback(
    (account: Account, existing: boolean) =>
      runMutation(() => saveAccountRecord(account, existing)),
    [runMutation],
  );
  const removeAccount = useCallback(
    (accountId: string) => runMutation(() => deleteAccount(accountId)),
    [runMutation],
  );
  const saveCategory = useCallback(
    (category: Category) => runMutation(() => saveCategoryRecord(category)),
    [runMutation],
  );
  const removeCategory = useCallback(
    (categoryId: string) => runMutation(() => deleteCategory(categoryId)),
    [runMutation],
  );
  const createGroup = useCallback(
    (name: string) => runMutation(() => createFinanceGroup(name)),
    [runMutation],
  );
  const removeGroup = useCallback(
    (name: string) => runMutation(() => deleteFinanceGroup(name)),
    [runMutation],
  );
  const saveBudget = useCallback(
    (
      budgetId: string,
      categoryId: string,
      subcategory: string,
      monthlyLimit: number,
      existing: boolean,
    ) =>
      runMutation(() =>
        saveBudgetRecord(budgetId, categoryId, subcategory, monthlyLimit, existing),
      ),
    [runMutation],
  );
  const removeBudget = useCallback(
    (budgetId: string) => runMutation(() => deleteBudget(budgetId)),
    [runMutation],
  );
  const addTransaction = useCallback(
    (transaction: Transaction) =>
      runMutation(() => createTransaction(transaction, snapshot?.state.categories ?? [])),
    [runMutation, snapshot],
  );
  const removeTransaction = useCallback(
    (transactionId: string) => runMutation(() => softDeleteTransaction(transactionId)),
    [runMutation],
  );
  const createGoal = useCallback(
    (name: string, target: number) =>
      runMutation(() => createSavingsGoal(name, target, snapshot?.state.goals.length ?? 0)),
    [runMutation, snapshot],
  );
  const contributeToGoal = useCallback(
    (goalId: string, amount: number) =>
      runMutation(() => addSavingsGoalContribution(goalId, amount)),
    [runMutation],
  );
  const removeGoal = useCallback(
    (goalId: string) => runMutation(() => deleteSavingsGoal(goalId)),
    [runMutation],
  );
  const saveRecurringPayment = useCallback(
    (payment: RecurringPayment, existing: boolean) =>
      runMutation(() =>
        saveRecurringPaymentRecord(
          payment,
          existing,
          snapshot?.state.categories ?? [],
          snapshot?.state.accounts ?? [],
        ),
      ),
    [runMutation, snapshot],
  );
  const toggleRecurring = useCallback(
    (paymentId: string, active: boolean) =>
      runMutation(() => toggleRecurringPayment(paymentId, active)),
    [runMutation],
  );
  const removeRecurringPayment = useCallback(
    (paymentId: string) => runMutation(() => deleteRecurringPayment(paymentId)),
    [runMutation],
  );
  const recordRecurring = useCallback(
    (paymentId: string) => runMutation(() => recordRecurringPayment(paymentId)),
    [runMutation],
  );
  const saveCredit = useCallback(
    (credit: Credit) => runMutation(() => saveCreditRecord(credit)),
    [runMutation],
  );
  const removeCredit = useCallback(
    (creditId: string) => runMutation(() => deleteCreditRecord(creditId)),
    [runMutation],
  );
  const collectCredit = useCallback(
    (credit: Credit, amount: number, collectionDate: string, accountId: string | null) =>
      runMutation(() => collectCreditRecord(credit, amount, collectionDate, accountId)),
    [runMutation],
  );

  const value = useMemo(
    () => ({
      state: snapshot?.state ?? null,
      accountBalances: snapshot?.accountBalances ?? {},
      totalBalance: snapshot?.totalBalance ?? 0,
      dashboard: snapshot?.dashboard ?? null,
      monthlyBudgets: snapshot?.monthlyBudgets ?? [],
      pendingMigrations: snapshot?.pendingMigrations ?? [],
      loading,
      saving,
      error,
      clearError,
      reload,
      saveAccount,
      removeAccount,
      saveCategory,
      removeCategory,
      createGroup,
      removeGroup,
      saveBudget,
      removeBudget,
      addTransaction,
      removeTransaction,
      createGoal,
      contributeToGoal,
      removeGoal,
      saveRecurringPayment,
      toggleRecurringPayment: toggleRecurring,
      removeRecurringPayment,
      recordRecurringPayment: recordRecurring,
      saveCredit,
      removeCredit,
      collectCredit,
    }),
    [
      snapshot,
      loading,
      saving,
      error,
      clearError,
      reload,
      saveAccount,
      removeAccount,
      saveCategory,
      removeCategory,
      createGroup,
      removeGroup,
      saveBudget,
      removeBudget,
      addTransaction,
      removeTransaction,
      createGoal,
      contributeToGoal,
      removeGoal,
      saveRecurringPayment,
      toggleRecurring,
      removeRecurringPayment,
      recordRecurring,
      saveCredit,
      removeCredit,
      collectCredit,
    ],
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const value = useContext(FinanceContext);
  if (!value) throw new Error("useFinance deve essere usato dentro FinanceProvider.");
  return value;
}
