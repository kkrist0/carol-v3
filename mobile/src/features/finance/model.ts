import type { Json } from "../../lib/database.types";

export type JsonRecord = { [key: string]: Json | undefined };
export type TransactionType = "spesa" | "entrata" | "trasferimento";

export interface Account extends JsonRecord {
  id: string;
  nome: string;
  tipo: string;
  icona: string;
  colore: string;
  saldoIniziale: number;
  iban: string;
}

export interface AccountType extends JsonRecord {
  tipo: string;
  icona: string;
}

export interface Transaction extends JsonRecord {
  id: string;
  data: string;
  tipo: string;
  importo: number;
  categoria: string | null;
  contoDest?: string | null;
  categoriaNome?: string;
  sottocategoria: string;
  conto: string;
  metodo: string;
  note: string;
  tags: string[];
  deletedAt?: string;
}

export interface Category extends JsonRecord {
  id: string;
  nome: string;
  icona: string;
  colore: string;
  ordine: number;
  gruppo: string;
  gruppi: string[];
  sottocategorie: string[];
}

export interface SavingsGoal extends JsonRecord {
  id: string;
  nome: string;
  target: number;
  salvato: number;
  colore: string;
  ordine: number;
}

export interface Credit extends JsonRecord {
  id: string;
  persona: string;
  importo: number;
  riscosso: number;
  descrizione: string;
  scadenza: string | null;
  note: string;
  movimentoId: string | null;
  email: string;
  contoRimborso: string | null;
}

export interface Trip extends JsonRecord {
  id: string;
  nome: string;
  paese: string;
  citta: string;
  lat: number | null;
  lon: number | null;
  partenza: string;
  ritorno: string;
  persone: number;
  budget: number;
  valuta: string;
  icona: string;
  colore: string;
  cover: string;
  foto: string[];
  descrizione: string;
  note: string;
  syncFinanza: boolean;
}

export interface TripExpense extends JsonRecord {
  id: string;
  tripId: string;
  data: string;
  categoria: string;
  importo: number;
  descrizione: string;
  metodo: string;
  conto: string;
  note: string;
  ricevuta: string;
}

export interface WishlistItem extends JsonRecord {
  id: string;
  nome: string;
  paese: string;
  citta: string;
  lat: number | null;
  lon: number | null;
  priorita: "alta" | "media" | "bassa";
  costo: number;
  note: string;
  link: string;
  foto: string;
}

export type RecurringFrequency = "weekly" | "every28Days" | "monthly" | "quarterly" | "yearly";

export interface RecurringPayment extends JsonRecord {
  id: string;
  nome: string;
  importo: number;
  frequenza: RecurringFrequency;
  prossimaData: string;
  categoria: string | null;
  sottocategoria: string;
  compagnia?: string;
  conto: string;
  rateRimanenti: number | null;
  attivo: boolean;
}

export interface FinanceState extends JsonRecord {
  version: number;
  createdAt: string;
  groups: string[];
  transactions: Transaction[];
  accounts: Account[];
  accountTypes: AccountType[];
  categories: Category[];
  budgets: Record<string, number>;
  goals: SavingsGoal[];
  recurringPayments: RecurringPayment[];
  credits: Credit[];
  trips: Trip[];
  tripExpenses: TripExpense[];
  wishlist: WishlistItem[];
  jobs: Json[];
  salaryEvents: Json[];
  assets: Json[];
  trades: Json[];
  portfolioSnapshots: Json[];
  payslips: Json[];
  tfrEntries: Json[];
  documenti: Json[];
  quotes: JsonRecord;
  trash: Json[];
  settings: JsonRecord;
  saveCount: number;
}

const DEFAULT_ACCOUNT_TYPES: AccountType[] = [
  { tipo: "Conto corrente", icona: "🏦" },
  { tipo: "Carta di credito", icona: "💳" },
  { tipo: "Conto virtuale", icona: "📲" },
  { tipo: "Contanti", icona: "💵" },
  { tipo: "Altro", icona: "💼" },
];

export function createInitialFinanceState(): FinanceState {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    groups: ["Needs", "Wants", "Investimenti", "Entrate"],
    transactions: [],
    accounts: [],
    accountTypes: DEFAULT_ACCOUNT_TYPES,
    categories: [],
    budgets: {},
    goals: [],
    recurringPayments: [],
    credits: [],
    trips: [],
    tripExpenses: [],
    wishlist: [],
    jobs: [],
    salaryEvents: [],
    assets: [],
    trades: [],
    portfolioSnapshots: [],
    payslips: [],
    tfrEntries: [],
    documenti: [],
    quotes: {},
    trash: [],
    settings: {
      theme: "dark",
      currency: "EUR",
      onboarded: false,
    },
    saveCount: 0,
  };
}

