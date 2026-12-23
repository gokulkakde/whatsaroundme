import { useEffect, useState } from "react";
type Fix = { point: [number, number]; accuracy: number; timestamp: number };

export function useLiveLocation() {
  const [active, setActive] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [warning, setWarning] = useState("");
  function stop() {
    setActive(false);
    setFix(null);
    setWarning("");
  }
  function start() {
    if (!navigator.geolocation || !window.isSecureContext) {
      setWarning(
        "Location requires a supported browser on HTTPS or localhost. Choose a locality instead.",
      );
      return;
    }
    setWarning("");
    setActive(true);
  }
  useEffect(() => {
    if (!active) return;
    let id: number | undefined,
      generation = 0;
    function clear() {
      generation++;
      if (id !== undefined) navigator.geolocation.clearWatch(id);
      id = undefined;
    }
    function watch() {
      clear();
      if (document.hidden) return;
      const token = generation;
      const fail = (code: number) => {
        if (token !== generation) return;
        if (code === 1) {
          clear();
          setActive(false);
          setFix(null);
          setWarning(
            "Location permission denied. Enable it in browser settings or choose a locality.",
          );
        } else {
          setWarning(
            "Waiting for a fresh location. Distances use the last known position or selected locality.",
          );
        }
      };
      try {
        id = navigator.geolocation.watchPosition(
          ({ coords, timestamp }) => {
            if (token !== generation) return;
            const { latitude, longitude, accuracy } = coords;
            if (
              !Number.isFinite(latitude) ||
              !Number.isFinite(longitude) ||
              Math.abs(latitude) > 90 ||
              Math.abs(longitude) > 180
            )
              return fail(2);
            setWarning("");
            setFix((prev) =>
              prev && timestamp < prev.timestamp
                ? prev
                : {
                    point: [latitude, longitude],
                    accuracy: Math.ceil(accuracy),
                    timestamp,
                  },
            );
          },
          (e) => fail(e.code),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
        );
      } catch {
        fail(1);
      }
    }
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      clear();
      document.removeEventListener("visibilitychange", watch);
    };
  }, [active]);
  return { active, fix, warning, start, stop };
}
