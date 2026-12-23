import { chromium } from "playwright";
export async function launchBrowser() {
  if (process.platform === "linux") {
    try {
      const { default: binary } = await import("@sparticuz/chromium");
      return await chromium.launch({
        args: binary.args,
        executablePath: await binary.executablePath(),
      });
    } catch {
      // Fall back to Playwright-managed Chromium if @sparticuz/chromium is unavailable.
    }
  }
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
}
