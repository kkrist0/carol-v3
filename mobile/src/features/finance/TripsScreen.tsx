import { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useFinance } from "./FinanceProvider";
import { createTripId, type Trip, type TripExpense, type WishlistItem } from "./model";
import { currencyForState, formatNativeMoney, formatTransactionDate, todayISO } from "./format";
import { TravelMap, travelContinent } from "./TravelMap";

type TripForm = {
  id: string;
  nome: string;
  paese: string;
  citta: string;
  lat: string;
  lon: string;
  partenza: string;
  ritorno: string;
  persone: string;
  budget: string;
  valuta: string;
  cover: string;
  foto: string;
  descrizione: string;
  note: string;
  syncFinanza: boolean;
  wishlistId: string | null;
};

type ExpenseForm = {
  id: string;
  tripId: string;
  data: string;
  categoria: string;
  importo: string;
  descrizione: string;
  metodo: string;
  conto: string;
  note: string;
  ricevuta: string;
};

type WishlistForm = {
  id: string;
  nome: string;
  paese: string;
  citta: string;
  lat: string;
  lon: string;
  priorita: WishlistItem["priorita"];
  costo: string;
  note: string;
  link: string;
  foto: string;
};

const EXPENSE_CATEGORIES = [
  ["trasporti", "Trasporti", "🚆"],
  ["alloggio", "Alloggio", "🏨"],
  ["ristoranti", "Ristoranti", "🍽️"],
  ["attivita", "Attività", "🎟️"],
  ["shopping", "Shopping", "🛍️"],
  ["altro", "Altro", "✨"],
] as const;

