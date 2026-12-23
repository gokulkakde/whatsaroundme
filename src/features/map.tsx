"use client";
import { useEffect, useRef, useState, useEffectEvent } from "react";
import { inNagpur, type Listing } from "./local";
export default function MapView({
  point,
  items,
  open,
  pick,
  accuracy,
  onBounds,
}: {
  point: number[];
  accuracy?: number;
  items?: Listing[];
  open?: (id: number) => void;
  onBounds?: (ids: number[] | null) => void;
  pick?: (p: number[]) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onOpen = useEffectEvent((id: number) => open?.(id));
  type Leaflet = typeof import("leaflet");
  type Instance = {
    map: import("leaflet").Map;
    L: Leaflet;
    marker: import("leaflet").Marker | import("leaflet").CircleMarker;
    circle: import("leaflet").Circle;
  };
  const manual = useRef(false);
  const [instance, ready] = useState<Instance | null>(null);
  const [failed, error] = useState(false);
  const [expanded, expand] = useState(false);
  const [invalid, warn] = useState(false);
  const picking = !!pick;
  const [lat, lng] = point;
  const [initial] = useState<[number, number]>(() =>
    picking && !inNagpur(point) ? [21.1458, 79.0882] : [lat, lng],
  );
  const points = JSON.stringify(
    items
      ?.map(({ title, id, lat, lng }) => ({ title, id, lat, lng }))
      .sort((a, b) => a.id - b.id) || [],
  );
  function selectPin(pos: import("leaflet").LatLng) {
    const next = [pos.lat, pos.lng].map((n) => Number(n.toFixed(6)));
    warn(!inNagpur(next));
    if (!inNagpur(next)) {
      if (inNagpur(point)) instance?.marker.setLatLng([lat, lng]);
      return;
    }
    pick?.(next);
  }
  const place = useEffectEvent(selectPin);
  useEffect(() => {
    let disposed = false,
      clean: (() => void) | undefined;
    import("leaflet")
      .then((L) => {
        if (disposed || !ref.current) return;
        const map = L.map(ref.current, {
          scrollWheelZoom: true,
          dragging: true,
          touchZoom: true,
          keyboard: true,
          doubleClickZoom: !picking,
          maxZoom: 19,
          minZoom: 2,
        }).setView(initial, picking ? 15 : 13);
        const observer = new ResizeObserver(() =>
          map.invalidateSize({ pan: false }),
        );
        observer.observe(ref.current);
        clean = () => {
          observer.disconnect();
          map.remove();
        };
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        })
          .on("tileerror", () => {
            if (!disposed) error(true);
          })
          .on("tileload", () => {
            if (!disposed) error(false);
          })
          .addTo(map);
        const circle = L.circle(initial, {
          radius: 0,
          interactive: false,
          weight: 1,
          fillOpacity: 0.09,
          color: "#2672ff",
        }).addTo(map);
        const marker = picking
          ? L.marker(initial, {
              draggable: true,
              autoPan: true,
              title: "Venue entrance",
              icon: L.divIcon({
                className: "venuePin",
                iconSize: [28, 28],
                iconAnchor: [14, 14],
              }),
            })
          : L.circleMarker(initial, {
              radius: 8,
              color: "white",
              fillColor: "#2672ff",
              fillOpacity: 1,
            });
        marker
          .addTo(map)
          .bindTooltip(picking ? "Venue entrance" : "Search center");
        if (picking) {
          map.on("click", (e) => place(e.latlng));
          marker.on("dragend", () => place(marker.getLatLng()));
        }
        const next = { map, L, marker, circle };
        map.on("dragstart zoomstart", () => {
          manual.current = true;
        });
        ready(next);
      })
      .catch(() => {
        if (!disposed) error(true);
      });
    return () => {
      disposed = true;
      clean?.();
    };
  }, [initial, picking]);
  useEffect(() => {
    if (!instance || (picking && !inNagpur([lat, lng]))) return;
    const { map, marker, circle } = instance;
    const pos: [number, number] = [lat, lng];
    marker.setLatLng(pos);
    circle.setLatLng(pos).setRadius(accuracy ?? 0);
    marker.setTooltipContent(
      picking
        ? "Venue entrance"
        : accuracy !== undefined
          ? "Your location"
          : "Search center",
    );
    if (picking) {
      if (!map.getBounds().pad(-0.06).contains(pos))
        map.panTo(pos, { animate: false });
    } else if (!manual.current && !map.getBounds().contains(pos))
      map.panTo(pos, { animate: false });
  }, [instance, lat, lng, picking, accuracy]);
  useEffect(() => {
    if (!instance || picking) return;
    const { map, L, marker } = instance;
    const pins = JSON.parse(points) as Pick<
      Listing,
      "lat" | "lng" | "title" | "id"
    >[];
    if (!manual.current && pins.length) {
      const bounds = L.latLngBounds(
        pins.map((e) => [e.lat, e.lng] as [number, number]),
      );
      const origin = marker.getLatLng();
      if (inNagpur([origin.lat, origin.lng])) bounds.extend(origin);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16, animate: false });
      manual.current = false;
    }
    const markers = L.layerGroup().addTo(map);
    const draw = () => {
      markers.clearLayers();
      const groups = new Map<string, typeof pins>();
      for (const e of pins) {
        const projected = map.project([e.lat, e.lng]);
        const key =
          Math.floor(projected.x / 38) + "," + Math.floor(projected.y / 38);
        groups.set(key, [...(groups.get(key) || []), e]);
      }
      groups.forEach((group) => {
        const e = group[0];

        const pos = L.latLng(e.lat, e.lng);

        const text = document.createElement("span");
        text.textContent =
          group.length > 1 ? group.length + " events" : e.title;
        const marker = L.marker(pos, {
          title: text.textContent,
          icon: L.divIcon({
            className: "mapPin",
            html: group.length > 1 ? String(group.length) : "",
            iconSize: [26, 26],
          }),
        })
          .addTo(markers)
          .bindTooltip(text);
        if (group.length === 1) marker.on("click", () => onOpen(e.id));
        else if (
          group.some((pin) => pin.lat !== e.lat || pin.lng !== e.lng) &&
          map.getZoom() < 18
        ) {
          marker.on("click", () =>
            map.fitBounds(
              group.map((pin) => [pin.lat, pin.lng] as [number, number]),
              { maxZoom: 18, padding: [32, 32] },
            ),
          );
        } else {
          const box = document.createElement("div");
          for (const pin of group) {
            const b = document.createElement("button");
            b.textContent = pin.title;
            b.onclick = () => onOpen(pin.id);
            box.append(b);
          }
          marker.bindPopup(box);
        }
      });
    };
    draw();
    map.on("zoomend", draw);

    return () => {
      map.off("zoomend", draw);
      markers.remove();
    };
  }, [instance, points, picking]);
  function center() {
    if (!instance || (picking && !inNagpur(point))) return;
    instance.map.setView([lat, lng], Math.max(15, instance.map.getZoom()), {
      animate: false,
    });
    manual.current = false;
  }
  return (
    <>
      {failed && (
        <p role="alert">
          Map unavailable. Use the listing details or coordinates.
        </p>
      )}
      {onBounds && (
        <div className="tools">
          <button
            onClick={() => {
              const bounds = instance?.map.getBounds();
              if (bounds)
                onBounds(
                  (items || [])
                    .filter((e) => bounds.contains([e.lat, e.lng]))
                    .map((e) => e.id),
                );
            }}
          >
            Search this map area
          </button>
          <button onClick={() => onBounds(null)}>All results</button>
          <button type="button" onClick={center}>
            {accuracy === undefined ? "Center on locality" : "Center on me"}
          </button>
        </div>
      )}
      {picking && (
        <div className="tools venueControls">
          <button type="button" onClick={center}>
            Center on pin
          </button>
          <button
            type="button"
            onClick={() => {
              if (instance) selectPin(instance.map.getCenter());
            }}
          >
            Use map center
          </button>
          <button
            type="button"
            aria-pressed={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? "Shrink map" : "Expand map"}
          </button>
        </div>
      )}
      {picking && (invalid || !inNagpur(point)) && (
        <p role="alert">
          Select a venue inside Nagpur. The previous pin has been kept.
        </p>
      )}
      <div
        aria-label={picking ? "Venue map" : "Events map"}
        role="region"
        className={
          picking ? "pinMap" + (expanded ? " expanded" : "") : "fullMap"
        }
        ref={ref}
      />
    </>
  );
}
