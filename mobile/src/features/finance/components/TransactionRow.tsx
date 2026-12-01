import { Pressable, StyleSheet, Text, View } from "react-native";
import { Pencil } from "lucide-react-native";
import type { Transaction } from "../model";
import { formatMoney, formatTransactionDate } from "../format";

interface TransactionRowProps {
  transaction: Transaction;
  currency: string;
  accountName?: string;
  categoryName?: string;
  onEdit?: () => void;
  onDelete?: () => void;
  disabled?: boolean;
}

export function TransactionRow({
  transaction,
  currency,
  accountName,
  categoryName,
  onEdit,
  onDelete,
  disabled = false,
}: TransactionRowProps) {
  const income = transaction.tipo === "entrata";
  const categoryLabel = categoryName || transaction.categoriaNome || transaction.categoria;
  const title = transaction.note.trim() || categoryLabel || "Movimento";
  const subtitle = [categoryLabel, accountName, formatTransactionDate(transaction.data)]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.row}>
      <View style={[styles.indicator, income ? styles.incomeIndicator : styles.expenseIndicator]} />
      <View style={styles.details}>
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Text style={[styles.amount, income ? styles.income : styles.expense]}>
        {income ? "+" : "−"}{formatMoney(transaction.importo, currency)}
      </Text>
      {onEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Modifica ${title}`}
          disabled={disabled}
          onPress={onEdit}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed, disabled && styles.disabled]}
        >
          <Pencil size={14} color="#AAB5C7" />
        </Pressable>
      ) : null}
      {onDelete && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Elimina ${title}`}
          disabled={disabled}
          onPress={onDelete}
          style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed, disabled && styles.disabled]}
        >
          <Text style={styles.deleteText}>×</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#202B40",
    paddingVertical: 11,
  },
  indicator: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  incomeIndicator: {
    backgroundColor: "#5EEAD4",
  },
  expenseIndicator: {
    backgroundColor: "#F472B6",
  },
  details: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: "#E8EDF6",
    fontSize: 13,
    fontWeight: "600",
  },
  subtitle: {
    color: "#7F8AA3",
    fontSize: 11,
    marginTop: 5,
  },
  amount: {
    fontSize: 13,
    fontWeight: "700",
  },
  income: {
    color: "#5EEAD4",
  },
  expense: {
    color: "#FDA4AF",
  },
  deleteButton: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    marginLeft: 2,
  },
  actionButton: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  deleteText: {
    color: "#8491A7",
    fontSize: 20,
  },
  pressed: {
    backgroundColor: "#253148",
  },
  disabled: {
    opacity: 0.4,
  },
});
