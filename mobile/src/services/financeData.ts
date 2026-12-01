import type { Json } from "../lib/database.types";
import { getSupabaseClient } from "../lib/supabase";
import { createTransactionId } from "../features/finance/model";
import type {
  Account,
  Category,
  Credit,
  JsonRecord,
  RecurringFrequency,
  RecurringPayment,
  SavingsGoal,
  Transaction,
  TransactionType,
} from "../features/finance/model";
import { todayISO } from "../features/finance/format";

type AccountRow = {
  id: string;
  name: string;
  account_type: string;
  icon: string;
  color: string;
  opening_balance: number;
  iban: string | null;
  extra: Json;
};

type TransactionRow = {
  id: string;
  transaction_type: TransactionType;
  amount: number;
  transaction_date: string;
  account_id: string | null;
  destination_account_id: string | null;
  category_id: string | null;
  category_label: string | null;
  subcategory_name: string | null;
  subcategory_label: string | null;
  payment_method: string;
  note: string;
  tags: string[];
  deleted_at: string | null;
  extra: Json;
};

type TransactionWriteData = Pick<
  TransactionRow,
  | "id"
  | "transaction_type"
  | "amount"
  | "transaction_date"
  | "account_id"
  | "destination_account_id"
  | "category_id"
  | "category_label"
  | "subcategory_name"
  | "subcategory_label"
  | "payment_method"
  | "note"
  | "tags"
  | "extra"
>;

type SavingsGoalRow = {
  id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  color: string;
  sort_order: number;
  extra: Json;
};

type RecurringPaymentRow = {
  id: string;
  name: string;
  amount: number;
  frequency: string;
  next_date: string;
  account_id: string | null;
  category_id: string | null;
  category_label: string | null;
  subcategory_name: string | null;
  subcategory_label: string | null;
  company: string | null;
  remaining_installments: number | null;
  is_active: boolean;
  extra: Json;
};

type CreditRow = {
  id: string;
  person: string;
  amount: number;
  collected_amount: number;
  description: string;
  due_date: string | null;
  notes: string;
  transaction_id: string | null;
  email: string | null;
  repayment_account_id: string | null;
  extra: Json;
};

export interface AccountBalance {
  balance: number;
  transactionCount: number;
}

export interface DashboardSummary {
  income: number;
  expenses: number;
  recentTransactions: Transaction[];
}

export interface MonthlyBudget {
  id: string;
  categoryId: string | null;
  categoryLabel: string | null;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  subcategory: string | null;
  limit: number;
  spent: number;
}

export interface MonthlyDashboard {
  dashboard: DashboardSummary;
  monthlyBudgets: MonthlyBudget[];
}

export interface FinanceReadModel {
  accounts: Account[];
  categories: Category[];
  goals: SavingsGoal[];
  recurringPayments: RecurringPayment[];
  credits: Credit[];
  pendingMigrations: string[];
  groups: string[];
  budgets: Record<string, number>;
  transactions: Transaction[];
  trashedTransactions: Transaction[];
  accountBalances: Record<string, AccountBalance>;
  totalBalance: number;
  dashboard: DashboardSummary;
  monthlyBudgets: MonthlyBudget[];
}