function isRecord(value: Json | undefined): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function normalizeFinanceState(value: Json | null): FinanceState {
  if (value === null) return createInitialFinanceState();
  if (!isRecord(value)) {
    throw new Error("I dati dell’account non hanno un formato valido.");
  }

  const defaults = createInitialFinanceState();
  const rawTransactions = value.transactions ?? [];
  if (!Array.isArray(rawTransactions)) {
    throw new Error("La lista dei movimenti dell’account non è valida.");
  }
  const rawGroups = value.groups ?? defaults.groups;
  if (!Array.isArray(rawGroups)) {
    throw new Error("La lista dei gruppi dell’account non è valida.");
  }
  const groups = rawGroups.map((group, index) => {
    if (typeof group !== "string") {
      throw new Error(`Il gruppo ${index + 1} non ha un formato valido.`);
    }
    return group;
  });

  const transactions = rawTransactions.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.data !== "string" ||
      typeof raw.tipo !== "string" ||
      typeof raw.importo !== "number" ||
      !Number.isFinite(raw.importo)
    ) {
      throw new Error(`Il movimento ${index + 1} non ha un formato valido.`);
    }

    return {
      ...raw,
      id: raw.id,
      data: raw.data,
      tipo: raw.tipo,
      importo: raw.importo,
      categoria: typeof raw.categoria === "string" ? raw.categoria : null,
      sottocategoria: typeof raw.sottocategoria === "string" ? raw.sottocategoria : "",
      conto: typeof raw.conto === "string" ? raw.conto : "",
      metodo: typeof raw.metodo === "string" ? raw.metodo : "",
      note: typeof raw.note === "string" ? raw.note : "",
      tags: Array.isArray(raw.tags)
        ? raw.tags.filter((tag): tag is string => typeof tag === "string")
        : [],
      ...(typeof raw.deletedAt === "string" ? { deletedAt: raw.deletedAt } : {}),
    };
  });

  const settings = value.settings ?? defaults.settings;
  if (!isRecord(settings)) {
    throw new Error("Le impostazioni dell’account non sono valide.");
  }

  const budgets = value.budgets ?? defaults.budgets;
  if (!isRecord(budgets)) {
    throw new Error("I budget dell’account non sono validi.");
  }

  const quotes = value.quotes ?? defaults.quotes;
  if (!isRecord(quotes)) {
    throw new Error("Le quotazioni salvate non sono valide.");
  }

  return {
    ...defaults,
    ...value,
    version: typeof value.version === "number" ? value.version : defaults.version,
    createdAt: typeof value.createdAt === "string" ? value.createdAt : defaults.createdAt,
    groups,
    transactions,
    accounts: normalizeAccounts(value.accounts, defaults.accounts),
    accountTypes: normalizeAccountTypes(value.accountTypes, defaults.accountTypes),
    categories: normalizeCategories(value.categories, defaults.categories),
    budgets: numericRecord(budgets, "budget"),
    goals: normalizeGoals(value.goals, defaults.goals),
    recurringPayments: normalizeRecurringPayments(
      value.recurringPayments,
      defaults.recurringPayments,
    ),
    credits: normalizeCredits(value.credits, defaults.credits),
    trips: normalizeTrips(value.trips, defaults.trips),
    tripExpenses: normalizeTripExpenses(value.tripExpenses, defaults.tripExpenses),
    wishlist: normalizeWishlist(value.wishlist, defaults.wishlist),
    jobs: arrayOrDefault(value.jobs, defaults.jobs, "lavori"),
    salaryEvents: arrayOrDefault(value.salaryEvents, defaults.salaryEvents, "eventi retributivi"),
    assets: arrayOrDefault(value.assets, defaults.assets, "strumenti finanziari"),
    trades: arrayOrDefault(value.trades, defaults.trades, "operazioni"),
    portfolioSnapshots: arrayOrDefault(value.portfolioSnapshots, defaults.portfolioSnapshots, "storico investimenti"),
    payslips: arrayOrDefault(value.payslips, defaults.payslips, "cedolini"),
    tfrEntries: arrayOrDefault(value.tfrEntries, defaults.tfrEntries, "TFR"),
    documenti: arrayOrDefault(value.documenti, defaults.documenti, "documenti"),
    quotes,
    trash: arrayOrDefault(value.trash, defaults.trash, "cestino"),
    settings: { ...defaults.settings, ...settings },
    saveCount: typeof value.saveCount === "number" ? value.saveCount : defaults.saveCount,
  };
}

