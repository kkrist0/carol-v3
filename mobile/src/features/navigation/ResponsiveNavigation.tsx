import { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { ArrowDown, ArrowUp, LogOut, Menu, Plane, Search, X } from "lucide-react-native";
import type { NavigationItem } from "./navItems";

interface ResponsiveNavigationProps {
  desktop: boolean;
  items: NavigationItem[];
  activeId: string;
  email: string;
  saving: boolean;
  hasError: boolean;
  bottomInset: number;
  onNavigate: (item: NavigationItem) => void;
  onReorder: (itemIds: string[]) => void;
  onSearch: () => void;
  onSignOut: () => void;
  onQuickAction: () => void;
  quickActionLabel: string;
  quickActionIsTravel: boolean;
}

export function ResponsiveNavigation({
  desktop,
  items,
  activeId,
  email,
  saving,
  hasError,
  bottomInset,
  onNavigate,
  onReorder,
  onSearch,
  onSignOut,
  onQuickAction,
  quickActionLabel,
  quickActionIsTravel,
}: ResponsiveNavigationProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const { width } = useWindowDimensions();
  const narrowMenu = width < 360;

  function moveItem(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onReorder(next.map((item) => item.id));
  }

  if (desktop) {
    return (
      <>
      <View style={styles.sidebar}>
        <View style={styles.brand}>
          <View style={styles.brandMark}><Text style={styles.brandMarkText}>C</Text></View>
          <View>
            <Text style={styles.brandName}>C.A.R.O.L.</Text>
            <Text style={styles.brandSub}>ASSISTANT</Text>
          </View>
        </View>

        <View style={styles.sidebarHeading}>
          <Text style={styles.sectionCaption}>SEZIONI</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: reorderMode }}
            onPress={() => setReorderMode((value) => !value)}
            style={[styles.orderToggle, reorderMode && styles.orderToggleActive]}
          >
            <Text style={[styles.orderToggleText, reorderMode && styles.orderToggleTextActive]}>
              {reorderMode ? "Fine" : "Riordina"}
            </Text>
          </Pressable>
        </View>

        <ScrollView style={styles.desktopItems} contentContainerStyle={styles.desktopItemsContent} showsVerticalScrollIndicator={false}>
          {items.map((item, index) => (
            <NavigationRow
              key={item.id}
              item={item}
              active={item.id === activeId}
              reorder={reorderMode}
              first={index === 0}
              last={index === items.length - 1}
              onPress={() => onNavigate(item)}
              onMoveUp={() => moveItem(index, -1)}
              onMoveDown={() => moveItem(index, 1)}
            />
          ))}
        </ScrollView>

        <View style={styles.desktopFooter}>
          <Pressable accessibilityRole="button" onPress={onSearch} style={styles.searchButton}>
            <Search size={16} color="#AAB5C7" />
            <Text style={styles.searchLabel}>Cerca ovunque</Text>
            <Text style={styles.shortcut}>⌘K</Text>
          </Pressable>
          <SaveStatus saving={saving} hasError={hasError} />
          <AccountControl email={email} onSignOut={onSignOut} />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={quickActionLabel}
        onPress={onQuickAction}
        style={[styles.desktopFab, quickActionIsTravel && styles.desktopFabTravel]}
      >
        {quickActionIsTravel ? <Plane size={23} color="#5EEAD4" /> : <Text style={styles.fabPlus}>+</Text>}
      </Pressable>
      </>
    );
  }

  return (
    <>
      <View style={[styles.mobileDock, { bottom: Math.max(bottomInset, 8) + 10 }]}>
        <View accessibilityRole="tablist" style={styles.bottomBar}>
          {items.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = item.id === activeId;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                onPress={() => onNavigate(item)}
                style={[styles.bottomItem, active && styles.bottomItemActive]}
              >
                <Icon size={20} color={active ? "#5EEAD4" : "#8996AC"} strokeWidth={2} />
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Apri menu"
            onPress={() => setMenuOpen(true)}
            style={styles.bottomItem}
          >
            <Menu size={21} color="#AAB5C7" />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={quickActionLabel}
          onPress={onQuickAction}
          style={[styles.fab, quickActionIsTravel && styles.fabTravel]}
        >
          {quickActionIsTravel ? <Plane size={23} color="#5EEAD4" /> : <Text style={styles.fabPlus}>+</Text>}
        </Pressable>
      </View>

      <Modal animationType="slide" transparent visible={menuOpen} onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Chiudi menu" onPress={() => setMenuOpen(false)} style={StyleSheet.absoluteFill} />
          <View style={[styles.sheet, { paddingBottom: Math.max(bottomInset, 8) + 12 }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeading}>
              <View style={styles.sheetTitleGroup}>
                <Text style={styles.brandSub}>C.A.R.O.L.</Text>
                <Text style={styles.sheetTitle}>Navigazione</Text>
                <Text numberOfLines={1} style={styles.sheetCurrent}>Sezione attuale: {items.find((item) => item.id === activeId)?.label ?? "Dashboard"}</Text>
              </View>
              <View style={styles.sheetActions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Cerca ovunque" onPress={() => { setMenuOpen(false); onSearch(); }} style={styles.headerIcon}>
                  <Search size={19} color="#DCE4F1" />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: reorderMode }}
                  onPress={() => setReorderMode((value) => !value)}
                  style={[styles.orderToggle, reorderMode && styles.orderToggleActive]}
                >
                  <Text style={[styles.orderToggleText, reorderMode && styles.orderToggleTextActive]}>{reorderMode ? "Fine" : "Riordina"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Chiudi menu" onPress={() => setMenuOpen(false)} style={styles.headerIcon}>
                  <X size={20} color="#DCE4F1" />
                </Pressable>
              </View>
            </View>
            <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetGrid}>
              {items.map((item, index) => (
                <NavigationRow
                  key={item.id}
                  item={item}
                  active={item.id === activeId}
                  reorder={reorderMode}
                  first={index === 0}
                  last={index === items.length - 1}
                  onPress={() => { onNavigate(item); setMenuOpen(false); }}
                  onMoveUp={() => moveItem(index, -1)}
                  onMoveDown={() => moveItem(index, 1)}
                  mobile
                  wide={!narrowMenu}
                />
              ))}
            </ScrollView>
            <View style={styles.sheetFooter}>
              <SaveStatus saving={saving} hasError={hasError} />
              <AccountControl email={email} onSignOut={() => { setMenuOpen(false); onSignOut(); }} />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function NavigationRow({
  item,
  active,
  reorder,
  first,
  last,
  onPress,
  onMoveUp,
  onMoveDown,
  mobile = false,
  wide = false,
}: {
  item: NavigationItem;
  active: boolean;
  reorder: boolean;
  first: boolean;
  last: boolean;
  onPress: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  mobile?: boolean;
  wide?: boolean;
}) {
  const Icon = item.icon;
  if (mobile) {
    return (
      <View style={[styles.mobileRow, wide && styles.mobileRowWide, active && styles.mobileRowActive]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          onPress={onPress}
          style={styles.mobileRowPress}
        >
          <View style={[styles.mobileIcon, active && styles.mobileIconActive]}>
            <Icon size={19} color={active ? "#C7D2FE" : "#B8C3D4"} />
          </View>
          <Text numberOfLines={1} style={[styles.mobileLabel, active && styles.activeText]}>{item.label}</Text>
        </Pressable>
        {reorder ? <ReorderButtons first={first} last={last} onMoveUp={onMoveUp} onMoveDown={onMoveDown} /> : null}
      </View>
    );
  }
  return (
    <View style={[styles.desktopRow, active && styles.desktopRowActive]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={styles.desktopRowPress}
      >
        {active ? <View style={styles.activeMarker} /> : null}
        <Icon size={17} color={active ? "#E2E8F0" : "#8B97AA"} strokeWidth={2} />
        <Text numberOfLines={1} style={[styles.desktopLabel, active && styles.activeText]}>{item.label}</Text>
      </Pressable>
      {reorder ? <ReorderButtons first={first} last={last} onMoveUp={onMoveUp} onMoveDown={onMoveDown} /> : null}
    </View>
  );
}

function ReorderButtons({ first, last, onMoveUp, onMoveDown }: { first: boolean; last: boolean; onMoveUp: () => void; onMoveDown: () => void }) {
  return (
    <View style={styles.reorderButtons}>
      <Pressable accessibilityRole="button" accessibilityLabel="Sposta in alto" disabled={first} onPress={onMoveUp} style={styles.reorderButton}>
        <ArrowUp size={14} color={first ? "#465268" : "#DCE4F1"} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Sposta in basso" disabled={last} onPress={onMoveDown} style={styles.reorderButton}>
        <ArrowDown size={14} color={last ? "#465268" : "#DCE4F1"} />
      </Pressable>
    </View>
  );
}

function SaveStatus({ saving, hasError }: { saving: boolean; hasError: boolean }) {
  const label = hasError ? "Errore di sincronizzazione" : saving ? "Salvataggio nel cloud…" : "Dati sincronizzati";
  return (
    <View accessibilityRole="status" style={styles.statusRow}>
      <View style={[styles.statusDot, hasError ? styles.statusError : saving ? styles.statusSaving : styles.statusSaved]} />
      <Text style={[styles.statusText, hasError && styles.statusTextError]}>{label}</Text>
    </View>
  );
}

function AccountControl({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  return (
    <View style={styles.accountRow}>
      <View style={styles.avatar}><Text style={styles.avatarText}>{email.slice(0, 1).toUpperCase() || "U"}</Text></View>
      <View style={styles.accountDetails}>
        <Text style={styles.accountLabel}>ACCOUNT</Text>
        <Text numberOfLines={1} style={styles.accountEmail}>{email}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Esci dall’account" onPress={onSignOut} style={styles.signOut}>
        <LogOut size={16} color="#AAB5C7" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 224,
    flexShrink: 0,
    minHeight: "100%",
    backgroundColor: "#0D1422",
    borderRightWidth: 1,
    borderRightColor: "#202B40",
    paddingHorizontal: 15,
    paddingTop: 22,
    paddingBottom: 15,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 3, marginBottom: 24 },
  brandMark: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#202A3F", borderWidth: 1, borderColor: "#39496A" },
  brandMarkText: { color: "#A5B4FC", fontSize: 20, fontWeight: "900" },
  brandName: { color: "#F8FAFC", fontSize: 17, fontWeight: "800", letterSpacing: -0.5 },
  brandSub: { color: "#77869E", fontSize: 8, fontWeight: "800", letterSpacing: 1.8 },
  sidebarHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, marginBottom: 8 },
  sectionCaption: { color: "#63718A", fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
  orderToggle: { borderWidth: 1, borderColor: "#2B3850", borderRadius: 8, paddingVertical: 5, paddingHorizontal: 8 },
  orderToggleActive: { borderColor: "#586FC6", backgroundColor: "#202A3F" },
  orderToggleText: { color: "#8190A9", fontSize: 9, fontWeight: "700" },
  orderToggleTextActive: { color: "#C7D2FE" },
  desktopItems: { flex: 1 },
  desktopItemsContent: { gap: 4, paddingBottom: 10 },
  desktopRow: { minHeight: 40, flexDirection: "row", alignItems: "center", borderRadius: 10, paddingRight: 4 },
  desktopRowActive: { backgroundColor: "rgba(255,255,255,0.07)" },
  desktopRowPress: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 11 },
  activeMarker: { position: "absolute", left: 0, top: 11, bottom: 11, width: 3, borderRadius: 3, backgroundColor: "#5EEAD4" },
  desktopLabel: { flex: 1, color: "#9AA7BD", fontSize: 12, fontWeight: "600" },
  activeText: { color: "#F8FAFC", fontWeight: "700" },
  reorderButtons: { flexDirection: "row", alignItems: "center", gap: 2 },
  reorderButton: { width: 28, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 7, backgroundColor: "rgba(255,255,255,0.05)" },
  desktopFooter: { gap: 12, marginTop: 14 },
  searchButton: { minHeight: 40, borderWidth: 1, borderColor: "#2A354A", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.035)", flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10 },
  searchLabel: { flex: 1, color: "#AAB5C7", fontSize: 11 },
  shortcut: { color: "#78869C", backgroundColor: "rgba(255,255,255,0.07)", borderRadius: 5, overflow: "hidden", paddingHorizontal: 5, paddingVertical: 3, fontSize: 9 },
  statusRow: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusSaved: { backgroundColor: "#34D399" },
  statusSaving: { backgroundColor: "#FBBF24" },
  statusError: { backgroundColor: "#FB7185" },
  statusText: { flex: 1, color: "#8491A6", fontSize: 10 },
  statusTextError: { color: "#FDA4AF" },
  accountRow: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#202B40", paddingTop: 12 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#293654", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#C7D2FE", fontSize: 12, fontWeight: "800" },
  accountDetails: { flex: 1, minWidth: 0 },
  accountLabel: { color: "#63718A", fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  accountEmail: { color: "#CFD7E5", fontSize: 10, marginTop: 2 },
  signOut: { width: 34, height: 34, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.04)", alignItems: "center", justifyContent: "center" },
  mobileDock: { position: "absolute", left: 16, right: 16, alignSelf: "center", maxWidth: 520, flexDirection: "row", alignItems: "center", gap: 9, zIndex: 30 },
  desktopFab: { position: "absolute", right: 30, bottom: 28, width: 58, height: 58, borderRadius: 18, backgroundColor: "rgba(99,102,241,0.18)", borderWidth: 1, borderColor: "rgba(129,140,248,0.4)", alignItems: "center", justifyContent: "center", zIndex: 30 },
  desktopFabTravel: { backgroundColor: "rgba(20,184,166,0.16)", borderColor: "rgba(45,212,191,0.4)" },
  bottomBar: { flex: 1, height: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 3, paddingHorizontal: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 30, backgroundColor: "rgba(19,27,42,0.92)" },
  bottomItem: { flex: 1, height: 42, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  bottomItemActive: { backgroundColor: "rgba(255,255,255,0.09)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  fab: { width: 58, height: 58, borderRadius: 29, backgroundColor: "rgba(99,102,241,0.18)", borderWidth: 1, borderColor: "rgba(129,140,248,0.4)", alignItems: "center", justifyContent: "center" },
  fabTravel: { backgroundColor: "rgba(20,184,166,0.16)", borderColor: "rgba(45,212,191,0.4)" },
  fabPlus: { color: "#C7D2FE", fontSize: 31, fontWeight: "300", lineHeight: 35, marginTop: -2 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet: { width: "100%", maxWidth: 560, maxHeight: "88%", alignSelf: "center", overflow: "hidden", borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(16,23,37,0.98)", paddingTop: 10 },
  sheetHandle: { width: 40, height: 4, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.2)", alignSelf: "center", marginBottom: 14 },
  sheetHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 17, paddingBottom: 12 },
  sheetTitleGroup: { flex: 1, minWidth: 0 },
  sheetTitle: { color: "#F8FAFC", fontSize: 20, fontWeight: "800", marginTop: 2 },
  sheetCurrent: { color: "#8491A6", fontSize: 10, marginTop: 4 },
  sheetActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center" },
  sheetList: { flexShrink: 1, minHeight: 0 },
  sheetGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  mobileRow: { width: "100%", minHeight: 64, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 15, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 9, paddingVertical: 7 },
  mobileRowWide: { width: "48%" },
  mobileRowActive: { borderColor: "rgba(129,140,248,0.45)", backgroundColor: "rgba(99,102,241,0.16)" },
  mobileRowPress: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  mobileIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center" },
  mobileIconActive: { backgroundColor: "rgba(255,255,255,0.1)" },
  mobileLabel: { flex: 1, color: "#D0D8E6", fontSize: 12, fontWeight: "600" },
  sheetFooter: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)", paddingHorizontal: 17, paddingTop: 9, gap: 4 },
});