export async function loadFinanceReadModel(
  monthStart: string,
  legacyData: Pick<FinanceReadModel, "goals" | "recurringPayments" | "credits">,
): Promise<FinanceReadModel> {
  const supabase = getSupabaseClient();
  const [
    accountsResult,
    transactionsResult,
    trashedTransactionsResult,
    categoriesResult,
    membershipsResult,
    subcategoriesResult,
    groupsResult,
    budgetRowsResult,
    goalsResult,
    recurringPaymentsResult,
    creditsResult,
    balancesResult,
    dashboardResult,
    budgetsResult,
  ] = await Promise.all([
    supabase.from("accounts").select("*").order("created_at", { ascending: true }),
    supabase
      .from("transactions")
      .select("*")
      .is("deleted_at", null)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("transactions")
      .select("*")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }),
    supabase.from("categories").select("id, name, icon, color, sort_order").order("sort_order"),
    supabase.from("category_group_memberships").select("category_id, group_name"),
    supabase
      .from("category_subcategories")
      .select("category_id, name, sort_order")
      .order("sort_order"),
    supabase.from("finance_groups").select("name, sort_order").order("sort_order"),
    supabase.from("budgets").select("id, monthly_limit"),
    supabase.from("savings_goals").select("*").order("sort_order").order("created_at"),
    supabase.from("recurring_payments").select("*").order("next_date").order("created_at"),
    supabase.from("credits").select("*").order("due_date").order("created_at"),
    supabase.rpc("get_my_account_balances"),
    supabase.rpc("get_my_finance_dashboard", { p_month_start: monthStart }),
    supabase.rpc("get_my_monthly_budgets", { p_month_start: monthStart }),
  ]);

  if (accountsResult.error) {
    throw new Error(`Lettura dei conti non riuscita: ${accountsResult.error.message}`);
  }
  if (transactionsResult.error) {
    throw new Error(`Lettura dei movimenti non riuscita: ${transactionsResult.error.message}`);
  }
  if (trashedTransactionsResult.error) {
    throw new Error(`Lettura del cestino non riuscita: ${trashedTransactionsResult.error.message}`);
  }
  if (categoriesResult.error) {
    throw new Error(`Lettura delle categorie non riuscita: ${categoriesResult.error.message}`);
  }
  if (membershipsResult.error) {
    throw new Error(`Lettura dei gruppi categoria non riuscita: ${membershipsResult.error.message}`);
  }
  if (subcategoriesResult.error) {
    throw new Error(`Lettura delle sottocategorie non riuscita: ${subcategoriesResult.error.message}`);
  }
  if (groupsResult.error) {
    throw new Error(`Lettura dei gruppi non riuscita: ${groupsResult.error.message}`);
  }
  if (budgetRowsResult.error) {
    throw new Error(`Lettura dei limiti budget non riuscita: ${budgetRowsResult.error.message}`);
  }
  const pendingMigrations: string[] = [];
  if (goalsResult.error && isMissingTable(goalsResult.error, "savings_goals")) {
    pendingMigrations.push("20261130141000");
  } else if (goalsResult.error) {
    throw new Error(`Lettura degli obiettivi non riuscita: ${goalsResult.error.message}`);
  }
  if (
    recurringPaymentsResult.error &&
    isMissingTable(recurringPaymentsResult.error, "recurring_payments")
  ) {
    pendingMigrations.push("20261130142000");
  } else if (recurringPaymentsResult.error) {
    throw new Error(`Lettura dei pagamenti ricorrenti non riuscita: ${recurringPaymentsResult.error.message}`);
  }
  if (creditsResult.error && isMissingTable(creditsResult.error, "credits")) {
    pendingMigrations.push("20261130143000");
  } else if (creditsResult.error) {
    throw new Error(`Lettura dei crediti non riuscita: ${creditsResult.error.message}`);
  }
  if (balancesResult.error) {
    throw new Error(`Calcolo dei saldi non riuscito: ${balancesResult.error.message}`);
  }
  if (dashboardResult.error) {
    throw new Error(`Calcolo del riepilogo mensile non riuscito: ${dashboardResult.error.message}`);
  }
  if (budgetsResult.error) {
    throw new Error(`Calcolo della spesa per budget non riuscito: ${budgetsResult.error.message}`);
  }

  const groups = (groupsResult.data ?? []).map((group) => group.name);
  const groupOrder = new Map(groups.map((group, index) => [group, index]));
  const categoryGroups = new Map<string, string[]>();
  for (const membership of membershipsResult.data ?? []) {
    const categoryGroupList = categoryGroups.get(membership.category_id) ?? [];
    categoryGroupList.push(membership.group_name);
    categoryGroups.set(membership.category_id, categoryGroupList);
  }
  const categorySubcategories = new Map<string, string[]>();
  for (const subcategory of subcategoriesResult.data ?? []) {
    const subcategoryList = categorySubcategories.get(subcategory.category_id) ?? [];
    subcategoryList.push(subcategory.name);
    categorySubcategories.set(subcategory.category_id, subcategoryList);
  }
  const categories: Category[] = (categoriesResult.data ?? []).map((category) => {
    const categoryGroupList = (categoryGroups.get(category.id) ?? []).sort(
      (left, right) => (groupOrder.get(left) ?? 0) - (groupOrder.get(right) ?? 0),
    );
    return {
      id: category.id,
      nome: category.name,
      icona: category.icon,
      colore: category.color,
      ordine: category.sort_order,
      gruppo: categoryGroupList.join("|"),
      gruppi: categoryGroupList,
      sottocategorie: categorySubcategories.get(category.id) ?? [],
    };
  });
  const categoryNames = new Map(categories.map((category) => [category.id, category.nome]));
  const budgets = Object.fromEntries(
    (budgetRowsResult.data ?? []).map((budget) => [budget.id, budget.monthly_limit]),
  );
  const accountBalances: Record<string, AccountBalance> = {};
  let totalBalance = 0;
  for (const row of balancesResult.data ?? []) {
    accountBalances[row.account_id] = {
      balance: row.balance,
      transactionCount: row.transaction_count,
    };
    totalBalance = row.total_balance;
  }

  const dashboard = dashboardResult.data?.[0];
  if (!dashboard) {
    throw new Error("Il backend non ha restituito il riepilogo mensile.");
  }
  if (!Array.isArray(dashboard.recent_transactions)) {
    throw new Error("Il backend ha restituito una lista di movimenti recenti non valida.");
  }

  return {
    accounts: (accountsResult.data ?? []).map(mapAccount),
    categories,
    goals: goalsResult.error
      ? legacyData.goals
      : (goalsResult.data ?? []).map(mapSavingsGoal),
    recurringPayments: recurringPaymentsResult.error
      ? legacyData.recurringPayments
      : (recurringPaymentsResult.data ?? []).map(mapRecurringPayment),
    credits: creditsResult.error
      ? legacyData.credits
      : (creditsResult.data ?? []).map(mapCredit),
    pendingMigrations,
    groups,
    budgets,
    transactions: (transactionsResult.data ?? []).map((row) => mapTransactionRow(row, categoryNames)),
    trashedTransactions: (trashedTransactionsResult.data ?? []).map((row) =>
      mapTransactionRow(row, categoryNames),
    ),
    accountBalances,
    totalBalance,
    dashboard: {
      income: dashboard.month_income,
      expenses: dashboard.month_expenses,
      recentTransactions: dashboard.recent_transactions.map((row) =>
        mapTransactionJson(row, categoryNames),
      ),
    },
    monthlyBudgets: (budgetsResult.data ?? []).map((budget) => ({
      id: budget.budget_id,
      categoryId: budget.category_id,
      categoryLabel: budget.category_label,
      categoryName: budget.category_name,
      categoryIcon: budget.category_icon,
      categoryColor: budget.category_color,
      subcategory: budget.subcategory,
      limit: budget.monthly_limit,
      spent: budget.amount_spent,
    })),
  };
}

