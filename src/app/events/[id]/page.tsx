import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { and, eq, gt, ne, or, isNull } from "drizzle-orm";
import { db } from "@/db";
import { events, categories, users } from "@/db/schema";
import Home from "../../page";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const listing = cache(async (id: string) => {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) return;
  const [row] = await db
    .select({
      title: events.title,
      description: events.description,
      venue: events.venue,
      image: events.image,
      owner: events.owner,
    })
    .from(events)
    .innerJoin(categories, eq(categories.name, events.category))
    .leftJoin(users, eq(users.id, events.owner))
    .where(
      and(
        eq(events.id, Number(id)),
        eq(events.status, "published"),
        gt(events.end, new Date()),
        ne(events.meal, "Completed"),
        eq(categories.enabled, true),
        or(isNull(events.owner), eq(users.suspended, false)),
      ),
    );
  return row;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await listing((await params).id);
  if (!event)
    return { title: "Listing unavailable · Localo", robots: { index: false } };
  const title = (event.owner ? "" : "Demo · ") + event.title + " · Localo";
  const description = event.venue + " · " + event.description.slice(0, 150);
  const origin = process.env.PUBLIC_SITE_URL;
  const images = event.image.startsWith("https://")
    ? [event.image]
    : origin
      ? [new URL(event.image, origin).href]
      : [];
  return {
    title,
    description,
    robots: { index: !!event.owner },
    openGraph: { title, description, images },
  };
}
export default async function EventPage({ params }: Props) {
  if (!(await listing((await params).id))) notFound();
  return <Home />;
}
