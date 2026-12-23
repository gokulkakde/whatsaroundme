import { test } from "node:test";
import assert from "node:assert/strict";
import {
  day,
  distance,
  areas,
  nearbyArea,
  formatDistance,
  inNagpur,
} from "./local";
test("IST rollover", () =>
  assert.equal(day("2026-01-01T18:30Z"), "2026-01-02"));
test("Live location labels are local and distances stay readable", () => {
  assert.equal(nearbyArea([21.145, 79.105], areas), "Mahal");
  assert.equal(nearbyArea([19, 72], areas), "");
  assert.equal(inNagpur([19, 72]), false);
  assert.equal(formatDistance(0.002), "<10 m");
  assert.equal(formatDistance(0.275), "275 m");
  assert.equal(formatDistance(4.12), "4.1 km");
});
test("kilometres", () => {
  assert.equal(distance([21, 79], 21, 79), 0);
  assert.ok(Math.abs(distance([21, 79], 22, 79) - 111.2) < 0.1);
});

import {
  directions,
  overlaps,
  registrationClosed,
  type Listing,
  type State,
} from "./local";
import { defaults, results } from "./discovery";
test("Google Maps preserves exact pin", () =>
  assert.equal(
    directions({ lat: 21.1458123, lng: 79.0882456 }),
    "https://www.google.com/maps/dir/?api=1&destination=21.1458123,79.0882456",
  ));
test("IST multi-day overlap excludes midnight end", () => {
  const start = "2026-01-09T20:00+05:30",
    end = "2026-01-12T00:00+05:30";
  assert.ok(overlaps(start, end, "2026-01-10"));
  assert.ok(overlaps(start, end, "2026-01-11"));
  assert.equal(overlaps(start, end, "2026-01-12"), false);
});
test("deadline is exclusive and defaults to start", () => {
  const e = {
    start: "2026-01-01T10:00Z",
    deadline: "2026-01-01T09:00Z",
  } as Listing;
  assert.ok(registrationClosed(e, Date.parse(e.deadline!)));
  assert.ok(
    !registrationClosed({ ...e, deadline: null }, Date.parse(e.deadline!)),
  );
});
test("completed meals leave discovery without clearing bookmarks", () => {
  const e = {
    id: 1,
    start: "2026-01-01T10:00Z",
    end: "2026-01-01T12:00Z",
    meal: "Completed",
    category: "Bhandara",
    status: "published",
  } as Listing;
  const opts = {
    items: [e],
    state: { history: [], cats: [], saved: [1] } as unknown as State,
    now: Date.parse("2026-01-01T11:00Z"),
    page: 0,
    category: "All Events",
    filter: defaults,
    meal: "All meals",
    segment: "All",
    query: "",
  };
  assert.equal(results(opts).length, 0);
  assert.equal(results({ ...opts, page: 2, segment: "Unavailable" }).length, 1);
});
