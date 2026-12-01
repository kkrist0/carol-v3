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
  type Trip,
  type TripExpense,
  type WishlistItem,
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
  saveCredits as saveCreditRecords,
  saveRecurringPayment as saveRecurringPaymentRecord,
  saveBudget as saveBudgetRecord,
  saveCategory as saveCategoryRecord,
  restoreSoftDeletedTransaction,
  permanentlyDeleteTransaction,
  softDeleteTransaction,
  toggleRecurringPayment,
  updateTransaction as updateTransactionRecord,
  type AccountBalance,
  type DashboardSummary,
  type MonthlyDashboard,
  type MonthlyBudget,
  loadMonthlyDashboard,
  saveAccount as saveAccountRecord,
} from "../../services/financeData";
import { todayISO } from "./format";
import {
  deleteTrip as deleteTripRecord,
  deleteTripExpense as deleteTripExpenseRecord,
  deleteWishlistItem as deleteWishlistItemRecord,
  loadTravelReadModel,
  saveTrip as saveTripRecord,
  saveTripExpense as saveTripExpenseRecord,
  saveWishlistItem as saveWishlistItemRecord,
} from "../../services/travelData";
import {
  fetchMarketQuotes,
  type MarketQuoteResponse,
} from "../../services/marketQuotes";

interface FinanceContextValue {
  state: FinanceState | null;
  trashedTransactions: Transaction[];
  accountBalances: Record<string, AccountBalance>;
  totalBalance: number;
  dashboard: DashboardSummary | null;
  monthlyBudgets: MonthlyBudget[];
  loadDashboardMonth: (monthStart: string) => Promise<MonthlyDashboard>;
  pendingMigrations: string[];
  loading: boolean;
  saving: boolean;
  refreshingQuotes: boolean;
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
  updateTransaction: (transaction: Transaction) => Promise<boolean>;
  removeTransaction: (transactionId: string) => Promise<boolean>;
  restoreTransaction: (transactionId: string) => Promise<boolean>;
  permanentlyDeleteTransaction: (transactionId: string) => Promise<boolean>;
  createGoal: (name: string, target: number) => Promise<boolean>;
  contributeToGoal: (goalId: string, amount: number) => Promise<boolean>;
  removeGoal: (goalId: string) => Promise<boolean>;
  saveRecurringPayment: (payment: RecurringPayment, existing: boolean) => Promise<boolean>;
  toggleRecurringPayment: (paymentId: string, active: boolean) => Promise<boolean>;
  removeRecurringPayment: (paymentId: string) => Promise<boolean>;
  recordRecurringPayment: (paymentId: string) => Promise<boolean>;
  saveCredit: (credit: Credit) => Promise<boolean>;
  saveCredits: (credits: Credit[]) => Promise<boolean>;
  removeCredit: (creditId: string) => Promise<boolean>;
  collectCredit: (
    credit: Credit,
    amount: number,
    collectionDate: string,
    accountId: string | null,
  ) => Promise<boolean>;
  saveTrip: (trip: Trip) => Promise<boolean>;
  removeTrip: (tripId: string) => Promise<boolean>;
  saveTripExpense: (expense: TripExpense) => Promise<boolean>;
  removeTripExpense: (expenseId: string) => Promise<boolean>;
  saveWishlistItem: (item: WishlistItem) => Promise<boolean>;
  removeWishlistItem: (itemId: string) => Promise<boolean>;
  saveProfileState: (
    patch: Partial<Pick<
      FinanceState,
      | "assets"
      | "trades"
      | "portfolioSnapshots"
      | "quotes"
      | "jobs"
      | "salaryEvents"
      | "payslips"
      | "tfrEntries"
      | "documenti"
      | "trash"
      | "settings"
    >>,
  ) => Promise<boolean>;
  refreshInvestmentQuotes: (force?: boolean) => Promise<MarketQuoteResponse>;
}

interface FinanceSnapshot {
  state: FinanceState;
  trashedTransactions: Transaction[];
  accountBalances: Record<string, AccountBalance>;
  totalBalance: number;
  dashboard: DashboardSummary;
  monthlyBudgets: MonthlyBudget[];
  pendingMigrations: string[];
  revision: number;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  if (!session) return <>{children}</>;
  return (
    <FinanceSessionProvider key={session.user.id}>
      {children}
    </FinanceSessionProvider>
  );
}

