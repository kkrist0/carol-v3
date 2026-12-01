import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useFinance } from "./FinanceProvider";
import { currencyForState, formatMoney, formatTransactionDate } from "./format";

const CURRENCIES = [
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "USD", symbol: "$", name: "Dollaro statunitense" },
  { code: "GBP", symbol: "£", name: "Sterlina britannica" },
  { code: "CHF", symbol: "CHF", name: "Franco svizzero" },
];

export function SettingsScreen() {
  const { state, trashedTransactions, saving, error, saveProfileState, restoreTransaction, permanentlyDeleteTransaction } = useFinance();
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  if (!state) return null;
  const currentState = state;
  const currency = currencyForState(currentState);

  async function chooseCurrency(value: string) {
    if (value === currency) return;
    await saveProfileState({ settings: { ...currentState.settings, currency: value } });
  }

  async function exportBackup(): Promise<void> {
    setExporting(true);
    setExportMessage("");
    try {
      const backup = {
        application: "C.A.R.O.L.",
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        data: currentState,
        trashedTransactions,
      };
      const contents = JSON.stringify(backup, null, 2);
      const filename = `carol-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        if (!FileSystem.cacheDirectory) {
          throw new Error("Cartella temporanea non disponibile per creare il backup.");
        }
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error("La condivisione di file non è disponibile su questo dispositivo.");
        }
        const uri = `${FileSystem.cacheDirectory}${filename}`;
        await FileSystem.writeAsStringAsync(uri, contents, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        await Sharing.shareAsync(uri, {
          dialogTitle: "Esporta backup C.A.R.O.L.",
          mimeType: "application/json",
          UTI: "public.json",
        });
      }
      setExportMessage("Backup JSON creato. Contiene dati finanziari personali: conservalo in un luogo sicuro.");
    } catch (exportError) {
      setExportMessage(exportError instanceof Error ? exportError.message : "Esportazione del backup non riuscita.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.eyebrow}>ACCOUNT</Text>
        <Text style={styles.title}>Impostazioni</Text>
        <Text style={styles.subtitle}>Preferenze personali e stato dei servizi.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Valuta di visualizzazione</Text>
        <Text style={styles.description}>Gli importi restano archiviati in euro; questa preferenza converte i valori mostrati nell’app.</Text>
        <Text style={styles.rateNotice}>I tassi sono indicativi e attualmente fissi (USD 1,08 · GBP 0,85 · CHF 0,96 per 1 EUR). Aggiornamento automatico tramite backend non ancora disponibile.</Text>
        <View style={styles.options}>{CURRENCIES.map((item) => {
          const active = currency === item.code;
          return <Pressable key={item.code} accessibilityRole="radio" accessibilityState={{ selected: active }} disabled={saving} onPress={() => void chooseCurrency(item.code)} style={[styles.option, active && styles.optionActive]}>
            <View style={[styles.radio, active && styles.radioActive]} />
            <View style={styles.optionText}><Text style={[styles.optionName, active && styles.selectedText]}>{item.name}</Text><Text style={styles.muted}>{item.code} · {item.symbol}</Text></View>
            {active ? <Text style={styles.selectedText}>Selezionata</Text> : null}
          </Pressable>;
        })}</View>
        {saving ? <Text style={styles.saving}>Salvataggio nel cloud…</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Dati e sicurezza</Text>
        <InfoRow title="Backend" detail="I dati sono conservati su Supabase e isolati per account tramite Row Level Security." />
        <InfoRow title="Salvataggio" detail="Le modifiche vengono salvate nel cloud; i conflitti tra dispositivi vengono segnalati invece di sovrascrivere i dati." />
        <InfoRow title="Credenziali esterne" detail="Le chiavi per quotazioni e servizi non vengono richieste o salvate nel client. L’integrazione tramite Edge Functions è prevista nella fase backend." />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Cestino · {trashedTransactions.length}</Text>
        <Text style={styles.description}>I movimenti eliminati restano recuperabili. La cancellazione definitiva non può essere annullata.</Text>
        {!trashedTransactions.length ? <Text style={styles.empty}>Il cestino è vuoto.</Text> : trashedTransactions.map((transaction) => {
          const category = currentState.categories.find((item) => item.id === transaction.categoria)?.nome;
          const label = transaction.note || category || "Movimento";
          return <View key={transaction.id} style={styles.trashRow}>
            <View style={styles.trashInfo}>
              <Text numberOfLines={1} style={styles.optionName}>{label} · {formatMoney(transaction.importo, currency)}</Text>
              <Text style={styles.muted}>Eliminato il {transaction.deletedAt ? formatTransactionDate(transaction.deletedAt) : "—"}</Text>
            </View>
            <View style={styles.trashActions}>
              <Pressable accessibilityRole="button" disabled={saving} onPress={() => void restoreTransaction(transaction.id)} style={styles.restoreButton}>
                <Text style={styles.restoreText}>Ripristina</Text>
              </Pressable>
              {pendingDeleteId === transaction.id ? (
                <View style={styles.trashActions}>
                  <Pressable accessibilityRole="button" disabled={saving} onPress={() => void permanentlyDeleteTransaction(transaction.id).then((deleted) => { if (deleted) setPendingDeleteId(""); })} style={styles.hardDeleteConfirm}>
                    <Text style={styles.hardDeleteConfirmText}>Conferma</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setPendingDeleteId("")} style={styles.restoreButton}>
                    <Text style={styles.restoreText}>Annulla</Text>
                  </Pressable>
                </View>
              ) : <Pressable accessibilityRole="button" disabled={saving} onPress={() => setPendingDeleteId(transaction.id)} style={styles.hardDeleteButton}>
                <Text style={styles.hardDeleteText}>Elimina</Text>
              </Pressable>}
            </View>
          </View>;
        })}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Backup dei dati</Text>
        <Text style={styles.description}>Esporta una copia JSON dei dati finanziari, incluse le preferenze e i movimenti nel cestino. Il file non contiene credenziali di accesso.</Text>
        <Pressable accessibilityRole="button" disabled={exporting || saving} onPress={() => void exportBackup()} style={[styles.exportButton, (exporting || saving) && styles.disabled]}>
          <Text style={styles.exportButtonText}>{exporting ? "Preparazione…" : "Esporta backup JSON"}</Text>
        </Pressable>
        {exportMessage ? <Text accessibilityRole="alert" style={exportMessage.startsWith("Backup JSON") ? styles.exportSuccess : styles.error}>{exportMessage}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Funzioni non ancora disponibili</Text>
        <Text style={styles.description}>Ripristino/importazione del backup richiedono una procedura cloud atomica. Collegamento Google Drive e aggiornamento automatico delle quotazioni richiedono integrazioni backend dedicate.</Text>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}

function InfoRow({ title, detail }: { title: string; detail: string }) {
  return <View style={styles.infoRow}><Text style={styles.infoTitle}>{title}</Text><Text style={styles.description}>{detail}</Text></View>;
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, paddingBottom: 48, gap: 16 },
  eyebrow: { color: "#77869E", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F8FAFC", fontSize: 25, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8491A6", fontSize: 12, marginTop: 6 },
  card: { backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 16, padding: 17 },
  sectionTitle: { color: "#F8FAFC", fontSize: 15, fontWeight: "800" },
  description: { color: "#8491A6", fontSize: 11, lineHeight: 17, marginTop: 6 },
  rateNotice: { color: "#F6D38A", fontSize: 10, lineHeight: 15, marginTop: 8 },
  options: { marginTop: 10, gap: 7 },
  option: { borderWidth: 1, borderColor: "#28354A", borderRadius: 10, padding: 11, flexDirection: "row", alignItems: "center", gap: 10 },
  optionActive: { backgroundColor: "#202A3F", borderColor: "#7185F1" },
  radio: { width: 15, height: 15, borderRadius: 8, borderWidth: 1, borderColor: "#718096" },
  radioActive: { borderWidth: 5, borderColor: "#8B9DF9" },
  optionText: { flex: 1 },
  optionName: { color: "#CBD5E1", fontSize: 12, fontWeight: "700" },
  selectedText: { color: "#A5B4FC", fontSize: 10, fontWeight: "800" },
  muted: { color: "#718098", fontSize: 10, marginTop: 3 },
  saving: { color: "#FBBF24", fontSize: 10, marginTop: 9 },
  infoRow: { borderTopWidth: 1, borderTopColor: "#253148", paddingTop: 11, marginTop: 11 },
  infoTitle: { color: "#CBD5E1", fontSize: 12, fontWeight: "800" },
  trashRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 11 },
  trashInfo: { flex: 1, minWidth: 0 },
  trashActions: { flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap" },
  restoreButton: { borderWidth: 1, borderColor: "#33415A", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 9 },
  restoreText: { color: "#A5B4FC", fontSize: 10, fontWeight: "700" },
  hardDeleteButton: { paddingVertical: 7, paddingHorizontal: 8 },
  hardDeleteText: { color: "#FDA4AF", fontSize: 10 },
  hardDeleteConfirm: { borderRadius: 8, backgroundColor: "#9F1239", paddingVertical: 7, paddingHorizontal: 9 },
  hardDeleteConfirmText: { color: "#FFF1F2", fontSize: 10, fontWeight: "700" },
  empty: { color: "#8290A9", fontSize: 11, lineHeight: 16, marginTop: 10 },
  error: { color: "#FDA4AF", fontSize: 12, lineHeight: 18 },
  exportButton: { alignSelf: "flex-start", marginTop: 12, borderRadius: 9, backgroundColor: "#A5B4FC", paddingHorizontal: 13, paddingVertical: 10 },
  exportButtonText: { color: "#0D1422", fontSize: 11, fontWeight: "800" },
  exportSuccess: { color: "#5EEAD4", fontSize: 11, lineHeight: 16, marginTop: 9 },
  disabled: { opacity: 0.5 },
});