export async function loadMonthlyDashboard(
  monthStart: string,
  categories: Category[],
): Promise<MonthlyDashboard> {
  if (!/^\d{4}-\d{2}-01$/.test(monthStart)) {
    throw new Error("Il riepilogo richiede il primo giorno del mese selezionato.");
  }

  const supabase = getSupabaseClient();
  const [dashboardResult, budgetsResult] = await Promise.all([
    supabase.rpc("get_my_finance_dashboard", { p_month_start: monthStart }),
    supabase.rpc("get_my_monthly_budgets", { p_month_start: monthStart }),
  ]);
  if (dashboardResult.error) {
    throw new Error(`Lettura del riepilogo mensile non riuscita: ${dashboardResult.error.message}`);
  }
  if (budgetsResult.error) {
    throw new Error(`Lettura dei budget mensili non riuscita: ${budgetsResult.error.message}`);
  }

  const dashboard = dashboardResult.data?.[0];
  if (!dashboard || !Array.isArray(dashboard.recent_transactions)) {
    throw new Error("Il backend ha restituito un riepilogo mensile non valido.");
  }

  const categoryNames = new Map(categories.map((category) => [category.id, category.nome]));
  return {
    dashboard: {
      income: dashboard.month_income,
      expenses: dashboard.month_expenses,
      recentTransactions: dashboard.recent_transactions.map((row) =>
        mapTransactionJson(row, categoryNames),
      ),
    },
    monthlyBudgets: budgetsResult.data.map((budget) => ({
      id: budget.budget_id,
      categoryId: budget.category_id,
      categoryLabel: budget.category_label,
      categoryName: budget.category_name,
      categoryIcon: budget.category_icon,
      categoryColor: budget.category_color,
      subcategory: budget.subcategory,
      limit: budget.monthly_limit,
      spent: budget.amount_spent,
    })),
  };
}

