import { StyleSheet, Text, View } from "react-native";

interface MetricCardProps {
  label: string;
  value: string;
  tone: "neutral" | "positive" | "negative";
  helper: string;
}

export function MetricCard({ label, value, tone, helper }: MetricCardProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, styles[tone]]}>{value}</Text>
      <Text style={styles.helper}>{helper}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 180,
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 16,
    backgroundColor: "#111A2A",
    padding: 18,
  },
  label: {
    color: "#91A0B7",
    fontSize: 11,
    fontWeight: "700",
  },
  value: {
    fontSize: 23,
    fontWeight: "800",
    marginTop: 12,
  },
  neutral: {
    color: "#F8FAFC",
  },
  positive: {
    color: "#5EEAD4",
  },
  negative: {
    color: "#FDA4AF",
  },
  helper: {
    color: "#718098",
    fontSize: 11,
    marginTop: 8,
  },
});
