import { sql, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { day } from "./local";
import { destination } from "./payments";
import { current } from "./service";

const search = z.object({
  point: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]),
  roundedOrigin: z.boolean().default(false),
  offset: z.number().int().min(0).max(1000000),
  query: z.string().max(160),
  category: z.string().max(120),
  meal: z.string().max(50),
  filter: z.record(z.string(), z.string().max(80)),
});
const words = sql`to_tsvector('simple',e.title||' '||e.description||' '||e.venue||' '||e.area||' '||e.organizer||' '||e.category||' '||e.notes)`;
// Learn a weighted bag of terms from the member's own positive examples.
// Only the top 40 features are compared with candidates, inside PostgreSQL.
const preference = (uid: number) => sql`
 profile as (
 select term,sum(case when a.kind='join' then 3 else 1 end) weight
 from actions a join events h on h.id=a.event
 cross join lateral unnest(tsvector_to_array(to_tsvector('simple',h.category||' '||h.title||' '||h.organizer||' '||h.area))) term
 where a.uid=${uid} and a.kind in ('save','join') and length(term)>2
 group by term order by 2 desc,term limit 40
 )`;
export async function discover(raw: unknown) {
  const {
    point: [lat, lng],
    roundedOrigin,
    query,
    category,
    meal,
    filter: f,
    offset,
  } = search.parse(raw);
  const user = await current();
  const personalized = !!user && f.sort === "Recommended";
  const distance = sql`12742*asin(sqrt(least(1,power(sin(radians(e.lat-${lat}::float8)/2),2)+cos(radians(${lat}::float8))*cos(radians(e.lat))*power(sin(radians(e.lng-${lng}::float8)/2),2))))`;
  const conditions = [
    sql`e.status='published' and e."end">now() and e.meal<>'Completed' and c.enabled and not coalesce(u.suspended,false)`,
  ];
  if (category !== "All Events")
    conditions.push(
      sql`(e.category=${category} or (${category}='Students' and e.students))`,
    );
  if (category === "Bhandara" && meal !== "All meals")
    conditions.push(
      meal === "Upcoming"
        ? sql`e.start>now()`
        : sql`e.start<=now() and e.meal=${meal}`,
    );
  if (query.trim()) {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const literal = and(
      ...terms.map(
        (token) =>
          sql`strpos(lower(concat_ws(' ',e.title,e.description,e.category,c.label,e.venue,e.organizer,e.area,e.notes,case when e.price=0 then 'free' else '₹'||e.price end)),${token})>0`,
      ),
    );
    conditions.push(
      sql`(${words} @@ plainto_tsquery('simple',${query}) or (${literal}))`,
    );
  }
  // Three decimal places can shift the search center by up to 79 m.
  // Return boundary candidates for the browser to check against its precise fix.
  const radius = parseInt(f.radius) + (roundedOrigin ? 0.08 : 0);
  if (radius > 0 && radius <= 100)
    conditions.push(
      sql`point(e.lng,e.lat)<@box(point(${lng - radius / 100},${lat - radius / 110}),point(${lng + radius / 100},${lat + radius / 110})) and ${distance}<=${radius}`,
    );
  if (f.price)
    conditions.push(
      f.price === "Free"
        ? sql`e.price=0`
        : f.price === "Paid"
          ? sql`e.price>0`
          : sql`e.price<100`,
    );
  if (f.entry)
    conditions.push(
      f.entry === "Walk-in" ? sql`e.capacity=0` : sql`e.capacity>0`,
    );
  if (f.audience) conditions.push(sql`e.students=${f.audience === "Students"}`);
  if (f.trust)
    conditions.push(
      f.trust === "Verified organizers"
        ? sql`u.verified`
        : sql`e.owner is not null`,
    );
  if (f.status)
    conditions.push(
      f.status === "Upcoming" ? sql`e.start>now()` : sql`e.start<=now()`,
    );
  if (f.date) {
    const now = Date.now(),
      weekday = new Date(day(now)).getUTCDay();
    const from =
      f.date === "Today"
        ? day(now)
        : f.date === "Tomorrow"
          ? day(now + 86400000)
          : f.date === "This weekend"
            ? day(now + ((weekday || 7) === 7 ? -1 : 6 - weekday) * 86400000)
            : z.iso.date().parse(f.date);
    const start = Date.parse(from + "T00:00:00+05:30");
    conditions.push(
      sql`e."end">${new Date(start).toISOString()} AND e.start<${new Date(start + (f.date === "This weekend" ? 2 : 1) * 86400000).toISOString()}`,
    );
  }
  if (f.availability) {
    const open = sql`(coalesce(e.deadline,e.start)>now() and e.capacity>places.count+places.held)`;
    conditions.push(
      f.availability === "Open for registration"
        ? open
        : sql`(e.capacity=0 or ${open})`,
    );
  }
  const order =
    f.sort === "Nearest first"
      ? sql`km`
      : f.sort === "Lowest price"
        ? sql`e.price`
        : f.sort === "Soonest first"
          ? sql`e.start`
          : sql`(e.start<=now()) desc,relevance desc,floor((${distance})/3)`;
  const rows = await db.execute(sql`
 with ${preference(personalized ? user!.id : 0)}
 select e.id,e.owner,e.created,e.deadline,e.contact,e.notes,e.title,e.description,e.organizer,e.category,e.venue,e.area,e.lat,e.lng,e.start,e."end",e.price,e.question,e."groupMax",e.capacity,e.students,e.image,e.status,e.meal,e.updated,e."queueOpen",u.verified,places.count,places.held,${distance} as km,
 ${personalized ? sql`coalesce((select sum(ln(1+weight)) from profile where term=any(tsvector_to_array(${words}))),0)::float8` : sql`0`} as relevance
 from events e join categories c on c.name=e.category left join users u on u.id=e.owner
 cross join lateral (select coalesce(sum(party) filter(where kind='join'),0)::int as count,coalesce(sum(party) filter(where kind='pending' and "holdUntil">now()),0)::int as held from actions where event=e.id and kind in ('join','pending')) places
 where ${and(...conditions)}
 order by ${order},e.start,e.id limit 25 offset ${offset}
 `);
  return {
    items: rows.rows
      .slice(0, 24)
      .map((e) => ({ ...e, payable: !!destination(Number(e.owner)) })),
    more: rows.rows.length > 24,
  };
}
