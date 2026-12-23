import {
  day,
  overlaps,
  registrationClosed,
  type Listing,
  type State,
} from "./local";
export const defaults = {
  date: "",
  price: "",
  radius: "",
  audience: "",
  sort: "Recommended",
  entry: "",
  status: "",
  trust: "",
  availability: "",
};
export const dates = ["Today", "Tomorrow", "This weekend"];

export function results({
  items,
  state,
  now,
  page,
  category,
  filter,
  meal,
  segment,
  query,
}: {
  items: Listing[];
  state: State;
  now: number;
  page: number;
  category: string;
  filter: typeof defaults;
  meal: string;
  segment: string;
  query: string;
}) {
  const user = state.user;
  const active = (e: Listing) =>
    e.status === "published" &&
    e.meal !== "Completed" &&
    Date.parse(e.end) > now;
  const ongoing = (e: Listing) => active(e) && Date.parse(e.start) <= now;
  const fee = (e: Listing) => (e.price ? "₹" + e.price : "Free");
  const savedAt = new Map(
    state.history
      .filter((a) => a.kind === "save")
      .map((a) => [a.event, a.created]),
  );
  const label = (name: string) =>
    state.cats.find((c) => c.name === name)?.label || name;
  function matches(e: Listing) {
    if (page >= 2) {
      const status =
        e.status === "published" && !active(e) ? "ended" : e.status;
      if (page === 4)
        return (
          e.owner === user?.id && (segment === "All" || segment === status)
        );
      if (page === 5)
        return (
          !!user?.admin &&
          (segment === "Reports"
            ? state.flags.some((f) => f.event === e.id)
            : segment === "All"
              ? (e.status === "pending" && Date.parse(e.end) > now) ||
                state.flags.some((f) => f.event === e.id)
              : segment === "Everything" || segment === status)
        );
      if (page === 2)
        return (
          state.saved.includes(e.id) &&
          (segment === "All" || (segment === "Available") === active(e))
        );
      const action = state.history.find(
        (a) => a.event === e.id && a.kind !== "save",
      );
      if (!action) return false;
      const group =
        e.status === "cancelled" || action.kind === "cancelled"
          ? "Cancelled"
          : !active(e)
            ? "Completed"
            : action.kind === "pending"
              ? registrationClosed(e, now)
                ? "Completed"
                : "Payment pending"
              : action.kind === "waitlist"
                ? "Waitlist"
                : "Confirmed";
      return segment === "All" || segment === group;
    }
    if (
      !active(e) ||
      state.cats.some((c) => c.name === e.category && !c.enabled)
    )
      return false;
    if (filter.trust === "Verified organizers" && !e.verified) return false;
    if (filter.trust === "Community only" && !e.owner) return false;
    if (
      filter.availability === "Open for registration" &&
      (!e.capacity ||
        e.count + (e.held || 0) >= e.capacity ||
        registrationClosed(e, now))
    )
      return false;
    if (
      filter.availability === "Walk-ins or open seats" &&
      e.capacity &&
      (e.count + (e.held || 0) >= e.capacity || registrationClosed(e, now))
    )
      return false;
    if (
      category !== "All Events" &&
      category !== e.category &&
      !(category === "Students" && e.students)
    )
      return false;
    if (
      query &&
      !query
        .toLowerCase()
        .split(/\s+/)
        .every((s) =>
          [
            e.title,
            label(e.category),
            e.description,
            e.notes,
            e.organizer,
            e.venue,
            e.area,
            fee(e),
          ]
            .join(" ")
            .toLowerCase()
            .includes(s),
        )
    )
      return false;
    if (
      (filter.radius && e.km > parseInt(filter.radius)) ||
      (filter.price === "Free" && e.price) ||
      (filter.price === "Paid" && !e.price) ||
      (filter.price === "Under ₹100" && e.price >= 100)
    )
      return false;
    if (
      (filter.audience === "Everyone" && e.students) ||
      (filter.audience === "Students" && !e.students) ||
      (filter.entry === "Walk-in" && e.capacity) ||
      (filter.entry === "Registration" && !e.capacity)
    )
      return false;
    const d = filter.date,
      today = day(now),
      weekday = new Date(today).getUTCDay(),
      sat = day(now + (weekday === 0 ? -1 : 6 - weekday) * 86400000);
    if (
      (d === "Today" && !overlaps(e.start, e.end, today)) ||
      (d === "Tomorrow" && !overlaps(e.start, e.end, day(now + 86400000))) ||
      (d === "This weekend" &&
        !overlaps(e.start, e.end, sat, day(+new Date(sat) + 86400000))) ||
      (d && !dates.includes(d) && !overlaps(e.start, e.end, d))
    )
      return false;
    if (
      (filter.status === "Happening now" && !ongoing(e)) ||
      (filter.status === "Upcoming" && ongoing(e))
    )
      return false;
    if (
      category === "Bhandara" &&
      ((["Serving now", "Almost finished"].includes(meal) &&
        (!ongoing(e) || e.meal !== meal)) ||
        (meal === "Upcoming" && ongoing(e)))
    )
      return false;
    return true;
  }
  return items
    .filter(matches)
    .sort((a, b) =>
      page === 2
        ? (savedAt.get(b.id) || "").localeCompare(savedAt.get(a.id) || "")
        : page >= 3
          ? Number(active(b)) - Number(active(a)) ||
            a.start.localeCompare(b.start)
          : filter.sort === "Nearest first"
            ? a.km - b.km
            : filter.sort === "Lowest price"
              ? a.price - b.price
              : filter.sort === "Soonest first"
                ? a.start.localeCompare(b.start)
                : Number(ongoing(b)) - Number(ongoing(a)) ||
                  Math.floor(a.km / 3) - Math.floor(b.km / 3) ||
                  a.start.localeCompare(b.start) ||
                  a.km - b.km,
    );
}
