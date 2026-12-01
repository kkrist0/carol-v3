import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? "C.A.R.O.L.",
  slug: config.slug ?? "carol-v3",
  version: config.version ?? "0.1.0",
  plugins: [...new Set([...(config.plugins ?? []), "expo-secure-store", "expo-router", "expo-status-bar", "expo-sharing"])],
  experiments: {
    ...config.experiments,
    baseUrl: process.env.EXPO_BASE_URL || "",
    typedRoutes: true,
  },
});
