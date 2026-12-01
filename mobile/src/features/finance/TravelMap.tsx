import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path, Rect, Text as SvgText } from "react-native-svg";
import type { Trip, WishlistItem } from "./model";
import mapData from "./worldMapData.json";

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 520;
const LATITUDE_TOP = 84;
const LATITUDE_BOTTOM = -58;

const CONTINENTS = ["Europa", "Asia", "America", "Africa", "Oceania"] as const;
const CONTINENT_COLORS: Record<string, string> = {
  Europa: "#38BDF8",
  Asia: "#FB7185",
  America: "#FBBF24",
  Africa: "#A78BFA",
  Oceania: "#F472B6",
};
const CONTINENT_LAND: Record<string, string> = {
  Europa: "#1C2A3E",
  Asia: "#31212D",
  America: "#312A1E",
  Africa: "#28213A",
  Oceania: "#301D2F",
};

const countryPaths = mapData.paths as Record<string, string>;
const countryRegions = mapData.regions as Record<string, string>;
const countryAliases = mapData.aliases as Record<string, string>;

interface TravelMapProps {
  trips: Trip[];
  wishlist: WishlistItem[];
  selectedTripId: string | null;
  onSelectTrip: (tripId: string) => void;
}

export function TravelMap({ trips, wishlist, selectedTripId, onSelectTrip }: TravelMapProps) {
  const [activeContinents, setActiveContinents] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [mapWidth, setMapWidth] = useState(0);

  const visibleTrips = useMemo(
    () => trips.filter((trip) =>
      activeContinents.length === 0 || activeContinents.includes(travelContinent(trip.paese)),
    ),
    [activeContinents, trips],
  );
  const locatedTrips = useMemo(
    () => visibleTrips.filter((trip) =>
      trip.lat !== null && trip.lon !== null &&
      Number.isFinite(trip.lat) && Number.isFinite(trip.lon),
    ),
    [visibleTrips],
  );
  const visited = useMemo(
    () => new Set(visibleTrips.map((trip) => countryKey(trip.paese))),
    [visibleTrips],
  );
  const viewport = useMemo(() => {
    const width = MAP_WIDTH / zoom;
    const height = MAP_HEIGHT / zoom;
    return { x: (MAP_WIDTH - width) / 2, y: (MAP_HEIGHT - height) / 2, width, height };
  }, [zoom]);
  const mapViewBox = `${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`;
  const renderScale = Math.max(mapWidth / viewport.width, 360 / viewport.height);
  const renderedWidth = viewport.width * renderScale;
  const renderedHeight = viewport.height * renderScale;
  const mapOffsetX = (mapWidth - renderedWidth) / 2;
  const mapOffsetY = (360 - renderedHeight) / 2;

  function toggleContinent(continent: string) {
    setActiveContinents((current) =>
      current.includes(continent)
        ? current.filter((value) => value !== continent)
        : [...current, continent],
    );
  }

  return (
    <View onLayout={(event) => setMapWidth(event.nativeEvent.layout.width)} style={styles.container}>
      <Svg
        accessibilityLabel="Mappa del mondo con viaggi e luoghi salvati"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
        viewBox={mapViewBox}
      >
        <Rect fill="#0B1422" height={MAP_HEIGHT} width={MAP_WIDTH} />
        {Object.entries(countryPaths).map(([country, path]) => {
          const region = countryRegions[country] ?? "";
          const accent = CONTINENT_COLORS[region] ?? "#8B9DF9";
          const isVisited = visited.has(country);
          return (
            <Path
              key={country}
              d={path}
              fill={isVisited ? `${accent}55` : CONTINENT_LAND[region] ?? "#232A38"}
              stroke={isVisited ? `${accent}CC` : "#526078"}
              strokeWidth={isVisited ? 0.8 : 0.35}
            />
          );
        })}
        {locatedTrips.slice().sort((a, b) => a.partenza.localeCompare(b.partenza)).map((trip, index, list) => {
          if (index === 0) return null;
          const previous = list[index - 1];
          if (previous.lat === null || previous.lon === null || trip.lat === null || trip.lon === null) return null;
          const start = mapCoordinates(previous.lat, previous.lon);
          const end = mapCoordinates(trip.lat, trip.lon);
          const middleX = (start.x + end.x) / 2;
          const middleY = (start.y + end.y) / 2 - Math.hypot(end.x - start.x, end.y - start.y) * 0.2;
          const color = CONTINENT_COLORS[travelContinent(trip.paese)] ?? "#8B9DF9";
          return (
            <Path
              key={`route-${previous.id}-${trip.id}`}
              d={`M${start.x} ${start.y} Q${middleX} ${middleY} ${end.x} ${end.y}`}
              fill="none"
              opacity={0.55}
              stroke={color}
              strokeDasharray="4,4"
              strokeWidth={1.5}
            />
          );
        })}
        {wishlist.filter((item) => item.lat !== null && item.lon !== null).map((item) => {
          const point = mapCoordinates(item.lat!, item.lon!);
          return (
            <Circle
              key={`wishlist-${item.id}`}
              cx={point.x}
              cy={point.y}
              fill="#0B1422"
              r={7}
              stroke="#FCD34D"
              strokeDasharray="3,2"
              strokeWidth={2}
            />
          );
        })}
        {locatedTrips.map((trip) => {
          const point = mapCoordinates(trip.lat!, trip.lon!);
          const selected = trip.id === selectedTripId;
          const color = CONTINENT_COLORS[travelContinent(trip.paese)] ?? "#8B9DF9";
          return (
            <Circle
              key={`trip-${trip.id}`}
              cx={point.x}
              cy={point.y}
              fill={color}
              r={selected ? 9 : 7}
              stroke="#F8FAFC"
              strokeWidth={1.5}
            />
          );
        })}
        <SvgText fill="#CBD5E1" fontSize={10} x={18} y={MAP_HEIGHT - 18}>
          {`${visibleTrips.length} ${visibleTrips.length === 1 ? "viaggio" : "viaggi"}`}
        </SvgText>
      </Svg>
      {mapWidth > 0 ? locatedTrips.map((trip) => {
        const point = mapCoordinates(trip.lat!, trip.lon!);
        const left = (point.x - viewport.x) * renderScale + mapOffsetX - 14;
        const top = (point.y - viewport.y) * renderScale + mapOffsetY - 14;
        if (left < -20 || top < -20 || left > mapWidth || top > 360) return null;
        const color = CONTINENT_COLORS[travelContinent(trip.paese)] ?? "#8B9DF9";
        const selected = trip.id === selectedTripId;
        return (
          <Pressable
            accessibilityLabel={`${trip.nome}, ${trip.paese}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={`trip-marker-${trip.id}`}
            onPress={() => onSelectTrip(trip.id)}
            style={[
              styles.mapPin,
              selected && styles.mapPinSelected,
              { left, top, borderColor: `${color}CC` },
            ]}
          >
            <View style={[styles.mapPinDot, { backgroundColor: color }]} />
          </Pressable>
        );
      }) : null}

      <ScrollView
        contentContainerStyle={styles.continentRow}
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        {CONTINENTS.map((continent) => {
          const active = activeContinents.length === 0 || activeContinents.includes(continent);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              key={continent}
              onPress={() => toggleContinent(continent)}
              style={[styles.continentChip, !active && styles.continentChipInactive]}
            >
              <View style={[styles.legendDot, { backgroundColor: CONTINENT_COLORS[continent] }]} />
              <Text style={[styles.continentText, !active && styles.inactiveText]}>{continent}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.mapControls}>
        <Pressable accessibilityLabel="Ingrandisci mappa" accessibilityRole="button" onPress={() => setZoom((current) => Math.min(4, current * 1.4))} style={styles.controlButton}>
          <Text style={styles.controlText}>+</Text>
        </Pressable>
        <Pressable accessibilityLabel="Riduci mappa" accessibilityRole="button" onPress={() => setZoom((current) => Math.max(1, current / 1.4))} style={styles.controlButton}>
          <Text style={styles.controlText}>−</Text>
        </Pressable>
        <Pressable accessibilityLabel="Ripristina mappa" accessibilityRole="button" onPress={() => setZoom(1)} style={styles.controlButton}>
          <Text style={styles.controlText}>⌖</Text>
        </Pressable>
      </View>

    </View>
  );
}

function mapCoordinates(latitude: number, longitude: number) {
  const boundedLatitude = Math.max(LATITUDE_BOTTOM, Math.min(LATITUDE_TOP, latitude));
  return {
    x: ((longitude + 180) / 360) * MAP_WIDTH,
    y: ((LATITUDE_TOP - boundedLatitude) / (LATITUDE_TOP - LATITUDE_BOTTOM)) * MAP_HEIGHT,
  };
}

function countryKey(name: string): string {
  return countryRegions[name] ? name : countryAliases[name] ?? name;
}

export function travelContinent(name: string): string {
  return countryRegions[countryKey(name)] ?? "";
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: 360,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#253148",
    borderRadius: 16,
    backgroundColor: "#0B1422",
  },
  continentRow: {
    gap: 6,
    padding: 10,
  },
  continentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#526078",
    borderRadius: 20,
    backgroundColor: "#111A2A",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  continentChipInactive: {
    opacity: 0.45,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  continentText: {
    color: "#E8EDF6",
    fontSize: 9,
    fontWeight: "700",
  },
  inactiveText: {
    color: "#8491A7",
  },
  mapPin: {
    position: "absolute",
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#0B1422CC",
  },
  mapPinSelected: {
    transform: [{ scale: 1.18 }],
  },
  mapPinDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "#F8FAFC",
  },
  mapControls: {
    position: "absolute",
    top: 10,
    right: 10,
    gap: 5,
  },
  controlButton: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#526078",
    borderRadius: 8,
    backgroundColor: "#111A2A",
  },
  controlText: {
    color: "#E8EDF6",
    fontSize: 16,
    fontWeight: "700",
  },
});
