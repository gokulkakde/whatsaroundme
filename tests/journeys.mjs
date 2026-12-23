import AxeBuilder from "@axe-core/playwright";
import "dotenv/config";
import { launchBrowser } from "./launch.mjs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { request } from "playwright";
import assert from "node:assert/strict";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("Use a local test database");
await db.connect();
const browser = await launchBrowser();
const category = "Local " + randomUUID().slice(0, 7);
const email = randomUUID() + "@example.org";
const attendee = randomUUID() + "@example.org";
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7000);
  const url = "http://localhost:3030";
  const api = url + "/api/v1";
  const account = await page.request.post(api, {
    data: {
      op: "signup",
      name: "Aarav Deshmukh",
      email,
      password: randomUUID(),
      area: "Nagpur",
    },
  });
  assert.equal(account.status(), 200);
  const state = async () => (await (await page.request.get(api)).json()).data;
  const data = await state();
  assert.equal(data.user.email, email);
  const event = data.items.find(
    (e) =>
      !e.price &&
      e.capacity &&
      e.count < e.capacity &&
      Date.parse(e.start) > Date.now(),
  );
  assert.ok(event);
  await page.goto(url + "/events/" + event.id);
  assert.ok((await page.title()).includes(event.title));
  const click = (text) =>
    page.getByRole("button", { name: text, exact: true }).first().click();
  await click("Register now");
  assert.ok(!(await state()).joined.includes(event.id));
  for (const box of await page.locator("dialog input[type=checkbox]").all())
    await box.check();
  await click("Confirm registration");
  await page.getByText(/Seat numbers/).waitFor();
  assert.equal(await page.locator(".admission").count(), 0);
  await page.keyboard.press("Escape");
  await click("My Activity");
  await page.locator(".itinerary article").waitFor();
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  assert.deepEqual(
    report.violations.map((v) => [
      v.id,
      v.nodes[0]?.target,
      v.nodes[0]?.failureSummary,
    ]),
    [],
  );
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.reload();
  await page.locator(".itinerary article").waitFor();
  assert.ok((await state()).joined.includes(event.id));
  await click("View details");
  page.once("dialog", (d) => d.accept());
  await click("Cancel registration");
  await page.getByText("Register now", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await click("Passes");
  assert.equal(await page.locator(".admission").count(), 0);
  const paid = data.items.find(
    (e) => e.capacity && e.price && Date.parse(e.start) > Date.now(),
  );
  if (paid) {
    await page.goto(url + "/events/" + paid.id);
    await page.getByText(/Online booking unavailable/).waitFor();
    await page.keyboard.press("Escape");
  }
  await click("List event");
  const fill = (name, value) =>
    page.getByLabel(name, { exact: true }).fill(value);
  await fill("Event title", "Journey sample");
  await fill("Description", "Community gathering");
  await page.locator("dialog select").selectOption("Music");
  await click("Continue");
  const future = (n) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 16);
  await fill("Starts (IST)", future(2));
  await fill("Ends (IST)", future(3));
  await fill("Venue and address", "Nagpur Hall");
  const map = page.locator(".pinMap"),
    pin = map.locator(".venuePin");
  await pin.waitFor();
  const confirmedPin = page.locator("dialog input[type=checkbox]");
  await confirmedPin.check();
  await map.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await map.boundingBox();
  const centerX = box.x + box.width / 2,
    centerY = box.y + box.height / 2;
  const zoom = () =>
    map
      .locator(".leaflet-tile-pane img")
      .last()
      .evaluate((el) => Number(new URL(el.src).pathname.split("/")[1]));
  const originalZoom = await zoom();
  await page.mouse.move(centerX + 40, centerY);
  await page.mouse.wheel(0, -110);
  await page.waitForTimeout(500);
  assert.ok((await zoom()) > originalZoom, "Cursor zoom");
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 15 });
    await page.waitForTimeout(100);
    await page.mouse.up();
    await page.waitForTimeout(300);
  };
  const longitude = page.getByLabel("Longitude", { exact: true });
  const origin = await longitude.inputValue();
  const previous = await pin.boundingBox();
  await drag(centerX - 90, centerY - 42, 60, 32);
  assert.ok((await pin.boundingBox()).x > previous.x + 30, "Map pans freely");
  assert.equal(await longitude.inputValue(), origin);
  await click("Use map center");
  assert.notEqual(await longitude.inputValue(), origin);
  assert.equal(await confirmedPin.isChecked(), false);
  const newCenter = await longitude.inputValue();
  const pos = await pin.boundingBox();
  await drag(pos.x + 14, pos.y + 14, 45, -25);
  assert.notEqual(await longitude.inputValue(), newCenter);
  assert.ok((await zoom()) > originalZoom, "Moving the pin preserves zoom");
  const zoomed = await zoom();
  await page.mouse.move(centerX, centerY);
  await page.mouse.wheel(0, 110);
  await page.waitForTimeout(550);
  assert.ok((await zoom()) < zoomed, "Cursor zoom out");
  await click("Expand map");
  assert.ok((await map.boundingBox()).height > box.height);
  await click("Shrink map");
  const chosenLng = Number(await longitude.inputValue());
  await confirmedPin.check();
  await click("Continue");
  await click("Continue");
  await page.locator("dialog input[type=file]").setInputFiles("public/0.jpg");
  await page.locator('dialog img[src^="/api/photos/"]').waitFor();
  await click("Continue");
  await click("Submit for approval");
  await page.locator("article").filter({ hasText: "Journey sample" }).waitFor();
  const listing = (await state()).items.find(
    (x) => x.title === "Journey sample",
  );
  assert.equal(listing.status, "pending");
  assert.equal(listing.lng, chosenLng);
  assert.equal(
    (await page.request.get(url + listing.image)).headers()["content-type"],
    "image/webp",
  );
  // Use a temporary event for the door test so shared sample listings never change.
  await db.query(
    "UPDATE events SET capacity=2,status='published' WHERE id=$1 AND owner=$2",
    [listing.id, data.user.id],
  );
  const visitor = await request.newContext();
  const signup = await visitor.post(api, {
    data: {
      op: "signup",
      name: "Guest at door",
      email: attendee,
      password: randomUUID(),
      area: "Nagpur",
    },
  });
  assert.equal(signup.status(), 200);
  const confirmed = await visitor.post(api, {
    data: { op: "join", id: listing.id, consent: true },
  });
  assert.equal(confirmed.status(), 200);
  const passes = (await (await visitor.get(api)).json()).data.history;
  assert.deepEqual(passes.find((a) => a.kind === "join").seats, [1]);
  await db.query(
    "UPDATE events SET start=now()-interval '1 minute' WHERE id=$1 AND owner=$2",
    [listing.id, data.user.id],
  );
  await page.goto(url + "/events/" + listing.id);
  await click("Participants (1)");
  await page.getByText(/Seat 1 .*Guest at door/).waitFor();
  assert.equal(await page.getByText("Scan entry QR").count(), 0);
  await click("Check in");
  await page.getByText("Checked in", { exact: true }).first().waitFor();
  const guestHistory = (await (await visitor.get(api)).json()).data.history;
  assert.ok(guestHistory.some((a) => !a.passCode && a.attended));
  await visitor.dispose();
  await db.query("UPDATE users SET admin=true WHERE email=$1", [email]);
  await page.goto(url + "/?view=admin");
  await click("Manage categories");
  await fill("Display name", category);
  await fill("Icon or emoji", "🛶");
  await click("Create category");
  await page.locator("dialog").waitFor({ state: "detached" });
  await click("Discover");
  await page.getByRole("button", { name: category, exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await click("More categories");
  await page.waitForFunction(
    () => document.querySelector(".categories").scrollLeft > 15,
  );
  await click("Previous categories");
  await page.route("**/api/v1", (r) => r.abort());
  await page.reload();
  await page.getByText("Retry loading").waitFor();
  await page.unroute("**/api/v1");
  await click("Retry loading");
  await page.locator("article").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Registration, numbered seats, cancellation, activity, submission, cover upload and pass-free check-in passed",
  );
} finally {
  await browser.close();
  const users = (
    await db.query("SELECT id FROM users WHERE email IN ($1,$2)", [
      email,
      attendee,
    ])
  ).rows;
  for (const user of users) {
    for (const table of ["messages", "actions", "audit", "photos", "sessions"])
      await db.query("DELETE FROM " + table + " WHERE uid=$1", [user.id]);
  }
  for (const user of users) {
    await db.query("DELETE FROM events WHERE owner=$1", [user.id]);
    await db.query("DELETE FROM users WHERE id=$1", [user.id]);
  }
  await db.query("DELETE FROM categories WHERE name=$1", [category]);
  await db.end();
}