function isMissingTable(error: { code?: string; message: string }, tableName: string): boolean {
  return (
    (error.code === "PGRST205" || error.code === "42P01") &&
    error.message.includes(tableName)
  );
}

export async function saveAccount(account: Account, existing: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) {
    throw new Error(`Verifica dell’account non riuscita: ${userError.message}`);
  }
  if (!data.user) throw new Error("È necessario accedere per salvare un conto.");

  const extra: JsonRecord = { ...account };
  delete extra.id;
  delete extra.nome;
  delete extra.tipo;
  delete extra.icona;
  delete extra.colore;
  delete extra.saldoIniziale;
  delete extra.iban;

  const accountData = {
    name: account.nome,
    account_type: account.tipo,
    icon: account.icona,
    color: account.colore,
    opening_balance: account.saldoIniziale,
    iban: account.iban || null,
    extra,
  };

  if (existing) {
    const { data: updated, error } = await supabase
      .from("accounts")
      .update(accountData)
      .eq("id", account.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Aggiornamento del conto non riuscito: ${error.message}`);
    if (!updated) throw new Error("Il conto non esiste più o non è accessibile.");
    return;
  }

  const { error } = await supabase.from("accounts").insert({
    user_id: data.user.id,
    id: account.id,
    ...accountData,
  });
  if (error) throw new Error(`Creazione del conto non riuscita: ${error.message}`);
}

export async function createSavingsGoal(
  name: string,
  target: number,
  sortOrder: number,
): Promise<void> {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Inserisci il nome dell’obiettivo.");
  if (!Number.isFinite(target) || target <= 0) {
    throw new Error("Il traguardo deve essere maggiore di zero.");
  }

  const supabase = getSupabaseClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) {
    throw new Error(`Verifica dell’account non riuscita: ${userError.message}`);
  }
  if (!data.user) throw new Error("È necessario accedere per creare un obiettivo.");

  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const { error } = await supabase.from("savings_goals").insert({
    user_id: data.user.id,
    id,
    name: normalizedName,
    target_amount: target,
    saved_amount: 0,
    color: "#5EEAD4",
    sort_order: sortOrder,
    extra: {},
  });
  if (error) throw new Error(`Creazione dell’obiettivo non riuscita: ${error.message}`);
}

export async function addSavingsGoalContribution(goalId: string, amount: number): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Il contributo deve essere maggiore di zero.");
  }
  const { error } = await getSupabaseClient().rpc("add_my_goal_contribution", {
    p_goal_id: goalId,
    p_amount: amount,
  });
  if (error?.code === "P0002") {
    throw new Error("L’obiettivo non esiste più o non è accessibile.");
  }
  if (error) throw new Error(`Aggiornamento dell’obiettivo non riuscito: ${error.message}`);
}

export async function deleteSavingsGoal(goalId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("savings_goals")
    .delete()
    .eq("id", goalId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Eliminazione dell’obiettivo non riuscita: ${error.message}`);
  if (!data) throw new Error("L’obiettivo non esiste più o non è accessibile.");
}

