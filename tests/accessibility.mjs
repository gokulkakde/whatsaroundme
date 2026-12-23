import { launchBrowser } from "./launch.mjs";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
const browser = await launchBrowser();
const issues = [];
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const run = async (label) => {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of result.violations)
      issues.push([
        label,
        v.id,
        v.nodes.length,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]);
  };
  await page.goto("http://localhost:3030");
  await page.locator("article").first().waitFor();
  await run("Discover");
  await page.locator("article .cardbody").first().click();
  await page.locator("dialog").waitFor();
  await run("Details");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByRole("button", { name: "Passes", exact: true }).click();
  await page.locator(".wallet").waitFor();
  await run("Wallet");
  await page.getByLabel("Language").selectOption("mr");
  await page.getByText("माझे पास").waitFor();
  await page.getByLabel("Language").selectOption("hi");
  await page.getByText("मेरे पास").waitFor();
  console.log(JSON.stringify(issues));
  assert.equal(issues.length, 0);
} finally {
  await browser.close();
}
