import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "../features/auth/AuthProvider";

export default function IndexRoute() {
  const { configured, loading, session } = useAuth();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#A5B4FC" />
      </View>
    );
  }

  if (configured) {
    return <Redirect href={session ? "/dashboard" : "/sign-in"} />;
  }

  return (
    <View style={styles.center}>
      <Text style={styles.brand}>C.A.R.O.L.</Text>
      <Text style={styles.title}>Backend non configurato</Text>
      <Text style={styles.description}>
        Aggiungi URL e publishable key Supabase nel file mobile/.env, poi riavvia Expo.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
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
    fontSize: 24,
    fontWeight: "800",
    marginTop: 22,
  },
  description: {
    maxWidth: 420,
    color: "#9AA7BD",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 10,
  },
});
