import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getSupabaseClient } from "../../lib/supabase";

type AuthMode = "signIn" | "signUp";

export function AuthScreen({ initialError = "" }: { initialError?: string }) {
  const [mode, setMode] = useState<AuthMode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setMessage("");
    setErrorMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setErrorMessage("Inserisci email e password.");
      return;
    }
    if (mode === "signUp" && password.length < 8) {
      setErrorMessage("La password deve contenere almeno 8 caratteri.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      if (mode === "signUp") {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        if (!data.session) {
          setMessage("Controlla la tua email per confermare l’account, poi accedi.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Accesso non riuscito. Riprova.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isSignUp = mode === "signUp";

  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.brand}>C.A.R.O.L.</Text>
        <Text style={styles.title}>{isSignUp ? "Crea il tuo account" : "Bentornato"}</Text>
        <Text style={styles.subtitle}>
          I tuoi dati finanziari resteranno privati nel tuo account.
        </Text>

        <Text style={styles.label}>EMAIL</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="nome@esempio.it"
          placeholderTextColor="#68758B"
          style={styles.input}
          value={email}
        />

        <Text style={styles.label}>PASSWORD</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          onChangeText={setPassword}
          onSubmitEditing={() => void submit()}
          placeholder="Almeno 8 caratteri"
          placeholderTextColor="#68758B"
          secureTextEntry
          style={styles.input}
          value={password}
        />

        {Boolean(message) && <Text style={styles.message}>{message}</Text>}
        {Boolean(initialError || errorMessage) && (
          <Text style={styles.error}>{errorMessage || initialError}</Text>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={submitting}
          onPress={() => void submit()}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.buttonPressed,
            submitting && styles.buttonDisabled,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color="#08101C" />
          ) : (
            <Text style={styles.primaryButtonText}>
              {isSignUp ? "Crea account" : "Accedi"}
            </Text>
          )}
        </Pressable>

        <View style={styles.modeRow}>
          <Text style={styles.modePrompt}>
            {isSignUp ? "Hai già un account?" : "È la prima volta?"}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => {
              setMode(isSignUp ? "signIn" : "signUp");
              setMessage("");
              setErrorMessage("");
            }}
          >
            <Text style={styles.modeAction}>
              {isSignUp ? "Accedi" : "Registrati"}
            </Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.footer}>C.A.R.O.L. · Accesso protetto</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: "100%",
    backgroundColor: "#080D18",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderWidth: 1,
    borderColor: "#27334A",
    borderRadius: 24,
    backgroundColor: "#111A2A",
    padding: 28,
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
    marginTop: 26,
  },
  subtitle: {
    color: "#9AA7BD",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 26,
  },
  label: {
    color: "#B7C2D8",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 8,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#33415A",
    borderRadius: 12,
    color: "#F8FAFC",
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 18,
  },
  primaryButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#A5B4FC",
    marginTop: 4,
  },
  primaryButtonText: {
    color: "#08101C",
    fontSize: 14,
    fontWeight: "800",
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  message: {
    color: "#5EEAD4",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  error: {
    color: "#FDA4AF",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  modeRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 22,
  },
  modePrompt: {
    color: "#9AA7BD",
    fontSize: 13,
  },
  modeAction: {
    color: "#A5B4FC",
    fontSize: 13,
    fontWeight: "700",
  },
  footer: {
    color: "#657187",
    fontSize: 11,
    marginTop: 24,
  },
});
