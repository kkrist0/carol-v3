import { Redirect, Stack, usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Archive, Settings } from "lucide-react-native";
import { useFinance } from "../../features/finance/FinanceProvider";
import { TransactionFormModal } from "../../features/finance/components/TransactionFormModal";
import { useAuth } from "../../features/auth/AuthProvider";
import { GlobalSearchModal } from "../../features/navigation/GlobalSearchModal";
import { NAV_ITEMS, orderNavigationItems } from "../../features/navigation/navItems";
import type { NavigationItem } from "../../features/navigation/navItems";
import { QuickTripExpenseModal } from "../../features/navigation/QuickTripExpenseModal";
import { ResponsiveNavigation } from "../../features/navigation/ResponsiveNavigation";
import { todayISO } from "../../features/finance/format";

export default function AppLayout() {
  const { configured, loading, session } = useAuth();

  if (loading) return <CenteredState label="Caricamento account…" />;
  if (!configured) return <Redirect href="/" />;
  if (!session) return <Redirect href="/sign-in" />;

  return <AppShell email={session.user.email || ""} />;
}

function AppShell({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= 768;
  const {
    state,
    loading,
    saving,
    error,
    clearError,
    reload,
    pendingMigrations,
    addTransaction,
    saveTripExpense,
    saveProfileState,
  } = useFinance();
  const { signOut, error: authError, clearError: clearAuthError } = useAuth();
  const [transactionModalOpen, setTransactionModalOpen] = useState(false);
  const [tripExpenseModalOpen, setTripExpenseModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      } else if (event.key === "Escape") {
        setSearchOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const orderedItems = orderNavigationItems(state?.settings.navOrder);
  const activeId = NAV_ITEMS.find((item) => String(item.href) === pathname)?.id ?? "dashboard";
  const currentDate = todayISO();
  const activeTrip = state?.settings.travelMode === true
    ? state.trips.find((trip) => trip.partenza <= currentDate && (!trip.ritorno || trip.ritorno >= currentDate)) ?? null
    : null;
  const visibleError = error || authError;

  async function saveNavigationOrder(itemIds: string[]) {
    if (!state) return;
    await saveProfileState({
      settings: { ...state.settings, navOrder: itemIds },
    });
  }

  function navigate(item: NavigationItem) {
    router.push(item.href);
  }

  return (
    <View style={[styles.screen, desktop && styles.desktopScreen]}>
      {desktop ? (
        <ResponsiveNavigation
          desktop
          items={orderedItems}
          activeId={activeId}
          email={email}
          saving={saving}
          hasError={Boolean(visibleError)}
          bottomInset={insets.bottom}
          onNavigate={navigate}
          onReorder={(ids) => void saveNavigationOrder(ids)}
          onSearch={() => setSearchOpen(true)}
          onSignOut={() => void signOut()}
          onQuickAction={() => activeTrip ? setTripExpenseModalOpen(true) : setTransactionModalOpen(true)}
          quickActionLabel={activeTrip ? `Aggiungi spesa a ${activeTrip.nome}` : "Nuovo movimento"}
          quickActionIsTravel={Boolean(activeTrip)}
        />
      ) : null}

      <View style={styles.main}>
        {Boolean(visibleError) ? (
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
        ) : null}

        {pendingMigrations.length > 0 ? (
          <View style={styles.migrationBanner}>
            <Text style={styles.migrationText}>
              Supabase da aggiornare: alcune funzioni restano in sola lettura finché non vengono applicate le migration {pendingMigrations.join(" e ")}.
            </Text>
          </View>
        ) : null}

        <View style={[styles.content, { paddingBottom: desktop ? 28 : Math.max(insets.bottom, 8) + 96 }]}>
          {loading ? (
            <CenteredState label="Caricamento dati…" />
          ) : error && !state ? (
            <LoadError message={error} onRetry={reload} />
          ) : (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: "#080D18" },
              }}
            />
          )}
        </View>
      </View>

      {!desktop ? (
        <ResponsiveNavigation
          desktop={false}
          items={orderedItems}
          activeId={activeId}
          email={email}
          saving={saving}
          hasError={Boolean(visibleError)}
          bottomInset={insets.bottom}
          onNavigate={navigate}
          onReorder={(ids) => void saveNavigationOrder(ids)}
          onSearch={() => setSearchOpen(true)}
          onSignOut={() => void signOut()}
          onQuickAction={() => activeTrip ? setTripExpenseModalOpen(true) : setTransactionModalOpen(true)}
          quickActionLabel={activeTrip ? `Aggiungi spesa a ${activeTrip.nome}` : "Nuovo movimento"}
          quickActionIsTravel={Boolean(activeTrip)}
        />
      ) : null}

      {transactionModalOpen ? (
        <TransactionFormModal
          visible
          saving={saving}
          accounts={state?.accounts ?? []}
          categories={state?.categories ?? []}
          onClose={() => setTransactionModalOpen(false)}
          onSave={addTransaction}
        />
      ) : null}
      {tripExpenseModalOpen && activeTrip ? (
        <QuickTripExpenseModal
          visible
          trip={activeTrip}
          accounts={state?.accounts ?? []}
          saving={saving}
          onClose={() => setTripExpenseModalOpen(false)}
          onSave={saveTripExpense}
        />
      ) : null}
      {searchOpen && state ? (
        <GlobalSearchModal
          visible
          state={state}
          onClose={() => setSearchOpen(false)}
          onNavigate={navigate}
          onCreateTransaction={() => setTransactionModalOpen(true)}
        />
      ) : null}
    </View>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Archive size={23} color="#FDA4AF" />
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
      <Settings size={20} color="#9AA7BD" />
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
  desktopScreen: {
    flexDirection: "row",
  },
  main: {
    flex: 1,
    minWidth: 0,
    minHeight: "100%",
    backgroundColor: "#080D18",
  },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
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
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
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
    marginTop: 4,
  },
  retryText: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "700",
  },
});