function normalizeRecurringPayments(
  value: Json | undefined,
  fallback: RecurringPayment[],
): RecurringPayment[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) {
    throw new Error("La lista dei pagamenti ricorrenti dell’account non è valida.");
  }

  return value.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.nome !== "string" ||
      !raw.nome.trim() ||
      typeof raw.importo !== "number" ||
      !Number.isFinite(raw.importo) ||
      raw.importo <= 0 ||
      !isRecurringFrequency(raw.frequenza) ||
      typeof raw.prossimaData !== "string" ||
      !isValidIsoDate(raw.prossimaData) ||
      typeof raw.attivo !== "boolean" ||
      (raw.rateRimanenti !== null &&
        raw.rateRimanenti !== undefined &&
        (typeof raw.rateRimanenti !== "number" ||
          !Number.isInteger(raw.rateRimanenti) ||
          raw.rateRimanenti < 0))
    ) {
      throw new Error(`Il pagamento ricorrente ${index + 1} non ha un formato valido.`);
    }

    return {
      ...raw,
      id: raw.id,
      nome: raw.nome.trim(),
      importo: raw.importo,
      frequenza: raw.frequenza,
      prossimaData: raw.prossimaData,
      categoria: typeof raw.categoria === "string" ? raw.categoria : null,
      sottocategoria: typeof raw.sottocategoria === "string" ? raw.sottocategoria : "",
      compagnia: typeof raw.compagnia === "string" ? raw.compagnia : undefined,
      conto: typeof raw.conto === "string" ? raw.conto : "",
      rateRimanenti:
        typeof raw.rateRimanenti === "number" ? raw.rateRimanenti : null,
      attivo: raw.attivo,
    };
  });
}

function isRecurringFrequency(value: Json | undefined): value is RecurringFrequency {
  return value === "weekly" || value === "every28Days" || value === "monthly"
    || value === "quarterly" || value === "yearly";
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizeGoals(value: Json | undefined, fallback: SavingsGoal[]): SavingsGoal[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista degli obiettivi dell’account non è valida.");

  return value.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.nome !== "string" ||
      !raw.nome.trim() ||
      typeof raw.target !== "number" ||
      !Number.isFinite(raw.target) ||
      raw.target <= 0 ||
      typeof raw.salvato !== "number" ||
      !Number.isFinite(raw.salvato) ||
      raw.salvato < 0
    ) {
      throw new Error(`L’obiettivo ${index + 1} non ha un formato valido.`);
    }

    return {
      ...raw,
      id: raw.id,
      nome: raw.nome.trim(),
      target: raw.target,
      salvato: raw.salvato,
      colore: typeof raw.colore === "string" ? raw.colore : "#5EEAD4",
      ordine: typeof raw.ordine === "number" && Number.isFinite(raw.ordine) ? raw.ordine : index,
    };
  });
}

function normalizeCredits(value: Json | undefined, fallback: Credit[]): Credit[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista dei crediti dell’account non è valida.");

  return value.map((raw, index) => {
    const amount = isRecord(raw) ? raw.importo : undefined;
    const collected = isRecord(raw) ? raw.riscosso ?? 0 : undefined;
    const dueDate = isRecord(raw) ? raw.scadenza : undefined;
    if (
      !isRecord(raw) ||
      typeof raw.persona !== "string" ||
      !raw.persona.trim() ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      typeof collected !== "number" ||
      !Number.isFinite(collected) ||
      collected < 0 ||
      (dueDate !== undefined && dueDate !== null && dueDate !== "" &&
        (typeof dueDate !== "string" || !isValidIsoDate(dueDate))) ||
      (raw.movimentoId !== undefined && raw.movimentoId !== null && typeof raw.movimentoId !== "string") ||
      (raw.email !== undefined && raw.email !== null && typeof raw.email !== "string") ||
      (raw.contoRimborso !== undefined && raw.contoRimborso !== null &&
        typeof raw.contoRimborso !== "string")
    ) {
      throw new Error(`Il credito ${index + 1} non ha un formato valido.`);
    }

    return {
      ...raw,
      id: typeof raw.id === "string" && raw.id ? raw.id : `legacy-credit-${index + 1}`,
      persona: raw.persona.trim(),
      importo: amount,
      riscosso: collected,
      descrizione: typeof raw.descrizione === "string" ? raw.descrizione : "",
      scadenza: typeof dueDate === "string" && dueDate ? dueDate : null,
      note: typeof raw.note === "string" ? raw.note : "",
      movimentoId: typeof raw.movimentoId === "string" ? raw.movimentoId : null,
      email: typeof raw.email === "string" ? raw.email : "",
      contoRimborso: typeof raw.contoRimborso === "string" ? raw.contoRimborso : null,
    };
  });
}

