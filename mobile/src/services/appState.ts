import type { Json } from "../lib/database.types";
import { getSupabaseClient } from "../lib/supabase";

export class AppStateConflictError extends Error {
  constructor() {
    super("I dati sono stati aggiornati da un altro dispositivo. Ricarica prima di salvare.");
    this.name = "AppStateConflictError";
  }
}

export interface AppStateSnapshot {
  data: Json;
  revision: number;
  updatedAt: string;
}

export async function loadAppState(): Promise<AppStateSnapshot | null> {
  const { data, error } = await getSupabaseClient().rpc("load_my_app_state");

  if (error) {
    throw new Error(`Lettura dei dati cloud non riuscita: ${error.message}`);
  }
  const snapshot = data?.[0];
  if (!snapshot) return null;

  return {
    data: snapshot.data,
    revision: snapshot.revision,
    updatedAt: snapshot.updated_at,
  };
}

export async function saveAppState(
  data: Json,
  expectedRevision: number,
): Promise<AppStateSnapshot> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error("La revisione dei dati cloud non è valida.");
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Lo stato dell’account non ha un formato valido.");
  }
  const profileData: { [key: string]: Json | undefined } = {};
  const normalizedKeys = new Set([
    "accounts",
    "transactions",
    "categories",
    "budgets",
    "groups",
    "goals",
    "recurringPayments",
    "credits",
    "trips",
    "tripExpenses",
    "wishlist",
  ]);
  for (const [key, value] of Object.entries(data)) {
    if (!normalizedKeys.has(key)) profileData[key] = value;
  }

  const { data: result, error } = await getSupabaseClient().rpc("save_my_app_state", {
    p_data: profileData,
    p_expected_revision: expectedRevision,
  });

  if (error?.code === "40001") throw new AppStateConflictError();
  if (error) {
    throw new Error(`Salvataggio dei dati cloud non riuscito: ${error.message}`);
  }

  const saved = result?.[0];
  if (!saved) {
    throw new Error("Il backend non ha restituito la revisione salvata.");
  }

  return {
    data,
    revision: saved.revision,
    updatedAt: saved.updated_at,
  };
}