export async function saveRecurringPayment(
  payment: RecurringPayment,
  existing: boolean,
  categories: Category[],
  accounts: Account[],
): Promise<void> {
  const name = payment.nome.trim();
  if (!name) throw new Error("Inserisci il nome del pagamento ricorrente.");
  if (!Number.isFinite(payment.importo) || payment.importo <= 0) {
    throw new Error("L’importo deve essere maggiore di zero.");
  }
  if (!isValidIsoDate(payment.prossimaData)) {
    throw new Error("La prossima scadenza non è valida.");
  }
  if (
    !["weekly", "every28Days", "monthly", "quarterly", "yearly"].includes(payment.frequenza)
  ) {
    throw new Error("La frequenza selezionata non è valida.");
  }
  if (
    payment.rateRimanenti !== null &&
    (!Number.isInteger(payment.rateRimanenti) || payment.rateRimanenti < 0)
  ) {
    throw new Error("Il numero di rate rimanenti non è valido.");
  }
  if (payment.rateRimanenti === 0 && existing !== true) {
    throw new Error("Un nuovo pagamento deve avere almeno una rata o essere senza scadenza.");
  }
  if (!accounts.some((account) => account.id === payment.conto)) {
    throw new Error("Seleziona un conto disponibile per il pagamento.");
  }

  const supabase = getSupabaseClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) {
    throw new Error(`Verifica dell’account non riuscita: ${userError.message}`);
  }
  if (!data.user) throw new Error("È necessario accedere per salvare un pagamento ricorrente.");

  const matchingCategory =
    typeof payment.categoria === "string"
      ? categories.find(
          (category) =>
            category.id === payment.categoria ||
            category.nome.toLocaleLowerCase() === payment.categoria?.toLocaleLowerCase(),
        )
      : undefined;
  const matchingSubcategory =
    matchingCategory?.sottocategorie.includes(payment.sottocategoria)
      ? payment.sottocategoria
      : null;
  const record = {
    name,
    amount: payment.importo,
    frequency: payment.frequenza,
    next_date: payment.prossimaData,
    account_id: payment.conto || null,
    category_id: matchingCategory?.id ?? null,
    category_label: matchingCategory ? null : payment.categoria,
    subcategory_name: matchingSubcategory,
    subcategory_label: matchingSubcategory ? null : payment.sottocategoria || null,
    company: payment.compagnia?.trim() || null,
    remaining_installments: payment.rateRimanenti,
    is_active: payment.rateRimanenti === 0 ? false : payment.attivo,
    extra: {},
  };

  if (existing) {
    const { data: updated, error } = await supabase
      .from("recurring_payments")
      .update(record)
      .eq("id", payment.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Aggiornamento del pagamento ricorrente non riuscito: ${error.message}`);
    if (!updated) throw new Error("Il pagamento ricorrente non esiste più o non è accessibile.");
    return;
  }

  const { error } = await supabase.from("recurring_payments").insert({
    user_id: data.user.id,
    id: payment.id,
    ...record,
  });
  if (error) throw new Error(`Creazione del pagamento ricorrente non riuscita: ${error.message}`);
}

export async function toggleRecurringPayment(paymentId: string, active: boolean): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("recurring_payments")
    .update({ is_active: active })
    .eq("id", paymentId)
    .or("remaining_installments.is.null,remaining_installments.gt.0")
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Aggiornamento dello stato non riuscito: ${error.message}`);
  if (!data) throw new Error("Il pagamento non esiste più o è stato completato.");
}

