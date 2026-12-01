import type { Href } from "expo-router";
import {
  Archive,
  BriefcaseBusiness,
  CalendarClock,
  ChartColumnBig,
  ChartNoAxesCombined,
  HandCoins,
  LayoutDashboard,
  Plane,
  Settings,
  Tags,
  Target,
  Trophy,
  WalletCards,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";

export interface NavigationItem {
  id: string;
  href: Href;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavigationItem[] = [
  { id: "dashboard", href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "movimenti", href: "/transactions", label: "Movimenti", icon: HandCoins },
  { id: "ricorrenti", href: "/recurring", label: "Ricorrenti", icon: CalendarClock },
  { id: "crediti", href: "/credits", label: "Crediti", icon: HandCoins },
  { id: "budget", href: "/budget", label: "Budget", icon: Target },
  { id: "categorie", href: "/categories", label: "Categorie", icon: Tags },
  { id: "conti", href: "/accounts", label: "Conti", icon: WalletCards },
  { id: "viaggi", href: "/trips", label: "Viaggi", icon: Plane },
  { id: "investimenti", href: "/investments", label: "Investimenti", icon: ChartNoAxesCombined },
  { id: "carriera", href: "/career", label: "Lavoro", icon: BriefcaseBusiness },
  { id: "report", href: "/reports", label: "Report", icon: ChartColumnBig },
  { id: "obiettivi", href: "/goals", label: "Obiettivi", icon: Trophy },
  { id: "archivio", href: "/archive", label: "Archivio", icon: Archive },
  { id: "impostazioni", href: "/settings", label: "Impostazioni", icon: Settings },
];

export function orderNavigationItems(savedOrder: unknown): NavigationItem[] {
  const saved = Array.isArray(savedOrder)
    ? savedOrder.filter((id): id is string => typeof id === "string")
    : [];
  const orderedIds = [
    ...saved.filter((id, index) => NAV_ITEMS.some((item) => item.id === id) && saved.indexOf(id) === index),
    ...NAV_ITEMS.filter((item) => !saved.includes(item.id)).map((item) => item.id),
  ];
  return orderedIds
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter((item): item is NavigationItem => item !== undefined);
}
