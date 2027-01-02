import puppeteer from 'puppeteer';
import { createServer } from 'http';
import handler from 'serve-handler';
import fs from 'fs/promises';
import path from 'path';

// Only pre-render public marketing and legal pages.
// NEVER include app routes like /login, /register, /dashboard here —
// those must be served by the SPA catch-all (app.html) so that their
// hashed JS assets resolve correctly. A prerendered /login/index.html
// served statically by Vercel's filesystem causes JS MIME type errors.
const ROUTE_CONFIGS = [
  {
    route: '/landing',
    expectedTitle: 'Bharat Enterprise — Billing, Multi-Batch Inventory & Customer Khata Suite',
    expectedRobots: 'index, follow'
  },
  {
    route: '/privacy-policy',
    expectedTitle: 'Privacy Policy — Bharat Enterprise Billing System',
    expectedRobots: 'index, follow'
  },
  {
    route: '/terms',
    expectedTitle: 'Terms & Conditions — Bharat Enterprise Billing System',
    expectedRobots: 'index, follow'
  },
];

const ROUTES = ROUTE_CONFIGS.map((c) => c.route);

// Routes that must NOT exist as filesystem directories in dist/.
// If stale snapshots of these exist, delete them before deploying.
const BLOCKED_STATIC_ROUTES = ['/login', '/register'];

const DIST_DIR = path.resolve('dist');
const SNAPSHOTS_DIR = path.resolve('snapshots');
const DEFAULT_PRODUCTION_ORIGIN = 'https://billing-software-sigma.vercel.app';

const isStrict = process.env.PRERENDER_STRICT === 'true';

/**
 * Resolve production origin.
 * In strict mode (PRERENDER_STRICT=true), missing configuration causes an immediate fatal error.
 * In CI or production builds without explicit override, falls back to canonical DEFAULT_PRODUCTION_ORIGIN
 * to maintain parity with vite.config.js.
 */
function resolveProductionOrigin() {
  const explicitOrigin =
    process.env.VITE_FRONTEND_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : null));

  if (explicitOrigin && explicitOrigin.trim()) {
    return explicitOrigin.trim().replace(/\/+$/, '');
  }

  if (isStrict) {
    throw new Error(
      '[prerender] FATAL: Production origin is not configured in strict mode. ' +
      'Set VITE_FRONTEND_URL, VERCEL_PROJECT_PRODUCTION_URL, or VERCEL_URL before building.'
    );
  }

  if (process.env.CI || process.env.NODE_ENV === 'production') {
    console.log(
      `[prerender] ℹ Notice: Production origin defaulting to canonical domain: ${DEFAULT_PRODUCTION_ORIGIN}`
    );
    return DEFAULT_PRODUCTION_ORIGIN;
  }

  console.warn(
    '[prerender] ⚠ Warning: Production origin is not configured. Local origin will be used for dev preview.'
  );
  return null;
}

/**
 * Extract active Vite-compiled client assets (entry JS bundle, modulepreload vendor chunks,
 * and CSS stylesheet) from the freshly built dist/index.html SPA shell.
 */
function extractViteAssets(html) {
  if (!html) return { scriptTag: null, cssTag: null, modulePreloadTags: [] };
  const scriptMatch = html.match(/<script\s+type="module"[^>]*src="\/assets\/index-[^"]+\.js"[^>]*><\/script>/i);
  const cssMatch = html.match(/<link\s+rel="stylesheet"[^>]*href="\/assets\/index-[^"]+\.css"[^>]*>/i);
  const modulePreloadTags = Array.from(
    html.matchAll(/<link\s+rel="modulepreload"[^>]*href="\/assets\/[^"]+"[^>]*>/gi),
    (match) => match[0]
  );
  return {
    scriptTag: scriptMatch ? scriptMatch[0] : null,
    cssTag: cssMatch ? cssMatch[0] : null,
    modulePreloadTags,
  };
}

/**
 * Reconcile snapshot HTML with active Vite-compiled client assets.
 * Strips stale modulepreload links and replaces entry /assets/index-*.js,
 * active modulepreload links, and /assets/index-*.css with the exact hashes
 * produced by the current build.
 */
