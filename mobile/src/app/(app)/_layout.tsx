import { Link, Redirect, Stack, usePathname } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FinanceProvider, useFinance } from "../../features/finance/FinanceProvider";
import { useAuth } from "../../features/auth/AuthProvider";

const NAV_ITEMS = [
  { href: "/dashboard" as const, label: "Panoramica" },
  { href: "/transactions" as const, label: "Movimenti" },
  { href: "/accounts" as const, label: "Conti" },
  { href: "/categories" as const, label: "Categorie" },
  { href: "/budget" as const, label: "Budget" },
  { href: "/goals" as const, label: "Obiettivi" },
  { href: "/recurring" as const, label: "Ricorrenti" },
  { href: "/credits" as const, label: "Crediti" },
];

export default function AppLayout() {
  const { configured, loading, session } = useAuth();

  if (loading) return <CenteredState label="Caricamento account…" />;
  if (!configured) return <Redirect href="/" />;
  if (!session) return <Redirect href="/sign-in" />;

  return (
    <FinanceProvider>
      <AppShell email={session.user.email || ""} />
    </FinanceProvider>
  );
}

function AppShell({ email }: { email: string }) {
  const pathname = usePathname();
  const { state, loading, saving, error, clearError, reload, pendingMigrations } = useFinance();
  const { signOut, error: authError, clearError: clearAuthError } = useAuth();
  const visibleError = error || authError;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerInner}>
          <Link href="/dashboard" style={styles.brand}>C.A.R.O.L.</Link>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nav}>
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link key={item.href} href={item.href} asChild>
                  <Pressable style={StyleSheet.flatten([styles.navItem, active && styles.navItemActive])}>
                    <Text style={[styles.navLabel, active && styles.navLabelActive]}>{item.label}</Text>
                  </Pressable>
                </Link>
              );
            })}
          </ScrollView>
          <View style={styles.account}>
            <Text numberOfLines={1} style={styles.email}>{email}</Text>
            <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOut}>
              <Text style={styles.signOutText}>Esci</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {Boolean(visibleError) && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{visibleError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              clearError();
              clearAuthError();
            }}
          >
            <Text style={styles.dismiss}>Chiudi</Text>
          </Pressable>
        </View>
      )}
      {pendingMigrations.length > 0 ? (
        <View style={styles.migrationBanner}>
          <Text style={styles.migrationText}>
            Supabase da aggiornare: alcune funzioni restano in sola lettura finché non vengono applicate le migration {pendingMigrations.join(" e ")}.
          </Text>
        </View>
      ) : null}
      {saving && <Text style={styles.saving}>Salvataggio nel cloud…</Text>}
      <View style={styles.content}>
        {loading ? (
          <CenteredState label="Caricamento dati…" />
        ) : error && !state ? (
          <LoadError message={error} onRetry={reload} />
        ) : (
          <Stack screenOptions={{ headerShown: false }} />
        )}
      </View>
    </View>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.errorText}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
        <Text style={styles.retryText}>Riprova</Text>
      </Pressable>
    </View>
  );
}

function CenteredState({ label }: { label: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.loadingLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: "100%",
    backgroundColor: "#080D18",
  },
  header: {
    borderBottomWidth: 1,
    borderBottomColor: "#202B40",
    backgroundColor: "#0D1422",
  },
  headerInner: {
    width: "100%",
    maxWidth: 1180,
    minHeight: 66,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 20,
  },
  brand: {
    color: "#A5B4FC",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 1.3,
    textDecorationLine: "none",
  },
  nav: {
    alignItems: "center",
    gap: 6,
  },
  navItem: {
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  navItemActive: {
    backgroundColor: "#202A3F",
  },
  navLabel: {
    color: "#9AA7BD",
    fontSize: 13,
    fontWeight: "600",
  },
  navLabelActive: {
    color: "#F8FAFC",
  },
  account: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginLeft: "auto",
  },
  email: {
    maxWidth: 190,
    color: "#8290A9",
    fontSize: 11,
  },
  signOut: {
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  signOutText: {
    color: "#CBD5E1",
    fontSize: 11,
    fontWeight: "700",
  },
  errorBanner: {
    maxWidth: 1180,
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    backgroundColor: "#3A1822",
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    paddingHorizontal: 18,
  },
  migrationBanner: {
    borderBottomWidth: 1,
    borderBottomColor: "#785B23",
    backgroundColor: "#352812",
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  migrationText: {
    alignSelf: "center",
    maxWidth: 1180,
    color: "#FDE68A",
    fontSize: 11,
    lineHeight: 16,
  },
  errorText: {
    flex: 1,
    color: "#FDA4AF",
    fontSize: 12,
    lineHeight: 18,
  },
  dismiss: {
    color: "#F8FAFC",
    fontSize: 11,
    fontWeight: "700",
  },
  saving: {
    alignSelf: "center",
    color: "#FBBF24",
    fontSize: 11,
    marginTop: 8,
  },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 32,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingLabel: {
    color: "#9AA7BD",
    fontSize: 14,
  },
  retry: {
    borderWidth: 1,
    borderColor: "#55617A",
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 9,
    marginTop: 16,
  },
  retryText: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "700",
  },
});