export function TripsScreen() {
  const { width } = useWindowDimensions();
  const {
    state,
    saving,
    pendingMigrations,
    saveTrip,
    removeTrip,
    saveTripExpense,
    removeTripExpense,
    saveWishlistItem,
    removeWishlistItem,
    saveProfileState,
  } = useFinance();
  const [tab, setTab] = useState<"map" | "wishlist" | "stats">("map");
  const [tripForm, setTripForm] = useState<TripForm | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseForm | null>(null);
  const [wishlistForm, setWishlistForm] = useState<WishlistForm | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [detailTripId, setDetailTripId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<{ type: "trip" | "expense" | "wish"; id: string } | null>(null);

  const trips = useMemo(
    () => [...(state?.trips ?? [])].sort((a, b) => b.partenza.localeCompare(a.partenza)),
    [state?.trips],
  );
  const expenses = useMemo(
    () => [...(state?.tripExpenses ?? [])].sort((a, b) => b.data.localeCompare(a.data)),
    [state?.tripExpenses],
  );
  const wishlist = useMemo(
    () => [...(state?.wishlist ?? [])].sort((a, b) => priorityOrder(a.priorita) - priorityOrder(b.priorita)),
    [state?.wishlist],
  );

  if (!state) return null;

  const currentState = state;
  const isWide = width >= 900;
  const migrationPending = pendingMigrations.includes("20261201010000");
  const currency = currencyForState(currentState);
  const currentYear = String(new Date().getFullYear());
  const travelMode = currentState.settings.travelMode === true;
  const thisYearExpenses = expenses.filter((expense) => expense.data.startsWith(currentYear));
  const tripTotal = expenses.reduce((sum, expense) => sum + expense.importo, 0);
  const thisYearTotal = thisYearExpenses.reduce((sum, expense) => sum + expense.importo, 0);
  const nextTrip = trips
    .filter((trip) => tripStatus(trip) !== "passato")
    .sort((a, b) => a.partenza.localeCompare(b.partenza))[0];
  const selectedTrip = trips.find((trip) => trip.id === selectedTripId) ?? nextTrip ?? trips[0] ?? null;
  const detailTrip = trips.find((trip) => trip.id === detailTripId) ?? null;
  const selectedTripExpenses = selectedTrip
    ? expenses.filter((expense) => expense.tripId === selectedTrip.id)
    : [];
  const selectedTripTotal = selectedTripExpenses.reduce((sum, expense) => sum + expense.importo, 0);
  const selectedTripDays = selectedTrip ? tripDayCount(selectedTrip.partenza, selectedTrip.ritorno) : 0;
  const totalTripDays = trips.reduce((sum, trip) => sum + tripDayCount(trip.partenza, trip.ritorno), 0);
  const averageTripSpend = trips.length ? tripTotal / trips.length : 0;
  const averageDailySpend = totalTripDays ? tripTotal / totalTripDays : 0;
  const countriesVisited = new Set(trips.map((trip) => trip.paese).filter(Boolean)).size;
  const countryCounts = countBy(trips, (trip) => trip.paese);
  const cityCounts = countBy(trips.filter((trip) => trip.citta), (trip) => trip.citta);
  const monthCounts = countBy(trips.filter((trip) => trip.partenza.length >= 7), (trip) => trip.partenza.slice(5, 7));
  const yearTripCounts = countBy(trips.filter((trip) => trip.partenza.length >= 4), (trip) => trip.partenza.slice(0, 4));
  const yearExpenseTotals = new Map<string, number>();
  expenses.forEach((expense) => {
    const year = expense.data.slice(0, 4);
    yearExpenseTotals.set(year, (yearExpenseTotals.get(year) ?? 0) + expense.importo);
  });
  const yearlyStats = [...yearTripCounts.entries()]
    .sort(([yearA], [yearB]) => yearA.localeCompare(yearB))
    .map(([year, count]) => ({ year, count, spent: yearExpenseTotals.get(year) ?? 0 }));
  const continentCounts = countBy(trips, (trip) => travelContinent(trip.paese) || "Altro");
  const expenseCategoryTotals = new Map<string, number>();
  expenses.forEach((expense) => expenseCategoryTotals.set(
    expense.categoria,
    (expenseCategoryTotals.get(expense.categoria) ?? 0) + expense.importo,
  ));
  const sortedCategoryTotals = [...expenseCategoryTotals.entries()].sort((a, b) => b[1] - a[1]);
  const maxYearSpend = Math.max(1, ...yearlyStats.map((row) => row.spent));
  const maxCategorySpend = Math.max(1, ...sortedCategoryTotals.map(([, amount]) => amount));
  const monthLabels = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
  const topCountry = topEntry(countryCounts);
  const topCity = topEntry(cityCounts);
  const topMonth = topEntry(monthCounts);
  const topYear = topEntry(yearTripCounts);

  async function toggleTravelMode(): Promise<void> {
    await saveProfileState({
      settings: { ...currentState.settings, travelMode: !travelMode },
    });
  }

  function startTrip(trip?: Trip): void {
    setFormError("");
    setTripForm(trip
      ? {
          id: trip.id,
          nome: trip.nome,
          paese: trip.paese,
          citta: trip.citta,
          lat: trip.lat === null ? "" : String(trip.lat),
          lon: trip.lon === null ? "" : String(trip.lon),
          partenza: trip.partenza,
          ritorno: trip.ritorno,
          persone: String(trip.persone),
          budget: String(trip.budget),
          valuta: trip.valuta,
          cover: trip.cover,
          foto: trip.foto.join("\n"),
          descrizione: trip.descrizione,
          note: trip.note,
          syncFinanza: trip.syncFinanza,
          wishlistId: null,
        }
      : {
          id: createTripId(),
          nome: "",
          paese: "",
          citta: "",
          lat: "",
          lon: "",
          partenza: todayISO(),
          ritorno: todayISO(),
          persone: "1",
          budget: "",
          valuta: currency,
          cover: "",
          foto: "",
          descrizione: "",
          note: "",
          syncFinanza: false,
          wishlistId: null,
        });
  }

  function startTripFromWishlist(item: WishlistItem): void {
    setFormError("");
    setTripForm({
      id: createTripId(),
      nome: item.nome,
      paese: item.paese,
      citta: item.citta,
      lat: item.lat === null ? "" : String(item.lat),
      lon: item.lon === null ? "" : String(item.lon),
      partenza: todayISO(),
      ritorno: todayISO(),
      persone: "1",
      budget: item.costo ? String(item.costo) : "",
      valuta: currency,
      cover: "",
      foto: "",
      descrizione: item.note,
      note: "",
      syncFinanza: false,
      wishlistId: item.id,
    });
    setTab("map");
  }

  async function submitTrip(): Promise<void> {
    if (!tripForm) return;
    const people = Number(tripForm.persone);
    const budget = tripForm.budget.trim() ? parseAmount(tripForm.budget) : 0;
    if (!tripForm.nome.trim() || !tripForm.paese.trim()) {
      setFormError("Inserisci il nome del viaggio e la destinazione.");
      return;
    }
    if (!isValidDate(tripForm.partenza) || !isValidDate(tripForm.ritorno) || tripForm.ritorno < tripForm.partenza) {
      setFormError("Inserisci date valide e un ritorno non precedente alla partenza.");
      return;
    }
    if (!Number.isInteger(people) || people < 1) {
      setFormError("Il numero di persone deve essere almeno uno.");
      return;
    }
    if (!Number.isFinite(budget) || budget < 0) {
      setFormError("Inserisci un budget valido e non negativo.");
      return;
    }
    const coordinates = parseCoordinatePair(tripForm.lat, tripForm.lon);
    if (!coordinates.valid) {
      setFormError("Inserisci latitudine e longitudine valide, oppure lascia vuoti entrambi i campi.");
      return;
    }

    const original = currentState.trips.find((trip) => trip.id === tripForm.id);
    const trip: Trip = {
      ...(original ?? {}),
      id: tripForm.id,
      nome: tripForm.nome.trim(),
      paese: tripForm.paese.trim(),
      citta: tripForm.citta.trim(),
      lat: coordinates.lat,
      lon: coordinates.lon,
      partenza: tripForm.partenza,
      ritorno: tripForm.ritorno,
      persone: people,
      budget,
      valuta: tripForm.valuta,
      icona: original?.icona ?? "✈️",
      colore: original?.colore ?? "#8B9DF9",
      cover: tripForm.cover.trim(),
      foto: tripForm.foto.split(/\r?\n/).map((photo) => photo.trim()).filter(Boolean),
      descrizione: tripForm.descrizione.trim(),
      note: tripForm.note.trim(),
      syncFinanza: tripForm.syncFinanza,
    };
    if (await saveTrip(trip)) {
      if (tripForm.wishlistId) {
        const removed = await removeWishlistItem(tripForm.wishlistId);
        if (!removed) {
          setFormError("Il viaggio è stato creato, ma il luogo è rimasto nella wishlist.");
        }
      }
      setSelectedTripId(trip.id);
      setTripForm(null);
    }
  }

  function startExpense(trip: Trip, expense?: TripExpense): void {
    setFormError("");
    setExpenseForm(expense
      ? {
          id: expense.id,
          tripId: trip.id,
          data: expense.data,
          categoria: expense.categoria,
          importo: String(expense.importo),
          descrizione: expense.descrizione,
          metodo: expense.metodo,
          conto: expense.conto,
          note: expense.note,
          ricevuta: expense.ricevuta,
        }
      : {
          id: createTripId(),
          tripId: trip.id,
          data: tripStatus(trip) === "futuro" ? trip.partenza : todayISO(),
          categoria: "ristoranti",
          importo: "",
          descrizione: "",
          metodo: "",
          conto: currentState.accounts[0]?.id ?? "",
          note: "",
          ricevuta: "",
        });
  }

  async function submitExpense(): Promise<void> {
    if (!expenseForm) return;
    const trip = currentState.trips.find((item) => item.id === expenseForm.tripId);
    if (!trip) {
      setFormError("Il viaggio non è più disponibile.");
      return;
    }
    const amount = parseAmount(expenseForm.importo);
    if (!isValidDate(expenseForm.data) || expenseForm.data < trip.partenza || expenseForm.data > trip.ritorno) {
      setFormError("La data deve ricadere nel periodo del viaggio.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Inserisci un importo maggiore di zero.");
      return;
    }
    if (trip.syncFinanza && !expenseForm.conto && !currentState.accounts.length) {
      setFormError("Aggiungi prima un conto per registrare la spesa nel bilancio.");
      return;
    }
    const expense: TripExpense = {
      id: expenseForm.id,
      tripId: expenseForm.tripId,
      data: expenseForm.data,
      categoria: expenseForm.categoria,
      importo: amount,
      descrizione: expenseForm.descrizione.trim(),
      metodo: expenseForm.metodo.trim(),
      conto: expenseForm.conto,
      note: expenseForm.note.trim(),
      ricevuta: expenseForm.ricevuta.trim(),
    };
    if (await saveTripExpense(expense)) setExpenseForm(null);
  }

  function startWishlist(item?: WishlistItem): void {
    setFormError("");
    setWishlistForm(item
      ? {
          id: item.id,
          nome: item.nome,
          paese: item.paese,
          citta: item.citta,
          lat: item.lat === null ? "" : String(item.lat),
          lon: item.lon === null ? "" : String(item.lon),
          priorita: item.priorita,
          costo: item.costo ? String(item.costo) : "",
          note: item.note,
          link: item.link,
          foto: item.foto,
        }
      : {
          id: createTripId(),
          nome: "",
          paese: "",
          citta: "",
          lat: "",
          lon: "",
          priorita: "media",
          costo: "",
          note: "",
          link: "",
          foto: "",
        });
  }

  async function submitWishlist(): Promise<void> {
    if (!wishlistForm) return;
    const cost = wishlistForm.costo.trim() ? parseAmount(wishlistForm.costo) : 0;
    if (!wishlistForm.nome.trim() || !wishlistForm.paese.trim()) {
      setFormError("Inserisci il nome del luogo e la destinazione.");
      return;
    }
    if (!Number.isFinite(cost) || cost < 0) {
      setFormError("Inserisci un costo stimato valido e non negativo.");
      return;
    }
    const coordinates = parseCoordinatePair(wishlistForm.lat, wishlistForm.lon);
    if (!coordinates.valid) {
      setFormError("Inserisci latitudine e longitudine valide, oppure lascia vuoti entrambi i campi.");
      return;
    }
    const original = currentState.wishlist.find((item) => item.id === wishlistForm.id);
    const item: WishlistItem = {
      ...(original ?? {}),
      id: wishlistForm.id,
      nome: wishlistForm.nome.trim(),
      paese: wishlistForm.paese.trim(),
      citta: wishlistForm.citta.trim(),
      lat: coordinates.lat,
      lon: coordinates.lon,
      priorita: wishlistForm.priorita,
      costo: cost,
      note: wishlistForm.note.trim(),
      link: wishlistForm.link.trim(),
      foto: wishlistForm.foto.trim(),
    };
    if (await saveWishlistItem(item)) setWishlistForm(null);
  }

  async function confirmRemoval(): Promise<void> {
    if (!confirmDelete) return;
    const result = confirmDelete.type === "trip"
      ? await removeTrip(confirmDelete.id)
      : confirmDelete.type === "expense"
        ? await removeTripExpense(confirmDelete.id)
        : await removeWishlistItem(confirmDelete.id);
    if (result) {
      if (confirmDelete.type === "trip" && selectedTripId === confirmDelete.id) {
        setSelectedTripId(null);
      }
      if (confirmDelete.type === "trip" && detailTripId === confirmDelete.id) {
        setDetailTripId(null);
      }
      setConfirmDelete(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.heading}>
        <View style={styles.headingText}>
          <Text style={styles.eyebrow}>DIARIO DEL MONDO</Text>
          <Text style={styles.title}>Il tuo diario del mondo 🌍</Text>
          <Text style={styles.caption}>Esplora i posti che hai visitato e tieni traccia delle tue avventure.</Text>
        </View>
        <View style={styles.headingActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: travelMode }}
            disabled={saving}
            onPress={() => void toggleTravelMode()}
            style={[styles.travelModeButton, travelMode && styles.travelModeActive, saving && styles.disabled]}
          >
            <Text style={[styles.travelModeText, travelMode && styles.travelModeTextActive]}>
              {travelMode ? "✈️ Mod. Viaggio: ON" : "✈️ Mod. Viaggio: OFF"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={saving || migrationPending}
            onPress={() => tab === "wishlist" ? startWishlist() : startTrip()}
            style={[styles.primaryButton, (saving || migrationPending) && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>{tab === "wishlist" ? "+ Wishlist" : "+ Nuovo viaggio"}</Text>
          </Pressable>
        </View>
      </View>

      {migrationPending ? (
        <View style={styles.migrationNotice}>
          <Text style={styles.migrationNoticeText}>
            I viaggi esistenti sono visibili, ma le modifiche richiedono la migration Supabase 20261201010000.
          </Text>
        </View>
      ) : null}

      <View style={styles.tabRow}>
        <TabButton label="Mappa" active={tab === "map"} onPress={() => setTab("map")} />
        <TabButton label="Wishlist" active={tab === "wishlist"} onPress={() => setTab("wishlist")} />
        <TabButton label="Statistiche" active={tab === "stats"} onPress={() => setTab("stats")} />
      </View>

      <View style={styles.summaryRow}>
        <SummaryCard label="Viaggi totali" value={String(trips.length)} accent="#A5B4FC" />
        <SummaryCard label="Spese registrate" value={formatCurrency(tripTotal, currency)} accent="#5EEAD4" />
        <SummaryCard label={`${currentYear} · spesa`} value={formatCurrency(thisYearTotal, currency)} accent="#FBBF24" />
      </View>

      {tab === "map" ? (
        <>
        <View style={[styles.mapLayout, isWide && styles.mapLayoutWide]}>
          <View style={[styles.mapWrap, isWide && styles.mapWrapWide]}>
            <TravelMap
              onSelectTrip={setSelectedTripId}
              selectedTripId={selectedTrip?.id ?? null}
              trips={trips}
              wishlist={wishlist}
            />
          </View>
          <View style={[styles.selectedTripPanel, isWide && styles.selectedTripPanelWide]}>
            {selectedTrip ? (
              <>
                <View style={[styles.selectedTripHero, { borderColor: `${selectedTrip.colore}66` }]}>
                  <Text style={styles.selectedTripIcon}>{selectedTrip.icona}</Text>
                  <View style={styles.tripText}>
                    <Text style={styles.selectedTripName} numberOfLines={1}>
                      {selectedTrip.citta || selectedTrip.nome}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {[selectedTrip.citta, selectedTrip.paese].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <Text style={[
                    styles.status,
                    tripStatus(selectedTrip) === "corso" ? styles.statusActive :
                      tripStatus(selectedTrip) === "futuro" ? styles.statusUpcoming : styles.statusPast,
                  ]}>
                    {tripStatus(selectedTrip) === "corso" ? "In corso" :
                      tripStatus(selectedTrip) === "futuro" ? "In programma" : "Completato"}
                  </Text>
                </View>
                <Text style={styles.muted}>
                  {formatTransactionDate(selectedTrip.partenza)} → {formatTransactionDate(selectedTrip.ritorno)}
                </Text>
                {tripStatus(selectedTrip) === "futuro" ? (
                  <Text style={styles.upcomingHint}>Tra {daysUntil(selectedTrip.partenza)} giorni</Text>
                ) : null}
                <View style={styles.panelStats}>
                  <SummaryCard label="Spesa totale" value={formatCurrency(selectedTripTotal, selectedTrip.valuta || currency)} accent="#F8FAFC" />
                  <SummaryCard label="Giorni" value={String(selectedTripDays)} accent="#A5B4FC" />
                </View>
                {selectedTrip.budget > 0 ? (
                  <View style={styles.budgetProgress}>
                    <View style={styles.budgetTrack}>
                      <View style={[
                        styles.budgetFill,
                        {
                          width: `${Math.min(100, (selectedTripTotal / selectedTrip.budget) * 100)}%`,
                          backgroundColor: selectedTripTotal > selectedTrip.budget ? "#FB7185" :
                            selectedTripTotal / selectedTrip.budget > 0.8 ? "#FBBF24" : selectedTrip.colore,
                        },
                      ]} />
                    </View>
                    <Text style={styles.muted}>
                      {Math.round((selectedTripTotal / selectedTrip.budget) * 100)}% del budget di{" "}
                      {formatCurrency(selectedTrip.budget, selectedTrip.valuta || currency)}
                    </Text>
                  </View>
                ) : null}
                {selectedTrip.descrizione ? (
                  <Text style={styles.description} numberOfLines={3}>{selectedTrip.descrizione}</Text>
                ) : null}
                <View style={styles.actionRow}>
                  <ActionButton label="Dettagli" disabled={saving} onPress={() => setDetailTripId(selectedTrip.id)} />
                  <ActionButton label="+ Spesa" disabled={saving || migrationPending} onPress={() => startExpense(selectedTrip)} />
                </View>
              </>
            ) : (
              <EmptyState title="Nessun viaggio ancora" text="Aggiungi la prima destinazione per iniziare a riempire la mappa." />
            )}
          </View>
        </View>
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>I tuoi viaggi</Text>
            <Text style={styles.muted}>{trips.length} {trips.length === 1 ? "destinazione" : "destinazioni"}</Text>
          </View>
          {trips.length ? trips.map((trip) => {
            const tripExpenses = expenses.filter((expense) => expense.tripId === trip.id);
            const spent = tripExpenses.reduce((sum, expense) => sum + expense.importo, 0);
            const expanded = selectedTripId === trip.id;
            const status = tripStatus(trip);
            return (
              <View key={trip.id} style={styles.tripCard}>
                <Pressable accessibilityRole="button" onPress={() => setSelectedTripId(expanded ? null : trip.id)} style={styles.tripMain}>
                  <View style={[styles.tripIcon, { borderColor: `${trip.colore}66`, backgroundColor: `${trip.colore}1C` }]}>
                    <Text style={styles.tripIconText}>{trip.icona}</Text>
                  </View>
                  <View style={styles.tripText}>
                    <View style={styles.tripTitleRow}>
                      <Text style={styles.tripName} numberOfLines={1}>{trip.nome}</Text>
                      <Text style={[styles.status, status === "corso" ? styles.statusActive : status === "futuro" ? styles.statusUpcoming : styles.statusPast]}>
                        {status === "corso" ? "In corso" : status === "futuro" ? "In programma" : "Completato"}
                      </Text>
                    </View>
                    <Text style={styles.muted} numberOfLines={1}>
                      {[trip.citta, trip.paese].filter(Boolean).join(" · ")} · {formatTransactionDate(trip.partenza)}
                    </Text>
                  </View>
                  <Text style={styles.chevron}>{expanded ? "−" : "+"}</Text>
                </Pressable>
                <View style={styles.tripMeta}>
                  <Text style={styles.tripMetaValue}>{tripExpenses.length} {tripExpenses.length === 1 ? "spesa" : "spese"}</Text>
                  <Text style={styles.tripMetaValue}>{formatCurrency(spent, trip.valuta || currency)}</Text>
                  {trip.budget > 0 ? <Text style={styles.tripMetaValue}>Budget {formatCurrency(trip.budget, trip.valuta || currency)}</Text> : null}
                </View>
                {expanded ? (
                  <View style={styles.expanded}>
                    {trip.descrizione ? <Text style={styles.description}>{trip.descrizione}</Text> : null}
                    {trip.note ? <Text style={styles.muted}>{trip.note}</Text> : null}
                    {trip.syncFinanza ? (
                      <Text style={styles.syncNotice}>Le nuove spese vengono registrate anche nel bilancio principale.</Text>
                    ) : null}
                    <View style={styles.actionRow}>
                      <ActionButton label="Modifica" disabled={saving || migrationPending} onPress={() => startTrip(trip)} />
                      <ActionButton label="+ Spesa" disabled={saving || migrationPending} onPress={() => startExpense(trip)} />
                      <ActionButton label="Elimina" danger disabled={saving || migrationPending} onPress={() => setConfirmDelete({ type: "trip", id: trip.id })} />
                    </View>
                    <View style={styles.expenseList}>
                      {tripExpenses.map((expense) => (
                        <View key={expense.id} style={styles.expenseRow}>
                          <View style={styles.expenseText}>
                            <Text style={styles.expenseName}>{expense.descrizione || expense.categoria}</Text>
                            <Text style={styles.muted}>{expense.categoria} · {formatTransactionDate(expense.data)}</Text>
                          </View>
                          <Text style={styles.expenseAmount}>{formatCurrency(expense.importo, trip.valuta || currency)}</Text>
                          <ActionButton label="Modifica" disabled={saving || migrationPending} onPress={() => startExpense(trip, expense)} />
                          <ActionButton label="×" danger disabled={saving || migrationPending} onPress={() => setConfirmDelete({ type: "expense", id: expense.id })} />
                        </View>
                      ))}
                      {!tripExpenses.length ? <Text style={styles.muted}>Nessuna spesa registrata per questo viaggio.</Text> : null}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          }) : <EmptyState title="Nessun viaggio" text="Aggiungi la tua prima destinazione per iniziare il diario." />}
        </View>
        </>
      ) : null}

      {tab === "wishlist" ? (
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Luoghi da visitare</Text>
            <Text style={styles.muted}>{wishlist.length} salvati</Text>
          </View>
          {wishlist.length ? wishlist.map((item) => (
            <View key={item.id} style={styles.wishCard}>
              <View style={styles.wishHeader}>
                <View style={styles.tripText}>
                  <Text style={styles.tripName}>{item.nome}</Text>
                  <Text style={styles.muted}>{[item.citta, item.paese].filter(Boolean).join(" · ")}</Text>
                </View>
                <Text style={[styles.priority, item.priorita === "alta" ? styles.priorityHigh : item.priorita === "bassa" ? styles.priorityLow : styles.priorityMedium]}>
                  {item.priorita}
                </Text>
              </View>
              {item.costo ? <Text style={styles.tripMetaValue}>Stima: {formatCurrency(item.costo, currency)}</Text> : null}
              {item.note ? <Text style={styles.description}>{item.note}</Text> : null}
              <View style={styles.actionRow}>
                <ActionButton label="Pianifica" disabled={saving || migrationPending} onPress={() => startTripFromWishlist(item)} />
                <ActionButton label="Modifica" disabled={saving || migrationPending} onPress={() => startWishlist(item)} />
                <ActionButton label="Elimina" danger disabled={saving || migrationPending} onPress={() => setConfirmDelete({ type: "wish", id: item.id })} />
              </View>
              {item.link ? <Text style={styles.muted} numberOfLines={1}>{item.link}</Text> : null}
            </View>
          )) : <EmptyState title="Wishlist vuota" text="Salva i luoghi che vorresti visitare." />}
        </View>
      ) : null}

      {tab === "stats" ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Statistiche di viaggio</Text>
          <View style={styles.statGrid}>
            <SummaryCard label="Paese più visitato" value={topCountry ? `${topCountry[0]} · ${topCountry[1]}` : "—"} accent="#A5B4FC" />
            <SummaryCard label="Città più visitata" value={topCity ? `${topCity[0]} · ${topCity[1]}` : "—"} accent="#5EEAD4" />
            <SummaryCard label="Spesa media a viaggio" value={formatCurrency(averageTripSpend, currency)} accent="#FDBA74" />
            <SummaryCard label="Spesa media giornaliera" value={formatCurrency(averageDailySpend, currency)} accent="#FBBF24" />
            <SummaryCard label="Mese preferito" value={topMonth ? `${monthLabels[Number(topMonth[0]) - 1] ?? topMonth[0]} · ${topMonth[1]} viaggi` : "—"} accent="#F472B6" />
            <SummaryCard label="Anno con più viaggi" value={topYear ? `${topYear[0]} · ${topYear[1]}` : "—"} accent="#A78BFA" />
            <SummaryCard label="Paesi visitati" value={String(countriesVisited)} accent="#38BDF8" />
            <SummaryCard label="Spesa quest’anno" value={formatCurrency(thisYearTotal, currency)} accent="#5EEAD4" />
          </View>
          <View style={[styles.statsColumns, isWide && styles.statsColumnsWide]}>
            <View style={styles.statPanel}>
              <Text style={styles.sectionTitle}>Viaggi e spesa per anno</Text>
              {yearlyStats.length ? yearlyStats.map((row) => (
                <View key={row.year} style={styles.chartRow}>
                  <View style={styles.chartLabel}>
                    <Text style={styles.expenseName}>{row.year}</Text>
                    <Text style={styles.muted}>{row.count} {row.count === 1 ? "viaggio" : "viaggi"}</Text>
                  </View>
                  <View style={styles.chartTrack}>
                    <View style={[styles.chartFill, { width: `${Math.max(2, (row.spent / maxYearSpend) * 100)}%`, backgroundColor: "#8B9DF9" }]} />
                  </View>
                  <Text style={styles.expenseAmount}>{formatCurrency(row.spent, currency)}</Text>
                </View>
              )) : <Text style={styles.muted}>Nessun viaggio registrato.</Text>}
            </View>
            <View style={styles.statPanel}>
              <Text style={styles.sectionTitle}>Continenti esplorati</Text>
              {[...continentCounts.entries()].sort((a, b) => b[1] - a[1]).map(([continent, count]) => (
                <View key={continent} style={styles.chartRow}>
                  <View style={styles.chartLabel}>
                    <Text style={styles.expenseName}>{continent}</Text>
                    <Text style={styles.muted}>{count} {count === 1 ? "viaggio" : "viaggi"}</Text>
                  </View>
                  <View style={styles.chartTrack}>
                    <View style={[
                      styles.chartFill,
                      {
                        width: `${Math.max(2, (count / Math.max(1, trips.length)) * 100)}%`,
                        backgroundColor: continentColor(continent),
                      },
                    ]} />
                  </View>
                </View>
              ))}
              {!continentCounts.size ? <Text style={styles.muted}>Nessun viaggio registrato.</Text> : null}
            </View>
          </View>
          <View style={styles.statPanel}>
            <Text style={styles.sectionTitle}>Dove finiscono i soldi in viaggio</Text>
            {sortedCategoryTotals.map(([category, amount]) => (
              <View key={category} style={styles.chartRow}>
                <Text style={styles.expenseName}>
                  {EXPENSE_CATEGORIES.find(([id]) => id === category)?.[1] ?? category}
                </Text>
                <View style={styles.chartTrack}>
                  <View style={[
                    styles.chartFill,
                    { width: `${(amount / maxCategorySpend) * 100}%`, backgroundColor: categoryColor(category) },
                  ]} />
                </View>
                <Text style={styles.expenseAmount}>{formatCurrency(amount, currency)}</Text>
              </View>
            ))}
            {!sortedCategoryTotals.length ? <Text style={styles.muted}>Nessuna spesa di viaggio registrata.</Text> : null}
          </View>
        </View>
      ) : null}

      <EditorModal
        visible={tripForm !== null}
        title={tripForm?.wishlistId ? "Pianifica il viaggio" : tripForm && currentState.trips.some((trip) => trip.id === tripForm.id) ? "Modifica viaggio" : "Nuovo viaggio"}
        onClose={() => setTripForm(null)}
      >
        {tripForm ? (
          <>
            <Field label="Nome viaggio" value={tripForm.nome} onChangeText={(value) => setTripForm({ ...tripForm, nome: value })} placeholder="Es. Estate in Grecia" />
            <Field label="Destinazione / Paese" value={tripForm.paese} onChangeText={(value) => setTripForm({ ...tripForm, paese: value })} placeholder="Es. Italia o Giappone" />
            <Field label="Città" value={tripForm.citta} onChangeText={(value) => setTripForm({ ...tripForm, citta: value })} placeholder="Facoltativa" />
            <View style={styles.formRow}>
              <Field label="Latitudine" value={tripForm.lat} onChangeText={(value) => setTripForm({ ...tripForm, lat: value })} keyboardType="decimal-pad" placeholder="es. 41,90" />
              <Field label="Longitudine" value={tripForm.lon} onChangeText={(value) => setTripForm({ ...tripForm, lon: value })} keyboardType="decimal-pad" placeholder="es. 12,49" />
            </View>
            <View style={styles.formRow}>
              <Field label="Partenza (AAAA-MM-GG)" value={tripForm.partenza} onChangeText={(value) => setTripForm({ ...tripForm, partenza: value })} placeholder="2026-12-01" />
              <Field label="Ritorno (AAAA-MM-GG)" value={tripForm.ritorno} onChangeText={(value) => setTripForm({ ...tripForm, ritorno: value })} placeholder="2026-12-08" />
            </View>
            <View style={styles.formRow}>
              <Field label="Persone" value={tripForm.persone} onChangeText={(value) => setTripForm({ ...tripForm, persone: value })} keyboardType="number-pad" />
              <Field label={`Budget (${tripForm.valuta})`} value={tripForm.budget} onChangeText={(value) => setTripForm({ ...tripForm, budget: value })} keyboardType="decimal-pad" placeholder="0,00" />
            </View>
            <Field label="Copertina (URL)" value={tripForm.cover} onChangeText={(value) => setTripForm({ ...tripForm, cover: value })} placeholder="https://…" />
            <Field label="Foto album (un link per riga)" value={tripForm.foto} onChangeText={(value) => setTripForm({ ...tripForm, foto: value })} placeholder="https://…" multiline />
            <Field label="Descrizione" value={tripForm.descrizione} onChangeText={(value) => setTripForm({ ...tripForm, descrizione: value })} placeholder="Un ricordo o un programma" multiline />
            <Field label="Note" value={tripForm.note} onChangeText={(value) => setTripForm({ ...tripForm, note: value })} multiline />
            <ToggleRow
              label="Registra le spese nel bilancio principale"
              active={tripForm.syncFinanza}
              onPress={() => setTripForm({ ...tripForm, syncFinanza: !tripForm.syncFinanza })}
            />
          </>
        ) : null}
        <FormFooter
          error={formError}
          saving={saving}
          onCancel={() => setTripForm(null)}
          onSubmit={() => void submitTrip()}
          submitLabel="Salva viaggio"
        />
      </EditorModal>

      <EditorModal visible={expenseForm !== null} title={expenseForm?.id && expenses.some((expense) => expense.id === expenseForm.id) ? "Modifica spesa" : "Nuova spesa di viaggio"} onClose={() => setExpenseForm(null)}>
        {expenseForm ? (
          <>
            <Field label="Descrizione" value={expenseForm.descrizione} onChangeText={(value) => setExpenseForm({ ...expenseForm, descrizione: value })} placeholder="Es. Cena al ristorante" />
            <View style={styles.formRow}>
              <Field label="Importo" value={expenseForm.importo} onChangeText={(value) => setExpenseForm({ ...expenseForm, importo: value })} keyboardType="decimal-pad" placeholder="0,00" />
              <Field label="Data (AAAA-MM-GG)" value={expenseForm.data} onChangeText={(value) => setExpenseForm({ ...expenseForm, data: value })} placeholder="2026-12-01" />
            </View>
            <Text style={styles.fieldLabel}>Categoria</Text>
            <View style={styles.choiceRow}>
              {EXPENSE_CATEGORIES.map(([id, label, icon]) => (
                <ChoiceButton key={id} label={`${icon} ${label}`} selected={expenseForm.categoria === id} onPress={() => setExpenseForm({ ...expenseForm, categoria: id })} />
              ))}
            </View>
            <Field label="Metodo di pagamento" value={expenseForm.metodo} onChangeText={(value) => setExpenseForm({ ...expenseForm, metodo: value })} placeholder="Carta, contanti…" />
            {currentState.accounts.length ? (
              <>
                <Text style={styles.fieldLabel}>Conto</Text>
                <View style={styles.choiceRow}>
                  {currentState.accounts.map((account) => (
                    <ChoiceButton key={account.id} label={account.nome} selected={expenseForm.conto === account.id} onPress={() => setExpenseForm({ ...expenseForm, conto: account.id })} />
                  ))}
                </View>
              </>
            ) : null}
            <Field label="Link ricevuta" value={expenseForm.ricevuta} onChangeText={(value) => setExpenseForm({ ...expenseForm, ricevuta: value })} placeholder="https://…" />
            <Field label="Note" value={expenseForm.note} onChangeText={(value) => setExpenseForm({ ...expenseForm, note: value })} multiline />
          </>
        ) : null}
        <FormFooter error={formError} saving={saving} onCancel={() => setExpenseForm(null)} onSubmit={() => void submitExpense()} submitLabel="Salva spesa" />
      </EditorModal>

      <EditorModal visible={wishlistForm !== null} title={wishlistForm && currentState.wishlist.some((item) => item.id === wishlistForm.id) ? "Modifica luogo" : "Nuovo luogo da visitare"} onClose={() => setWishlistForm(null)}>
        {wishlistForm ? (
          <>
            <Field label="Nome" value={wishlistForm.nome} onChangeText={(value) => setWishlistForm({ ...wishlistForm, nome: value })} placeholder="Es. Lapponia" />
            <Field label="Paese" value={wishlistForm.paese} onChangeText={(value) => setWishlistForm({ ...wishlistForm, paese: value })} placeholder="Es. Finlandia" />
            <Field label="Città" value={wishlistForm.citta} onChangeText={(value) => setWishlistForm({ ...wishlistForm, citta: value })} />
            <View style={styles.formRow}>
              <Field label="Latitudine" value={wishlistForm.lat} onChangeText={(value) => setWishlistForm({ ...wishlistForm, lat: value })} keyboardType="decimal-pad" placeholder="es. 60,17" />
              <Field label="Longitudine" value={wishlistForm.lon} onChangeText={(value) => setWishlistForm({ ...wishlistForm, lon: value })} keyboardType="decimal-pad" placeholder="es. 24,94" />
            </View>
            <Text style={styles.fieldLabel}>Priorità</Text>
            <View style={styles.choiceRow}>
              {(["alta", "media", "bassa"] as const).map((priority) => (
                <ChoiceButton key={priority} label={priority} selected={wishlistForm.priorita === priority} onPress={() => setWishlistForm({ ...wishlistForm, priorita: priority })} />
              ))}
            </View>
            <Field label="Costo stimato" value={wishlistForm.costo} onChangeText={(value) => setWishlistForm({ ...wishlistForm, costo: value })} keyboardType="decimal-pad" placeholder="0,00" />
            <Field label="Link utile" value={wishlistForm.link} onChangeText={(value) => setWishlistForm({ ...wishlistForm, link: value })} placeholder="https://…" />
            <Field label="Foto (link)" value={wishlistForm.foto} onChangeText={(value) => setWishlistForm({ ...wishlistForm, foto: value })} placeholder="https://…" />
            <Field label="Note" value={wishlistForm.note} onChangeText={(value) => setWishlistForm({ ...wishlistForm, note: value })} multiline />
          </>
        ) : null}
        <FormFooter error={formError} saving={saving} onCancel={() => setWishlistForm(null)} onSubmit={() => void submitWishlist()} submitLabel="Salva luogo" />
      </EditorModal>

      <EditorModal visible={confirmDelete !== null} title="Conferma eliminazione" onClose={() => setConfirmDelete(null)}>
        <Text style={styles.description}>
          {confirmDelete?.type === "trip"
            ? "Eliminare questo viaggio e le relative spese? Le spese sincronizzate con il bilancio saranno rimosse insieme."
            : confirmDelete?.type === "expense"
              ? "Eliminare questa spesa? Se era sincronizzata, verrà rimossa anche dal bilancio."
              : "Rimuovere questo luogo dalla wishlist?"}
        </Text>
        <View style={styles.actionRow}>
          <ActionButton label="Annulla" disabled={saving} onPress={() => setConfirmDelete(null)} />
          <ActionButton label={saving ? "Eliminazione…" : "Elimina"} danger disabled={saving || migrationPending} onPress={() => void confirmRemoval()} />
        </View>
      </EditorModal>
      {detailTrip ? (
        <TripDetailModal
          currency={currency}
          expenses={expenses.filter((expense) => expense.tripId === detailTrip.id)}
          migrationPending={migrationPending}
          onAddExpense={() => startExpense(detailTrip)}
          onClose={() => setDetailTripId(null)}
          onDelete={() => setConfirmDelete({ type: "trip", id: detailTrip.id })}
          onEdit={() => {
            setDetailTripId(null);
            startTrip(detailTrip);
          }}
          onEditExpense={(expense) => startExpense(detailTrip, expense)}
          onRemoveExpense={(expenseId) => setConfirmDelete({ type: "expense", id: expenseId })}
          saving={saving}
          trip={detailTrip}
        />
      ) : null}
    </ScrollView>
  );
}

function TripDetailModal({
  trip,
  expenses,
  currency,
  saving,
  migrationPending,
  onClose,
  onEdit,
  onDelete,
  onAddExpense,
  onEditExpense,
  onRemoveExpense,
}: {
  trip: Trip;
  expenses: TripExpense[];
  currency: string;
  saving: boolean;
  migrationPending: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddExpense: () => void;
  onEditExpense: (expense: TripExpense) => void;
  onRemoveExpense: (expenseId: string) => void;
}) {
  const [tab, setTab] = useState<"panoramica" | "spese" | "timeline" | "album">("panoramica");
  const orderedExpenses = useMemo(
    () => [...expenses].sort((a, b) => b.data.localeCompare(a.data)),
    [expenses],
  );
  const total = expenses.reduce((sum, expense) => sum + expense.importo, 0);
  const duration = tripDayCount(trip.partenza, trip.ritorno);
  const budgetRatio = trip.budget > 0 ? total / trip.budget : 0;
  const categoryTotals = useMemo(() => {
    const totals = new Map<string, number>();
    expenses.forEach((expense) => totals.set(
      expense.categoria,
      (totals.get(expense.categoria) ?? 0) + expense.importo,
    ));
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [expenses]);
  const timeline = useMemo(() => {
    const dayCount = Math.min(duration, 60);
    return Array.from({ length: dayCount }, (_, index) => {
      const date = new Date(`${trip.partenza}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + index);
      const iso = date.toISOString().slice(0, 10);
      const dayExpenses = expenses.filter((expense) => expense.data === iso);
      return {
        iso,
        label: formatTransactionDate(iso),
        expenses: dayExpenses,
        total: dayExpenses.reduce((sum, expense) => sum + expense.importo, 0),
      };
    });
  }, [duration, expenses, trip.partenza]);

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible>
      <View style={styles.detailBackdrop}>
        <Pressable accessibilityLabel="Chiudi dettagli viaggio" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.detailCard}>
          <View style={[styles.detailHero, { borderColor: `${trip.colore}66` }]}>
            <Text style={styles.detailIcon}>{trip.icona}</Text>
            <View style={styles.tripText}>
              <Text style={styles.detailTitle} numberOfLines={1}>{trip.nome}</Text>
              <Text style={styles.muted} numberOfLines={1}>
                {[trip.citta, trip.paese].filter(Boolean).join(" · ")} ·{" "}
                {formatTransactionDate(trip.partenza)} → {formatTransactionDate(trip.ritorno)}
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          {trip.cover ? (
            <Image accessibilityLabel={`Copertina di ${trip.nome}`} source={{ uri: trip.cover }} style={styles.detailCover} />
          ) : null}
          <View style={styles.detailSummary}>
            <SummaryCard label="Speso" value={formatCurrency(total, trip.valuta || currency)} accent={budgetRatio > 1 ? "#FDA4AF" : "#F8FAFC"} />
            <SummaryCard label="Budget" value={trip.budget > 0 ? formatCurrency(trip.budget, trip.valuta || currency) : "—"} accent="#A5B4FC" />
            <SummaryCard label={`${duration} giorni · media`} value={formatCurrency(duration ? total / duration : 0, trip.valuta || currency)} accent="#5EEAD4" />
          </View>
          {trip.budget > 0 ? (
            <View style={styles.budgetProgress}>
              <View style={styles.budgetTrack}>
                <View style={[
                  styles.budgetFill,
                  {
                    width: `${Math.min(100, budgetRatio * 100)}%`,
                    backgroundColor: budgetRatio > 1 ? "#FB7185" : budgetRatio > 0.8 ? "#FBBF24" : trip.colore,
                  },
                ]} />
              </View>
              <Text style={[styles.muted, budgetRatio > 1 && styles.overBudgetText]}>
                {budgetRatio > 1
                  ? `Budget superato di ${formatCurrency(total - trip.budget, trip.valuta || currency)}`
                  : `${Math.round(budgetRatio * 100)}% usato · restano ${formatCurrency(trip.budget - total, trip.valuta || currency)}`}
              </Text>
            </View>
          ) : null}
          <View style={styles.detailTabs}>
            {([
              ["panoramica", "Panoramica"],
              ["spese", `Spese (${expenses.length})`],
              ["timeline", "Timeline"],
              ["album", `Album (${trip.foto.length})`],
            ] as const).map(([value, label]) => (
              <TabButton key={value} label={label} active={tab === value} onPress={() => setTab(value)} />
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.detailBody}>
            {tab === "panoramica" ? (
              <>
                {trip.descrizione ? <Text style={styles.description}>{trip.descrizione}</Text> : null}
                {trip.note ? <Text style={styles.muted}>{trip.note}</Text> : null}
                {categoryTotals.length ? (
                  <View style={styles.detailSection}>
                    <Text style={styles.sectionTitle}>Categorie di spesa</Text>
                    {categoryTotals.map(([category, amount]) => {
                      const label = EXPENSE_CATEGORIES.find(([id]) => id === category)?.[1] ?? category;
                      const ratio = total ? amount / total : 0;
                      return (
                        <View key={category} style={styles.categoryBreakdown}>
                          <Text style={styles.expenseName}>{label}</Text>
                          <View style={styles.budgetTrack}>
                            <View style={[styles.budgetFill, { width: `${ratio * 100}%`, backgroundColor: trip.colore }]} />
                          </View>
                          <Text style={styles.expenseAmount}>{formatCurrency(amount, trip.valuta || currency)}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : <Text style={styles.muted}>Aggiungi spese per vedere la ripartizione per categoria.</Text>}
              </>
            ) : null}
            {tab === "spese" ? (
              <View style={styles.detailSection}>
                {orderedExpenses.map((expense) => (
                  <View key={expense.id} style={styles.detailExpenseRow}>
                    <View style={styles.expenseText}>
                      <Text style={styles.expenseName}>{expense.descrizione || expense.categoria}</Text>
                      <Text style={styles.muted}>
                        {EXPENSE_CATEGORIES.find(([id]) => id === expense.categoria)?.[1] ?? expense.categoria} ·{" "}
                        {formatTransactionDate(expense.data)}
                      </Text>
                    </View>
                    <Text style={styles.expenseAmount}>{formatCurrency(expense.importo, trip.valuta || currency)}</Text>
                    <ActionButton label="Modifica" disabled={saving || migrationPending} onPress={() => onEditExpense(expense)} />
                    <ActionButton label="×" danger disabled={saving || migrationPending} onPress={() => onRemoveExpense(expense.id)} />
                  </View>
                ))}
                {!orderedExpenses.length ? <Text style={styles.muted}>Nessuna spesa registrata per questo viaggio.</Text> : null}
              </View>
            ) : null}
            {tab === "timeline" ? (
              <View style={styles.detailSection}>
                {timeline.map((day) => (
                  <View key={day.iso} style={styles.timelineRow}>
                    <View style={styles.timelineMarker} />
                    <View style={styles.expenseText}>
                      <Text style={styles.expenseName}>{day.label}</Text>
                      <Text style={styles.muted}>
                        {day.expenses.length
                          ? day.expenses.map((expense) => expense.descrizione || expense.categoria).join(" · ")
                          : "Nessuna spesa"}
                      </Text>
                    </View>
                    <Text style={styles.expenseAmount}>{formatCurrency(day.total, trip.valuta || currency)}</Text>
                  </View>
                ))}
                {!timeline.length ? <Text style={styles.muted}>Aggiungi date valide per visualizzare la timeline.</Text> : null}
              </View>
            ) : null}
            {tab === "album" ? (
              trip.foto.length ? (
                <View style={styles.photoGrid}>
                  {trip.foto.map((photo, index) => (
                    <Image
                      accessibilityLabel={`Foto ${index + 1} di ${trip.nome}`}
                      key={`${photo}-${index}`}
                      source={{ uri: photo }}
                      style={styles.albumPhoto}
                    />
                  ))}
                </View>
              ) : <Text style={styles.muted}>L’album è vuoto. Aggiungi i link alle foto modificando il viaggio.</Text>
            ) : null}
          </ScrollView>
          <View style={styles.detailActions}>
            <ActionButton label="Modifica viaggio" disabled={saving || migrationPending} onPress={onEdit} />
            <ActionButton label="Elimina viaggio" danger disabled={saving || migrationPending} onPress={onDelete} />
            <Pressable accessibilityRole="button" disabled={saving || migrationPending} onPress={onAddExpense} style={[styles.primaryButton, (saving || migrationPending) && styles.disabled]}>
              <Text style={styles.primaryButtonText}>+ Spesa</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function SummaryCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View style={styles.summaryCard}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, { color: accent }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.tabButton, active && styles.tabActive]}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.actionButton, danger && styles.dangerButton, disabled && styles.disabled]}>
      <Text style={[styles.actionText, danger && styles.dangerText]}>{label}</Text>
    </Pressable>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

function EditorModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <Pressable accessibilityLabel="Chiudi finestra" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#68758B"
        keyboardType={keyboardType ?? "default"}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

function FormFooter({
  error,
  saving,
  onCancel,
  onSubmit,
  submitLabel,
}: {
  error: string;
  saving: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
}) {
  return (
    <View style={styles.formFooter}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actionRow}>
        <ActionButton label="Annulla" disabled={saving} onPress={onCancel} />
        <Pressable accessibilityRole="button" disabled={saving} onPress={onSubmit} style={[styles.primaryButton, saving && styles.disabled]}>
          <Text style={styles.primaryButtonText}>{saving ? "Salvataggio…" : submitLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ChoiceButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}>
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ToggleRow({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: active }} onPress={onPress} style={styles.toggleRow}>
      <View style={[styles.toggle, active && styles.toggleActive]}>
        <View style={[styles.toggleKnob, active && styles.toggleKnobActive]} />
      </View>
      <Text style={styles.description}>{label}</Text>
    </Pressable>
  );
}

function tripStatus(trip: Trip): "passato" | "corso" | "futuro" {
  const today = todayISO();
  if (today < trip.partenza) return "futuro";
  if (today <= trip.ritorno) return "corso";
  return "passato";
}

function priorityOrder(priority: WishlistItem["priorita"]): number {
  return priority === "alta" ? 0 : priority === "media" ? 1 : 2;
}

function countBy<T>(items: T[], getKey: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    const key = getKey(item);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
}

function topEntry(counts: Map<string, number>): [string, number] | null {
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? null;
}

function continentColor(continent: string): string {
  return {
    Europa: "#38BDF8",
    Asia: "#FB7185",
    America: "#FBBF24",
    Africa: "#A78BFA",
    Oceania: "#F472B6",
  }[continent] ?? "#94A3B8";
}

function categoryColor(category: string): string {
  const palette = ["#38BDF8", "#A78BFA", "#FBBF24", "#F472B6", "#5EEAD4", "#94A3B8"];
  const index = EXPENSE_CATEGORIES.findIndex(([id]) => id === category);
  return palette[index >= 0 ? index : palette.length - 1];
}

function parseAmount(value: string): number {
  return Number(value.trim().replace(/\s/g, "").replace(",", "."));
}

function parseCoordinatePair(
  latitude: string,
  longitude: string,
): { valid: boolean; lat: number | null; lon: number | null } {
  const latValue = latitude.trim();
  const lonValue = longitude.trim();
  if (Boolean(latValue) !== Boolean(lonValue)) return { valid: false, lat: null, lon: null };
  if (!latValue && !lonValue) return { valid: true, lat: null, lon: null };

  const lat = Number(latValue.replace(",", "."));
  const lon = Number(lonValue.replace(",", "."));
  const valid = Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lon) && lon >= -180 && lon <= 180;
  return { valid, lat: valid ? lat : null, lon: valid ? lon : null };
}

function tripDayCount(start: string, end: string): number {
  const startDate = new Date(`${start}T12:00:00Z`);
  const endDate = new Date(`${end}T12:00:00Z`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) return 0;
  return Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
}

function daysUntil(date: string): number {
  const target = new Date(`${date}T00:00:00Z`);
  const today = new Date(`${todayISO()}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return 0;
  return Math.max(0, Math.ceil((target.getTime() - today.getTime()) / 86_400_000));
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function formatCurrency(amount: number, currency: string): string {
  try {
    return formatNativeMoney(amount, currency);
  } catch {
    return `${formatNativeMoney(amount, "EUR")} ${currency}`;
  }
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1180, alignSelf: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 36, gap: 14 },
  heading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 14 },
  headingText: { flex: 1 },
  headingActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  caption: { color: "#8694AA", fontSize: 12, marginTop: 5, lineHeight: 18 },
  primaryButton: { minHeight: 40, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 14, paddingVertical: 9 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  travelModeButton: { minHeight: 40, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "#394762", borderRadius: 10, backgroundColor: "#111A2A", paddingHorizontal: 11, paddingVertical: 8 },
  travelModeActive: { borderColor: "#27695E", backgroundColor: "#0F2A2A" },
  travelModeText: { color: "#9AA7BD", fontSize: 10, fontWeight: "700" },
  travelModeTextActive: { color: "#5EEAD4" },
  disabled: { opacity: 0.5 },
  migrationNotice: { borderWidth: 1, borderColor: "#785B23", borderRadius: 12, backgroundColor: "#352812", padding: 12 },
  migrationNoticeText: { color: "#FDE68A", fontSize: 11, lineHeight: 16 },
  tabRow: { flexDirection: "row", gap: 6, backgroundColor: "#111A2A", borderRadius: 12, padding: 4 },
  tabButton: { flex: 1, minHeight: 36, justifyContent: "center", alignItems: "center", borderRadius: 9, paddingHorizontal: 8 },
  tabActive: { backgroundColor: "#263149" },
  tabText: { color: "#8B97AD", fontSize: 11, fontWeight: "700" },
  tabTextActive: { color: "#F8FAFC" },
  summaryRow: { flexDirection: "row", gap: 8 },
  summaryCard: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: "#253148", borderRadius: 13, backgroundColor: "#0D1422", padding: 12 },
  summaryLabel: { color: "#8390A6", fontSize: 9, fontWeight: "700" },
  summaryValue: { fontSize: 17, fontWeight: "800", marginTop: 5, fontVariant: ["tabular-nums"] },
  mapLayout: { gap: 10 },
  mapLayoutWide: { flexDirection: "row", alignItems: "stretch" },
  mapWrap: { width: "100%" },
  mapWrapWide: { flex: 1.7, minWidth: 0 },
  selectedTripPanel: { gap: 9, borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 14 },
  selectedTripPanelWide: { flex: 1, minWidth: 230, justifyContent: "center" },
  selectedTripHero: { flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: 1, paddingBottom: 10 },
  selectedTripIcon: { fontSize: 22 },
  selectedTripName: { color: "#F8FAFC", fontSize: 13, fontWeight: "800" },
  upcomingHint: { color: "#5EEAD4", fontSize: 10 },
  panelStats: { flexDirection: "row", gap: 7 },
  budgetProgress: { gap: 5 },
  budgetTrack: { height: 6, overflow: "hidden", borderRadius: 4, backgroundColor: "#253148" },
  budgetFill: { height: "100%", borderRadius: 4 },
  section: { gap: 10 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { color: "#E8EDF6", fontSize: 14, fontWeight: "800" },
  muted: { color: "#8491A7", fontSize: 10, lineHeight: 15 },
  tripCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 12 },
  tripMain: { flexDirection: "row", alignItems: "center", gap: 10 },
  tripIcon: { width: 40, height: 40, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tripIconText: { fontSize: 19 },
  tripText: { flex: 1, minWidth: 0 },
  tripTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  tripName: { flex: 1, color: "#E8EDF6", fontSize: 12, fontWeight: "800" },
  status: { fontSize: 9, fontWeight: "700", borderWidth: 1, borderRadius: 20, paddingHorizontal: 7, paddingVertical: 3, overflow: "hidden" },
  statusActive: { color: "#5EEAD4", borderColor: "#27695E" },
  statusUpcoming: { color: "#A5B4FC", borderColor: "#475482" },
  statusPast: { color: "#9AA7BD", borderColor: "#394356" },
  chevron: { color: "#A5B4FC", fontSize: 20, paddingHorizontal: 5 },
  tripMeta: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10, paddingLeft: 50 },
  tripMetaValue: { color: "#AAB5C7", fontSize: 10, fontVariant: ["tabular-nums"] },
  expanded: { borderTopWidth: 1, borderTopColor: "#202B40", marginTop: 12, paddingTop: 12, gap: 10 },
  description: { color: "#C2CAD7", fontSize: 11, lineHeight: 17 },
  syncNotice: { color: "#5EEAD4", fontSize: 10 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  actionButton: { minHeight: 32, justifyContent: "center", borderWidth: 1, borderColor: "#394762", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  actionText: { color: "#C7D2FE", fontSize: 10, fontWeight: "700" },
  dangerButton: { borderColor: "#74404A" },
  dangerText: { color: "#FDA4AF" },
  expenseList: { gap: 8 },
  expenseRow: { flexDirection: "row", alignItems: "center", gap: 7, borderTopWidth: 1, borderTopColor: "#1E293B", paddingTop: 8 },
  expenseText: { flex: 1, minWidth: 0 },
  expenseName: { color: "#E2E8F0", fontSize: 10, fontWeight: "700" },
  expenseAmount: { color: "#F8FAFC", fontSize: 10, fontVariant: ["tabular-nums"] },
  wishCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 14, gap: 9 },
  wishHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  priority: { fontSize: 9, fontWeight: "800", textTransform: "capitalize", borderWidth: 1, borderRadius: 18, paddingHorizontal: 8, paddingVertical: 4, overflow: "hidden" },
  priorityHigh: { color: "#FDA4AF", borderColor: "#74404A" },
  priorityMedium: { color: "#FBBF24", borderColor: "#785B23" },
  priorityLow: { color: "#9AA7BD", borderColor: "#394356" },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statsColumns: { gap: 10 },
  statsColumnsWide: { flexDirection: "row", alignItems: "stretch" },
  statPanel: { gap: 10, borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 14 },
  chartRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  chartLabel: { width: 92 },
  chartTrack: { flex: 1, height: 7, overflow: "hidden", borderRadius: 4, backgroundColor: "#253148" },
  chartFill: { height: "100%", borderRadius: 4 },
  emptyCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 15, backgroundColor: "#0D1422", padding: 18, gap: 6 },
  emptyTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "800" },
  modalBackdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.72)", padding: 18 },
  modalCard: { width: "100%", maxWidth: 560, maxHeight: "92%", borderWidth: 1, borderColor: "#33415A", borderRadius: 18, backgroundColor: "#111A2A", padding: 16 },
  modalTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800", marginBottom: 12 },
  modalContent: { gap: 11, paddingBottom: 4 },
  field: { flex: 1, gap: 5 },
  fieldLabel: { color: "#AAB5C7", fontSize: 9, fontWeight: "800" },
  input: { minHeight: 40, borderWidth: 1, borderColor: "#33415A", borderRadius: 9, color: "#F8FAFC", fontSize: 11, paddingHorizontal: 11 },
  multiline: { minHeight: 72, paddingTop: 10 },
  formRow: { flexDirection: "row", gap: 9 },
  formFooter: { gap: 8, marginTop: 5 },
  error: { color: "#FDA4AF", fontSize: 10, lineHeight: 15 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: { borderWidth: 1, borderColor: "#33415A", borderRadius: 18, paddingHorizontal: 9, paddingVertical: 6 },
  choiceSelected: { borderColor: "#A5B4FC", backgroundColor: "#A5B4FC22" },
  choiceText: { color: "#9AA7BD", fontSize: 9, fontWeight: "600" },
  choiceTextSelected: { color: "#E0E7FF" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  toggle: { width: 38, height: 22, borderRadius: 11, backgroundColor: "#334155", justifyContent: "center", padding: 2 },
  toggleActive: { backgroundColor: "#6366F1" },
  toggleKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#F8FAFC" },
  toggleKnobActive: { alignSelf: "flex-end" },
  detailBackdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.78)", padding: 14 },
  detailCard: { width: "100%", maxWidth: 760, maxHeight: "94%", borderWidth: 1, borderColor: "#33415A", borderRadius: 20, backgroundColor: "#0D1422", padding: 16, gap: 12 },
  detailHero: { flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, paddingBottom: 10 },
  detailIcon: { fontSize: 24 },
  detailTitle: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
  closeButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#202B40" },
  closeText: { color: "#CBD5E1", fontSize: 21 },
  detailCover: { width: "100%", height: 140, borderRadius: 12, backgroundColor: "#1E293B" },
  detailSummary: { flexDirection: "row", gap: 7 },
  overBudgetText: { color: "#FDA4AF" },
  detailTabs: { flexDirection: "row", gap: 3, borderRadius: 11, backgroundColor: "#111A2A", padding: 3 },
  detailBody: { gap: 12, paddingVertical: 4 },
  detailSection: { gap: 9 },
  categoryBreakdown: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailExpenseRow: { flexDirection: "row", alignItems: "center", gap: 7, borderBottomWidth: 1, borderBottomColor: "#202B40", paddingBottom: 8 },
  timelineRow: { flexDirection: "row", alignItems: "center", gap: 9, borderLeftWidth: 1, borderLeftColor: "#475482", paddingLeft: 10, paddingVertical: 4 },
  timelineMarker: { position: "absolute", left: -4, width: 7, height: 7, borderRadius: 4, backgroundColor: "#A5B4FC" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  albumPhoto: { width: "31%", aspectRatio: 1, borderRadius: 10, backgroundColor: "#1E293B" },
  detailActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 7, borderTopWidth: 1, borderTopColor: "#202B40", paddingTop: 10 },
});
