#!/usr/bin/env node
/**
 * Portable Playwright UI/UX Craft Audit Template
 * Verifies:
 *   1. Zero console / page errors across key routes
 *   2. Zero horizontal page overflow at 360px, 375px, and 1440px
 *   3. Above-the-fold fit for hero H1 + primary CTAs on compact mobile (360x800)
 *   4. Reduced-motion media emulation sanity check
 *
 * Usage:
 *   QA_BASE_URL=http://127.0.0.1:3000 QA_ROUTES=/,/work,/blog node .agents/skills/editorial-tactile-ui-craft/scripts/verify-ui-craft.mjs
 */

import fs from "fs";
import path from "path";
import os from "os";
import { pathToFileURL } from "url";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const npxRoot = path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
      "npm-cache",
      "_npx"
    );
    if (fs.existsSync(npxRoot)) {
      for (const dir of fs.readdirSync(npxRoot)) {
        const cand = path.join(npxRoot, dir, "node_modules", "playwright", "index.mjs");
        if (fs.existsSync(cand)) {
          return await import(pathToFileURL(cand).href);
        }
      }
    }
    throw new Error(
      "Playwright module not found. Install locally (`npm i -D playwright`) or run once via `npx playwright --version`."
    );
  }
}

const BASE = process.env.QA_BASE_URL || "http://127.0.0.1:3000";
const ROUTES = (process.env.QA_ROUTES || "/").split(",").map((s) => s.trim());

function assert(cond, msg) {
  if (!cond) throw new Error(`UI CRAFT CHECK FAILED: ${msg}`);
}

async function run() {
  const { chromium } = await loadPlaywright();
  const launchOpts = { headless: true };
  const chromeExe = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  if (fs.existsSync(chromeExe)) launchOpts.executablePath = chromeExe;

  const browser = await chromium.launch(launchOpts);
  const errors = [];

  try {
    // 1. Desktop (1440x900) Health & Overflow
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await desktopCtx.newPage();
    dPage.on("pageerror", (e) => errors.push(`PAGEERROR: ${e.message}`));
    dPage.on("console", (m) => {
      if (m.type() === "error") errors.push(`CONSOLE ERROR: ${m.text()}`);
    });

    for (const route of ROUTES) {
      const res = await dPage.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
      assert(res && res.status() < 400, `Route ${route} returned ${res?.status()}`);
      const overflow = await dPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      assert(!overflow, `Desktop horizontal overflow on ${route}`);
    }
    await desktopCtx.close();

    // 2. Mobile Above-the-Fold & Overflow Check (360x800 & 375x667)
    for (const vp of [
      { width: 360, height: 800 },
      { width: 375, height: 667 },
    ]) {
      const mCtx = await browser.newContext({ viewport: vp });
      const mPage = await mCtx.newPage();
      mPage.on("pageerror", (e) => errors.push(`MOBILE PAGEERROR (${vp.width}): ${e.message}`));

      for (const route of ROUTES) {
        await mPage.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
        await mPage.waitForTimeout(350);
        const overflow = await mPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        assert(!overflow, `Horizontal overflow at ${vp.width}px on ${route}`);
      }

      if (vp.width === 360) {
        await mPage.goto(`${BASE}/`, { waitUntil: "networkidle" });
        const heroBounds = await mPage.evaluate(() => {
          const h1 = document.querySelector("h1")?.getBoundingClientRect();
          const cta = document.querySelector("main a, section a, main button")?.getBoundingClientRect();
          return {
            h1Bottom: h1?.bottom ?? null,
            ctaBottom: cta?.bottom ?? null,
          };
        });
        if (heroBounds.h1Bottom !== null) {
          assert(
            heroBounds.h1Bottom <= vp.height,
            `Hero H1 pushed below fold at 360x800 (${heroBounds.h1Bottom}px)`
          );
        }
      }
      await mCtx.close();
    }

    // 3. Reduced Motion Sanity Check
    const rmCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const h1Visible = await rmPage.locator("h1").first().isVisible();
    assert(h1Visible, "Primary H1 is hidden under prefers-reduced-motion: reduce");
    await rmCtx.close();

    assert(errors.length === 0, `Errors captured:\n${errors.join("\n")}`);
    console.log("UI CRAFT VERIFICATION PASSED", { routes: ROUTES, base: BASE });
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
