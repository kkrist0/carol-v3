import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { AuthScreen } from "../features/auth/AuthScreen";
import { useAuth } from "../features/auth/AuthProvider";

export default function SignInRoute() {
  const { configured, loading, session, error } = useAuth();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#A5B4FC" />
      </View>
    );
  }
  if (!configured) return <Redirect href="/" />;
  if (session) return <Redirect href="/dashboard" />;
  return <AuthScreen initialError={error} />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#080D18",
  },
});
