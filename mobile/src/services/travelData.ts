import type { Json } from "../lib/database.types";
import { getSupabaseClient } from "../lib/supabase";
import {
  createTransactionId,
  type JsonRecord,
  type Trip,
  type TripExpense,
  type WishlistItem,
} from "../features/finance/model";

export interface TravelReadModel {
  trips: Trip[];
  tripExpenses: TripExpense[];
  wishlist: WishlistItem[];
  pendingMigrations: string[];
}

type TravelTables = "trips" | "trip_expenses" | "travel_wishlist";

export async function loadTravelReadModel(
  legacyData: Pick<TravelReadModel, "trips" | "tripExpenses" | "wishlist">,
): Promise<TravelReadModel> {
  const supabase = getSupabaseClient();
  const [tripsResult, expensesResult, wishlistResult] = await Promise.all([
    supabase.from("trips").select("*").order("start_date", { ascending: false }),
    supabase.from("trip_expenses").select("*").order("expense_date", { ascending: false }),
    supabase.from("travel_wishlist").select("*").order("created_at", { ascending: false }),
  ]);
  const results = [tripsResult, expensesResult, wishlistResult];
  const missingTable = results.find(
    (result) => result.error && isMissingTable(result.error, "trips", "trip_expenses", "travel_wishlist"),
  );
  if (missingTable) {
    return {
      ...legacyData,
      pendingMigrations: ["20261201010000"],
    };
  }
  if (tripsResult.error) throw new Error(`Lettura dei viaggi non riuscita: ${tripsResult.error.message}`);
  if (expensesResult.error) {
    throw new Error(`Lettura delle spese di viaggio non riuscita: ${expensesResult.error.message}`);
  }
  if (wishlistResult.error) {
    throw new Error(`Lettura della wishlist non riuscita: ${wishlistResult.error.message}`);
  }

  const tripIds = new Set((tripsResult.data ?? []).map((trip) => trip.id));
  const trips = (tripsResult.data ?? []).map((row): Trip => ({
    ...asJsonRecord(row.extra),
    id: row.id,
    nome: row.name,
    paese: row.country,
    citta: row.city,
    lat: row.latitude,
    lon: row.longitude,
    partenza: row.start_date,
    ritorno: row.end_date,
    persone: row.people,
    budget: row.budget,
    valuta: row.currency,
    icona: row.icon,
    colore: row.color,
    cover: row.cover_url,
    foto: jsonStringArray(row.photos),
    descrizione: row.description,
    note: row.note,
    syncFinanza: row.sync_finance,
  }));
  const tripExpenses = (expensesResult.data ?? [])
    .filter((row) => tripIds.has(row.trip_id))
    .map((row): TripExpense => ({
      ...asJsonRecord(row.extra),
      id: row.id,
      tripId: row.trip_id,
      data: row.expense_date,
      categoria: row.category,
      importo: row.amount,
      descrizione: row.description,
      metodo: row.payment_method,
      conto: row.account_id ?? "",
      note: row.note,
      ricevuta: row.receipt_url,
    }));
  const wishlist = (wishlistResult.data ?? []).map((row): WishlistItem => ({
    ...asJsonRecord(row.extra),
    id: row.id,
    nome: row.name,
    paese: row.country,
    citta: row.city,
    lat: row.latitude,
    lon: row.longitude,
    priorita: row.priority,
    costo: row.estimated_cost,
    note: row.note,
    link: row.link,
    foto: row.photo_url,
  }));

  return { trips, tripExpenses, wishlist, pendingMigrations: [] };
}

export async function saveTrip(trip: Trip): Promise<void> {
  const normalizedName = trip.nome.trim();
  const country = trip.paese.trim();
  if (!normalizedName || !country) throw new Error("Nome e destinazione sono obbligatori.");
  if (!isValidDate(trip.partenza) || !isValidDate(trip.ritorno) || trip.ritorno < trip.partenza) {
    throw new Error("Inserisci date valide e un ritorno successivo alla partenza.");
  }
  if (!Number.isInteger(trip.persone) || trip.persone < 1) {
    throw new Error("Il numero di persone deve essere almeno uno.");
  }
  if (!Number.isFinite(trip.budget) || trip.budget < 0) {
    throw new Error("Il budget deve essere un importo valido e non negativo.");
  }

  const userId = await requireUserId();
  const { error } = await getSupabaseClient().from("trips").upsert({
    user_id: userId,
    id: trip.id,
    name: normalizedName,
    country,
    city: trip.citta,
    latitude: trip.lat,
    longitude: trip.lon,
    start_date: trip.partenza,
    end_date: trip.ritorno,
    people: trip.persone,
    budget: trip.budget,
    currency: trip.valuta,
    icon: trip.icona,
    color: trip.colore,
    cover_url: trip.cover,
    photos: trip.foto,
    description: trip.descrizione,
    note: trip.note,
    sync_finance: trip.syncFinanza,
    extra: extraFields(trip, TRIP_FIELDS),
  });
  if (error) throw new Error(`Salvataggio del viaggio non riuscito: ${error.message}`);
}

