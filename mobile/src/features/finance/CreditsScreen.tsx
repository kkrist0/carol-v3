import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import {
  createCreditId,
  type Credit,
} from "./model";
import {
  currencyForState,
  formatMoney,
  formatTransactionDate,
  todayISO,
} from "./format";

type CreditDraft = {
  id: string;
  persona: string;
  importo: string;
  descrizione: string;
  scadenza: string;
  note: string;
  movimentoId: string | null;
  email: string;
  contoRimborso: string | null;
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
    saveCredit,
    removeCredit,
    collectCredit,
  } = useFinance();
  const [editor, setEditor] = useState<CreditDraft | null>(null);
  const [collection, setCollection] = useState<CollectionDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  function startNewCredit(): void {
    setFormError("");
    setEditor({
      id: createCreditId(),
      persona: "",
      importo: "",
      descrizione: "",
      scadenza: "",
      note: "",
      movimentoId: null,
      email: "",
      contoRimborso: currentState.accounts.find((account) => account.iban.trim())?.id ?? null,
    });
  }

  function startEditCredit(credit: Credit): void {
    setFormError("");
    setEditor({
      id: credit.id,
      persona: credit.persona,
      importo: String(credit.importo),
      descrizione: credit.descrizione,
      scadenza: credit.scadenza ?? "",
      note: credit.note,
      movimentoId: credit.movimentoId,
      email: credit.email,
      contoRimborso: credit.contoRimborso,
    });
  }

  async function submitCredit(): Promise<void> {
    if (!editor) return;
    const amount = Number(editor.importo.trim().replace(",", "."));
    if (!editor.persona.trim()) {
      setFormError("Inserisci il nome della persona.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Inserisci un importo maggiore di zero.");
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
    const credit: Credit = {
      ...(existing ?? {}),
      id: editor.id,
      persona: editor.persona.trim(),
      importo: amount,
      riscosso: existing?.riscosso ?? 0,
      descrizione: editor.descrizione.trim(),
      scadenza: editor.scadenza || null,
      note: editor.note.trim(),
      movimentoId: editor.movimentoId,
      email: editor.email.trim(),
      contoRimborso: editor.contoRimborso,
    };
    setFormError("");
    if (await saveCredit(credit)) setEditor(null);
  }

  function startCollection(credit: Credit): void {
    setCollectionError("");
    setCollection({
      credit,
      importo: Math.max(0, credit.importo - credit.riscosso).toFixed(2),
      data: todayISO(),
      conto: credit.contoRimborso && currentState.accounts.some((account) => account.id === credit.contoRimborso)
        ? credit.contoRimborso
        : currentState.accounts[0]?.id ?? "",
    });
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
        onCollect={startCollection}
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
        onCollect={startCollection}
        onEdit={startEditCredit}
        onDelete={(credit) => setConfirmDeleteId(credit.id)}
        onConfirmDelete={(credit) => void removeCredit(credit.id).then((removed) => {
          if (removed) setConfirmDeleteId(null);
        })}
        onCancelDelete={() => setConfirmDeleteId(null)}
      />

      {editor ? (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>
            {state.credits.some((credit) => credit.id === editor.id) ? "Modifica credito" : "Nuovo credito"}
          </Text>
          <Field
            label="Persona"
            value={editor.persona}
            placeholder="Es. Marco"
            onChangeText={(persona) => setEditor({ ...editor, persona })}
          />
          <Field
            label="Importo €"
            value={editor.importo}
            placeholder="0,00"
            keyboardType="decimal-pad"
            onChangeText={(importo) => setEditor({ ...editor, importo })}
          />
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
            label="Email (facoltativa)"
            value={editor.email}
            placeholder="nome@esempio.it"
            keyboardType="email-address"
            autoCapitalize="none"
            onChangeText={(email) => setEditor({ ...editor, email })}
          />
          <Field
            label="Note (facoltative)"
            value={editor.note}
            placeholder="Aggiungi un dettaglio"
            onChangeText={(note) => setEditor({ ...editor, note })}
          />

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
      ) : null}

      {collection ? (
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Rimborso da {collection.credit.persona}</Text>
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
  onCollect,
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
  onCollect: (credit: Credit) => void;
  onEdit: (credit: Credit) => void;
  onDelete: (credit: Credit) => void;
  onConfirmDelete: (credit: Credit) => void;
  onCancelDelete: () => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title} · {credits.length}</Text>
      {credits.length ? credits.map((credit) => {
        const remaining = Math.max(0, credit.importo - credit.riscosso);
        const overdue = remaining > 0 && Boolean(credit.scadenza && credit.scadenza < todayISO());
        return (
          <View key={credit.id} style={styles.creditCard}>
            <View style={styles.creditHeading}>
              <View style={styles.personInfo}>
                <Text numberOfLines={1} style={styles.personName}>{credit.persona}</Text>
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
                <Text style={styles.muted}>{remaining ? "Da ricevere" : "Ricevuto"}</Text>
                <Text style={[styles.creditAmount, !remaining && styles.collected]}>
                  {formatMoney(remaining || credit.riscosso, currency)}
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
              <Text style={styles.linkedLabel}>Collegato a una spesa</Text>
            ) : null}
            <View style={styles.actions}>
              {remaining > 0 ? (
                <ActionButton label="Registra rimborso" disabled={saving} onPress={() => onCollect(credit)} />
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
      }) : (
        <Text style={styles.emptyText}>
          {title === "Crediti aperti" ? "Non ci sono crediti aperti." : "Non ci sono crediti archiviati."}
        </Text>
      )}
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
  label: string;
  value: string;
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad" | "email-address";
  autoCapitalize?: "none" | "sentences";
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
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
  primary,
  danger,
  disabled,
  onPress,
}: {
  label: string;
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
  personRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderWidth: 1, borderColor: "#253148", borderRadius: 12, backgroundColor: "#0D1422", padding: 12 },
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
  actionButton: { minHeight: 34, justifyContent: "center", borderWidth: 1, borderColor: "#384666", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  actionPrimary: { borderColor: "#5EEAD4", backgroundColor: "#12382D" },
  actionDanger: { borderColor: "#713B4B" },
  actionText: { color: "#C7D2E2", fontSize: 10, fontWeight: "700" },
  actionPrimaryText: { color: "#99F6E4" },
  actionDangerText: { color: "#FDA4AF" },
  emptyText: { color: "#7F8AA3", fontSize: 11, borderWidth: 1, borderColor: "#253148", borderRadius: 12, padding: 14 },
  formCard: { borderWidth: 1, borderColor: "#33415A", borderRadius: 15, backgroundColor: "#0D1422", padding: 14, gap: 11 },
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