function normalizeTrips(value: Json | undefined, fallback: Trip[]): Trip[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista dei viaggi dell’account non è valida.");

  return value.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.nome !== "string" ||
      !raw.nome.trim() ||
      typeof raw.paese !== "string" ||
      !raw.paese.trim() ||
      typeof raw.partenza !== "string" ||
      !isValidIsoDate(raw.partenza) ||
      typeof raw.ritorno !== "string" ||
      !isValidIsoDate(raw.ritorno) ||
      raw.ritorno < raw.partenza
    ) {
      throw new Error(`Il viaggio ${index + 1} non ha un formato valido.`);
    }

    const lat = nullableFiniteNumber(raw.lat);
    const lon = nullableFiniteNumber(raw.lon);
    const people = raw.persone ?? 1;
    const budget = raw.budget ?? 0;
    const photos = raw.foto ?? [];
    if (
      lat === undefined ||
      lon === undefined ||
      ((lat === null) !== (lon === null)) ||
      (lat !== null && (lat < -90 || lat > 90)) ||
      (lon !== null && (lon < -180 || lon > 180)) ||
      typeof people !== "number" ||
      !Number.isInteger(people) ||
      people < 1 ||
      typeof budget !== "number" ||
      !Number.isFinite(budget) ||
      budget < 0 ||
      !Array.isArray(photos) ||
      !photos.every((photo) => typeof photo === "string")
    ) {
      throw new Error(`I dettagli del viaggio ${index + 1} non sono validi.`);
    }

    return {
      ...raw,
      id: raw.id,
      nome: raw.nome.trim(),
      paese: raw.paese.trim(),
      citta: typeof raw.citta === "string" ? raw.citta : "",
      lat,
      lon,
      partenza: raw.partenza,
      ritorno: raw.ritorno,
      persone: people,
      budget,
      valuta: typeof raw.valuta === "string" ? raw.valuta : "EUR",
      icona: typeof raw.icona === "string" ? raw.icona : "✈️",
      colore: typeof raw.colore === "string" ? raw.colore : "#8B9DF9",
      cover: typeof raw.cover === "string" ? raw.cover : "",
      foto: photos,
      descrizione: typeof raw.descrizione === "string" ? raw.descrizione : "",
      note: typeof raw.note === "string" ? raw.note : "",
      syncFinanza: raw.syncFinanza === true,
    };
  });
}

function normalizeTripExpenses(
  value: Json | undefined,
  fallback: TripExpense[],
): TripExpense[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) {
    throw new Error("La lista delle spese di viaggio dell’account non è valida.");
  }

  return value.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.tripId !== "string" ||
      typeof raw.data !== "string" ||
      !isValidIsoDate(raw.data) ||
      typeof raw.importo !== "number" ||
      !Number.isFinite(raw.importo) ||
      raw.importo <= 0
    ) {
      throw new Error(`La spesa di viaggio ${index + 1} non ha un formato valido.`);
    }
    return {
      ...raw,
      id: raw.id,
      tripId: raw.tripId,
      data: raw.data,
      categoria: typeof raw.categoria === "string" ? raw.categoria : "altro",
      importo: raw.importo,
      descrizione: typeof raw.descrizione === "string" ? raw.descrizione : "",
      metodo: typeof raw.metodo === "string" ? raw.metodo : "",
      conto: typeof raw.conto === "string" ? raw.conto : "",
      note: typeof raw.note === "string" ? raw.note : "",
      ricevuta: typeof raw.ricevuta === "string" ? raw.ricevuta : "",
    };
  });
}

