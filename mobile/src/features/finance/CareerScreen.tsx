import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFinance } from "./FinanceProvider";
import { createTripId, type JsonRecord } from "./model";
import { currencyForState, formatMoney, todayISO } from "./format";

type CareerTab = "stipendio" | "contratti" | "tfr";
type CareerEventType = "aumento" | "bonus";
type FormField = { key: string; label: string; placeholder?: string };

const JOB_FIELDS: FormField[] = [
  { key: "azienda", label: "AZIENDA", placeholder: "Datore di lavoro" },
  { key: "ruolo", label: "RUOLO", placeholder: "Ruolo" },
  { key: "ccnl", label: "CCNL", placeholder: "Contratto collettivo" },
  { key: "livello", label: "LIVELLO", placeholder: "Livello contrattuale" },
  { key: "assunzione", label: "ASSUNZIONE (AAAA-MM-GG)", placeholder: "2026-01-01" },
  { key: "fine", label: "FINE (FACOLTATIVO)", placeholder: "Lascia vuoto per il contratto attivo" },
  { key: "ral", label: "RAL ANNUA", placeholder: "0" },
  { key: "mensilita", label: "MENSILITÀ", placeholder: "12" },
  { key: "netto", label: "NETTO MENSILE STIMATO", placeholder: "0" },
];
const PAYSLIP_FIELDS: FormField[] = [
  { key: "mese", label: "MESE (AAAA-MM)", placeholder: "2026-01" },
  { key: "ral", label: "RAL DI RIFERIMENTO", placeholder: "0" },
  { key: "lordo", label: "LORDO", placeholder: "0" },
  { key: "netto", label: "NETTO", placeholder: "0" },
  { key: "straordinari", label: "STRAORDINARI", placeholder: "0" },
  { key: "premio", label: "PREMI", placeholder: "0" },
  { key: "rimborsi", label: "RIMBORSI", placeholder: "0" },
  { key: "trattenute", label: "TRATTENUTE", placeholder: "0" },
  { key: "tfr", label: "TFR MATURATO", placeholder: "0" },
  { key: "bonus", label: "BONUS / PREMI", placeholder: "0" },
  { key: "tredicesima", label: "TREDICESIMA", placeholder: "0" },
  { key: "quattordicesima", label: "QUATTORDICESIMA", placeholder: "0" },
  { key: "altre", label: "ALTRE VOCI", placeholder: "0" },
  { key: "note", label: "NOTE", placeholder: "Facoltative" },
];
const TFR_FIELDS: FormField[] = [
  { key: "mese", label: "MESE (AAAA-MM)", placeholder: "2026-01" },
  { key: "maturato", label: "TFR MATURATO", placeholder: "0" },
  { key: "rivalutazione", label: "RIVALUTAZIONE", placeholder: "0" },
  { key: "anticipo", label: "ANTICIPO", placeholder: "0" },
  { key: "liquidazione", label: "LIQUIDAZIONE", placeholder: "0" },
  { key: "note", label: "NOTE", placeholder: "Facoltative" },
];

