import { launchBrowser } from "./launch.mjs";
import assert from "node:assert/strict";

const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto(process.env.APP_URL || "http://localhost:3030");
  await page.locator("article").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  for (const width of [1440, 1280, 1024, 768, 430, 360, 320, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    if (process.env.CAPTURE && [390, 1440].includes(width))
      await page.screenshot({ path: `preview${width}.jpg` });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
  await page.locator("article .cardbody").first().click();
  await page.locator("dialog h2").waitFor();
  await page.keyboard.press("Escape");
  await page.getByText("Free", { exact: true }).first().click();
  assert.equal(await page.locator("article .price:not(.free)").count(), 0);
  await page.locator(".search input").fill("HackNagpur");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("article").count(), 1);
  await page.getByText("Map View", { exact: true }).click();
  await page.locator(".mapPin").first().waitFor();
  assert.equal(await page.locator(".search input").inputValue(), "HackNagpur");
  const geo = page.context();
  await geo.grantPermissions(["geolocation"]);
  await geo.setGeolocation({
    latitude: 21.145,
    longitude: 79.105,
    accuracy: 12,
  });
  await page.locator(".location").click();
  await page.getByText("Use current location", { exact: true }).click();
  await page.locator(".liveLocation").getByText("Near Mahal").waitFor();
  const map = page.locator(".fullMap");
  await map.locator(".leaflet-control-zoom-in").click();
  await page.waitForTimeout(450);
  const pane = await map.locator(".leaflet-map-pane").elementHandle();
  const position = await pane.evaluate((el) => el.style.transform);
  const dist = page.locator(".eventDistance").first();
  const before = await dist.textContent();
  await geo.setGeolocation({
    latitude: 21.127,
    longitude: 79.041,
    accuracy: 6,
  });
  await page.locator(".liveLocation").getByText("Near Ambazari").waitFor();
  await page.waitForFunction(
    (old) => document.querySelector(".eventDistance")?.textContent !== old,
    before,
  );
  assert.notEqual(await dist.textContent(), before);
  assert.equal(await pane.evaluate((el) => el.isConnected), true);
  assert.equal(await pane.evaluate((el) => el.style.transform), position);
  await page.getByRole("button", { name: "Center on me" }).click();
  await page.locator(".location").click();
  await page.getByText(/21.12700, 79.04100/).waitFor();
  await page.getByRole("button", { name: "Mahal", exact: true }).click();
  await geo.setGeolocation({
    latitude: 21.165,
    longitude: 79.077,
    accuracy: 7,
  });
  assert.equal(await page.locator(".location").innerText(), "Mahal");
  assert.equal(await page.locator(".liveLocation").count(), 0);
  await page.getByText("Saved", { exact: true }).first().click();
  await page.getByText("Map View", { exact: true }).first().click();
  assert.equal(await page.locator(".search input").inputValue(), "HackNagpur");
  await page.locator(".cardbody").first().click();
  assert.match(
    await page
      .getByText("Get directions", { exact: true })
      .getAttribute("href"),
    /destination=21\.[0-9]+,79\.[0-9]+/,
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator(".mapPin").first().waitFor();
  await page.evaluate(() => {
    navigator.geolocation.watchPosition = (_success, error) => {
      setTimeout(() => error({ code: 1 }), 0);
      return 321;
    };
  });
  await page.locator(".location").click();
  await page.getByText("Use current location", { exact: true }).click();
  await page.getByText(/Location permission denied/).waitFor();
  assert.equal(await page.locator(".location").innerText(), "Mahal");
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
