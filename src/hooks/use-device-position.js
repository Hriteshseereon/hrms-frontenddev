import { useCallback, useEffect, useState } from "react";

const supported = typeof navigator !== "undefined" && "geolocation" in navigator;

/**
 * Watches the browser's position while `enabled` (the company has an office geofence) and stops when it turns off.
 * Returns { position: { latitude, longitude, accuracy } | null, error: "denied" | "unavailable" | "timeout" | null,
 * retry }. The browser asks the user for permission the first time.
 */
export function useDevicePosition(enabled) {
  const [position, setPosition] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !supported) return undefined;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setPosition({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        });
        setError(null);
      },
      (e) => setError(e.code === 1 ? "denied" : e.code === 3 ? "timeout" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { position, error: supported ? error : "unavailable", retry };
}