function normalizeWishlist(value: Json | undefined, fallback: WishlistItem[]): WishlistItem[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La wishlist dell’account non è valida.");

  return value.map((raw, index) => {
    if (
      !isRecord(raw) ||
      typeof raw.id !== "string" ||
      typeof raw.nome !== "string" ||
      !raw.nome.trim() ||
      typeof raw.paese !== "string" ||
      !raw.paese.trim()
    ) {
      throw new Error(`Il luogo della wishlist ${index + 1} non ha un formato valido.`);
    }
    const lat = nullableFiniteNumber(raw.lat);
    const lon = nullableFiniteNumber(raw.lon);
    const cost = raw.costo ?? 0;
    if (
      lat === undefined ||
      lon === undefined ||
      ((lat === null) !== (lon === null)) ||
      (lat !== null && (lat < -90 || lat > 90)) ||
      (lon !== null && (lon < -180 || lon > 180)) ||
      typeof cost !== "number" ||
      !Number.isFinite(cost) ||
      cost < 0
    ) {
      throw new Error(`I dettagli del luogo ${index + 1} non sono validi.`);
    }
    const priority = raw.priorita;
    return {
      ...raw,
      id: raw.id,
      nome: raw.nome.trim(),
      paese: raw.paese.trim(),
      citta: typeof raw.citta === "string" ? raw.citta : "",
      lat,
      lon,
      priorita: priority === "alta" || priority === "bassa" ? priority : "media",
      costo: cost,
      note: typeof raw.note === "string" ? raw.note : "",
      link: typeof raw.link === "string" ? raw.link : "",
      foto: typeof raw.foto === "string" ? raw.foto : "",
    };
  });
}

function nullableFiniteNumber(value: Json | undefined): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function normalizeCategories(value: Json | undefined, fallback: Category[]): Category[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista delle categorie dell’account non è valida.");

  return value.map((raw, index) => {
    if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.nome !== "string" || !raw.nome.trim()) {
      throw new Error(`La categoria ${index + 1} non ha un formato valido.`);
    }

    let groups: string[];
    if (Array.isArray(raw.gruppi)) {
      if (!raw.gruppi.every((group) => typeof group === "string")) {
        throw new Error(`I gruppi della categoria ${raw.nome} non sono validi.`);
      }
      groups = raw.gruppi;
    } else {
      const group = typeof raw.gruppo === "string" ? raw.gruppo : "";
      groups = group.split(/[|,]/).map((item) => item.trim()).filter(Boolean);
    }

    const subcategories = raw.sottocategorie ?? [];
    if (!Array.isArray(subcategories) || !subcategories.every((item) => typeof item === "string")) {
      throw new Error(`Le sottocategorie di ${raw.nome} non sono valide.`);
    }

    return {
      ...raw,
      id: raw.id,
      nome: raw.nome.trim(),
      icona: typeof raw.icona === "string" ? raw.icona : "✨",
      colore: typeof raw.colore === "string" ? raw.colore : "#8B9DF9",
      ordine: typeof raw.ordine === "number" && Number.isFinite(raw.ordine) ? raw.ordine : index,
      gruppo: groups.join("|"),
      gruppi: groups,
      sottocategorie: subcategories,
    };
  });
}

function normalizeAccounts(value: Json | undefined, fallback: Account[]): Account[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista dei conti dell’account non è valida.");

  return value.map((raw, index) => {
    if (!isRecord(raw) || typeof raw.id !== "string" || typeof raw.nome !== "string" || !raw.nome.trim()) {
      throw new Error(`Il conto ${index + 1} non ha un formato valido.`);
    }

    const initialBalance = raw.saldoIniziale ?? 0;
    if (typeof initialBalance !== "number" || !Number.isFinite(initialBalance)) {
      throw new Error(`Il saldo iniziale del conto ${raw.nome} non è valido.`);
    }

    return {
      ...raw,
      id: raw.id,
      nome: raw.nome,
      tipo: typeof raw.tipo === "string" ? raw.tipo : "Altro",
      icona: typeof raw.icona === "string" ? raw.icona : "💼",
      colore: typeof raw.colore === "string" ? raw.colore : "#8B9DF9",
      saldoIniziale: initialBalance,
      iban: typeof raw.iban === "string" ? raw.iban : "",
    };
  });
}

function normalizeAccountTypes(value: Json | undefined, fallback: AccountType[]): AccountType[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error("La lista dei tipi conto dell’account non è valida.");
  if (!value.length) return fallback;

  return value.map((raw, index) => {
    if (!isRecord(raw) || typeof raw.tipo !== "string" || !raw.tipo.trim()) {
      throw new Error(`Il tipo conto ${index + 1} non ha un formato valido.`);
    }
    return {
      ...raw,
      tipo: raw.tipo,
      icona: typeof raw.icona === "string" ? raw.icona : "💼",
    };
  });
}

function arrayOrDefault(value: Json | undefined, fallback: Json[], label: string): Json[] {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) throw new Error(`La lista ${label} dell’account non è valida.`);
  return value;
}

function numericRecord(value: JsonRecord, label: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
      throw new Error(`Il valore ${key} nel ${label} dell’account non è valido.`);
    }
    out[key] = amount;
  }
  return out;
}

export function createTransactionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createAccountId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createCategoryId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createCreditId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createTripId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