export async function deleteRecurringPayment(paymentId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("recurring_payments")
    .delete()
    .eq("id", paymentId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Eliminazione del pagamento ricorrente non riuscita: ${error.message}`);
  if (!data) throw new Error("Il pagamento ricorrente non esiste più o non è accessibile.");
}

export async function recordRecurringPayment(paymentId: string): Promise<void> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const date = todayISO();
  const { error } = await getSupabaseClient().rpc("record_my_recurring_payment", {
    p_recurring_id: paymentId,
    p_transaction_id: id,
    p_payment_date: date,
  });
  if (error) throw new Error(`Registrazione del pagamento non riuscita: ${error.message}`);
}

export async function saveCredit(credit: Credit): Promise<void> {
  const payload = getCreditPayload(credit);
  const { error } = await getSupabaseClient().rpc("save_my_credit", {
    p_credit: payload,
  });
  if (error) throw new Error(`Salvataggio del credito non riuscito: ${error.message}`);
}

export async function saveCredits(credits: Credit[]): Promise<void> {
  if (!credits.length) throw new Error("Aggiungi almeno un credito.");
  const payload = credits.map(getCreditPayload);
  if (payload.length === 1) {
    const { error } = await getSupabaseClient().rpc("save_my_credit", {
      p_credit: payload[0],
    });
    if (error) throw new Error(`Salvataggio del credito non riuscito: ${error.message}`);
    return;
  }
  const { error } = await getSupabaseClient().rpc("save_my_credits", {
    p_credits: payload,
  });
  if (error?.code === "PGRST202") {
    throw new Error("Per salvare crediti suddivisi tra più persone, applica la migration 20261201020000.");
  }
  if (error) throw new Error(`Salvataggio dei crediti non riuscito: ${error.message}`);
}

function getCreditPayload(credit: Credit): Json {
  const person = credit.persona.trim();
  if (!person) throw new Error("Inserisci il nome della persona.");
  if (!Number.isFinite(credit.importo) || credit.importo <= 0) {
    throw new Error("L’importo del credito deve essere maggiore di zero.");
  }
  if (credit.scadenza && !isValidIsoDate(credit.scadenza)) {
    throw new Error("La data di scadenza non è valida.");
  }
  if (credit.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credit.email)) {
    throw new Error("L’indirizzo email non è valido.");
  }

  return {
    id: credit.id,
    persona: person,
    importo: credit.importo,
    riscosso: credit.riscosso,
    descrizione: credit.descrizione.trim(),
    scadenza: credit.scadenza || null,
    note: credit.note.trim(),
    movimentoId: credit.movimentoId,
    email: credit.email.trim(),
    contoRimborso: credit.contoRimborso,
  };
}

export async function deleteCredit(creditId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_credit", {
    p_credit_id: creditId,
  });
  if (error) throw new Error(`Eliminazione del credito non riuscita: ${error.message}`);
}

export async function collectCredit(
  credit: Credit,
  amount: number,
  collectionDate: string,
  accountId: string | null,
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("L’importo del rimborso deve essere maggiore di zero.");
  }
  if (!isValidIsoDate(collectionDate)) {
    throw new Error("La data del rimborso non è valida.");
  }
  if (!credit.movimentoId && !accountId) {
    throw new Error("Seleziona il conto su cui accreditare il rimborso.");
  }
  const { error } = await getSupabaseClient().rpc("collect_my_credit", {
    p_credit_id: credit.id,
    p_amount: amount,
    p_collection_date: collectionDate,
    p_account_id: accountId,
    p_income_transaction_id: createTransactionId(),
    p_rounding_transaction_id: createTransactionId(),
  });
  if (error) throw new Error(`Registrazione del rimborso non riuscita: ${error.message}`);
}


export async function deleteAccount(accountId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_account", {
    p_account_id: accountId,
  });
  if (error) throw new Error(`Eliminazione del conto non riuscita: ${error.message}`);
}

export async function saveCategory(category: Category): Promise<void> {
  const { error } = await getSupabaseClient().rpc("save_my_category", {
    p_id: category.id,
    p_name: category.nome,
    p_icon: category.icona,
    p_color: category.colore,
    p_sort_order: category.ordine,
    p_groups: [...new Set(category.gruppi.map((group) => group.trim()).filter(Boolean))],
    p_subcategories: [
      ...new Set(category.sottocategorie.map((subcategory) => subcategory.trim()).filter(Boolean)),
    ],
  });
  if (error) throw new Error(`Salvataggio della categoria non riuscito: ${error.message}`);
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_category", {
    p_category_id: categoryId,
  });
  if (error) throw new Error(`Eliminazione della categoria non riuscita: ${error.message}`);
}

export async function createFinanceGroup(name: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("create_my_finance_group", {
    p_name: name,
  });
  if (error) throw new Error(`Creazione del gruppo non riuscita: ${error.message}`);
}

export async function deleteFinanceGroup(name: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_finance_group", {
    p_name: name,
  });
  if (error) throw new Error(`Eliminazione del gruppo non riuscita: ${error.message}`);
}

export async function saveBudget(
  budgetId: string,
  categoryId: string,
  subcategory: string,
  monthlyLimit: number,
  existing: boolean,
): Promise<void> {
  if (!Number.isFinite(monthlyLimit) || monthlyLimit <= 0) {
    throw new Error("Il limite del budget deve essere maggiore di zero.");
  }

  const supabase = getSupabaseClient();
  const budgetData = {
    category_id: categoryId,
    category_label: null,
    subcategory_name: subcategory || null,
    subcategory_label: null,
    monthly_limit: monthlyLimit,
    extra: {},
  };
  if (existing) {
    const { data, error } = await supabase
      .from("budgets")
      .update(budgetData)
      .eq("id", budgetId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Aggiornamento del budget non riuscito: ${error.message}`);
    if (!data) throw new Error("Il budget non esiste più o non è accessibile.");
    return;
  }

  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) {
    throw new Error(`Verifica dell’account non riuscita: ${userError.message}`);
  }
  if (!data.user) throw new Error("È necessario accedere per salvare un budget.");

  const { error } = await supabase.from("budgets").insert({
    user_id: data.user.id,
    id: budgetId,
    ...budgetData,
  });
  if (error) throw new Error(`Creazione del budget non riuscita: ${error.message}`);
}

