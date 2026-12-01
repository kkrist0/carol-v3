import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { type JsonRecord } from "./model";
import { formatTransactionDate } from "./format";

type ArchiveRecord = { id: string; title: string; category: string; date: string; year: string; detail: string };
const CATEGORIES = ["Tutti", "Cedolini", "Contratti", "TFR", "Altro"];

export function ArchiveScreen() {
  const { state } = useFinance();
  const [category, setCategory] = useState("Tutti");
  const [year, setYear] = useState("Tutti");
  const [query, setQuery] = useState("");
  const documents = useMemo(() => {
    if (!state) return [];
    const stored: ArchiveRecord[] = state.documenti.map((raw, index) => {
      const item = asRecord(raw);
      const month = stringField(item.mese);
      const date = stringField(item.dataCaricamento) || (month ? `${month}-01` : "");
      return {
        id: stringField(item.id) || `document-${index}`,
        title: stringField(item.titolo) || stringField(item.nomeFile) || "Documento",
        category: normalizeCategory(stringField(item.tipo)),
        date,
        year: stringField(item.anno) || month.slice(0, 4) || date.slice(0, 4),
        detail: [stringField(item.nomeFile), stringField(item.note)].filter(Boolean).join(" · "),
      };
    });
    const payslips = state.payslips.flatMap((raw, index) => {
      const item = asRecord(raw);
      const receipt = asRecord(item.cedolino);
      if (!stringField(receipt.nome) && !stringField(receipt.driveFileId)) return [];
      return [{
        id: `payslip-${stringField(item.id) || index}`,
        title: `Cedolino ${stringField(item.mese)}`,
        category: "Cedolini",
        date: stringField(receipt.dataCaricamento),
        year: stringField(item.mese).slice(0, 4),
        detail: stringField(receipt.nome) || "File collegato",
      }];
    });
    return [...stored, ...payslips].sort((a, b) => b.date.localeCompare(a.date));
  }, [state]);
  if (!state) return null;
  const years = [...new Set(documents.map((item) => item.year).filter(Boolean))].sort((left, right) => right.localeCompare(left));
  const filtered = documents.filter((document) => {
    if (category !== "Tutti" && document.category !== category) return false;
    if (year !== "Tutti" && document.year && document.year !== year) return false;
    const terms = `${document.title} ${document.detail} ${document.category}`.toLocaleLowerCase();
    return terms.includes(query.trim().toLocaleLowerCase());
  });

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.eyebrow}>DOCUMENTI</Text>
        <Text style={styles.title}>Archivio</Text>
        <Text style={styles.subtitle}>Riferimenti ai documenti già associati al tuo account.</Text>
      </View>
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>Google Drive non è ancora collegato</Text>
        <Text style={styles.noticeText}>In questa versione l’archivio è consultabile in sola lettura. Caricamento, download e OAuth saranno aggiunti nella fase dedicata; i file non vengono caricati né simulati.</Text>
      </View>
      <View style={styles.filters}>
        <TextInput accessibilityLabel="Cerca documenti" onChangeText={setQuery} placeholder="Cerca per nome o nota…" placeholderTextColor="#68758B" style={styles.search} value={query} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          {CATEGORIES.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}><Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text></Pressable>)}
        </ScrollView>
        {years.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          {["Tutti", ...years].map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: year === item }} onPress={() => setYear(item)} style={[styles.chip, year === item && styles.chipActive]}><Text style={[styles.chipText, year === item && styles.chipTextActive]}>{item === "Tutti" ? "Tutti gli anni" : item}</Text></Pressable>)}
        </ScrollView> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{filtered.length} {filtered.length === 1 ? "documento" : "documenti"}</Text>
        {!filtered.length ? <Text style={styles.empty}>{documents.length ? "Nessun documento corrisponde ai filtri." : "Non ci sono ancora documenti o cedolini collegati."}</Text> : filtered.map((item) => (
          <View key={item.id} style={styles.row}>
            <View style={styles.fileIcon}><Text style={styles.fileIconText}>PDF</Text></View>
            <View style={styles.fileInfo}>
              <Text numberOfLines={1} style={styles.fileTitle}>{item.title}</Text>
              <Text numberOfLines={2} style={styles.muted}>{item.detail || item.category}</Text>
              <Text style={styles.date}>{item.date ? formatTransactionDate(item.date) : "Data non disponibile"} · {item.category}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}
function stringField(value: unknown): string { return typeof value === "string" ? value : ""; }
function normalizeCategory(value: string): string {
  const key = value.toLocaleLowerCase();
  if (key.includes("cedolin")) return "Cedolini";
  if (key.includes("contratt")) return "Contratti";
  if (key.includes("tfr")) return "TFR";
  return "Altro";
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, paddingBottom: 48, gap: 16 },
  eyebrow: { color: "#77869E", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F8FAFC", fontSize: 25, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8491A6", fontSize: 12, marginTop: 6 },
  notice: { backgroundColor: "#2A2415", borderWidth: 1, borderColor: "#715925", borderRadius: 13, padding: 15 },
  noticeTitle: { color: "#FDE68A", fontSize: 13, fontWeight: "800" },
  noticeText: { color: "#E4C978", fontSize: 11, lineHeight: 17, marginTop: 6 },
  filters: { gap: 10 },
  search: { borderWidth: 1, borderColor: "#33415A", borderRadius: 10, backgroundColor: "#111A2A", color: "#F8FAFC", paddingHorizontal: 12, paddingVertical: 10, fontSize: 12 },
  categoryRow: { gap: 7 },
  chip: { overflow: "hidden", borderWidth: 1, borderColor: "#2B3850", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  chipText: { color: "#AAB5C7", fontSize: 10 },
  chipTextActive: { color: "#F8FAFC" },
  chipActive: { backgroundColor: "#303C5D", borderColor: "#7185F1" },
  card: { backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 16, padding: 17 },
  sectionTitle: { color: "#F8FAFC", fontSize: 14, fontWeight: "800", marginBottom: 8 },
  empty: { color: "#8491A6", fontSize: 12, lineHeight: 18, paddingVertical: 8 },
  row: { borderTopWidth: 1, borderTopColor: "#253148", flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 12 },
  fileIcon: { width: 42, height: 46, borderRadius: 9, backgroundColor: "#33212B", alignItems: "center", justifyContent: "center" },
  fileIconText: { color: "#FDA4AF", fontSize: 9, fontWeight: "900" },
  fileInfo: { flex: 1, gap: 3 },
  fileTitle: { color: "#E2E8F0", fontSize: 12, fontWeight: "700" },
  muted: { color: "#8290A9", fontSize: 10 },
  date: { color: "#64748B", fontSize: 9, marginTop: 2 },
});
