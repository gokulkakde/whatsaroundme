import { useState } from "react";
type Place = { address: string; lat: number; lng: number };
export function Address({
  venue,
  lat,
  lng,
  pick,
}: {
  venue: string;
  lat: number;
  lng: number;
  pick: (p: Place) => void;
}) {
  const [matches, set] = useState<Place[]>([]),
    [msg, tell] = useState(""),
    [busy, wait] = useState(false);
  async function find(reverse: boolean) {
    wait(true);
    set([]);
    tell("Searching…");
    try {
      const r = await fetch("/api/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reverse ? { lat, lng } : { address: venue }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.message);
      set(result.matches);
      tell(
        result.matches.length
          ? result.source
          : "No matching address. Set the pin manually.",
      );
    } catch (e) {
      tell(e instanceof Error ? e.message : "Address lookup unavailable.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="tools">
      <button
        type="button"
        disabled={busy || venue.trim().length < 3}
        onClick={() => find(false)}
      >
        Find address
      </button>
      <button type="button" disabled={busy} onClick={() => find(true)}>
        Look up pin
      </button>
      <p role="status">{msg}</p>
      {matches.map((p, i) => (
        <button
          type="button"
          key={i}
          style={{ whiteSpace: "normal" }}
          onClick={() => {
            pick(p);
            set([]);
            tell("Check the entrance pin before continuing.");
          }}
        >
          {p.address}
        </button>
      ))}
    </div>
  );
}