export async function deleteTrip(tripId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_trip", { p_trip_id: tripId });
  if (error?.code === "P0002") throw new Error("Il viaggio non esiste più o non è accessibile.");
  if (error) throw new Error(`Eliminazione del viaggio non riuscita: ${error.message}`);
}

export async function saveTripExpense(expense: TripExpense): Promise<void> {
  if (!expense.tripId || !isValidDate(expense.data)) {
    throw new Error("Viaggio e data sono obbligatori per la spesa.");
  }
  if (!Number.isFinite(expense.importo) || expense.importo <= 0) {
    throw new Error("Inserisci un importo maggiore di zero.");
  }

  const { error } = await getSupabaseClient().rpc("save_my_trip_expense", {
    p_expense: expense,
    p_transaction_id: createTransactionId(),
  });
  if (error?.code === "P0002") throw new Error("Il viaggio non esiste più o non è accessibile.");
  if (error?.code === "23514") {
    throw new Error("Aggiungi un conto prima di sincronizzare le spese di viaggio.");
  }
  if (error) throw new Error(`Salvataggio della spesa di viaggio non riuscito: ${error.message}`);
}

export async function deleteTripExpense(expenseId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc("delete_my_trip_expense", {
    p_expense_id: expenseId,
  });
  if (error?.code === "P0002") {
    throw new Error("La spesa di viaggio non esiste più o non è accessibile.");
  }
  if (error) throw new Error(`Eliminazione della spesa di viaggio non riuscita: ${error.message}`);
}

export async function saveWishlistItem(item: WishlistItem): Promise<void> {
  if (!item.nome.trim() || !item.paese.trim()) {
    throw new Error("Nome e destinazione sono obbligatori.");
  }
  if (!Number.isFinite(item.costo) || item.costo < 0) {
    throw new Error("Il costo stimato deve essere un importo valido e non negativo.");
  }
  if (!["alta", "media", "bassa"].includes(item.priorita)) {
    throw new Error("La priorità selezionata non è valida.");
  }

  const userId = await requireUserId();
  const { error } = await getSupabaseClient().from("travel_wishlist").upsert({
    user_id: userId,
    id: item.id,
    name: item.nome.trim(),
    country: item.paese.trim(),
    city: item.citta,
    latitude: item.lat,
    longitude: item.lon,
    priority: item.priorita,
    estimated_cost: item.costo,
    note: item.note,
    link: item.link,
    photo_url: item.foto,
    extra: extraFields(item, WISHLIST_FIELDS),
  });
  if (error) throw new Error(`Salvataggio del luogo non riuscito: ${error.message}`);
}

export async function deleteWishlistItem(itemId: string): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("travel_wishlist")
    .delete()
    .eq("id", itemId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Eliminazione del luogo non riuscita: ${error.message}`);
  if (!data) throw new Error("Il luogo non esiste più o non è accessibile.");
}

async function requireUserId(): Promise<string> {
  const { data, error } = await getSupabaseClient().auth.getUser();
  if (error) throw new Error(`Verifica dell’account non riuscita: ${error.message}`);
  if (!data.user) throw new Error("È necessario accedere per modificare i viaggi.");
  return data.user.id;
}

function isMissingTable(
  error: { code?: string; message: string },
  ...tableNames: TravelTables[]
): boolean {
  return (
    (error.code === "PGRST205" || error.code === "42P01") &&
    tableNames.some((tableName) => error.message.includes(tableName))
  );
}

function asJsonRecord(value: Json): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function jsonStringArray(value: Json): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function extraFields(value: JsonRecord, fields: string[]): Json {
  const extra: JsonRecord = { ...value };
  fields.forEach((field) => delete extra[field]);
  return extra;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const TRIP_FIELDS = [
  "id", "nome", "paese", "citta", "lat", "lon", "partenza", "ritorno",
  "persone", "budget", "valuta", "icona", "colore", "cover", "foto",
  "descrizione", "note", "syncFinanza",
];
const WISHLIST_FIELDS = [
  "id", "nome", "paese", "citta", "lat", "lon", "priorita",
  "costo", "note", "link", "foto",
];