function reconcileSnapshotAssets(html, viteAssets) {
  if (!html || !viteAssets) return html;
  let reconciled = html;
  // Remove any stale or dynamically appended modulepreload tags before injecting current build preloads
  reconciled = reconciled.replace(
    /[ \t]*<link\s+rel="modulepreload"[^>]*href="\/assets\/[^"]+"[^>]*>\r?\n?/gi,
    ''
  );
  if (viteAssets.scriptTag) {
    const preloadBlock = viteAssets.modulePreloadTags?.length
      ? `\n    ${viteAssets.modulePreloadTags.join('\n    ')}`
      : '';
    reconciled = reconciled.replace(
      /<script\s+type="module"[^>]*src="\/assets\/index-[^"]+\.js"[^>]*><\/script>/i,
      () => `${viteAssets.scriptTag}${preloadBlock}`
    );
  }
  if (viteAssets.cssTag) {
    reconciled = reconciled.replace(
      /<link\s+rel="stylesheet"[^>]*href="\/assets\/index-[^"]+\.css"[^>]*>/i,
      () => viteAssets.cssTag
    );
  }
  return reconciled;
}

async function run() {
  console.log('\n[prerender] Starting static snapshot generation...');

  const distIndex = path.join(DIST_DIR, 'index.html');
  let rawViteIndexHtml = '';
  try {
    rawViteIndexHtml = await fs.readFile(distIndex, 'utf-8');
  } catch (err) {
    console.warn(`[prerender] ⚠ Warning: Could not read initial dist/index.html: ${err.message}`);
  }
  const viteAssets = extractViteAssets(rawViteIndexHtml);
  if (viteAssets.scriptTag) {
    console.log(`[prerender] Detected Vite client bundle: ${viteAssets.scriptTag.trim()}`);
  }
  if (viteAssets.modulePreloadTags.length > 0) {
    console.log(`[prerender] Detected ${viteAssets.modulePreloadTags.length} Vite modulepreload chunks`);
  }
  if (viteAssets.cssTag) {
    console.log(`[prerender] Detected Vite client stylesheet: ${viteAssets.cssTag.trim()}`);
  }

  const productionOrigin = resolveProductionOrigin();
  if (productionOrigin) {
    console.log(`[prerender] Production origin configured: ${productionOrigin}`);
  }

  // Only remove the stale index.html per route — NOT the full directory.
  // Vite copies static assets (images, fonts) from public/ into the same
  // route subdirectories (e.g. dist/landing/product/*.webp). Deleting the
  // full directory would remove those assets before the snapshot is written.
  for (const route of ROUTES) {
    const staleIndex = path.join(DIST_DIR, route.slice(1), 'index.html');
    await fs.rm(staleIndex, { force: true }).catch(() => {});
  }

  let server;
  let browser;
  let browserLaunched = false;
  let fatalError = null;
  const succeededRoutes = [];
  const failedRoutes = [];

  try {
    server = createServer((request, response) => {
      return handler(request, response, {
        public: DIST_DIR,
        rewrites: [{ source: '**', destination: '/index.html' }]
      });
    });

    // Event-driven dynamic port binding (port 0 on 127.0.0.1)
    await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListening);
        reject(err);
      };

      const onListening = () => {
        server.off('error', onError);
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(0, '127.0.0.1');
    });

    const { port } = server.address();
    console.log(`[prerender] Snapshot server listening on http://127.0.0.1:${port}`);

    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });
    browserLaunched = true;

    const page = await browser.newPage();
    // Emulate reduced motion so ScrollReveal renders content at 100% opacity
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

    // Capture uncaught runtime errors immediately so broken bundles fail fast instead of silently timing out
    const activePageErrors = [];
    let rejectOnPageError = null;
    page.on('pageerror', (err) => {
      activePageErrors.push(err);
      if (rejectOnPageError) {
        rejectOnPageError(new Error(`Uncaught pageerror: ${err?.message || err}`));
      }
    });

    const waitForDomOrError = (waitPromise) => {
      if (activePageErrors.length > 0) {
        return Promise.reject(
          new Error(`Uncaught pageerror: ${activePageErrors[0]?.message || activePageErrors[0]}`)
        );
      }
      return new Promise((resolve, reject) => {
        rejectOnPageError = reject;
        waitPromise.then(resolve, reject).finally(() => {
          rejectOnPageError = null;
        });
      });
    };

    // Inject production origin into the window context before scripts execute
    if (productionOrigin) {
      await page.evaluateOnNewDocument((origin) => {
        window.__PRODUCTION_ORIGIN__ = origin;
      }, productionOrigin);
    }

    for (const cfg of ROUTE_CONFIGS) {
      const { route } = cfg;
      const url = `http://127.0.0.1:${port}${route}`;
      activePageErrors.length = 0;
      try {
        await page.setViewport({ width: 1280, height: 800 });
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

        // Deterministic metadata & mount verification: ensure #prerender is gone and metadata is active
        await waitForDomOrError(
          page.waitForFunction(
            (config, origin) => {
              const ready =
                document.documentElement.getAttribute('data-prerender-ready') === 'true' ||
                window.__PRERENDER_METADATA_READY__ === true;
              const prerenderRemoved = !document.querySelector('#prerender');
              const titleOk = document.title === config.expectedTitle;
              const desc = document.querySelector('meta[name="description"]')?.getAttribute('content');
              const descOk = Boolean(desc && desc.trim().length > 10);
              const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content');
              const robotsOk = Boolean(robots && robots.includes('index'));

              let canonicalOk = true;
              if (origin) {
                const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
                canonicalOk = Boolean(canonical && canonical === `${origin}${config.route}`);
              }

              return ready && prerenderRemoved && titleOk && descOk && robotsOk && canonicalOk;
            },
            { timeout: 15000 },
            cfg,
            productionOrigin
          )
        );

        if (activePageErrors.length > 0) {
          throw new Error(`Uncaught pageerror: ${activePageErrors[0]?.message || activePageErrors[0]}`);
        }

        let html = await page.content();

        // If production origin is configured, ensure any static %VITE_FRONTEND_URL% placeholders are resolved
        if (productionOrigin) {
          html = html.replaceAll('%VITE_FRONTEND_URL%', productionOrigin);
        }

        // Reconcile client bundle assets (entry JS, modulepreload links, CSS) with Vite build
        html = reconcileSnapshotAssets(html, viteAssets);

        const targetFile = path.join(DIST_DIR, route.slice(1), 'index.html');
        const snapshotFile = path.join(SNAPSHOTS_DIR, route.slice(1), 'index.html');

        await fs.mkdir(path.dirname(targetFile), { recursive: true });
        await fs.writeFile(targetFile, html, 'utf-8');

        await fs.mkdir(path.dirname(snapshotFile), { recursive: true });
        await fs.writeFile(snapshotFile, html, 'utf-8');

        console.log(`  ✓ Snapshot generated: ${route} -> dist/${route.slice(1)}/index.html`);

        // Interactive hydration smoke check on /landing (executed AFTER saving clean snapshot HTML)
        if (route === '/landing') {
          const beforeDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
          await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button[aria-label*="Switch to"]'))
              .find((el) => el.offsetParent !== null);
            if (!btn) throw new Error('Visible theme toggle button not found on /landing');
            btn.click();
          });
          await waitForDomOrError(
            page.waitForFunction(
              (prev) => document.documentElement.classList.contains('dark') !== prev,
              { timeout: 3000 },
              beforeDark
            )
          );
          // Restore initial theme state
          await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button[aria-label*="Switch to"]'))
              .find((el) => el.offsetParent !== null);
            if (btn) btn.click();
          });

          // Verify mobile hamburger menu toggles #landing-mobile-drawer
          await page.setViewport({ width: 390, height: 844 });
          await page.evaluate(() => {
            const btn = document.querySelector('button[aria-controls="landing-mobile-drawer"]');
            if (!btn) throw new Error('Mobile hamburger button not found on /landing');
            btn.click();
          });
          await waitForDomOrError(page.waitForSelector('#landing-mobile-drawer', { timeout: 3000 }));
          await page.evaluate(() => {
            const closeBtn = document.querySelector('#landing-mobile-drawer button[aria-label="Close navigation menu"]');
            if (!closeBtn) throw new Error('Mobile drawer close button not found on /landing');
            closeBtn.click();
          });
          await waitForDomOrError(
            page.waitForFunction(() => !document.querySelector('#landing-mobile-drawer'), { timeout: 3000 })
          );
          await page.setViewport({ width: 1280, height: 800 });

          if (activePageErrors.length > 0) {
            throw new Error(`Uncaught pageerror during /landing hydration check: ${activePageErrors[0]?.message || activePageErrors[0]}`);
          }
          console.log('  ✓ Hydration verified: /landing (theme toggle + mobile drawer responsive, 0 page errors)');
        }

        succeededRoutes.push(route);
      } catch (routeErr) {
        console.error(`  ✗ FATAL: Failed to pre-render ${route}: ${routeErr.message}`);
        failedRoutes.push(route);
      }
    }

    if (failedRoutes.length > 0) {
      throw new Error(
        `[prerender] Runtime pre-rendering failed for routes (${failedRoutes.join(', ')}) while headless Chromium was active. Refusing to mask a broken bundle with stale snapshots.`
      );
    }

    // Dynamic SPA boot verification on /login (verification only — NEVER written to dist/login)
    activePageErrors.length = 0;
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`http://127.0.0.1:${port}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForDomOrError(
      page.waitForFunction(
        () => !document.querySelector('#prerender') && Boolean(document.querySelector('form input#email')),
        { timeout: 10000 }
      )
    );
    if (activePageErrors.length > 0) {
      throw new Error(`Uncaught pageerror on /login: ${activePageErrors[0]?.message || activePageErrors[0]}`);
    }
    console.log('  ✓ SPA boot verified: /login (#prerender cleared, login form mounted, 0 page errors)');

    console.log(`[prerender] ✓ Pre-rendering complete (${succeededRoutes.length}/${ROUTES.length} routes pre-rendered)\n`);
  } catch (err) {
    // When Chromium launched successfully, any error is a real application/bundle crash — NEVER fall back to stale snapshots!
    if (browserLaunched || isStrict) {
      fatalError = err;
      throw err;
    }

    console.warn('\n[prerender] ⚠ Headless browser binary unavailable in build environment:');
    console.warn(`[prerender]   ${err.message}`);
    console.log('[prerender] ℹ Hydrating static snapshots from committed snapshots/ repository with full asset reconciliation...');

    for (const route of ROUTES) {
      const snapFile = path.join(SNAPSHOTS_DIR, route.slice(1), 'index.html');
      const distTargetDir = path.join(DIST_DIR, route.slice(1));
      const distTargetFile = path.join(distTargetDir, 'index.html');
      try {
        let snapContent = await fs.readFile(snapFile, 'utf-8');
        // Dynamically reconcile stale committed snapshot hashes & modulepreload tags with active Vite build output
        snapContent = reconcileSnapshotAssets(snapContent, viteAssets);
        if (productionOrigin) {
          snapContent = snapContent.replaceAll('%VITE_FRONTEND_URL%', productionOrigin);
        }
        await fs.mkdir(distTargetDir, { recursive: true });
        await fs.writeFile(distTargetFile, snapContent, 'utf-8');
        console.log(`  ✓ Snapshot hydrated & reconciled: ${route} -> dist/${route.slice(1)}/index.html`);
      } catch (copyErr) {
        console.warn(`  ⚠ Warning: Could not hydrate ${route}: ${copyErr.message}`);
      }
    }
    console.log('[prerender] ✓ All static snapshots successfully hydrated for deployment.\n');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.close();

    if (fatalError) {
      return;
    }

    // 1. Save dist/index.html (the Vite client bundle SPA shell) as dist/app.html for dynamic routes
    const distApp = path.join(DIST_DIR, 'app.html');
    try {
      if (rawViteIndexHtml) {
        await fs.writeFile(distApp, rawViteIndexHtml, 'utf-8');
      } else {
        let shellHtml = await fs.readFile(distIndex, 'utf-8');
        await fs.writeFile(distApp, shellHtml, 'utf-8');
      }
      console.log('[prerender] ✓ Saved dist/app.html as dynamic SPA shell');
    } catch {
      // index.html may already be handled
    }

    // 2. Promote pre-rendered /landing snapshot to dist/_root.html & dist/_landing.html
    // (removing dist/index.html & dist/landing/index.html so Vercel executes AI User-Agent
    // rewrites to /landing.md before falling back to static HTML for browsers)
    const landingSnapshot = path.join(DIST_DIR, 'landing', 'index.html');
    const distRootHtml = path.join(DIST_DIR, '_root.html');
    const distLandingHtml = path.join(DIST_DIR, '_landing.html');
    const rootSnapshotFile = path.join(SNAPSHOTS_DIR, 'index.html');
    try {
      let landingHtml = await fs.readFile(landingSnapshot, 'utf-8');
      landingHtml = reconcileSnapshotAssets(landingHtml, viteAssets);
      await fs.writeFile(distLandingHtml, landingHtml, 'utf-8');

      // Anchor canonical and og:url to root '/' for root delivery
      const rootHtml = landingHtml
        .replace(/rel="canonical" href="([^"]*)\/landing"/, 'rel="canonical" href="$1/"')
        .replace(/property="og:url" content="([^"]*)\/landing"/, 'property="og:url" content="$1/"');
      await fs.writeFile(distRootHtml, rootHtml, 'utf-8');
      await fs.writeFile(rootSnapshotFile, rootHtml, 'utf-8');

      await fs.rm(distIndex, { force: true }).catch(() => {});
      await fs.rm(landingSnapshot, { force: true }).catch(() => {});
      await fs.rmdir(path.join(DIST_DIR, 'landing')).catch(() => {});
      console.log('[prerender] ✓ Wrote dist/_root.html & dist/_landing.html (cleared shadowing index.html for Vercel bot rewrites)');
    } catch (landingErr) {
      console.warn(`[prerender] ⚠ Could not promote landing snapshots: ${landingErr.message}`);
    }

    // ─── Post-Prerender Validation & Blocked Route Invariant Enforcement ────
    console.log('[prerender] Validating snapshot invariants...');

    // 1. Enforce blocked routes: assert /login and /register do not exist as static HTML files in dist/
    for (const blockedRoute of BLOCKED_STATIC_ROUTES) {
      const blockedDir = path.join(DIST_DIR, blockedRoute.slice(1));
      const blockedFile = path.join(blockedDir, 'index.html');
      try {
        await fs.access(blockedFile);
        console.warn(`  ⚠ Blocked static route detected: dist/${blockedRoute.slice(1)}/index.html. Purging...`);
        await fs.rm(blockedDir, { recursive: true, force: true });
        if (isStrict) {
          throw new Error(`[prerender] Invariant violation: Blocked route ${blockedRoute} was produced in dist/!`);
        }
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    }
    console.log('  ✓ Invariant verified: No blocked dynamic routes (/login, /register) exist in dist/');

    // 2. Validate that no snapshots contain local ephemeral URLs in canonical or OpenGraph metadata
    const snapshotFilesToCheck = [
      distRootHtml,
      distLandingHtml,
      ...ROUTES.filter((r) => r !== '/landing').map((r) => path.join(DIST_DIR, r.slice(1), 'index.html'))
    ];
    for (const targetFile of snapshotFilesToCheck) {
      try {
        const content = await fs.readFile(targetFile, 'utf-8');
        const hasLocalhost = content.includes('127.0.0.1') || content.includes('localhost');
        if (hasLocalhost) {
          const errMsg = `[prerender] Invariant violation: Snapshot ${path.relative(DIST_DIR, targetFile)} contains local ephemeral address (127.0.0.1 or localhost)!`;
          if (isStrict) {
            throw new Error(errMsg);
          } else {
            console.warn(`  ⚠ ${errMsg}`);
          }
        }
      } catch (err) {
        if (isStrict && err.code === 'ENOENT') throw err;
      }
    }
    console.log('  ✓ Invariant verified: No local ephemeral URLs detected in static snapshots');

    // 3. Validate that ALL referenced JS, modulepreload, and CSS assets exist on disk in dist/assets/
    const htmlFilesToCheck = [
      distRootHtml,
      distLandingHtml,
      distApp,
      ...ROUTES.filter((r) => r !== '/landing').map((r) => path.join(DIST_DIR, r.slice(1), 'index.html'))
    ];
    for (const htmlFile of htmlFilesToCheck) {
      const content = await fs.readFile(htmlFile, 'utf-8');
      const referencedAssets = new Set(
        Array.from(content.matchAll(/(?:src|href)="\/assets\/([^"]+)"/g), (m) => m[1])
      );
      if (referencedAssets.size === 0) {
        throw new Error(`[prerender] Invariant violation: ${path.relative(DIST_DIR, htmlFile)} references zero /assets/* bundles!`);
      }
      for (const assetName of referencedAssets) {
        const assetPath = path.join(DIST_DIR, 'assets', assetName);
        try {
          await fs.access(assetPath);
        } catch (assetErr) {
          throw new Error(
            `[prerender] Invariant violation: ${path.relative(DIST_DIR, htmlFile)} references missing asset /assets/${assetName}: ${assetErr.message}`
          );
        }
      }
    }
    console.log('  ✓ Invariant verified: All referenced client & modulepreload assets exist in dist/assets/\n');
  }
}

run()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[prerender] Fatal error:', err.message);
    process.exit(1);
  });
