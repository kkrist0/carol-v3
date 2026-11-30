import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFinance } from "./FinanceProvider";
import { createCategoryId, type Category } from "./model";
import { CategoryFormModal, type CategoryDraft } from "./components/CategoryFormModal";

export function CategoriesScreen() {
  const { state, saveCategory, removeCategory, createGroup, removeGroup, saving } = useFinance();
  const [formVisible, setFormVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const [groupError, setGroupError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
  const groupedCategories = useMemo(
    () =>
      (state?.groups ?? []).map((group) => ({
        name: group,
        categories: [...(state?.categories ?? [])]
          .filter((category) => category.gruppi.includes(group))
          .sort((left, right) => left.ordine - right.ordine),
      })),
    [state?.categories, state?.groups],
  );
  const ungroupedCategories = state?.categories.filter((category) => !category.gruppi.length) ?? [];
  if (!state) return null;
  const currentState = state;

  async function saveDraft(draft: CategoryDraft): Promise<boolean> {
    const category: Category = {
      ...(editingCategory ?? {}),
      id: editingCategory?.id ?? createCategoryId(),
      nome: draft.nome.trim(),
      icona: draft.icona,
      colore: draft.colore,
      ordine:
        editingCategory?.ordine ??
        Math.max(-1, ...currentState.categories.map((item) => item.ordine)) + 1,
      gruppo: draft.gruppi.join("|"),
      gruppi: draft.gruppi,
      sottocategorie: draft.sottocategorie,
    };
    const saved = await saveCategory(category);
    if (saved) {
      setFormVisible(false);
      setEditingCategory(null);
    }
    return saved;
  }

  async function detachCategory(category: Category, group: string): Promise<void> {
    const groups = category.gruppi.filter((item) => item !== group);
    if (!groups.length) {
      setPendingDelete(category);
      return;
    }
    await saveCategory({ ...category, gruppo: groups.join("|"), gruppi: groups });
  }

  async function addGroup(): Promise<void> {
    const name = newGroup.trim();
    if (!name) {
      return;
    }
    if (currentState.groups.some((group) => group.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setGroupError("Esiste già un gruppo con questo nome.");
      return;
    }
    setGroupError("");
    const created = await createGroup(name);
    if (created) setNewGroup("");
  }

  async function confirmDeleteCategory(): Promise<void> {
    if (!pendingDelete) return;
    const deleted = await removeCategory(pendingDelete.id);
    if (deleted) setPendingDelete(null);
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={styles.eyebrow}>STRUTTURA FINANZIARIA</Text>
            <Text style={styles.title}>Categorie</Text>
            <Text style={styles.caption}>Organizza movimenti, gruppi e sottocategorie</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => {
              setEditingCategory(null);
              setFormVisible(true);
            }}
            style={[styles.primaryButton, saving && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>+ Nuova</Text>
          </Pressable>
        </View>

        {groupedCategories.map(({ name, categories }) => (
          <View key={name} style={styles.groupCard}>
            <View style={styles.groupHeading}>
              <Text style={styles.groupTitle}>{name}</Text>
              <Text style={styles.groupCount}>{categories.length}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={saving || categories.length > 0}
                onPress={() => void removeGroup(name)}
                style={styles.groupDelete}
              >
                <Text style={[styles.groupDeleteText, categories.length > 0 && styles.muted]}>
                  Elimina gruppo
                </Text>
              </Pressable>
            </View>
            {categories.length ? (
              categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  disabled={saving}
                  onDelete={() => setPendingDelete(category)}
                  onEdit={() => {
                    setEditingCategory(category);
                    setFormVisible(true);
                  }}
                  onRemoveFromGroup={() => void detachCategory(category, name)}
                />
              ))
            ) : (
              <Text style={styles.emptyGroup}>Gruppo vuoto: aggiungi o sposta qui una categoria.</Text>
            )}
          </View>
        ))}

        {ungroupedCategories.length ? (
          <View style={styles.groupCard}>
            <View style={styles.groupHeading}>
              <Text style={styles.groupTitle}>Senza gruppo</Text>
              <Text style={styles.groupCount}>{ungroupedCategories.length}</Text>
            </View>
            {ungroupedCategories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                disabled={saving}
                onDelete={() => setPendingDelete(category)}
                onEdit={() => {
                  setEditingCategory(category);
                  setFormVisible(true);
                }}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.groupCard}>
          <Text style={styles.newGroupTitle}>Nuovo gruppo</Text>
          <View style={styles.newGroupRow}>
            <TextInput
              onChangeText={(value) => {
                setNewGroup(value);
                setGroupError("");
              }}
              onSubmitEditing={() => void addGroup()}
              placeholder="Es. Famiglia, Auto, Business"
              placeholderTextColor="#68758B"
              style={styles.input}
              value={newGroup}
            />
            <Pressable
              accessibilityRole="button"
              disabled={saving || !newGroup.trim()}
              onPress={() => void addGroup()}
              style={[styles.secondaryButton, (saving || !newGroup.trim()) && styles.disabled]}
            >
              <Text style={styles.secondaryButtonText}>Crea</Text>
            </Pressable>
          </View>
          {groupError ? <Text style={styles.formError}>{groupError}</Text> : null}
        </View>
      </ScrollView>

      <CategoryFormModal
        category={editingCategory}
        groups={currentState.groups}
        onClose={() => {
          setFormVisible(false);
          setEditingCategory(null);
        }}
        onSave={saveDraft}
        saving={saving}
        visible={formVisible}
      />
      <Modal
        animationType="fade"
        onRequestClose={() => setPendingDelete(null)}
        transparent
        visible={pendingDelete !== null}
      >
        <View style={styles.backdrop}>
          <View style={styles.confirmDialog}>
            <Text style={styles.confirmTitle}>Eliminare la categoria?</Text>
            <Text style={styles.confirmText}>
              {pendingDelete
                ? `“${pendingDelete.nome}” verrà rimossa. I movimenti resteranno nello storico senza categoria e i budget associati verranno eliminati.`
                : ""}
            </Text>
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => setPendingDelete(null)}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelText}>Annulla</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => void confirmDeleteCategory()}
                style={[styles.deleteButton, saving && styles.disabled]}
              >
                <Text style={styles.deleteButtonText}>{saving ? "Eliminazione…" : "Elimina"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

function CategoryRow({
  category,
  disabled,
  onEdit,
  onDelete,
  onRemoveFromGroup,
}: {
  category: Category;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRemoveFromGroup?: () => void;
}) {
  return (
    <View style={styles.categoryRow}>
      <View style={[styles.categoryIcon, { backgroundColor: `${category.colore}22`, borderColor: `${category.colore}55` }]}>
        <Text style={styles.categoryIconText}>{category.icona}</Text>
      </View>
      <View style={styles.categoryInfo}>
        <Text numberOfLines={1} style={styles.categoryName}>{category.nome}</Text>
        <Text style={styles.categoryMeta}>
          {category.sottocategorie.length
            ? `${category.sottocategorie.length} sottocategorie`
            : "Nessuna sottocategoria"}
        </Text>
      </View>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onEdit} style={styles.actionButton}>
        <Text style={styles.actionText}>Modifica</Text>
      </Pressable>
      {onRemoveFromGroup ? (
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={onRemoveFromGroup}
          style={styles.iconButton}
        >
          <Text style={styles.deleteText}>−</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onDelete} style={styles.iconButton}>
        <Text style={styles.deleteText}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 1180,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 36,
    gap: 14,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    marginBottom: 6,
  },
  headingCopy: { flex: 1 },
  eyebrow: { color: "#8B9DF9", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "800", marginTop: 5 },
  caption: { color: "#8694AA", fontSize: 12, marginTop: 5 },
  primaryButton: {
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#A5B4FC",
    paddingHorizontal: 14,
  },
  primaryButtonText: { color: "#0D1422", fontSize: 12, fontWeight: "800" },
  groupCard: {
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 16,
    backgroundColor: "#0D1422",
    padding: 14,
  },
  groupHeading: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  groupTitle: { color: "#E8EDF6", fontSize: 12, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase" },
  groupCount: { color: "#64748B", fontSize: 11 },
  groupDelete: { marginLeft: "auto", padding: 5 },
  groupDeleteText: { color: "#FDA4AF", fontSize: 10, fontWeight: "600" },
  muted: { color: "#536176" },
  emptyGroup: { color: "#64748B", fontSize: 11, paddingVertical: 12 },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#202B40",
    paddingVertical: 10,
  },
  categoryIcon: {
    width: 34,
    height: 34,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryIconText: { fontSize: 16 },
  categoryInfo: { flex: 1, minWidth: 0 },
  categoryName: { color: "#E8EDF6", fontSize: 12, fontWeight: "700" },
  categoryMeta: { color: "#7F8AA3", fontSize: 10, marginTop: 3 },
  actionButton: { borderWidth: 1, borderColor: "#33415A", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7 },
  actionText: { color: "#CBD5E1", fontSize: 10, fontWeight: "700" },
  iconButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  deleteText: { color: "#FDA4AF", fontSize: 17, fontWeight: "700" },
  newGroupTitle: { color: "#E8EDF6", fontSize: 12, fontWeight: "700", marginBottom: 10 },
  formError: { color: "#FDA4AF", fontSize: 11, marginTop: 8 },
  newGroupRow: { flexDirection: "row", gap: 9 },
  input: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 10,
    color: "#F8FAFC",
    fontSize: 12,
    paddingHorizontal: 12,
  },
  secondaryButton: { minHeight: 42, justifyContent: "center", borderRadius: 10, backgroundColor: "#202A3F", paddingHorizontal: 14 },
  secondaryButtonText: { color: "#CBD5E1", fontSize: 11, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(2,6,16,0.82)", padding: 18 },
  confirmDialog: { width: "100%", maxWidth: 420, borderRadius: 16, borderWidth: 1, borderColor: "#33415A", backgroundColor: "#111A2B", padding: 20 },
  confirmTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  confirmText: { color: "#A8B3C6", fontSize: 12, lineHeight: 18, marginTop: 10 },
  confirmActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 20 },
  cancelButton: { minHeight: 38, justifyContent: "center", borderRadius: 9, borderWidth: 1, borderColor: "#33415A", paddingHorizontal: 13 },
  cancelText: { color: "#CBD5E1", fontSize: 11, fontWeight: "700" },
  deleteButton: { minHeight: 38, justifyContent: "center", borderRadius: 9, backgroundColor: "#9F354D", paddingHorizontal: 13 },
  deleteButtonText: { color: "#FFF1F2", fontSize: 11, fontWeight: "800" },
});
