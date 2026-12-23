import { current, throttle } from "@/features/service";
import { pool } from "@/db";
import { z } from "zod";
const input = z.union([
  z.object({ address: z.string().trim().min(3).max(120) }),
  z.object({
    lat: z.number().min(20.9).max(21.4),
    lng: z.number().min(78.8).max(79.35),
  }),
]);
const result = z.object({
  display_name: z.string(),
  lat: z.coerce.number().min(20.9).max(21.4),
  lon: z.coerce.number().min(78.8).max(79.35),
});
export async function POST(req: Request) {
  const user = await current();
  if (req.headers.get("sec-fetch-site") === "cross-site" || !user)
    return Response.json({ message: "Please sign in." }, { status: 403 });
  try {
    await throttle("geocode:" + user.id, 60);
  } catch {
    return Response.json(
      { message: "Please try again later." },
      { status: 429 },
    );
  }
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { message: "Enter a venue or place the pin within Nagpur." },
      { status: 400 },
    );
  const b = parsed.data;
  const provider = process.env.GEOCODER_URL;
  if (provider) {
    try {
      const url = new URL(
        provider.replace(/\/$/, "/").replace(/([^/])$/, "$1/") +
          ("address" in b ? "search" : "reverse"),
      );
      url.search = new URLSearchParams({
        format: "jsonv2",
        ...("address" in b
          ? {
              q: b.address + ", Nagpur, India",
              limit: "5",
              bounded: "1",
              viewbox: "78.8,21.4,79.35,20.9",
            }
          : { lat: String(b.lat), lon: String(b.lng) }),
      }).toString();
      const r = await fetch(url, {
        signal: AbortSignal.timeout(4500),
        headers: { "User-Agent": "Localo venue search" },
      });
      if (r.ok) {
        const json = await r.json();
        const matches = (Array.isArray(json) ? json : [json]).flatMap((row) => {
          const found = result.safeParse(row);
          return found.success
            ? [
                {
                  address: found.data.display_name.slice(0, 120),
                  lat: found.data.lat,
                  lng: found.data.lon,
                },
              ]
            : [];
        });
        if (matches.length)
          return Response.json({ matches, source: "Address provider" });
      }
    } catch {
      /* Use confirmed local records when the provider times out. */
    }
  }
  const base =
    "select distinct e.venue as address,e.lat,e.lng from events e join users u on u.id=e.owner join categories c on c.name=e.category where e.status='published' and not u.suspended and c.enabled";
  const rows =
    "address" in b
      ? await pool.query(
          base + " and strpos(lower(e.venue||' '||e.area),lower($1))>0 limit 5",
          [b.address],
        )
      : await pool.query(
          "select * from (" +
            base +
            ") places where point(lng,lat)<->point($1,$2)<0.003 order by point(lng,lat)<->point($1,$2) limit 3",
          [b.lng, b.lat],
        );
  return Response.json({
    matches: rows.rows,
    source: "Nearby community venues · confirm the pin",
  });
}