function FinanceSessionProvider({ children }: PropsWithChildren) {
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);
  const [error, setError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const savingRef = useRef(false);
  const quoteRefreshPromiseRef = useRef<Promise<MarketQuoteResponse> | null>(null);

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
    const travelData = await loadTravelReadModel({
      trips: state.trips,
      tripExpenses: state.tripExpenses,
      wishlist: state.wishlist,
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
        trips: travelData.trips,
        tripExpenses: travelData.tripExpenses,
        wishlist: travelData.wishlist,
      },
      trashedTransactions: financeData.trashedTransactions,
      accountBalances: financeData.accountBalances,
      totalBalance: financeData.totalBalance,
      dashboard: financeData.dashboard,
      monthlyBudgets: financeData.monthlyBudgets,
      pendingMigrations: [...financeData.pendingMigrations, ...travelData.pendingMigrations],
      revision: appState.revision,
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
  const updateTransaction = useCallback(
    (transaction: Transaction) =>
      runMutation(() => updateTransactionRecord(transaction, snapshot?.state.categories ?? [])),
    [runMutation, snapshot],
  );
  const removeTransaction = useCallback(
    (transactionId: string) => runMutation(() => softDeleteTransaction(transactionId)),
    [runMutation],
  );
  const restoreTransaction = useCallback(
    (transactionId: string) => runMutation(() => restoreSoftDeletedTransaction(transactionId)),
    [runMutation],
  );
  const permanentlyDeleteTransactionRecord = useCallback(
    (transactionId: string) => runMutation(() => permanentlyDeleteTransaction(transactionId)),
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
  const saveCredits = useCallback(
    (credits: Credit[]) => runMutation(() => saveCreditRecords(credits)),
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
  const saveTrip = useCallback(
    (trip: Trip) => runMutation(() => saveTripRecord(trip)),
    [runMutation],
  );
  const removeTrip = useCallback(
    (tripId: string) => runMutation(() => deleteTripRecord(tripId)),
    [runMutation],
  );
  const saveTripExpense = useCallback(
    (expense: TripExpense) => runMutation(() => saveTripExpenseRecord(expense)),
    [runMutation],
  );
  const removeTripExpense = useCallback(
    (expenseId: string) => runMutation(() => deleteTripExpenseRecord(expenseId)),
    [runMutation],
  );
  const saveWishlistItem = useCallback(
    (item: WishlistItem) => runMutation(() => saveWishlistItemRecord(item)),
    [runMutation],
  );
  const removeWishlistItem = useCallback(
    (itemId: string) => runMutation(() => deleteWishlistItemRecord(itemId)),
    [runMutation],
  );
  const saveProfileState = useCallback(
    (patch: Partial<Pick<
      FinanceState,
      | "assets"
      | "trades"
      | "portfolioSnapshots"
      | "quotes"
      | "jobs"
      | "salaryEvents"
      | "payslips"
      | "tfrEntries"
      | "documenti"
      | "trash"
      | "settings"
    >>) =>
      runMutation(async () => {
        if (!snapshot) throw new Error("I dati dell’account non sono ancora disponibili.");
        await saveAppState({ ...snapshot.state, ...patch }, snapshot.revision);
      }),
    [runMutation, snapshot],
  );
  const refreshInvestmentQuotes = useCallback((force = false) => {
    if (quoteRefreshPromiseRef.current) return quoteRefreshPromiseRef.current;

    const request = (async (): Promise<MarketQuoteResponse> => {
      if (!snapshot) throw new Error("I dati dell’account non sono ancora disponibili.");
      const candidates = getOpenInvestmentAssets(snapshot.state);
      const missingTickers = candidates
        .filter((asset) => !asset.ticker)
        .map((asset) => ({
          assetId: asset.id,
          reason: "Aggiungi il ticker dello strumento per aggiornare la quotazione.",
        }));
      const now = Date.now();
      const dueAssets = candidates.filter((asset) => {
        if (!asset.ticker || force) return Boolean(asset.ticker);
        const quote = asJsonRecord(snapshot.state.quotes[asset.id]);
        const updatedAt = Date.parse(stringField(quote.aggiornato));
        const age = now - updatedAt;
        return !Number.isFinite(updatedAt) || age < 0 || age >= 15 * 60 * 1000;
      });

      if (!dueAssets.length) return { quotes: [], failures: missingTickers };
      setRefreshingQuotes(true);
      try {
        const response = await fetchMarketQuotes(dueAssets);
        const result = {
          quotes: response.quotes,
          failures: [...missingTickers, ...response.failures],
        };
        if (!response.quotes.length) return result;

        const nextQuotes = { ...snapshot.state.quotes };
        const today = todayISO();
        for (const quote of response.quotes) {
          const previous = asJsonRecord(nextQuotes[quote.assetId]);
          const historyByDate = new Map<string, number>();
          if (Array.isArray(previous.storico)) {
            for (const point of previous.storico) {
              const record = asJsonRecord(point);
              const date = stringField(record.data);
              const price = numberField(record.prezzo);
              if (date && price > 0) historyByDate.set(date, price);
            }
          }
          for (const point of quote.history) {
            historyByDate.set(point.date, point.price);
          }
          historyByDate.set(today, quote.price);
          const history = [...historyByDate.entries()]
            .sort(([left], [right]) => left.localeCompare(right))
            .slice(-400)
            .map(([date, price]) => ({ data: date, prezzo: price }));
          nextQuotes[quote.assetId] = {
            ...previous,
            prezzo: quote.price,
            variazione: quote.changePercent,
            valuta: quote.currency,
            fonte: quote.source,
            aggiornato: quote.updatedAt,
            storico: history,
          };
        }

        if (!await saveProfileState({ quotes: nextQuotes })) {
          throw new Error("Le quotazioni sono state ricevute ma non salvate nell’account.");
        }
        return result;
      } finally {
        setRefreshingQuotes(false);
      }
    })();

    const trackedRequest = request.finally(() => {
      if (quoteRefreshPromiseRef.current === trackedRequest) {
        quoteRefreshPromiseRef.current = null;
      }
    });
    quoteRefreshPromiseRef.current = trackedRequest;
    return trackedRequest;
  }, [saveProfileState, snapshot]);
  const loadDashboardMonth = useCallback((monthStart: string) => {
    if (!snapshot) throw new Error("I dati dell’account non sono ancora disponibili.");
    return loadMonthlyDashboard(monthStart, snapshot.state.categories);
  }, [snapshot]);

  const value = useMemo(
    () => ({
      state: snapshot?.state ?? null,
      trashedTransactions: snapshot?.trashedTransactions ?? [],
      accountBalances: snapshot?.accountBalances ?? {},
      totalBalance: snapshot?.totalBalance ?? 0,
      dashboard: snapshot?.dashboard ?? null,
      monthlyBudgets: snapshot?.monthlyBudgets ?? [],
      loadDashboardMonth,
      pendingMigrations: snapshot?.pendingMigrations ?? [],
      loading,
      saving,
      refreshingQuotes,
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
      updateTransaction,
      removeTransaction,
      restoreTransaction,
      permanentlyDeleteTransaction: permanentlyDeleteTransactionRecord,
      createGoal,
      contributeToGoal,
      removeGoal,
      saveRecurringPayment,
      toggleRecurringPayment: toggleRecurring,
      removeRecurringPayment,
      recordRecurringPayment: recordRecurring,
      saveCredit,
      saveCredits,
      removeCredit,
      collectCredit,
      saveTrip,
      removeTrip,
      saveTripExpense,
      removeTripExpense,
      saveWishlistItem,
      removeWishlistItem,
      saveProfileState,
      refreshInvestmentQuotes,
    }),
    [
      snapshot,
      loadDashboardMonth,
      loading,
      saving,
      refreshingQuotes,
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
      updateTransaction,
      removeTransaction,
      restoreTransaction,
      permanentlyDeleteTransactionRecord,
      createGoal,
      contributeToGoal,
      removeGoal,
      saveRecurringPayment,
      toggleRecurring,
      removeRecurringPayment,
      recordRecurring,
      saveCredit,
      saveCredits,
      removeCredit,
      collectCredit,
      saveTrip,
      removeTrip,
      saveTripExpense,
      removeTripExpense,
      saveWishlistItem,
      removeWishlistItem,
      saveProfileState,
      refreshInvestmentQuotes,
    ],
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

function getOpenInvestmentAssets(state: FinanceState) {
  return state.assets.flatMap((assetValue) => {
    const asset = asJsonRecord(assetValue);
    const id = stringField(asset.id);
    if (!id) return [];
    const operations = state.trades
      .map(asJsonRecord)
      .filter((trade) => trade.assetId === id)
      .sort((left, right) => stringField(left.data).localeCompare(stringField(right.data)));
    let quantity = 0;
    for (const trade of operations) {
      if (trade.tipo === "acquisto") quantity += numberField(trade.quantita);
      if (trade.tipo === "vendita") {
        quantity = Math.max(0, quantity - numberField(trade.quantita));
      }
    }
    if (quantity <= 0) return [];
    return [{
      id,
      ticker: stringField(asset.ticker).trim(),
      type: stringField(asset.tipo) || "Altro",
      currency: stringField(asJsonRecord(state.quotes[id]).valuta) ||
        stringField(asset.valuta) ||
        "EUR",
    }];
  });
}

function asJsonRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberField(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function useFinance(): FinanceContextValue {
  const value = useContext(FinanceContext);
  if (!value) throw new Error("useFinance deve essere usato dentro FinanceProvider.");
  return value;
}
