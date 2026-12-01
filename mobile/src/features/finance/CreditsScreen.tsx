import { useMemo, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ReactNode } from "react";
import { ChevronDown, Mail, Plus, Trash2, UserRound } from "lucide-react-native";
import { useFinance } from "./FinanceProvider";
import {
  createCreditId,
  type Account,
  type Credit,
  type Transaction,
} from "./model";
import {
  currencyForState,
  formatMoney,
  formatTransactionDate,
  todayISO,
} from "./format";

type CreditDraft = {
  id: string | null;
  people: CreditPersonDraft[];
  amountMode: "individual" | "equal";
  totalAmount: string;
  descrizione: string;
  scadenza: string;
  note: string;
  movimentoId: string | null;
  contoRimborso: string | null;
};

type CreditPersonDraft = {
  id: string;
  persona: string;
  importo: string;
  email: string;
  manualAmount: boolean;
};

type CreditSplit = {
  amounts: number[];
  automaticCount: number;
  unallocatedCents: number;
  remainingCents: number;
};

type CollectionDraft = {
  credit: Credit;
  importo: string;
  data: string;
  conto: string;
};

export function CreditsScreen() {
  const {
    state,
    saving,
    pendingMigrations,
    saveCredits,
    removeCredit,
    collectCredit,
  } = useFinance();
  const [editor, setEditor] = useState<CreditDraft | null>(null);
  const [collection, setCollection] = useState<CollectionDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openCreditsOpen, setOpenCreditsOpen] = useState(true);
  const [archivedCreditsOpen, setArchivedCreditsOpen] = useState(false);
  const [actionError, setActionError] = useState("");

  const credits = useMemo(
    () => [...(state?.credits ?? [])].sort((left, right) =>
      (left.scadenza ?? "9999-12-31").localeCompare(right.scadenza ?? "9999-12-31"),
    ),
    [state?.credits],
  );
  const expenses = useMemo(
    () => (state?.transactions ?? []).filter((transaction) =>
      transaction.tipo === "spesa" && !transaction.deletedAt,
    ),
    [state?.transactions],
  );

  if (!state) return null;

  const currentState = state;
  const currency = currencyForState(currentState);
  const migrationPending = pendingMigrations.includes("20261130143000");
  const openCredits = credits.filter((credit) => credit.importo > credit.riscosso);
  const archivedCredits = credits.filter((credit) => credit.importo <= credit.riscosso);
  const outstanding = credits.reduce(
    (sum, credit) => sum + Math.max(0, credit.importo - credit.riscosso),
    0,
  );
  const collected = credits.reduce((sum, credit) => sum + credit.riscosso, 0);
  const personSummaries = Array.from(
    openCredits.reduce((byPerson, credit) => {
      const name = credit.persona.trim();
      const key = name.toLocaleLowerCase("it-IT");
      const current = byPerson.get(key) ?? { name, amount: 0, count: 0 };
      current.amount += Math.max(0, credit.importo - credit.riscosso);
      current.count += 1;
      byPerson.set(key, current);
      return byPerson;
    }, new Map<string, { name: string; amount: number; count: number }>()),
  ).map(([, summary]) => summary).sort(
    (left, right) => right.amount - left.amount || left.name.localeCompare(right.name, "it-IT"),
  );
  const editorSplit = editor?.amountMode === "equal"
    ? calculateAmountSplit(editor.totalAmount, editor.people)
    : null;

  function startNewCredit(): void {
    setFormError("");
    setEditor({
      id: null,
      people: [{ id: createCreditId(), persona: "", importo: "", email: "", manualAmount: false }],
      amountMode: "individual",
      totalAmount: "",
      descrizione: "",
      scadenza: "",
      note: "",
      movimentoId: null,
      contoRimborso: currentState.accounts.find((account) => account.iban.trim())?.id ?? null,
    });
  }

  function startEditCredit(credit: Credit): void {
    setFormError("");
    setEditor({
      id: credit.id,
      people: [{
        id: credit.id,
        persona: credit.persona,
        importo: String(credit.importo),
        email: credit.email,
        manualAmount: false,
      }],
      amountMode: "individual",
      totalAmount: "",
      descrizione: credit.descrizione,
      scadenza: credit.scadenza ?? "",
      note: credit.note,
      movimentoId: credit.movimentoId,
      contoRimborso: credit.contoRimborso,
    });
  }

  async function submitCredit(): Promise<void> {
    if (!editor) return;
    if (!editor.people.length || editor.people.some((person) => !person.persona.trim())) {
      setFormError("Inserisci il nome di ogni persona.");
      return;
    }
    const amounts = editor.amountMode === "equal"
      ? editorSplit?.amounts ?? []
      : editor.people.map((person) => Number(person.importo.trim().replace(",", ".")));
    if (
      amounts.length !== editor.people.length ||
      amounts.some((amount) => !Number.isFinite(amount) || amount <= 0)
    ) {
      setFormError("Ogni persona deve avere un importo maggiore di zero.");
      return;
    }
    if (
      editor.amountMode === "equal" &&
      editorSplit &&
      (editorSplit.unallocatedCents !== 0 ||
        editorSplit.amounts.some((amount) => amount < 0.01) ||
        (editorSplit.automaticCount > 0 && editorSplit.remainingCents < editorSplit.automaticCount))
    ) {
      setFormError("Il totale non è ripartito interamente. Controlla le quote manuali.");
      return;
    }
    if (editor.scadenza && !isValidDate(editor.scadenza)) {
      setFormError("Inserisci una scadenza valida nel formato AAAA-MM-GG.");
      return;
    }
    const existing = currentState.credits.find((credit) => credit.id === editor.id);
    if (
      existing?.riscosso &&
      existing.movimentoId !== editor.movimentoId
    ) {
      setFormError("Non puoi cambiare la spesa collegata dopo aver registrato rimborsi.");
      return;
    }
    const creditsToSave: Credit[] = editor.people.map((person, index) => {
      const current = editor.id && index === 0
        ? currentState.credits.find((credit) => credit.id === editor.id)
        : undefined;
      return {
        ...(current ?? {}),
        id: current?.id ?? person.id,
        persona: person.persona.trim(),
        importo: amounts[index],
        riscosso: current?.riscosso ?? 0,
        descrizione: editor.descrizione.trim(),
        scadenza: editor.scadenza || null,
        note: editor.note.trim(),
        movimentoId: editor.movimentoId,
        email: person.email.trim(),
        contoRimborso: editor.contoRimborso,
      };
    });
    setFormError("");
    if (await saveCredits(creditsToSave)) setEditor(null);
  }

  function changeAmountMode(mode: "individual" | "equal"): void {
    if (!editor || editor.id || editor.amountMode === mode) return;
    if (mode === "equal") {
      const total = editor.people.reduce(
        (sum, person) => {
          const amount = parseAmount(person.importo);
          return sum + (Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100)) : 0);
        },
        0,
      );
      setEditor({
        ...editor,
        amountMode: mode,
        totalAmount: total ? (total / 100).toFixed(2) : "",
        people: editor.people.map((person) => ({ ...person, manualAmount: false })),
      });
      return;
    }
    const split = calculateAmountSplit(editor.totalAmount, editor.people);
    setEditor({
      ...editor,
      amountMode: mode,
      people: editor.people.map((person, index) => ({
        ...person,
        importo: split.amounts[index].toFixed(2),
        manualAmount: false,
      })),
    });
  }

  function startCollection(credit: Credit): void {
    setCollectionError("");
    if (
      credit.movimentoId &&
      !expenses.some((transaction) => transaction.id === credit.movimentoId)
    ) {
      setActionError("Il movimento collegato non è disponibile: modifica il credito prima di registrare il rimborso.");
      return;
    }
    setActionError("");
    setCollection({
      credit,
      importo: Math.max(0, credit.importo - credit.riscosso).toFixed(2),
      data: todayISO(),
      conto: credit.contoRimborso && currentState.accounts.some((account) => account.id === credit.contoRimborso)
        ? credit.contoRimborso
        : currentState.accounts[0]?.id ?? "",
    });
  }

  async function prepareReminder(credit: Credit): Promise<void> {
    const remaining = Math.max(0, credit.importo - credit.riscosso);
    const reimbursementAccount = currentState.accounts.find(
      (account) => account.id === credit.contoRimborso && account.iban.trim(),
    ) ?? currentState.accounts.find((account) => account.iban.trim());
    if (!credit.email.trim() || !reimbursementAccount || remaining <= 0) return;
    const subject = `Promemoria rimborso${credit.descrizione ? ` · ${credit.descrizione}` : ""}`;
    const body = [
      `Ciao ${credit.persona},`,
      "",
      `ti scrivo per ricordarti l'importo ancora da rimborsare${credit.descrizione ? ` per ${credit.descrizione}` : ""}: ${formatMoney(remaining, currency)}.`,
      "",
      `Puoi effettuare il bonifico a questo IBAN: ${reimbursementAccount.iban}`,
      "",
      "Grazie!",
    ].join("\n");
    const url = `mailto:${encodeURIComponent(credit.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
      setActionError("");
    } catch (error) {
      setActionError(
        error instanceof Error
          ? `Impossibile aprire l'app email: ${error.message}`
          : "Impossibile aprire l'app email.",
      );
    }
  }

  async function submitCollection(): Promise<void> {
    if (!collection) return;
    const amount = Number(collection.importo.trim().replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setCollectionError("Inserisci un importo maggiore di zero.");
      return;
    }
    if (!isValidDate(collection.data)) {
      setCollectionError("Inserisci una data valida nel formato AAAA-MM-GG.");
      return;
    }
    if (!collection.credit.movimentoId && !collection.conto) {
      setCollectionError("Aggiungi un conto prima di registrare il rimborso.");
      return;
    }
    setCollectionError("");
    if (await collectCredit(
      collection.credit,
      amount,
      collection.data,
      collection.credit.movimentoId ? null : collection.conto,
    )) {
      setCollection(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>SOLDI DA RICEVERE</Text>
          <Text style={styles.title}>Crediti</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={saving || migrationPending}
          onPress={startNewCredit}
          style={[styles.primaryButton, (saving || migrationPending) && styles.disabled]}
        >
          <Text style={styles.primaryButtonText}>Nuovo</Text>
        </Pressable>
      </View>

      {migrationPending ? (
        <View style={styles.migrationNotice}>
          <Text style={styles.migrationNoticeText}>
            I crediti esistenti restano visibili, ma le modifiche richiedono l’aggiornamento del database Supabase.
          </Text>
        </View>
      ) : null}
      {actionError ? <Text accessibilityRole="alert" style={styles.errorText}>{actionError}</Text> : null}

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Ancora da ricevere</Text>
          <Text style={styles.outstanding}>{formatMoney(outstanding, currency)}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Già ricevuti</Text>
          <Text style={styles.collected}>{formatMoney(collected, currency)}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Totale aperto per persona</Text>
        {personSummaries.length ? personSummaries.map((person) => (
          <View key={person.name.toLocaleLowerCase("it-IT")} style={styles.personRow}>
            <View style={styles.personInfo}>
              <Text style={styles.personName}>{person.name}</Text>
              <Text style={styles.muted}>
                {person.count} {person.count === 1 ? "credito aperto" : "crediti aperti"}
              </Text>
            </View>
            <Text style={styles.outstanding}>{formatMoney(person.amount, currency)}</Text>
          </View>
        )) : (
          <Text style={styles.emptyText}>Non ci sono crediti aperti.</Text>
        )}
      </View>

      <CreditList
        title="Crediti aperti"
        credits={openCredits}
        currency={currency}
        saving={saving || migrationPending}
        confirmDeleteId={confirmDeleteId}
        accounts={currentState.accounts}
        transactions={expenses}
        expanded={openCreditsOpen}
        onToggle={() => setOpenCreditsOpen((open) => !open)}
        onCollect={startCollection}
        onReminder={(credit) => void prepareReminder(credit)}
        onEdit={startEditCredit}
        onDelete={(credit) => setConfirmDeleteId(credit.id)}
        onConfirmDelete={(credit) => void removeCredit(credit.id).then((removed) => {
          if (removed) setConfirmDeleteId(null);
        })}
        onCancelDelete={() => setConfirmDeleteId(null)}
      />
      <CreditList
        title="Crediti archiviati"
        credits={archivedCredits}
        currency={currency}
        saving={saving || migrationPending}
        confirmDeleteId={confirmDeleteId}
        accounts={currentState.accounts}
        transactions={expenses}
        expanded={archivedCreditsOpen}
        onToggle={() => setArchivedCreditsOpen((open) => !open)}
        onCollect={startCollection}
        onReminder={(credit) => void prepareReminder(credit)}
        onEdit={startEditCredit}
        onDelete={(credit) => setConfirmDeleteId(credit.id)}
        onConfirmDelete={(credit) => void removeCredit(credit.id).then((removed) => {
          if (removed) setConfirmDeleteId(null);
        })}
        onCancelDelete={() => setConfirmDeleteId(null)}
      />

      {editor ? (
        <Modal animationType="fade" transparent visible onRequestClose={() => setEditor(null)}>
          <View style={styles.modalBackdrop}>
            <Pressable accessibilityLabel="Chiudi finestra" onPress={() => setEditor(null)} style={StyleSheet.absoluteFill} />
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.formCard}>
                <View style={styles.formHeading}>
                  <Text style={styles.sectionTitle}>
                    {editor.id ? "Modifica credito" : editor.people.length > 1 ? "Nuovi crediti" : "Nuovo credito"}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => setEditor(null)}>
                    <Text style={styles.actionText}>Chiudi</Text>
                  </Pressable>
                </View>
                {!editor.id ? (
                  <View style={styles.amountModeRow}>
                    {([
                      { value: "individual", label: "Importo per persona" },
                      { value: "equal", label: "Dividi il totale" },
                    ] as const).map((mode) => (
                      <Pressable
                        key={mode.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected: editor.amountMode === mode.value }}
                        onPress={() => changeAmountMode(mode.value)}
                        style={[styles.amountMode, editor.amountMode === mode.value && styles.amountModeActive]}
                      >
                        <Text style={[styles.amountModeText, editor.amountMode === mode.value && styles.amountModeTextActive]}>
                          {mode.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {!editor.id && editor.amountMode === "equal" ? (
                  <>
                    <Field
                      label={`Importo totale ${currency}`}
                      value={editor.totalAmount}
                      placeholder="0,00"
                      keyboardType="decimal-pad"
                      onChangeText={(totalAmount) => setEditor({ ...editor, totalAmount })}
                    />
                    <Text style={styles.helperText}>
                      Le quote automatiche si dividono il residuo; i centesimi vengono distribuiti per mantenere il totale esatto.
                    </Text>
                  </>
                ) : null}
                {editor.people.map((person, index) => {
                  const personAmount = editor.amountMode === "equal" && !person.manualAmount
                    ? editorSplit?.amounts[index]?.toFixed(2) ?? ""
                    : person.importo;
                  return (
                    <View key={person.id} style={styles.personDraftCard}>
                      <View style={styles.formHeading}>
                        <Text style={styles.fieldLabel}>Persona {index + 1}</Text>
                        {!editor.id && editor.people.length > 1 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Rimuovi ${person.persona || "persona"}`}
                            onPress={() => setEditor({
                              ...editor,
                              people: editor.people.filter((entry) => entry.id !== person.id),
                            })}
                          >
                            <Trash2 size={16} color="#FDA4AF" />
                          </Pressable>
                        ) : null}
                      </View>
                      <Field
                        label="Nome"
                        value={person.persona}
                        placeholder="Es. Marco"
                        onChangeText={(persona) => setEditor((current) => current && updateCreditPersonDraft(current, person.id, { persona }))}
                      />
                      <View style={styles.personAmountHeader}>
                        <Text style={styles.fieldLabel}>
                          {editor.amountMode === "equal" && !person.manualAmount ? "Quota automatica" : "Importo €"}
                        </Text>
                        {!editor.id && editor.amountMode === "equal" && person.manualAmount ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setEditor((current) => current && updateCreditPersonDraft(current, person.id, { manualAmount: false }))}
                          >
                            <Text style={styles.resetAmount}>Reset quota</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Field
                        label=""
                        value={personAmount}
                        placeholder="0,00"
                        keyboardType="decimal-pad"
                        onChangeText={(importo) => setEditor((current) => current && updateCreditPersonDraft(
                          current,
                          person.id,
                          {
                            importo,
                            ...(current.amountMode === "equal" ? { manualAmount: true } : {}),
                          },
                        ))}
                      />
                      <Field
                        label="Email (facoltativa)"
                        value={person.email}
                        placeholder="nome@esempio.it"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        onChangeText={(email) => setEditor((current) => current && updateCreditPersonDraft(current, person.id, { email }))}
                      />
                    </View>
                  );
                })}
                {!editor.id ? (
                  <ActionButton
                    label="Aggiungi persona"
                    icon={<Plus size={14} color="#C7D2E2" />}
                    onPress={() => setEditor({
                      ...editor,
                      people: [
                        ...editor.people,
                        { id: createCreditId(), persona: "", importo: "", email: "", manualAmount: false },
                      ],
                    })}
                  />
                ) : null}
                {!editor.id && editor.amountMode === "equal" && editorSplit && editorSplit.unallocatedCents !== 0 ? (
                  <Text style={styles.errorText}>
                    {editorSplit.unallocatedCents < 0
                      ? `Le quote manuali superano il totale di ${formatMoney(-editorSplit.unallocatedCents / 100, currency)}.`
                      : `Restano ${formatMoney(editorSplit.unallocatedCents / 100, currency)} da assegnare.`}
                  </Text>
                ) : null}
                <Field
                  label="Motivo"
                  value={editor.descrizione}
                  placeholder="Es. Cena, viaggio, prestito"
                  onChangeText={(descrizione) => setEditor({ ...editor, descrizione })}
                />
                <Field
                  label="Scadenza (facoltativa)"
                  value={editor.scadenza}
                  placeholder="AAAA-MM-GG"
                  onChangeText={(scadenza) => setEditor({ ...editor, scadenza })}
                />
                <Field
                  label="Note (facoltative)"
                  value={editor.note}
                  placeholder="Aggiungi un dettaglio"
                  onChangeText={(note) => setEditor({ ...editor, note })}
                />

                <Text style={styles.fieldLabel}>Conto per il rimborso</Text>
                <View style={styles.choiceList}>
                  <Choice
                    label="Nessun conto selezionato"
                    selected={!editor.contoRimborso}
                    onPress={() => setEditor({ ...editor, contoRimborso: null })}
                  />
                  {currentState.accounts.filter((account) => account.iban.trim()).map((account) => (
                    <Choice
                      key={account.id}
                      label={`${account.nome} · ${account.iban}`}
                      selected={editor.contoRimborso === account.id}
                      onPress={() => setEditor({ ...editor, contoRimborso: account.id })}
                    />
                  ))}
                </View>
                {!currentState.accounts.some((account) => account.iban.trim()) ? (
                  <Text style={styles.helperText}>Inserisci prima un IBAN nelle impostazioni di un conto per includerlo nell’email.</Text>
                ) : null}

                <Text style={styles.fieldLabel}>Collega a una spesa (facoltativo)</Text>
                <View style={styles.choiceList}>
                  <Choice
                    label="Nessuna spesa collegata"
                    selected={!editor.movimentoId}
                    disabled={Boolean(state.credits.find((credit) => credit.id === editor.id)?.riscosso)}
                    onPress={() => setEditor({ ...editor, movimentoId: null })}
                  />
                  {expenses.map((transaction) => (
                    <Choice
                      key={transaction.id}
                      label={`${formatTransactionDate(transaction.data)} · ${transaction.note || "Spesa"} · ${formatMoney(transaction.importo, currency)}`}
                      selected={editor.movimentoId === transaction.id}
                      disabled={Boolean(state.credits.find((credit) => credit.id === editor.id)?.riscosso)}
                      onPress={() => setEditor({ ...editor, movimentoId: transaction.id })}
                    />
                  ))}
                </View>
                {editor.movimentoId ? (
                  <Text style={styles.helperText}>
                    I rimborsi ridurranno la spesa collegata; l’eventuale eccedenza verrà registrata come entrata.
                  </Text>
                ) : null}
                {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
                <View style={styles.actions}>
                  <ActionButton label="Annulla" disabled={saving} onPress={() => setEditor(null)} />
                  <ActionButton label={saving ? "Salvataggio…" : "Salva"} primary disabled={saving || migrationPending} onPress={() => void submitCredit()} />
                </View>
              </View>
            </ScrollView>
          </View>
        </Modal>
      ) : null}

      {collection ? (
        <Modal animationType="fade" transparent visible onRequestClose={() => setCollection(null)}>
          <View style={styles.modalBackdrop}>
            <Pressable accessibilityLabel="Chiudi finestra" onPress={() => setCollection(null)} style={StyleSheet.absoluteFill} />
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.formCard}>
                <View style={styles.formHeading}>
                  <Text style={styles.sectionTitle}>Rimborso da {collection.credit.persona}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setCollection(null)}>
                    <Text style={styles.actionText}>Chiudi</Text>
                  </Pressable>
                </View>
                <Text style={styles.helperText}>
                  Residuo da ricevere: {formatMoney(
                    Math.max(0, collection.credit.importo - collection.credit.riscosso),
                    currency,
                  )}
                </Text>
                <Field
                  label="Importo ricevuto €"
                  value={collection.importo}
                  keyboardType="decimal-pad"
                  onChangeText={(importo) => setCollection({ ...collection, importo })}
                />
                <Field
                  label="Data"
                  value={collection.data}
                  placeholder="AAAA-MM-GG"
                  onChangeText={(data) => setCollection({ ...collection, data })}
                />
                {collection.credit.movimentoId ? (
                  <Text style={styles.helperText}>
                    Il rimborso ridurrà la spesa collegata; l’eventuale eccedenza sarà registrata come entrata.
                  </Text>
                ) : state.accounts.length ? (
                  <>
                    <Text style={styles.fieldLabel}>Accredita su</Text>
                    <View style={styles.choiceList}>
                      {state.accounts.map((account) => (
                        <Choice
                          key={account.id}
                          label={account.nome}
                          selected={collection.conto === account.id}
                          onPress={() => setCollection({ ...collection, conto: account.id })}
                        />
                      ))}
                    </View>
                  </>
                ) : (
                  <Text style={styles.helperText}>
                    Aggiungi un conto prima di registrare il rimborso nei movimenti.
                  </Text>
                )}
                {collectionError ? <Text style={styles.errorText}>{collectionError}</Text> : null}
                <View style={styles.actions}>
                  <ActionButton label="Annulla" disabled={saving} onPress={() => setCollection(null)} />
                  <ActionButton
                    label={saving ? "Registrazione…" : "Registra"}
                    primary
                    disabled={saving || migrationPending || (!collection.credit.movimentoId && !state.accounts.length)}
                    onPress={() => void submitCollection()}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </Modal>
      ) : null}
    </ScrollView>
  );
}

function CreditList({
  title,
  credits,
  currency,
  saving,
  confirmDeleteId,
  accounts,
  transactions,
  expanded,
  onToggle,
  onCollect,
  onReminder,
  onEdit,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
}: {
  title: string;
  credits: Credit[];
  currency: string;
  saving: boolean;
  confirmDeleteId: string | null;
  accounts: Account[];
  transactions: Transaction[];
  expanded: boolean;
  onToggle: () => void;
  onCollect: (credit: Credit) => void;
  onReminder: (credit: Credit) => void;
  onEdit: (credit: Credit) => void;
  onDelete: (credit: Credit) => void;
  onConfirmDelete: (credit: Credit) => void;
  onCancelDelete: () => void;
}) {
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.sectionHeading}
      >
        <Text style={styles.sectionTitle}>{title}</Text>
        <View style={styles.sectionHeadingRight}>
          <Text style={[styles.countBadge, title === "Crediti aperti" ? styles.openBadge : styles.paidBadge]}>
            {credits.length}
          </Text>
          <ChevronDown size={16} color="#8996AC" style={expanded ? styles.chevronExpanded : undefined} />
        </View>
      </Pressable>
      {expanded && credits.length ? credits.map((credit) => {
        const remaining = Math.max(0, credit.importo - credit.riscosso);
        const excessReceived = Math.max(0, credit.riscosso - credit.importo);
        const overdue = remaining > 0 && Boolean(credit.scadenza && credit.scadenza < todayISO());
        const linkedTransaction = credit.movimentoId
          ? transactions.find((transaction) => transaction.id === credit.movimentoId) ?? null
          : null;
        const reimbursementAccount = accounts.find(
          (account) => account.id === credit.contoRimborso && account.iban.trim(),
        ) ?? accounts.find((account) => account.iban.trim());
        const canSendReminder = Boolean(credit.email.trim() && reimbursementAccount?.iban.trim() && remaining > 0);
        const canCollect = (!credit.movimentoId || Boolean(linkedTransaction)) &&
          (remaining > 0 || Boolean(credit.movimentoId));
        return (
          <View key={credit.id} style={styles.creditCard}>
            <View style={styles.creditHeading}>
              <View style={styles.personInfo}>
                <View style={styles.personHeading}>
                  <UserRound size={15} color="#FDE68A" />
                  <Text numberOfLines={1} style={styles.personName}>{credit.persona}</Text>
                </View>
                <Text numberOfLines={1} style={styles.muted}>
                  {credit.descrizione || "Credito personale"}
                </Text>
              </View>
              <Text style={[styles.badge, remaining ? styles.openBadge : styles.paidBadge]}>
                {remaining ? "Aperto" : "Saldato"}
              </Text>
            </View>
            <View style={styles.amountRow}>
              <View>
                <Text style={styles.muted}>
                  {excessReceived ? "Eccedenza ricevuta" : remaining ? "Da ricevere" : "Ricevuto"}
                </Text>
                <Text style={[styles.creditAmount, !remaining && styles.collected]}>
                  {formatMoney(excessReceived || remaining || credit.riscosso, currency)}
                </Text>
              </View>
              <Text style={styles.amountDetails}>
                Totale {formatMoney(credit.importo, currency)}{"\n"}
                Ricevuto {formatMoney(credit.riscosso, currency)}
              </Text>
            </View>
            {credit.scadenza ? (
              <Text style={[styles.muted, overdue && styles.overdue]}>
                Scadenza · {formatTransactionDate(credit.scadenza)}
              </Text>
            ) : null}
            {credit.note ? <Text style={styles.note}>{credit.note}</Text> : null}
            {credit.email ? <Text style={styles.muted}>{credit.email}</Text> : null}
            {credit.movimentoId ? (
              <Text style={[styles.linkedLabel, !linkedTransaction && styles.overdue]}>
                {linkedTransaction
                  ? `Movimento · ${linkedTransaction.note || "Spesa collegata"}`
                  : "Movimento non disponibile"}
              </Text>
            ) : null}
            <View style={styles.actions}>
              {canCollect ? (
                <ActionButton label="Registra rimborso" disabled={saving} onPress={() => onCollect(credit)} />
              ) : null}
              {canSendReminder ? (
                <ActionButton
                  label="Prepara email"
                  disabled={saving}
                  onPress={() => onReminder(credit)}
                  icon={<Mail size={13} color="#C7D2E2" />}
                />
              ) : credit.email && remaining > 0 ? (
                <Text style={styles.helperText}>Aggiungi un IBAN ai conti per preparare l’email.</Text>
              ) : null}
              <ActionButton label="Modifica" disabled={saving} onPress={() => onEdit(credit)} />
              {confirmDeleteId === credit.id ? (
                <>
                  <ActionButton label="Conferma eliminazione" danger disabled={saving} onPress={() => onConfirmDelete(credit)} />
                  <ActionButton label="Annulla" disabled={saving} onPress={onCancelDelete} />
                </>
              ) : (
                <ActionButton label="Elimina" danger disabled={saving} onPress={() => onDelete(credit)} />
              )}
            </View>
          </View>
        );
      }) : expanded ? (
        <Text style={styles.emptyText}>
          {title === "Crediti aperti" ? "Non ci sono crediti aperti." : "Non ci sono crediti archiviati."}
        </Text>
      ) : null}
    </View>
  );
}

function Field({
  label,
  value,
  placeholder,
  keyboardType,
  autoCapitalize,
  onChangeText,
}: {
  label?: string;
  value: string;
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad" | "email-address";
  autoCapitalize?: "none" | "sentences";
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <TextInput
        autoCapitalize={autoCapitalize ?? "sentences"}
        keyboardType={keyboardType ?? "default"}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#68758B"
        style={styles.input}
        value={value}
      />
    </View>
  );
}

function Choice({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected, disabled && styles.disabled]}
    >
      <Text numberOfLines={1} style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  icon,
  primary,
  danger,
  disabled,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.actionButton,
        primary && styles.actionPrimary,
        danger && styles.actionDanger,
        disabled && styles.disabled,
      ]}
    >
      {icon}
      <Text style={[styles.actionText, primary && styles.actionPrimaryText, danger && styles.actionDangerText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function updateCreditPersonDraft(
  draft: CreditDraft,
  personId: string,
  patch: Partial<CreditPersonDraft>,
): CreditDraft {
  return {
    ...draft,
    people: draft.people.map((person) =>
      person.id === personId ? { ...person, ...patch } : person,
    ),
  };
}

function calculateAmountSplit(total: string, people: CreditPersonDraft[]): CreditSplit {
  const parsedTotal = parseAmount(total);
  const totalCents = Number.isFinite(parsedTotal) ? Math.round(parsedTotal * 100) : 0;
  const amounts = people.map((person) => {
    if (!person.manualAmount) return 0;
    const amount = parseAmount(person.importo);
    return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
  });
  const automaticIndexes = people.reduce<number[]>((indexes, person, index) => {
    if (!person.manualAmount) indexes.push(index);
    return indexes;
  }, []);
  const manualTotal = amounts.reduce((sum, amount) => sum + amount, 0);
  const remainingCents = totalCents - manualTotal;
  if (automaticIndexes.length && remainingCents >= 0) {
    const baseCents = Math.floor(remainingCents / automaticIndexes.length);
    const extraCents = remainingCents % automaticIndexes.length;
    automaticIndexes.forEach((index, order) => {
      amounts[index] = baseCents + (order < extraCents ? 1 : 0);
    });
  }
  return {
    amounts: amounts.map((amount) => amount / 100),
    automaticCount: automaticIndexes.length,
    unallocatedCents: totalCents - amounts.reduce((sum, amount) => sum + amount, 0),
    remainingCents,
  };
}

function parseAmount(value: string): number {
  return Number(value.trim().replace(/\s/g, "").replace(",", "."));
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1180, alignSelf: "center", paddingBottom: 36, gap: 14 },
  heading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  primaryButton: { minHeight: 40, justifyContent: "center", borderRadius: 10, backgroundColor: "#A5B4FC", paddingHorizontal: 15 },
  primaryButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  summaryRow: { flexDirection: "row", gap: 10 },
  summaryCard: { flex: 1, borderWidth: 1, borderColor: "#253148", borderRadius: 13, backgroundColor: "#0D1422", padding: 13 },
  summaryLabel: { color: "#8694AA", fontSize: 10 },
  outstanding: { color: "#FDE68A", fontSize: 15, fontWeight: "800", marginTop: 5, fontVariant: ["tabular-nums"] },
  collected: { color: "#6EE7B7", fontSize: 15, fontWeight: "800", marginTop: 5, fontVariant: ["tabular-nums"] },
  section: { gap: 9 },
  sectionTitle: { color: "#E8EDF6", fontSize: 13, fontWeight: "800" },
  sectionHeading: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionHeadingRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  countBadge: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, fontSize: 9, fontWeight: "800", overflow: "hidden" },
  chevronExpanded: { transform: [{ rotate: "180deg" }] },
  personRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderWidth: 1, borderColor: "#253148", borderRadius: 12, backgroundColor: "#0D1422", padding: 12 },
  personHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
  personInfo: { flex: 1, minWidth: 0 },
  personName: { color: "#F1F5F9", fontSize: 13, fontWeight: "700" },
  muted: { color: "#7F8AA3", fontSize: 10, marginTop: 4 },
  creditCard: { borderWidth: 1, borderColor: "#253148", borderRadius: 14, backgroundColor: "#0D1422", padding: 14, gap: 9 },
  creditHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  badge: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, fontSize: 9, fontWeight: "800", overflow: "hidden" },
  openBadge: { color: "#FDE68A", backgroundColor: "#453713" },
  paidBadge: { color: "#6EE7B7", backgroundColor: "#12382D" },
  amountRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  creditAmount: { color: "#F8FAFC", fontSize: 21, fontWeight: "800", marginTop: 3, fontVariant: ["tabular-nums"] },
  amountDetails: { color: "#7F8AA3", textAlign: "right", fontSize: 10, lineHeight: 16 },
  overdue: { color: "#FDA4AF" },
  note: { color: "#AAB5C7", fontSize: 11, lineHeight: 16 },
  linkedLabel: { color: "#A5B4FC", fontSize: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7, marginTop: 2 },
  actionButton: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderWidth: 1, borderColor: "#384666", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  actionPrimary: { borderColor: "#5EEAD4", backgroundColor: "#12382D" },
  actionDanger: { borderColor: "#713B4B" },
  actionText: { color: "#C7D2E2", fontSize: 10, fontWeight: "700" },
  actionPrimaryText: { color: "#99F6E4" },
  actionDangerText: { color: "#FDA4AF" },
  emptyText: { color: "#7F8AA3", fontSize: 11, borderWidth: 1, borderColor: "#253148", borderRadius: 12, padding: 14 },
  formCard: { width: "100%", maxWidth: 560, alignSelf: "center", borderWidth: 1, borderColor: "#33415A", borderRadius: 15, backgroundColor: "#0D1422", padding: 14, gap: 11 },
  modalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(2,6,15,0.78)" },
  modalContent: { flexGrow: 1, justifyContent: "center", padding: 18 },
  formHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  amountModeRow: { flexDirection: "row", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.04)", padding: 3 },
  amountMode: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 8, paddingVertical: 9, paddingHorizontal: 6 },
  amountModeActive: { backgroundColor: "rgba(139,157,249,0.2)" },
  amountModeText: { color: "#8996AC", fontSize: 10, textAlign: "center" },
  amountModeTextActive: { color: "#E0E7FF", fontWeight: "700" },
  personDraftCard: { borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.025)", padding: 11, gap: 9 },
  personAmountHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  resetAmount: { color: "#A5B4FC", fontSize: 10 },
  field: { gap: 5 },
  fieldLabel: { color: "#9AA7BD", fontSize: 10, fontWeight: "700" },
  input: { minHeight: 40, borderWidth: 1, borderColor: "#33415A", borderRadius: 9, color: "#F8FAFC", fontSize: 12, paddingHorizontal: 11 },
  choiceList: { gap: 6 },
  choice: { minHeight: 36, justifyContent: "center", borderWidth: 1, borderColor: "#2B3850", borderRadius: 9, paddingHorizontal: 10 },
  choiceSelected: { borderColor: "#818CF8", backgroundColor: "#202A3F" },
  choiceText: { color: "#9AA7BD", fontSize: 10 },
  choiceTextSelected: { color: "#E0E7FF", fontWeight: "700" },
  helperText: { color: "#8B9DF9", fontSize: 10, lineHeight: 15 },
  errorText: { color: "#FDA4AF", fontSize: 11 },
  disabled: { opacity: 0.5 },
  migrationNotice: { borderWidth: 1, borderColor: "#785B23", borderRadius: 12, backgroundColor: "#352812", padding: 12 },
  migrationNoticeText: { color: "#FDE68A", fontSize: 11, lineHeight: 16 },
});
