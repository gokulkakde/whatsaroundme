import type {
  actions,
  messages,
  audit,
  events,
  categories,
} from "../db/schema";
export const areas: Record<string, [number, number]> = {
  Nagpur: [21.1458, 79.0882],
  Mahal: [21.145, 79.105],
  Dharampeth: [21.144, 79.064],
  "Civil Lines": [21.155, 79.072],
  Sitabuldi: [21.143, 79.083],
  Sadar: [21.165, 79.077],
  Ramdaspeth: [21.133, 79.076],
  Ambazari: [21.127, 79.041],
  Manishnagar: [21.092, 79.079],
  Wardhamanagar: [21.146, 79.14],
  Dhantoli: [21.133, 79.084],
  Khamla: [21.104, 79.059],
};
export type Listing = Omit<
  typeof events.$inferSelect,
  "deadline" | "created" | "start" | "end" | "updated"
> & {
  deadline: string | null;
  created: string;
  start: string;
  end: string;
  updated: string;
  held?: number;
  payable?: boolean;
  verified?: boolean;
  count: number;
  km: number;
};
export type State = {
  user: null | {
    id: number;
    name: string;
    email: string;
    area: string;
    admin: boolean;
    emailVerified: boolean;
    emailUpdates: boolean;
    reminders: boolean;
  };
  areas: typeof areas;
  paymentMode?: "test" | "live";
  transactions?: {
    transfer_id: string | null;
    transfer_status: string;
    order_id: string;
    payment_id: string | null;
    refund_id: string | null;
    state: string;
    mode: string;
    title: string;
    amount: number;
    commission: number;
    mine: boolean;
    managed: boolean;
    created: string;
    event: number;
  }[];
  mail: boolean;
  pushKey?: string;
  stats?: Record<
    number,
    {
      saved: number;
      attended: number;
      waiting: number;
      cancelled: number;
      pending: number;
      trend: number[];
    }
  >;
  queues?: Record<
    number,
    {
      waiting: number;
      called: number;
      served: number;
      minutes: number;
      mine?: { id: number; status: string; ahead: number };
      next?: number;
      serving?: number;
    }
  >;
  revisions?: {
    event: number;
    created: string;
    title: string;
    venue: string;
    start: string;
    description: string;
  }[];
  operations?: { requests: number; errors: number; ms: number };

  history: (Omit<typeof actions.$inferSelect, "created" | "holdUntil"> & {
    holdUntil: string | null;
    created: string;
  })[];
  inbox: (Omit<typeof messages.$inferSelect, "created"> & {
    created: string;
  })[];
  log: (Omit<typeof audit.$inferSelect, "created"> & { created: string })[];
  accounts: {
    id: number;
    name: string;
    verified: boolean;
    suspended: boolean;
  }[];
  items: Listing[];
  cats: (typeof categories.$inferSelect)[];
  saved: number[];
  joined: number[];
  flags: { id: number; event: number; reason: string }[];
};
export function distance([lat, lng]: number[], b: number, c: number) {
  const r = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((lat - b) * r) / 2) ** 2 +
          Math.cos(lat * r) *
            Math.cos(b * r) *
            Math.sin(((lng - c) * r) / 2) ** 2,
      ),
    )
  );
}
export function formatDistance(km: number) {
  if (km < 0.01) return "<10 m";
  if (km < 1) return Math.round(km * 1000) + " m";
  return km.toFixed(1) + " km";
}
export function nearbyArea(point: number[], areas: Record<string, number[]>) {
  let best = 3,
    name = "";
  for (const [area, [lat, lng]] of Object.entries(areas)) {
    if (area === "Nagpur") continue;
    const km = distance(point, lat, lng);
    if (km < best) {
      name = area;
      best = km;
    }
  }
  return name;
}
export function inNagpur([lat, lng]: number[]) {
  return lat >= 20.9 && lat <= 21.4 && lng >= 78.8 && lng <= 79.35;
}
export const day = (d: string | number) =>
  new Date(+new Date(d) + 19800000).toISOString().slice(0, 10);
const photoFiles: Record<number, string> = {
  0: "/0.jpg",
  1: "/1.jpg",
  2: "/2.svg",
  3: "/3.svg",
  4: "/4.jpg",
  5: "/5.jpg",
  6: "/6.jpg",
  7: "/7.svg",
};
export const categoryPhoto = (index: number) => photoFiles[index] ?? "/7.svg";
export const time = (s: string) =>
  new Date(s).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
export function when(s: string) {
  return day(s) === day(Date.now())
    ? "Today"
    : day(s) === day(Date.now() + 86400000)
      ? "Tomorrow"
      : new Date(s).toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
          timeZone: "Asia/Kolkata",
        });
}

export function directions(e: Pick<Listing, "lat" | "lng">) {
  return (
    "https://www.google.com/maps/dir/?api=1&destination=" + e.lat + "," + e.lng
  );
}
export function overlaps(start: string, end: string, from: string, to = from) {
  return day(start) <= to && day(Date.parse(end) - 1) >= from;
}
export function registrationClosed(e: Listing, now: number) {
  return now >= Date.parse(e.deadline || e.start);
}
export function calendar(e: Listing) {
  const stamp = (s: string) =>
    new Date(s).toISOString().replace(/[-:]/g, "").replace(".000", "");
  return (
    "https://calendar.google.com/calendar/render?" +
    new URLSearchParams({
      action: "TEMPLATE",
      text: e.title,
      dates: stamp(e.start) + "/" + stamp(e.end),
      location: e.venue + ", " + e.area,
      details: directions(e),
    })
  );
}