export function CareerScreen() {
  const { state, saving, saveProfileState } = useFinance();
  const [tab, setTab] = useState<CareerTab>("stipendio");
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [eventFormVisible, setEventFormVisible] = useState(false);
  const [eventDraft, setEventDraft] = useState({ tipo: "aumento" as CareerEventType, data: todayISO(), ralDopo: "", importo: "", note: "" });
  const [editingEventId, setEditingEventId] = useState("");
  const [eventError, setEventError] = useState("");
  const [confirmEventDeleteId, setConfirmEventDeleteId] = useState("");
  const [formType, setFormType] = useState<CareerTab | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState("");
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{
    type: CareerTab;
    id: string;
    label: string;
  } | null>(null);

  const jobs = useMemo(() => (state?.jobs ?? []).map(asRecord), [state?.jobs]);
  const careerEvents = useMemo(() => (state?.salaryEvents ?? []).map(asRecord).sort((a, b) => stringField(b.data).localeCompare(stringField(a.data))), [state?.salaryEvents]);
  const payslips = useMemo(() => (state?.payslips ?? []).map(asRecord).sort((a, b) => stringField(b.mese).localeCompare(stringField(a.mese))), [state?.payslips]);
  const tfrEntries = useMemo(() => (state?.tfrEntries ?? []).map(asRecord).sort((a, b) => stringField(b.mese).localeCompare(stringField(a.mese))), [state?.tfrEntries]);
  if (!state) return null;
  const currentState = state;
  const currency = currencyForState(currentState);
  const activeJob = jobs.find((job) => !stringField(job.fine)) ?? jobs[0];
  const yearText = String(year);
  const annualPayslips = payslips.filter((item) => stringField(item.mese).startsWith(yearText));
  const annualNet = annualPayslips.reduce((sum, item) => sum + takeHome(item), 0);
  const annualGross = annualPayslips.reduce((sum, item) => sum + numberField(item.lordo), 0);
  const annualBonus = annualPayslips.reduce((sum, item) => sum + numberField(item.bonus) + numberField(item.premio), 0);
  const annualOvertime = annualPayslips.reduce((sum, item) => sum + numberField(item.straordinari), 0);
  const annualReimbursements = annualPayslips.reduce((sum, item) => sum + numberField(item.rimborsi), 0);
  const annualDeductions = annualPayslips.reduce((sum, item) => sum + numberField(item.trattenute), 0);
  const annualBaseNet = annualPayslips.reduce((sum, item) => sum + numberField(item.netto), 0);
  const grossNetDifference = Math.max(0, annualGross - annualBaseNet);
  const maxMonthlyNet = Math.max(0, ...annualPayslips.map(takeHome));
  const previousYearNet = payslips
    .filter((item) => stringField(item.mese).startsWith(String(year - 1)))
    .reduce((sum, item) => sum + takeHome(item), 0);
  const annualGrowth = previousYearNet > 0 ? ((annualNet - previousYearNet) / previousYearNet) * 100 : null;
  const annualCareerBonus = careerEvents
    .filter((item) => stringField(item.data).startsWith(yearText) && item.tipo === "bonus")
    .reduce((sum, item) => sum + numberField(item.importo), 0);
  const careerTimeline = buildCareerTimeline(jobs, careerEvents);
  const tfrSeries = buildTfrSeries(payslips, jobs, tfrEntries, careerEvents);
  const tfrTotal = tfrSeries.length ? tfrSeries[tfrSeries.length - 1].totale : 0;
  const annualTfrSeries = tfrSeries.filter((item) => item.mese.startsWith(yearText));
  const annualTfrEntries = tfrEntries.filter((item) => stringField(item.mese).startsWith(yearText));
  const annualTfr = annualTfrSeries.reduce((sum, item) => sum + item.maturato, 0);
  const tfrAdvances = tfrSeries.reduce((sum, item) => sum + item.anticipo + item.liquidazione, 0);
  const recentTfr = tfrSeries.slice(-12);
  const averageMonthlyTfr = recentTfr.length ? recentTfr.reduce((sum, item) => sum + item.maturato, 0) / recentTfr.length : 0;
  const tfrProjections = Array.from({ length: 5 }, (_, index) => ({
    year: new Date().getFullYear() + index,
    amount: Math.round((tfrTotal + averageMonthlyTfr * 12 * index * 1.015) * 100) / 100,
  }));

  function openEventForm(item?: JsonRecord) {
    const type: CareerEventType = item?.tipo === "bonus" ? "bonus" : "aumento";
    setEventDraft({
      tipo: type,
      data: stringField(item?.data) || todayISO(),
      ralDopo: displayValue(item?.ralDopo),
      importo: displayValue(item?.importo),
      note: stringField(item?.note),
    });
    setEditingEventId(stringField(item?.id));
    setEventError("");
    setEventFormVisible(true);
  }

  async function saveCareerEvent() {
    if (!isValidDate(eventDraft.data)) {
      setEventError("Inserisci una data valida nel formato AAAA-MM-GG.");
      return;
    }
    const amount = parseAmount(eventDraft.tipo === "aumento" ? eventDraft.ralDopo : eventDraft.importo);
    if (!Number.isFinite(amount) || amount <= 0) {
      setEventError(eventDraft.tipo === "aumento" ? "Inserisci la RAL aggiornata." : "Inserisci un importo bonus maggiore di zero.");
      return;
    }
    const existing = currentState.salaryEvents.find((item) => stringField(asRecord(item).id) === editingEventId);
    const record = {
      ...asRecord(existing),
      id: editingEventId || createTripId(),
      data: eventDraft.data,
      tipo: eventDraft.tipo,
      ralDopo: eventDraft.tipo === "aumento" ? amount : 0,
      importo: eventDraft.tipo === "bonus" ? amount : 0,
      note: eventDraft.note.trim(),
    };
    if (await saveProfileState({ salaryEvents: replaceRecord(currentState.salaryEvents, record) })) {
      setEventFormVisible(false);
      setEditingEventId("");
    }
  }

  async function deleteCareerEvent(id: string) {
    const saved = await saveProfileState({
      salaryEvents: currentState.salaryEvents.filter((item) => stringField(asRecord(item).id) !== id),
    });
    if (saved) setConfirmEventDeleteId("");
  }

  function openForm(type: CareerTab, item?: JsonRecord) {
    const fields = type === "contratti" ? JOB_FIELDS : type === "stipendio" ? PAYSLIP_FIELDS : TFR_FIELDS;
    const initial: Record<string, string> = {};
    for (const field of fields) initial[field.key] = displayValue(item?.[field.key]) || ((type === "stipendio" || type === "tfr") && field.key === "mese" ? yearText + "-" + String(year === new Date().getFullYear() ? new Date().getMonth() + 1 : 12).padStart(2, "0") : field.key === "assunzione" ? new Date().toISOString().slice(0, 10) : "");
    setDraft(initial);
    setEditingId(stringField(item?.id));
    setError("");
    setFormType(type);
  }

  async function saveRecord() {
    if (!formType) return;
    const fields = formType === "contratti" ? JOB_FIELDS : formType === "stipendio" ? PAYSLIP_FIELDS : TFR_FIELDS;
    const month = draft.mese;
    if (formType !== "contratti" && !isValidMonth(month)) {
      setError("Inserisci un mese valido nel formato AAAA-MM.");
      return;
    }
    if (formType === "contratti" && (!draft.azienda.trim() || !isValidDate(draft.assunzione) || (draft.fine && !isValidDate(draft.fine)))) {
      setError("Azienda e data di assunzione sono obbligatorie; controlla la data di fine.");
      return;
    }
    const amountKeys = formType === "contratti" ? ["ral", "mensilita", "netto"] : formType === "stipendio" ? ["ral", "lordo", "netto", "straordinari", "premio", "rimborsi", "trattenute", "tfr", "bonus", "tredicesima", "quattordicesima", "altre"] : ["maturato", "rivalutazione", "anticipo", "liquidazione"];
    const amounts: Record<string, number> = {};
    for (const key of amountKeys) {
      const raw = draft[key]?.trim();
      const value = raw ? parseAmount(raw) : 0;
      if (!Number.isFinite(value) || value < 0) {
        setError("Gli importi devono essere numeri validi e non negativi.");
        return;
      }
      amounts[key] = value;
    }
    if (formType === "contratti" && amounts.mensilita < 1) {
      setError("Il numero di mensilità deve essere almeno uno.");
      return;
    }
    const originalList = formType === "contratti" ? currentState.jobs : formType === "stipendio" ? currentState.payslips : currentState.tfrEntries;
    const original = originalList.find((item) => stringField(asRecord(item).id) === editingId);
    const record = {
      ...asRecord(original),
      ...Object.fromEntries(fields.map(({ key }) => [key, draft[key] ?? ""])),
      ...amounts,
      id: editingId || createTripId(),
      ...(formType === "contratti" ? {} : { ...(formType === "stipendio" ? { auto: false } : { manuale: true }) }),
    };
    const list = formType === "contratti" ? currentState.jobs : formType === "stipendio" ? currentState.payslips : currentState.tfrEntries;
    const updated = replaceRecord(list, record);
    const patch = formType === "contratti" ? { jobs: updated } : formType === "stipendio" ? { payslips: updated } : { tfrEntries: updated };
    if (await saveProfileState(patch)) setFormType(null);
  }

  async function generateYear() {
    if (!activeJob) {
      setError("Aggiungi prima un contratto con una stima del netto mensile.");
      return;
    }
    const now = new Date();
    const generated = [...currentState.payslips];
    const lastMonth = year < now.getFullYear() ? 11 : year === now.getFullYear() ? now.getMonth() : -1;
    for (let monthIndex = 0; monthIndex <= lastMonth; monthIndex++) {
      const month = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
      const monthEnd = `${month}-${String(new Date(year, monthIndex + 1, 0).getDate()).padStart(2, "0")}`;
      if (monthEnd < stringField(activeJob.assunzione) || (stringField(activeJob.fine) && month > stringField(activeJob.fine).slice(0, 7))) continue;
      const exists = generated.find((item) => stringField(asRecord(item).mese) === month);
      if (exists && !asRecord(exists).auto) continue;
      const installments = numberField(activeJob.mensilita) || 12;
      const currentRal = ralForMonth(activeJob, careerEvents, monthEnd);
      const gross = currentRal / installments;
      const net = numberField(activeJob.netto);
      const record = {
        id: stringField(asRecord(exists).id) || createTripId(),
        jobId: stringField(activeJob.id),
        mese: month,
        ral: currentRal,
        lordo: Math.round(gross * 100) / 100,
        netto: net,
        tfr: 0,
        bonus: 0,
        tredicesima: installments >= 13 && monthIndex === 11 ? net : 0,
        quattordicesima: installments >= 14 && monthIndex === 5 ? net : 0,
        auto: true,
        note: "Stima generata dal contratto",
      };
      const index = generated.findIndex((item) => stringField(asRecord(item).mese) === month);
      if (index >= 0) generated[index] = record;
      else generated.push(record);
    }
    await saveProfileState({ payslips: generated });
  }

  async function deletePendingRecord() {
    if (!pendingDelete) return;
    const saved = pendingDelete.type === "contratti"
      ? await saveProfileState({ jobs: currentState.jobs.filter((item) => stringField(asRecord(item).id) !== pendingDelete.id) })
      : pendingDelete.type === "stipendio"
        ? await saveProfileState({ payslips: currentState.payslips.filter((item) => stringField(asRecord(item).id) !== pendingDelete.id) })
        : await saveProfileState({ tfrEntries: currentState.tfrEntries.filter((item) => stringField(asRecord(item).id) !== pendingDelete.id) });
    if (saved) setPendingDelete(null);
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <View><Text style={styles.eyebrow}>LAVORO E RETRIBUZIONE</Text><Text style={styles.title}>Stipendio e TFR</Text><Text style={styles.subtitle}>Dati informativi: non modificano conti o movimenti finanziari.</Text></View>
      </View>
      <View style={styles.tabs}>{(["stipendio", "tfr", "contratti"] as CareerTab[]).map((value) => <Pressable key={value} onPress={() => setTab(value)} style={[styles.tab, tab === value && styles.activeTab]}><Text style={[styles.tabText, tab === value && styles.activeTabText]}>{value === "stipendio" ? "Stipendio" : value === "tfr" ? "TFR" : "Contratti"}</Text></Pressable>)}</View>

      {tab === "stipendio" ? <>
        <View style={styles.yearHeader}><Text style={styles.sectionTitle}>Riepilogo {year}</Text><YearChooser year={year} maxYear={new Date().getFullYear()} onChange={setYear} /></View>
        <View style={styles.metrics}>
          <Metric label={`Totale percepito ${year}`} value={formatMoney(annualNet, currency)} />
          <Metric label={`Lordo ${year}`} value={formatMoney(annualGross, currency)} />
          <Metric label="Netto medio mensile" value={formatMoney(annualPayslips.length ? annualNet / annualPayslips.length : 0, currency)} />
          <Metric label="Rispetto all’anno prima" value={annualGrowth === null ? "—" : `${annualGrowth >= 0 ? "+" : ""}${annualGrowth.toFixed(1)}%`} />
          <Metric label="Bonus e premi" value={formatMoney(annualBonus, currency)} />
          <Metric label="Bonus carriera" value={formatMoney(annualCareerBonus, currency)} />
          <Metric label="Straordinari e rimborsi" value={formatMoney(annualOvertime + annualReimbursements, currency)} />
          <Metric label="Differenza lordo-netto" value={formatMoney(grossNetDifference, currency)} />
          <Metric label="Trattenute dichiarate" value={formatMoney(annualDeductions, currency)} />
          <Metric label="TFR maturato" value={formatMoney(annualTfr, currency)} />
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Andamento mensile</Text>
          <View style={styles.monthChart}>
            {getMonthLabels().map((month, index) => {
              const record = annualPayslips.find((item) => stringField(item.mese) === `${yearText}-${String(index + 1).padStart(2, "0")}`);
              const amount = record ? takeHome(record) : 0;
              return (
                <View key={month.short} style={styles.monthColumn}>
                  <View style={styles.monthTrack}>
                    <View style={[styles.monthBar, { height: `${record && maxMonthlyNet ? Math.max(3, (amount / maxMonthlyNet) * 100) : 0}%` }]} />
                  </View>
                  <Text style={styles.monthLabel}>{month.short}</Text>
                </View>
              );
            })}
          </View>
        </View>
        <View style={styles.card}>
          <View style={styles.cardHeading}><Text style={styles.sectionTitle}>Mensilità {year}</Text><View style={styles.actions}><Button label="Genera stime" onPress={() => void generateYear()} /><Button label="+ Aggiungi" onPress={() => openForm("stipendio")} /></View></View>
          {!annualPayslips.length ? <Text style={styles.empty}>Nessun dato retributivo registrato per quest’anno.</Text> : annualPayslips.map((item) => <Pressable key={stringField(item.id)} onPress={() => openForm("stipendio", item)} style={styles.row}><View style={styles.rowInfo}><Text style={styles.rowTitle}>{stringField(item.mese)}{item.auto ? " · stima" : ""}</Text><Text style={styles.muted}>Lordo {formatMoney(numberField(item.lordo), currency)} · TFR {formatMoney(numberField(item.tfr), currency)}{numberField(item.rimborsi) ? ` · Rimborsi ${formatMoney(numberField(item.rimborsi), currency)}` : ""}</Text></View><Text style={styles.value}>{formatMoney(takeHome(item), currency)}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Elimina cedolino ${stringField(item.mese)}`} onPress={(event) => { event.stopPropagation(); setPendingDelete({ type: "stipendio", id: stringField(item.id), label: `la busta paga di ${stringField(item.mese)}` }); }} style={styles.rowDelete}><Text style={styles.rowDeleteText}>×</Text></Pressable></Pressable>)}
        </View>
      </> : null}

      {tab === "tfr" ? <>
        <View style={styles.yearHeader}><Text style={styles.sectionTitle}>TFR · {year}</Text><YearChooser year={year} maxYear={new Date().getFullYear()} onChange={setYear} /></View>
        <View style={styles.metrics}><Metric label="TFR accantonato stimato" value={formatMoney(tfrTotal, currency)} /><Metric label={`Maturato nel ${year}`} value={formatMoney(annualTfr, currency)} /><Metric label="Rilevazioni manuali" value={String(tfrEntries.length)} /><Metric label="Anticipi e liquidazioni" value={formatMoney(tfrAdvances, currency)} /></View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Proiezione indicativa</Text>
          <Text style={styles.muted}>Stima basata sulla media mensile recente, con rivalutazione annua indicativa dell’1,5%.</Text>
          {tfrProjections.map((projection) => {
            const max = Math.max(1, ...tfrProjections.map((item) => item.amount));
            return <View key={projection.year} style={styles.projectionRow}>
              <Text style={styles.projectionYear}>{projection.year}</Text>
              <View style={styles.projectionTrack}><View style={[styles.projectionBar, { width: `${Math.min(100, (projection.amount / max) * 100)}%` }]} /></View>
              <Text style={styles.projectionAmount}>{formatMoney(projection.amount, currency)}</Text>
            </View>;
          })}
        </View>
        <View style={styles.card}><View style={styles.cardHeading}><Text style={styles.sectionTitle}>Storico TFR</Text><Button label="+ Rilevazione" onPress={() => openForm("tfr")} /></View>
          {!annualTfrEntries.length ? <Text style={styles.empty}>Aggiungi una rilevazione per tenere traccia del TFR maturato.</Text> : annualTfrEntries.map((item) => <Pressable key={stringField(item.id)} onPress={() => openForm("tfr", item)} style={styles.row}><View style={styles.rowInfo}><Text style={styles.rowTitle}>{stringField(item.mese)}</Text><Text style={styles.muted}>{stringField(item.note) || "Dato manuale"}</Text></View><Text style={styles.value}>{formatMoney(numberField(item.maturato) + numberField(item.rivalutazione) - numberField(item.anticipo) - numberField(item.liquidazione), currency)}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Elimina rilevazione TFR ${stringField(item.mese)}`} onPress={(event) => { event.stopPropagation(); setPendingDelete({ type: "tfr", id: stringField(item.id), label: `la rilevazione TFR di ${stringField(item.mese)}` }); }} style={styles.rowDelete}><Text style={styles.rowDeleteText}>×</Text></Pressable></Pressable>)}
        </View>
      </> : null}

      {tab === "contratti" ? <>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Evoluzione della retribuzione</Text>
          {!careerTimeline.length ? <Text style={styles.empty}>Registra un contratto per visualizzare la RAL nel tempo.</Text> : careerTimeline.map((item) => (
            <View key={item.year} style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>{item.year} · {item.company}</Text>
                <Text style={styles.muted}>{item.bonus ? `Bonus registrati ${formatMoney(item.bonus, currency)}` : "Nessun bonus registrato"}</Text>
              </View>
              <Text style={styles.value}>{formatMoney(item.ral, currency)} RAL</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeading}><Text style={styles.sectionTitle}>Eventi di carriera</Text><Button label="+ Nuovo evento" onPress={() => openEventForm()} /></View>
          {!careerEvents.length ? <Text style={styles.empty}>Registra aumenti di RAL o bonus per mantenere lo storico della retribuzione.</Text> : careerEvents.map((item) => {
            const id = stringField(item.id);
            const isRaise = item.tipo === "aumento";
            return <View key={id} style={styles.eventRow}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>{isRaise ? "Aumento di RAL" : "Bonus"} · {stringField(item.data)}</Text>
                <Text style={styles.muted}>{stringField(item.note) || (isRaise ? "RAL aggiornata" : "Bonus registrato")}</Text>
              </View>
              <Text style={styles.value}>{formatMoney(isRaise ? numberField(item.ralDopo) : numberField(item.importo), currency)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Modifica evento ${stringField(item.data)}`} onPress={() => openEventForm(item)} style={styles.smallAction}><Text style={styles.smallActionText}>Modifica</Text></Pressable>
              {confirmEventDeleteId === id ? (
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" disabled={saving} onPress={() => void deleteCareerEvent(id)} style={styles.confirmEvent}><Text style={styles.confirmEventText}>Conferma</Text></Pressable>
                  <Pressable accessibilityRole="button" onPress={() => setConfirmEventDeleteId("")} style={styles.smallAction}><Text style={styles.smallActionText}>Annulla</Text></Pressable>
                </View>
              ) : <Pressable accessibilityRole="button" accessibilityLabel={`Elimina evento ${stringField(item.data)}`} onPress={() => setConfirmEventDeleteId(id)} style={styles.rowDelete}><Text style={styles.rowDeleteText}>×</Text></Pressable>}
            </View>;
          })}
        </View>

        <View style={styles.card}><View style={styles.cardHeading}><Text style={styles.sectionTitle}>Contratti</Text><Button label="+ Nuovo contratto" onPress={() => openForm("contratti")} /></View>
          {!jobs.length ? <Text style={styles.empty}>Registra un contratto per conservare RAL e stime della retribuzione.</Text> : jobs.map((job) => <Pressable key={stringField(job.id)} onPress={() => openForm("contratti", job)} style={styles.row}><View style={styles.rowInfo}><Text style={styles.rowTitle}>{stringField(job.azienda)}{job.ruolo ? ` · ${stringField(job.ruolo)}` : ""}</Text><Text style={styles.muted}>{stringField(job.assunzione)} – {stringField(job.fine) || "Attivo"} · {numberField(job.mensilita) || 12} mensilità</Text></View><Text style={styles.value}>{formatMoney(numberField(job.ral), currency)} RAL</Text><Pressable accessibilityRole="button" accessibilityLabel={`Elimina contratto ${stringField(job.azienda)}`} onPress={(event) => { event.stopPropagation(); setPendingDelete({ type: "contratti", id: stringField(job.id), label: `il contratto con ${stringField(job.azienda)}` }); }} style={styles.rowDelete}><Text style={styles.rowDeleteText}>×</Text></Pressable></Pressable>)}
        </View>
      </> : null}

      <Modal animationType="fade" transparent visible={eventFormVisible} onRequestClose={() => setEventFormVisible(false)}>
        {eventFormVisible ? <View style={styles.backdrop}><ScrollView contentContainerStyle={styles.dialog}>
          <Text style={styles.sectionTitle}>{editingEventId ? "Modifica evento" : "Nuovo evento di carriera"}</Text>
          <Text style={styles.label}>TIPO EVENTO</Text>
          <View style={styles.actions}>
            <Button label="Aumento RAL" secondary={eventDraft.tipo !== "aumento"} onPress={() => setEventDraft((current) => ({ ...current, tipo: "aumento" }))} />
            <Button label="Bonus" secondary={eventDraft.tipo !== "bonus"} onPress={() => setEventDraft((current) => ({ ...current, tipo: "bonus" }))} />
          </View>
          <View style={styles.field}><Text style={styles.label}>DATA (AAAA-MM-GG)</Text><TextInput onChangeText={(data) => setEventDraft((current) => ({ ...current, data }))} placeholder="2026-01-01" placeholderTextColor="#68758B" style={styles.input} value={eventDraft.data} /></View>
          <View style={styles.field}><Text style={styles.label}>{eventDraft.tipo === "aumento" ? "RAL AGGIORNATA" : "IMPORTO BONUS"}</Text><TextInput keyboardType="decimal-pad" onChangeText={(value) => setEventDraft((current) => eventDraft.tipo === "aumento" ? { ...current, ralDopo: value } : { ...current, importo: value })} placeholder="0" placeholderTextColor="#68758B" style={styles.input} value={eventDraft.tipo === "aumento" ? eventDraft.ralDopo : eventDraft.importo} /></View>
          <View style={styles.field}><Text style={styles.label}>NOTE (FACOLTATIVE)</Text><TextInput onChangeText={(note) => setEventDraft((current) => ({ ...current, note }))} placeholder="Dettagli dell’evento" placeholderTextColor="#68758B" style={styles.input} value={eventDraft.note} /></View>
          {eventError ? <Text style={styles.error}>{eventError}</Text> : null}
          <View style={styles.actions}><Button label="Annulla" secondary onPress={() => setEventFormVisible(false)} /><Button label={saving ? "Salvataggio…" : "Salva"} onPress={() => void saveCareerEvent()} /></View>
        </ScrollView></View> : null}
      </Modal>

      <Modal animationType="fade" transparent visible={pendingDelete !== null} onRequestClose={() => setPendingDelete(null)}>
        {pendingDelete ? (
          <View style={styles.backdrop}>
            <View style={styles.confirmDialog}>
              <Text style={styles.sectionTitle}>Eliminare il dato?</Text>
              <Text style={styles.muted}>Vuoi eliminare {pendingDelete.label}?</Text>
              <View style={styles.actions}>
                <Button label="Annulla" secondary onPress={() => setPendingDelete(null)} />
                <Button label={saving ? "Eliminazione…" : "Elimina"} onPress={() => void deletePendingRecord()} />
              </View>
            </View>
          </View>
        ) : null}
      </Modal>

      <Modal animationType="fade" transparent visible={formType !== null} onRequestClose={() => setFormType(null)}>
        {formType ? <View style={styles.backdrop}><ScrollView contentContainerStyle={styles.dialog}>
          <Text style={styles.sectionTitle}>{editingId ? "Modifica dato" : formType === "contratti" ? "Nuovo contratto" : formType === "stipendio" ? "Nuova mensilità" : "Rilevazione TFR"}</Text>
          {(formType === "contratti" ? JOB_FIELDS : formType === "stipendio" ? PAYSLIP_FIELDS : TFR_FIELDS).map((field) => <View key={field.key} style={styles.field}><Text style={styles.label}>{field.label}</Text><TextInput onChangeText={(value) => setDraft((current) => ({ ...current, [field.key]: value }))} keyboardType={["ral", "mensilita", "netto", "lordo", "straordinari", "premio", "rimborsi", "trattenute", "tfr", "bonus", "tredicesima", "quattordicesima", "altre", "maturato", "rivalutazione", "anticipo", "liquidazione"].includes(field.key) ? "decimal-pad" : "default"} placeholder={field.placeholder} placeholderTextColor="#68758B" style={styles.input} value={draft[field.key] ?? ""} /></View>)}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}><Button label="Annulla" secondary onPress={() => setFormType(null)} /><Button label={saving ? "Salvataggio…" : "Salva"} onPress={() => void saveRecord()} /></View>
        </ScrollView></View> : null}
      </Modal>
    </ScrollView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.muted}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}

function YearChooser({ year, maxYear, onChange }: { year: number; maxYear: number; onChange: (year: number) => void }) {
  return (
    <View style={styles.yearChooser}>
      <Pressable accessibilityRole="button" accessibilityLabel="Anno precedente" onPress={() => onChange(year - 1)} style={styles.yearButton}>
        <Text style={styles.yearButtonText}>‹</Text>
      </Pressable>
      <Text style={styles.yearValue}>{year}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Anno successivo" disabled={year >= maxYear} onPress={() => onChange(Math.min(maxYear, year + 1))} style={[styles.yearButton, year >= maxYear && styles.yearButtonDisabled]}>
        <Text style={[styles.yearButtonText, year >= maxYear && styles.yearButtonTextDisabled]}>›</Text>
      </Pressable>
    </View>
  );
}

function Button({ label, onPress, secondary = false }: { label: string; onPress: () => void; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, secondary && styles.secondaryButton]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text></Pressable>;
}

function asRecord(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function stringField(value: unknown): string { return typeof value === "string" ? value : ""; }
function numberField(value: unknown): number { return typeof value === "number" && Number.isFinite(value) ? value : 0; }
function parseAmount(value: string): number { return Number(value.trim().replace(/\s/g, "").replace(",", ".")); }
function isValidMonth(value: string): boolean { return /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }
function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function displayValue(value: unknown): string { return typeof value === "number" ? String(value) : stringField(value); }
function getMonthLabels(): { short: string }[] {
  return ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"].map((short) => ({ short }));
}
type TfrMonth = { mese: string; maturato: number; rivalutazione: number; anticipo: number; liquidazione: number; totale: number; manuale: boolean };
type CareerYear = { year: string; company: string; ral: number; bonus: number };
function ralForMonth(job: JsonRecord, events: JsonRecord[], date: string): number {
  const relevantRaises = events
    .filter((item) =>
      item.tipo === "aumento" &&
      stringField(item.data) <= date &&
      (!stringField(item.jobId) || stringField(item.jobId) === stringField(job.id)),
    )
    .sort((left, right) => stringField(left.data).localeCompare(stringField(right.data)));
  return relevantRaises.reduce((current, item) => numberField(item.ralDopo) || current, numberField(job.ral));
}
function buildCareerTimeline(jobs: JsonRecord[], events: JsonRecord[]): CareerYear[] {
  const startYears = jobs.map((job) => Number(stringField(job.assunzione).slice(0, 4))).filter(Number.isFinite);
  if (!startYears.length) return [];
  const firstYear = Math.min(...startYears);
  const currentYear = new Date().getFullYear();
  const rows: CareerYear[] = [];
  for (let year = firstYear; year <= currentYear; year++) {
    const applicableJobs = jobs
      .filter((job) => {
        const start = Number(stringField(job.assunzione).slice(0, 4));
        const end = stringField(job.fine) ? Number(stringField(job.fine).slice(0, 4)) : currentYear;
        return start <= year && end >= year;
      })
      .sort((left, right) => stringField(left.assunzione).localeCompare(stringField(right.assunzione)));
    const job = applicableJobs[applicableJobs.length - 1];
    if (!job) continue;
    rows.push({
      year: String(year),
      company: stringField(job.azienda) || "Contratto",
      ral: ralForMonth(job, events, `${year}-12-31`),
      bonus: events.filter((item) => item.tipo === "bonus" && stringField(item.data).startsWith(String(year))).reduce((sum, item) => sum + numberField(item.importo), 0),
    });
  }
  return rows;
}
function buildTfrSeries(payslips: JsonRecord[], jobs: JsonRecord[], entries: JsonRecord[], events: JsonRecord[]): TfrMonth[] {
  const allMonths = [...new Set([
    ...payslips.map((item) => stringField(item.mese)),
    ...entries.map((item) => stringField(item.mese)),
  ])].filter(isValidMonth).sort();
  const jobById = new Map(jobs.map((job) => [stringField(job.id), job]));
  const latestJob = jobs[0];
  let total = 0;
  return allMonths.map((month) => {
    const payslip = payslips.find((item) => stringField(item.mese) === month);
    const entry = entries.find((item) => stringField(item.mese) === month);
    const job = payslip ? jobById.get(stringField(payslip.jobId)) ?? latestJob : latestJob;
    const annualSalary = numberField(payslip?.ral) || (payslip ? numberField(payslip.lordo) * 12 : job ? ralForMonth(job, events, `${month}-31`) : 0);
    const calculatedAccrual = Math.max(0, ((annualSalary / 13.5) - annualSalary * 0.005) / 12);
    const accrued = entry?.manuale === true
      ? numberField(entry.maturato)
      : numberField(payslip?.tfr) > 0
        ? numberField(payslip?.tfr)
        : Math.round(calculatedAccrual * 100) / 100;
    const revaluation = entry && typeof entry.rivalutazione === "number"
      ? numberField(entry.rivalutazione)
      : Math.round(total * (0.015 / 12) * 100) / 100;
    const advance = numberField(entry?.anticipo);
    const liquidation = numberField(entry?.liquidazione);
    total = Math.round((total + accrued + revaluation - advance - liquidation) * 100) / 100;
    return { mese: month, maturato: accrued, rivalutazione: revaluation, anticipo: advance, liquidazione: liquidation, totale: total, manuale: entry?.manuale === true };
  });
}
function takeHome(item: JsonRecord): number {
  return ["netto", "bonus", "straordinari", "rimborsi", "premio", "tredicesima", "quattordicesima", "altre"].reduce((sum, key) => sum + numberField(item[key]), 0) - numberField(item.trattenute);
}

function replaceRecord(list: readonly import("../../lib/database.types").Json[], record: JsonRecord) {
  const index = list.findIndex((item) => stringField(asRecord(item).id) === stringField(record.id));
  if (index < 0) return [...list, record];
  return list.map((item, current) => current === index ? record : item);
}

const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 1180, alignSelf: "center", padding: 20, paddingBottom: 48, gap: 16 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  eyebrow: { color: "#77869E", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#F8FAFC", fontSize: 25, fontWeight: "800", marginTop: 4 },
  subtitle: { color: "#8491A6", fontSize: 12, marginTop: 6 },
  tabs: { flexDirection: "row", gap: 7, flexWrap: "wrap" },
  tab: { borderWidth: 1, borderColor: "#2B3850", borderRadius: 9, paddingVertical: 9, paddingHorizontal: 13 },
  activeTab: { borderColor: "#7185F1", backgroundColor: "#202A3F" },
  tabText: { color: "#9AA7BD", fontSize: 12, fontWeight: "700" },
  activeTabText: { color: "#F8FAFC" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flex: 1, minWidth: 160, backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 14, padding: 15 },
  metricValue: { color: "#F8FAFC", fontSize: 19, fontWeight: "800", marginTop: 8 },
  yearHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  yearChooser: { flexDirection: "row", alignItems: "center", gap: 8 },
  yearButton: { width: 32, height: 32, borderWidth: 1, borderColor: "#33415A", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  yearButtonDisabled: { opacity: 0.4 },
  yearButtonText: { color: "#E2E8F0", fontSize: 22, lineHeight: 25, fontWeight: "700" },
  yearButtonTextDisabled: { color: "#8290A9" },
  yearValue: { color: "#E2E8F0", fontSize: 13, fontWeight: "700" },
  card: { backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#253148", borderRadius: 16, padding: 17 },
  cardHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 8 },
  sectionTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  monthChart: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 5, marginTop: 16 },
  monthColumn: { flex: 1, alignItems: "center", gap: 7 },
  monthTrack: { width: "100%", height: 82, justifyContent: "flex-end", overflow: "hidden", borderRadius: 5, backgroundColor: "#1A263A" },
  monthBar: { width: "100%", borderRadius: 5, backgroundColor: "#7185F1" },
  monthLabel: { color: "#8290A9", fontSize: 9, fontWeight: "700" },
  projectionRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  projectionYear: { width: 42, color: "#A6B2C5", fontSize: 11, fontWeight: "700" },
  projectionTrack: { flex: 1, height: 9, borderRadius: 5, overflow: "hidden", backgroundColor: "#1A263A" },
  projectionBar: { height: "100%", borderRadius: 5, backgroundColor: "#7185F1" },
  projectionAmount: { width: 110, textAlign: "right", color: "#F8FAFC", fontSize: 11, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 7, flexWrap: "wrap" },
  button: { backgroundColor: "#697BE4", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 11 },
  buttonText: { color: "#FFF", fontSize: 11, fontWeight: "800" },
  secondaryButton: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#33415A" },
  secondaryText: { color: "#CBD5E1" },
  row: { borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  eventRow: { borderTopWidth: 1, borderTopColor: "#253148", paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  smallAction: { paddingHorizontal: 8, paddingVertical: 7 },
  smallActionText: { color: "#A5B4FC", fontSize: 10, fontWeight: "700" },
  confirmEvent: { borderRadius: 8, backgroundColor: "#9F1239", paddingHorizontal: 9, paddingVertical: 7 },
  confirmEventText: { color: "#FFF1F2", fontSize: 10, fontWeight: "700" },
  rowInfo: { flex: 1, minWidth: 0 },
  rowDelete: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "#30202A" },
  rowDeleteText: { color: "#FDA4AF", fontSize: 18, fontWeight: "700" },
  rowTitle: { color: "#E2E8F0", fontSize: 13, fontWeight: "700" },
  muted: { color: "#8290A9", fontSize: 11, marginTop: 3 },
  value: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  empty: { color: "#8491A6", fontSize: 13, lineHeight: 20, paddingVertical: 12 },
  backdrop: { flex: 1, backgroundColor: "#050914E8", justifyContent: "center", padding: 18 },
  dialog: { width: "100%", maxWidth: 520, alignSelf: "center", backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#33415A", borderRadius: 18, padding: 19, gap: 12 },
  confirmDialog: { width: "100%", maxWidth: 420, alignSelf: "center", backgroundColor: "#111A2A", borderWidth: 1, borderColor: "#33415A", borderRadius: 18, padding: 19, gap: 12 },
  field: { gap: 6 },
  label: { color: "#A6B2C5", fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  input: { borderWidth: 1, borderColor: "#33415A", borderRadius: 9, color: "#F8FAFC", paddingHorizontal: 11, paddingVertical: 10, fontSize: 13 },
  error: { color: "#FDA4AF", fontSize: 12 },
});
