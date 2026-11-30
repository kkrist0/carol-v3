import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { AuthScreen } from "./src/features/auth/AuthScreen";
import { getSupabaseClient, isSupabaseConfigured } from "./src/lib/supabase";

const FEATURES = [
  {
    number: "01",
    title: "Dati privati",
    description: "Ogni profilo avrà uno spazio cloud personale e protetto.",
  },
  {
    number: "02",
    title: "Un solo client",
    description: "La stessa app si adatterà a telefono, tablet e browser desktop.",
  },
  {
    number: "03",
    title: "Servizi centralizzati",
    description: "Quotazioni e loghi saranno serviti dal backend, senza chiavi nel client.",
  },
];

export default function App() {
  if (!isSupabaseConfigured) return <DevelopmentScreen />;
  return <AccountGate />;
}

function DevelopmentScreen() {
  const { width } = useWindowDimensions();
  const desktop = width >= 820;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.page, desktop && styles.pageDesktop]}>
          <View style={styles.header}>
            <View style={styles.brandMark}>
              <Text style={styles.brandInitial}>C</Text>
            </View>
            <View>
              <Text style={styles.brand}>C.A.R.O.L.</Text>
              <Text style={styles.brandCaption}>PERSONAL FINANCE</Text>
            </View>
            <View style={styles.previewBadge}>
              <View style={styles.previewDot} />
              <Text style={styles.previewText}>NUOVO CLIENT</Text>
            </View>
          </View>

          <View style={[styles.hero, desktop && styles.heroDesktop]}>
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>LA TUA FINANZA, CON PIÙ CONTROLLO</Text>
              <Text style={styles.title}>
                Tutto il tuo mondo finanziario.{"\n"}
                <Text style={styles.titleAccent}>Un’unica app.</Text>
              </Text>
              <Text style={styles.description}>
                Stiamo preparando una nuova versione, pensata per accompagnarti
                su mobile e desktop con dati cloud privati per il tuo account.
              </Text>
              <Text style={styles.safetyNote}>
                La versione che usi oggi non è stata modificata.
              </Text>
            </View>

            <View style={styles.previewCard}>
              <Text style={styles.cardLabel}>IL PROSSIMO PASSO</Text>
              <Text style={styles.cardTitle}>Una base più solida.</Text>
              <Text style={styles.cardDescription}>
                Un nuovo client multipiattaforma, un backend sicuro e un
                percorso di migrazione verificabile.
              </Text>
              <View style={styles.cardDivider} />
              <View style={styles.cardFooter}>
                <View style={styles.statusIndicator} />
                <Text style={styles.cardFooterText}>Progetto in costruzione</Text>
              </View>
            </View>
          </View>

          <View style={styles.featureHeader}>
            <Text style={styles.featureHeading}>COSA STIAMO COSTRUENDO</Text>
            <Text style={styles.featureSubheading}>
              Prima le fondamenta, poi la migrazione delle funzionalità.
            </Text>
          </View>

          <View style={[styles.features, desktop && styles.featuresDesktop]}>
            {FEATURES.map((feature) => (
              <View key={feature.number} style={styles.featureCard}>
                <Text style={styles.featureNumber}>{feature.number}</Text>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>{feature.description}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.footer}>
            C.A.R.O.L. · La tua versione attuale continua a funzionare separatamente.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function AccountGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let supabase: ReturnType<typeof getSupabaseClient>;
    try {
      supabase = getSupabaseClient();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Configurazione backend non valida.");
      setLoading(false);
      return;
    }
    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      setSession(data.session);
      setLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setAuthError(error instanceof Error ? error.message : "Impossibile leggere la sessione.");
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthError("");
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return (
      <View style={accountStyles.loading}>
        <ActivityIndicator color="#A5B4FC" />
      </View>
    );
  }

  if (!session) return <AuthScreen initialError={authError} />;

  async function signOut() {
    try {
      const { error } = await getSupabaseClient().auth.signOut();
      if (error) setAuthError(error.message);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Disconnessione non riuscita.");
    }
  }

  return (
    <View style={accountStyles.screen}>
      <Text style={accountStyles.brand}>C.A.R.O.L.</Text>
      <Text style={accountStyles.title}>Account collegato</Text>
      <Text style={accountStyles.email}>{session.user.email || "Account autenticato"}</Text>
      <Text style={accountStyles.note}>
        L’accesso è pronto. Il caricamento dei dati personali sarà attivato con la
        migrazione del client.
      </Text>
      {Boolean(authError) && <Text style={accountStyles.error}>{authError}</Text>}
      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        style={({ pressed }) => [accountStyles.button, pressed && accountStyles.buttonPressed]}
      >
        <Text style={accountStyles.buttonText}>Esci</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#080D18",
  },
  scrollContent: {
    flexGrow: 1,
  },
  page: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 28,
  },
  pageDesktop: {
    paddingHorizontal: 48,
    paddingTop: 36,
    paddingBottom: 40,
  },
  header: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 56,
  },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#8B9DF9",
  },
  brandInitial: {
    color: "#080D18",
    fontSize: 24,
    fontWeight: "800",
  },
  brand: {
    color: "#F8FAFC",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  brandCaption: {
    color: "#7F8AA3",
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.4,
    marginTop: 2,
  },
  previewBadge: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#27334A",
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  previewDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#5EEAD4",
  },
  previewText: {
    color: "#B7C2D8",
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1,
  },
  hero: {
    gap: 32,
    marginBottom: 64,
  },
  heroDesktop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 56,
  },
  heroCopy: {
    flex: 1,
  },
  eyebrow: {
    color: "#5EEAD4",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
    marginBottom: 18,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 40,
    lineHeight: 48,
    fontWeight: "800",
    letterSpacing: -1.5,
  },
  titleAccent: {
    color: "#A5B4FC",
  },
  description: {
    maxWidth: 560,
    color: "#9AA7BD",
    fontSize: 16,
    lineHeight: 25,
    marginTop: 20,
  },
  safetyNote: {
    color: "#5EEAD4",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 18,
  },
  previewCard: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    borderWidth: 1,
    borderColor: "#27334A",
    borderRadius: 24,
    backgroundColor: "#111A2A",
    padding: 26,
  },
  cardLabel: {
    color: "#8290A9",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  cardTitle: {
    color: "#F8FAFC",
    fontSize: 23,
    fontWeight: "700",
    marginTop: 20,
  },
  cardDescription: {
    color: "#9AA7BD",
    fontSize: 14,
    lineHeight: 22,
    marginTop: 10,
  },
  cardDivider: {
    height: 1,
    backgroundColor: "#27334A",
    marginTop: 24,
    marginBottom: 16,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusIndicator: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FBBF24",
  },
  cardFooterText: {
    color: "#B7C2D8",
    fontSize: 12,
  },
  featureHeader: {
    marginBottom: 18,
  },
  featureHeading: {
    color: "#F8FAFC",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  featureSubheading: {
    color: "#7F8AA3",
    fontSize: 13,
    marginTop: 7,
  },
  features: {
    gap: 12,
  },
  featuresDesktop: {
    flexDirection: "row",
  },
  featureCard: {
    flex: 1,
    minHeight: 140,
    borderWidth: 1,
    borderColor: "#202B40",
    borderRadius: 18,
    backgroundColor: "#0D1422",
    padding: 18,
  },
  featureNumber: {
    color: "#8B9DF9",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  featureTitle: {
    color: "#F1F5F9",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 16,
  },
  featureDescription: {
    color: "#8E9BB1",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 7,
  },
  footer: {
    color: "#657187",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 42,
  },
});

const accountStyles = StyleSheet.create({
  loading: {
    flex: 1,
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#080D18",
  },
  screen: {
    flex: 1,
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#080D18",
    padding: 24,
  },
  brand: {
    color: "#A5B4FC",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 26,
    fontWeight: "800",
    marginTop: 24,
  },
  email: {
    color: "#5EEAD4",
    fontSize: 14,
    marginTop: 10,
  },
  note: {
    maxWidth: 420,
    color: "#9AA7BD",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 20,
  },
  error: {
    color: "#FDA4AF",
    fontSize: 13,
    marginTop: 16,
  },
  button: {
    minWidth: 140,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 12,
    marginTop: 28,
  },
  buttonText: {
    color: "#F8FAFC",
    fontSize: 14,
    fontWeight: "700",
  },
  buttonPressed: {
    opacity: 0.75,
  },
});