export async function deleteBudget(budgetId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("budgets")
    .delete()
    .eq("id", budgetId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Eliminazione del budget non riuscita: ${error.message}`);
  if (!data) throw new Error("Il budget non esiste più o non è accessibile.");
}

export async function createTransaction(
  transaction: Transaction,
  categories: Category[],
): Promise<void> {
  const transactionData = getTransactionWriteData(transaction, categories);
  const supabase = getSupabaseClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) {
    throw new Error(`Verifica dell’account non riuscita: ${userError.message}`);
  }
  if (!data.user) throw new Error("È necessario accedere per salvare un movimento.");

  const { error } = await supabase.from("transactions").insert({
    user_id: data.user.id,
    ...transactionData,
    deleted_at: null,
  });
  if (error) throw new Error(`Salvataggio del movimento non riuscito: ${error.message}`);
}

export async function updateTransaction(
  transaction: Transaction,
  categories: Category[],
): Promise<void> {
  const transactionData = getTransactionWriteData(transaction, categories);
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .update(transactionData)
    .eq("id", transaction.id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Aggiornamento del movimento non riuscito: ${error.message}`);
  if (!data) throw new Error("Il movimento non esiste più o non è accessibile.");
}

function getTransactionWriteData(
  transaction: Transaction,
  categories: Category[],
): TransactionWriteData {
  const transactionType = transaction.tipo;
  if (
    transactionType !== "spesa" &&
    transactionType !== "entrata" &&
    transactionType !== "trasferimento"
  ) {
    throw new Error("Il tipo di movimento non è supportato.");
  }
  if (!Number.isFinite(transaction.importo) || transaction.importo <= 0) {
    throw new Error("L’importo del movimento deve essere maggiore di zero.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(transaction.data)) {
    throw new Error("La data del movimento non è valida.");
  }

  const {
    tipo,
    importo,
    data: transactionDate,
    conto,
    contoDest,
    categoria,
    sottocategoria,
    metodo,
    note,
    tags,
    deletedAt: _deletedAt,
    ...extra
  } = transaction;
  const destinationAccountId =
    typeof contoDest === "string" && contoDest.trim() ? contoDest : null;
  const matchingCategory =
    typeof categoria === "string"
      ? categories.find(
          (category) =>
            category.id === categoria ||
            category.nome.toLocaleLowerCase() === categoria.toLocaleLowerCase(),
        )
      : undefined;
  const matchingSubcategory =
    matchingCategory && matchingCategory.sottocategorie.includes(sottocategoria)
      ? sottocategoria
      : null;

  return {
    id: transaction.id,
    transaction_type: transactionType,
    amount: importo,
    transaction_date: transactionDate,
    account_id: conto || null,
    destination_account_id: destinationAccountId,
    category_id: matchingCategory?.id ?? null,
    category_label: matchingCategory ? null : categoria,
    subcategory_name: matchingSubcategory,
    subcategory_label: matchingSubcategory ? null : sottocategoria || null,
    payment_method: metodo,
    note,
    tags,
    extra,
  };
}

export async function softDeleteTransaction(transactionId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", transactionId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Eliminazione del movimento non riuscita: ${error.message}`);
  if (!data) throw new Error("Il movimento non esiste o è già stato eliminato.");
}

export async function restoreSoftDeletedTransaction(transactionId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .update({ deleted_at: null })
    .eq("id", transactionId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Ripristino del movimento non riuscito: ${error.message}`);
  if (!data) throw new Error("Il movimento non esiste più o non è nel cestino.");
}

export async function permanentlyDeleteTransaction(transactionId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .delete()
    .eq("id", transactionId)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Eliminazione definitiva del movimento non riuscita: ${error.message}`);
  if (!data) throw new Error("Il movimento non esiste più o non è nel cestino.");
}

function mapAccount(row: AccountRow): Account {
  const extra = jsonRecord(row.extra, "dati extra del conto");
  return {
    ...extra,
    id: row.id,
    nome: row.name,
    tipo: row.account_type,
    icona: row.icon,
    colore: row.color,
    saldoIniziale: row.opening_balance,
    iban: row.iban ?? "",
  };
}

function mapSavingsGoal(row: SavingsGoalRow): SavingsGoal {
  const extra = jsonRecord(row.extra, "dati extra dell’obiettivo");
  return {
    ...extra,
    id: row.id,
    nome: row.name,
    target: row.target_amount,
    salvato: row.saved_amount,
    colore: row.color,
    ordine: row.sort_order,
  };
}

function mapRecurringPayment(row: RecurringPaymentRow): RecurringPayment {
  if (!isRecurringFrequency(row.frequency)) {
    throw new Error("Il backend ha restituito un pagamento ricorrente con frequenza non valida.");
  }
  const extra = jsonRecord(row.extra, "dati extra del pagamento ricorrente");
  return {
    ...extra,
    id: row.id,
    nome: row.name,
    importo: row.amount,
    frequenza: row.frequency,
    prossimaData: row.next_date,
    categoria: row.category_id ?? row.category_label,
    sottocategoria: row.subcategory_name ?? row.subcategory_label ?? "",
    compagnia: row.company ?? undefined,
    conto: row.account_id ?? "",
    rateRimanenti: row.remaining_installments,
    attivo: row.is_active,
  };
}

function mapCredit(row: CreditRow): Credit {
  const extra = jsonRecord(row.extra, "dati extra del credito");
  if (
    !row.id ||
    !row.person.trim() ||
    !Number.isFinite(row.amount) ||
    row.amount <= 0 ||
    !Number.isFinite(row.collected_amount) ||
    row.collected_amount < 0
  ) {
    throw new Error("Il backend ha restituito un credito con formato non valido.");
  }
  return {
    ...extra,
    id: row.id,
    persona: row.person,
    importo: row.amount,
    riscosso: row.collected_amount,
    descrizione: row.description,
    scadenza: row.due_date,
    note: row.notes,
    movimentoId: row.transaction_id,
    email: row.email ?? "",
    contoRimborso: row.repayment_account_id,
  };
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isRecurringFrequency(value: string): value is RecurringFrequency {
  return ["weekly", "every28Days", "monthly", "quarterly", "yearly"].includes(value);
}

function mapTransactionRow(
  row: TransactionRow,
  categoryNames: Map<string, string>,
): Transaction {
  return mapTransactionFields({
    ...jsonRecord(row.extra, "dati extra del movimento"),
    id: row.id,
    tipo: row.transaction_type,
    importo: row.amount,
    data: row.transaction_date,
    conto: row.account_id ?? stringFromExtra(row.extra, "_orphanAccountId"),
    contoDest:
      row.destination_account_id ?? stringFromExtra(row.extra, "_orphanDestinationAccountId"),
    categoria: row.category_id ?? row.category_label,
    sottocategoria: row.subcategory_name ?? row.subcategory_label ?? "",
    metodo: row.payment_method,
    note: row.note,
    tags: row.tags,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  }, categoryNames);
}

function mapTransactionJson(value: Json, categoryNames: Map<string, string>): Transaction {
  return mapTransactionFields(jsonRecord(value, "movimento recente"), categoryNames);
}

function mapTransactionFields(
  value: JsonRecord,
  categoryNames: Map<string, string>,
): Transaction {
  const type = value.tipo;
  const category =
    typeof value.categoria === "string"
      ? value.categoria
      : typeof value._orphanCategoryLabel === "string"
        ? value._orphanCategoryLabel
        : null;
  const subcategory =
    typeof value.sottocategoria === "string" && value.sottocategoria
      ? value.sottocategoria
      : typeof value._orphanSubcategoryLabel === "string"
        ? value._orphanSubcategoryLabel
        : "";
  if (
    typeof value.id !== "string" ||
    (type !== "spesa" && type !== "entrata" && type !== "trasferimento") ||
    typeof value.importo !== "number" ||
    !Number.isFinite(value.importo) ||
    typeof value.data !== "string"
  ) {
    throw new Error("Il backend ha restituito un movimento con formato non valido.");
  }

  return {
    ...value,
    id: value.id,
    tipo: type,
    importo: value.importo,
    data: value.data,
    categoria: category,
    ...(category
      ? { categoriaNome: categoryNames.get(category) ?? category }
      : { categoriaNome: undefined }),
    sottocategoria: subcategory,
    conto: typeof value.conto === "string" ? value.conto : "",
    metodo: typeof value.metodo === "string" ? value.metodo : "",
    note: typeof value.note === "string" ? value.note : "",
    tags: Array.isArray(value.tags)
      ? value.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    ...(typeof value.deletedAt === "string" ? { deletedAt: value.deletedAt } : {}),
  };
}

function jsonRecord(value: Json, label: string): JsonRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Il backend ha restituito ${label} in un formato non valido.`);
  }
  return value;
}

function stringFromExtra(value: Json, key: string): string {
  const extra = jsonRecord(value, "dati extra del movimento");
  const valueAtKey = extra[key];
  return typeof valueAtKey === "string" ? valueAtKey : "";
}
