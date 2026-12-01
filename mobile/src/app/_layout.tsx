import { Stack } from "expo-router";
import { AuthProvider } from "../features/auth/AuthProvider";
import { FinanceProvider } from "../features/finance/FinanceProvider";

export default function RootLayout() {
  return (
    <AuthProvider>
      <FinanceProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#080D18" },
          }}
        />
      </FinanceProvider>
    </AuthProvider>
  );
}
