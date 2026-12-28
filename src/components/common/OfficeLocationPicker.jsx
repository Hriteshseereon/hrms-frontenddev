import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MAX_ACCURACY_M,
  OFFICE_RADIUS_M,
  formatCoordinates,
  formatDistance,
  parseCoordinates,
} from "@/features/attendance/data/geofence";
import { cn } from "@/lib/utils";

// OpenStreetMap: free tiles and place search, no API key. Search is sent only when the user asks (Nominatim policy).
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const SEARCH = "https://nominatim.openstreetmap.org/search";
const COUNTRY_VIEW = { center: [22.5, 79], zoom: 4 }; // until a point is picked
const PICKED_ZOOM = 17; // street level: the whole 100 m circle fits the map box

const pin = L.divIcon({
  className: "",
  html: `<svg viewBox="0 0 24 32" width="28" height="36" class="text-primary drop-shadow-md" aria-hidden="true">
    <path fill="currentColor" stroke="white" stroke-width="1.5"
      d="M12 1C6 1 1.5 5.4 1.5 11.2 1.5 19 12 31 12 31s10.5-12 10.5-19.8C22.5 5.4 18 1 12 1z"/>
    <circle cx="12" cy="11.2" r="4" fill="white"/></svg>`,
  iconSize: [28, 36],
  iconAnchor: [14, 35],
});

/**
 * Pick the office location on a map: click the map, drag the pin, search a place, paste coordinates or use the
 * device's own position. `value` is { latitude, longitude } or null; the circle shows the punch geofence (`radius`
 * metres). `searchHint` (the typed address) pre-fills the search box while nothing is picked.
 */
export function OfficeLocationPicker({
  value,
  onChange,
  radius = OFFICE_RADIUS_M,
  searchHint = "",
  invalid = false,
}) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const pinRef = useRef(null);
  const circleRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const [query, setQuery] = useState(value ? "" : searchHint);
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // 6 decimals (about 10 cm), what the server keeps
  const pick = useCallback(
    (latitude, longitude) =>
      onChangeRef.current?.({
        latitude: Math.round(latitude * 1e6) / 1e6,
        longitude: Math.round(longitude * 1e6) / 1e6,
      }),
    [],
  );

  // the map is made once; the pin and the circle follow `value` below
  useEffect(() => {
    const start = value ? [value.latitude, value.longitude] : COUNTRY_VIEW.center;
    const map = L.map(boxRef.current, { zoomControl: true }).setView(
      start,
      value ? PICKED_ZOOM : COUNTRY_VIEW.zoom,
    );
    // credit line: only "© OpenStreetMap" (its licence requires it), without Leaflet's own flag + name prefix
    map.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    map.on("click", (e) => pick(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    // a dialog / tab animates in: let the map measure its box again whenever the box changes size
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(boxRef.current);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = pinRef.current = circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- made once; later values are drawn by the effect below
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      pinRef.current?.remove();
      circleRef.current?.remove();
      pinRef.current = circleRef.current = null;
      return;
    }
    const at = [value.latitude, value.longitude];
    if (!pinRef.current) {
      circleRef.current = L.circle(at, {
        radius,
        weight: 2,
        fillOpacity: 1,
        className: "stroke-primary fill-primary/15",
        interactive: false,
      }).addTo(map);
      pinRef.current = L.marker(at, { icon: pin, draggable: true, keyboard: false }).addTo(map);
      pinRef.current.on("dragend", (e) => {
        const p = e.target.getLatLng();
        pick(p.lat, p.lng);
      });
    } else {
      pinRef.current.setLatLng(at);
      circleRef.current.setLatLng(at);
      circleRef.current.setRadius(radius);
    }
    if (!map.getBounds().pad(-0.1).contains(at))
      map.setView(at, Math.max(map.getZoom(), PICKED_ZOOM));
  }, [value, radius, pick]);

  const flyTo = (latitude, longitude) => {
    pick(latitude, longitude);
    mapRef.current?.setView([latitude, longitude], PICKED_ZOOM);
  };

  const search = async () => {
    const text = query.trim();
    if (!text) return;
    const typed = parseCoordinates(text);
    if (typed) {
      setResults(null);
      return flyTo(typed.latitude, typed.longitude);
    }
    setSearching(true);
    try {
      const params = new URLSearchParams({ q: text, format: "jsonv2", limit: "5" });
      const res = await fetch(`${SEARCH}?${params}`, { headers: { "Accept-Language": "en" } });
      if (!res.ok) throw new Error(String(res.status));
      const found = await res.json();
      setResults(Array.isArray(found) ? found : []);
    } catch {
      toast.error("Place search is not reachable. Click the map or paste coordinates instead.");
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) return toast.error("This browser cannot share its location");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        // a computer often knows its place only from the network (kilometres wide): such a guess would put the
        // geofence in the wrong place, so it is not used as the pin
        if (p.coords.accuracy > MAX_ACCURACY_M) {
          toast.warning(
            `This device knows its location only roughly (±${formatDistance(p.coords.accuracy)}), so it can't place the pin. Paste the office coordinates from Google Maps or click the map instead.`,
            { duration: 8000 },
          );
          return;
        }
        flyTo(p.coords.latitude, p.coords.longitude);
      },
      (e) => {
        setLocating(false);
        toast.error(
          e.code === 1
            ? "Location access is blocked in this browser"
            : "Could not find your location",
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // Enter searches; it must not submit the company form around this picker
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              }
            }}
            placeholder="Search a place or paste coordinates (20.2961, 85.8245)"
            className="h-9 pl-8"
            aria-label="Search the office location"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => void search()}
        >
          {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Search"}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={useMyLocation}>
          {locating ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Crosshair className="mr-1.5 h-3.5 w-3.5" />
          )}
          My location
        </Button>
      </div>

      {results && (
        <div className="border-border bg-popover max-h-40 overflow-y-auto rounded-md border text-xs">
          {results.length === 0 ? (
            // OpenStreetMap knows areas, roads and landmarks, but most company names are not on it
            <div className="text-muted-foreground p-2.5">
              No places found. Company names are often not on the map: search the area or road
              instead, or paste the coordinates from Google Maps (right-click the building, then
              click the numbers to copy them).
            </div>
          ) : (
            results.map((r) => (
              <button
                key={r.place_id}
                type="button"
                className="hover:bg-muted flex w-full items-start gap-2 px-2.5 py-2 text-left"
                onClick={() => {
                  setResults(null);
                  flyTo(Number(r.lat), Number(r.lon));
                }}
              >
                <MapPin className="text-muted-foreground mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0">{r.display_name}</span>
              </button>
            ))
          )}
        </div>
      )}

      <div
        ref={boxRef}
        className={cn(
          "isolate h-64 w-full overflow-hidden rounded-lg border",
          invalid ? "border-destructive" : "border-border",
        )}
        aria-label="Map: click to place the office pin"
      />

      <p
        className={cn("text-xs", invalid && !value ? "text-destructive" : "text-muted-foreground")}
      >
        {value ? (
          <>
            <span className="text-foreground font-medium">
              {formatCoordinates(value.latitude, value.longitude)}
            </span>{" "}
            · Employees can punch in and out within {radius} m of this pin. Drag it to adjust.
          </>
        ) : (
          "Click the map where the office is, search a place or use your current location."
        )}
      </p>
    </div>
  );
}
