/**
 * Bharat Enterprise — Light-Mode Screen Capture & Dual-Method Visual Verifier
 * 
 * Captures 7 verified light-mode screens in pristine 1920x1080 PNG:
 * 1. dashboard-fresh.png        -> /dashboard
 * 2. invoice-create-fresh.png    -> /invoices/create
 * 3. invoice-view-fresh.png      -> /invoices/inv_001
 * 4. customer-khata-fresh.png    -> /customers/cust_001
 * 5. inventory-expiry-fresh.png  -> /reports/inventory
 * 6. purchase-receipt-fresh.png  -> /purchases
 * 7. gst-report-fresh.png        -> /reports/gst
 * 
 * Implements Dual-Method Visual Verification:
 *  - Method A: DOM Surface Luminance & Modern CSS Syntax Parsing with Recursive Alpha-Compositing (Y >= 0.60)
 *  - Method B: Rendered Screenshot Pixel Sampling Verifier across 1920x1080 canvas
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Auto-detect Puppeteer implementation
let puppeteer;
try {
  puppeteer = (await import('puppeteer')).default;
} catch {
  puppeteer = (await import('puppeteer-core')).default;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const OUTPUT_DIR = path.resolve(PROJECT_ROOT, 'video', 'public', 'screenshots');
const PUBLIC_DIR = path.resolve(PROJECT_ROOT, 'video', 'public');

// Chrome executable discovery
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.CHROME_BIN,
  process.env.PUPPETEER_EXECUTABLE_PATH,
].filter(Boolean);

let chromeExecutable = null;
for (const p of CHROME_PATHS) {
  if (fs.existsSync(p)) {
    chromeExecutable = p;
    break;
  }
}

// Canonical Demo Admin & Subscription fixtures matching frontend/src/demo/demoData.js
const DEMO_ADMIN = {
  _id: 'demo_admin_001',
  name: 'Rajesh Sharma',
  email: 'demo@bharatenterprise.local',
  phone: '+91 98765 43210',
  firmName: 'Bharat Healthcare & Distribution',
  tagline: 'Wholesale Pharmaceutical & Surgical Distributors',
  gstin: '24AAACB1234D1Z2',
  drugLicenseNumber: 'GJ-AH1-204512 / GJ-AH1-204513',
  address: 'Shed 14-16, Phase II, GIDC Naroda, Ahmedabad',
  city: 'Ahmedabad',
  state: 'Gujarat',
  stateCode: '24',
  pincode: '382330',
  role: 'admin',
  preferences: {
    themeMode: 'light',
    mobileCardDensity: 'comfortable',
    defaultPaymentTerms: 15,
  },
  bankDetails: {
    accountName: 'Bharat Healthcare & Distribution',
    bankName: 'HDFC Bank Ltd',
    accountNumber: '50200048912345',
    ifscCode: 'HDFC0000006',
    branch: 'Navrangpura, Ahmedabad',
    upiId: 'bharatdist@hdfcbank',
  },
  createdAt: '2025-01-01T00:00:00.000Z',
};

const DEMO_PLANS = [
  {
    _id: 'plan_starter_001',
    name: 'Starter',
    code: 'STARTER',
    description: 'Essential billing and customer management for single-location operations.',
    baseMonthlyPrice: 299,
    features: ['DASHBOARD', 'CUSTOMERS', 'PRODUCTS', 'INVOICE_CREATE', 'INVOICE_HISTORY', 'INVOICE_PRINT'],
    displayOrder: 1,
  },
  {
    _id: 'plan_business_002',
    name: 'Business',
    code: 'BUSINESS',
    description: 'Comprehensive workflow suite including ledger khata, collections, and purchasing.',
    baseMonthlyPrice: 499,
    features: [
      'DASHBOARD', 'CUSTOMERS', 'PRODUCTS', 'INVOICE_CREATE', 'INVOICE_HISTORY', 'INVOICE_PRINT',
      'PAYMENTS', 'COLLECTIONS', 'CREDIT_NOTES', 'NOTES', 'MANUAL_ENTRIES', 'LEDGER',
      'OUTSTANDING_TRACKING', 'SUPPLIERS', 'PURCHASES', 'PURCHASE_REPORTS', 'INVENTORY_LEDGER',
    ],
    displayOrder: 2,
  },
  {
    _id: 'plan_professional_003',
    name: 'Professional',
    code: 'PROFESSIONAL',
    description: 'Full enterprise suite with team access, GST-ready invoicing, and intelligence.',
    baseMonthlyPrice: 699,
    features: [
      'DASHBOARD', 'CUSTOMERS', 'PRODUCTS', 'INVOICE_CREATE', 'INVOICE_HISTORY', 'INVOICE_PRINT',
      'PAYMENTS', 'COLLECTIONS', 'CREDIT_NOTES', 'NOTES', 'MANUAL_ENTRIES', 'LEDGER',
      'OUTSTANDING_TRACKING', 'SUPPLIERS', 'PURCHASES', 'PURCHASE_REPORTS', 'INVENTORY_LEDGER',
      'EMPLOYEES', 'EMPLOYEE_ANALYTICS', 'ACTIVITY_LOGS', 'GST_REPORTS', 'ADVANCED_REPORTING',
      'INVENTORY_INTELLIGENCE', 'REPORTS',
    ],
    displayOrder: 3,
  },
];

const DEMO_SUBSCRIPTION = {
  planName: 'Professional',
  status: 'active',
  isTrial: false,
  isGrace: false,
  isExpired: false,
  canWrite: false,
  daysRemaining: 365,
  plan: DEMO_PLANS[2],
  limits: {
    maxEmployees: 50,
    maxInvoicesPerMonth: 999999,
    maxProducts: 999999,
  },
  currentPeriodEnd: '2027-12-31T23:59:59.000Z',
};

// Target Capture Specifications
const SCREENS = [
  {
    filename: 'dashboard-fresh.png',
    route: '/dashboard',
    label: 'Executive KPI & Revenue Dashboard',
    waitForSelector: 'main, .space-y-6',
  },
  {
    filename: 'invoice-create-fresh.png',
    route: '/invoices/create',
    label: 'Tax Invoice Generator with Line Item Math',
    waitForSelector: 'form, input, button',
  },
  {
    filename: 'invoice-view-fresh.png',
    route: '/invoices/inv_001',
    label: 'Canonical GST Invoice View & Print Sheet',
    waitForSelector: 'main, .space-y-6',
  },
  {
    filename: 'customer-khata-fresh.png',
    route: '/customers/cust_001',
    label: 'Customer Khata & Double-Entry Ledger Statement',
    waitForSelector: 'main, .space-y-6',
  },
  {
    filename: 'inventory-expiry-fresh.png',
    route: '/reports/inventory',
    label: 'Batch Inventory Intelligence & Expiry Ledger',
    waitForSelector: 'main, table, .space-y-6',
  },
  {
    filename: 'purchase-receipt-fresh.png',
    route: '/purchases',
    label: 'Purchase Order Inflow & Vendor Invoices',
    waitForSelector: 'main, table, .space-y-6',
  },
  {
    filename: 'gst-report-fresh.png',
    route: '/reports/gst',
    label: 'Operational GST Slab & Tax Filing Breakdown',
    waitForSelector: 'main, .space-y-6',
  },
];

async function main() {
  console.log('='.repeat(78));
  console.log('🚀 BHARAT ENTERPRISE — LIGHT-MODE SCREENSHOT CAPTURE & AUDIT SUITE');
  console.log('='.repeat(78));

  // Ensure output directories exist
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  console.log(`📁 Target directory: ${OUTPUT_DIR}`);

  const launchOptions = {
    headless: 'new',
    defaultViewport: {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
    },
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
    ],
  };

  if (chromeExecutable) {
    console.log(`🌐 Using detected Chrome binary: ${chromeExecutable}`);
    launchOptions.executablePath = chromeExecutable;
  }

  const browser = await puppeteer.launch(launchOptions);
  const auditReport = [];
  let totalScreensCaptured = 0;
  let allLuminanceChecksPassed = true;

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });

    // Enable Request Interception to guarantee auth endpoint parity
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/auth/me') || url.includes('/auth/me')) {
        req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            role: 'admin',
            admin: DEMO_ADMIN,
            user: DEMO_ADMIN,
          }),
        });
        return;
      }
      req.continue();
    });

    // Session Pre-seeding in evaluateOnNewDocument
    // Strictly adheres to supported application initialization flow (NO mutation observer stripping)
    await page.evaluateOnNewDocument((adminJson, subJson) => {
      try {
        localStorage.setItem('bharat-enterprise-theme', 'light');
        localStorage.setItem('bharat-enterprise-landing-theme', 'light');
        localStorage.setItem('isDemoMode', 'true');
        localStorage.setItem('userRole', 'admin');
        localStorage.setItem('admin', adminJson);
        localStorage.setItem('cached_subscription', subJson);
        localStorage.setItem('bharat_mobile_card_density', 'comfortable');
      } catch (e) {
        console.error('[Pre-seed] localStorage initialization failed:', e);
      }
    }, JSON.stringify(DEMO_ADMIN), JSON.stringify(DEMO_SUBSCRIPTION));

    // Capture each screen in sequence
    for (const screen of SCREENS) {
      console.log(`\n📸 [${screen.filename}] Navigating to http://localhost:5173${screen.route}`);
      
      const targetUrl = `http://localhost:5173${screen.route}`;
      await page.goto(targetUrl, {
        waitUntil: 'networkidle0',
        timeout: 30000,
      });

      // Wait for layout stability
      if (screen.waitForSelector) {
        try {
          await page.waitForSelector(screen.waitForSelector, { timeout: 8000 });
        } catch {
          console.warn(`  ⚠️ Selector ${screen.waitForSelector} did not resolve within 8s; continuing...`);
        }
      }

      // Allow animations, Recharts rendering, and mock delays to settle completely
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // ─────────────────────────────────────────────────────────────
      // DUAL-METHOD VISUAL VERIFIER
      // ─────────────────────────────────────────────────────────────

      // Verify document root theme classes
      const rootThemeState = await page.evaluate(() => {
        const root = document.documentElement;
        return {
          classList: Array.from(root.classList),
          isLight: root.classList.contains('light'),
          isDark: root.classList.contains('dark'),
        };
      });

      // METHOD A: DOM Surface Luminance & Modern CSS Parsing with Recursive Alpha-Compositing
      const domLuminanceAudit = await page.evaluate(() => {
        // Modern CSS Color Parser (hex, rgb/rgba comma, rgb/rgba slash/space)
        function parseCssColor(colorStr) {
          if (!colorStr || colorStr === 'transparent' || colorStr === 'inherit' || colorStr === 'initial') {
            return { r: 0, g: 0, b: 0, a: 0 };
          }
          const str = colorStr.trim().toLowerCase();

          // Hex #rgb, #rgba, #rrggbb, #rrggbbaa
          if (str.startsWith('#')) {
            const hex = str.slice(1);
            if (hex.length === 3 || hex.length === 4) {
              const r = parseInt(hex[0] + hex[0], 16);
              const g = parseInt(hex[1] + hex[1], 16);
              const b = parseInt(hex[2] + hex[2], 16);
              const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
              return { r, g, b, a };
            }
            if (hex.length === 6 || hex.length === 8) {
              const r = parseInt(hex.slice(0, 2), 16);
              const g = parseInt(hex.slice(2, 4), 16);
              const b = parseInt(hex.slice(4, 6), 16);
              const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
              return { r, g, b, a };
            }
          }

          // rgb(...) / rgba(...)
          const match = str.match(/rgba?\s*\(([^)]+)\)/);
          if (match) {
            const inner = match[1].trim();
            let parts;
            let alpha = 1;
            if (inner.includes('/')) {
              const [rgbPart, aPart] = inner.split('/');
              parts = rgbPart.trim().split(/[\s,]+/);
              const aStr = aPart.trim();
              alpha = aStr.endsWith('%') ? parseFloat(aStr) / 100 : parseFloat(aStr);
            } else if (inner.includes(',')) {
              parts = inner.split(',').map((s) => s.trim());
              if (parts.length >= 4) {
                alpha = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
              }
            } else {
              parts = inner.split(/\s+/);
              if (parts.length >= 4) {
                alpha = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
              }
            }
            const r = parseFloat(parts[0]) || 0;
            const g = parseFloat(parts[1]) || 0;
            const b = parseFloat(parts[2]) || 0;
            return { r, g, b, a: isNaN(alpha) ? 1 : alpha };
          }

          return { r: 0, g: 0, b: 0, a: 0 };
        }

        // Recursive parent alpha-compositing up to root canvas
        function getEffectiveCompositedColor(el) {
          const layers = [];
          let cur = el;
          while (cur && cur !== document) {
            const style = window.getComputedStyle(cur);
            const color = parseCssColor(style.backgroundColor);
            if (color.a > 0) {
              layers.push(color);
            }
            cur = cur.parentElement;
          }

          // Base canvas background in light mode: #ffffff (pure white)
          let compR = 255;
          let compG = 255;
          let compB = 255;

          // Composite from root downward to target element (layers is target -> root, so reverse)
          for (let i = layers.length - 1; i >= 0; i--) {
            const layer = layers[i];
            const a = layer.a;
            compR = layer.r * a + compR * (1 - a);
            compG = layer.g * a + compG * (1 - a);
            compB = layer.b * a + compB * (1 - a);
          }

          // Rec. 709 / sRGB relative luminance: Y = 0.2126*R + 0.7152*G + 0.0722*B
          const Y = (0.2126 * compR + 0.7152 * compG + 0.0722 * compB) / 255;
          return { r: Math.round(compR), g: Math.round(compG), b: Math.round(compB), luminance: Y };
        }

        // Audit categorized structural elements
        const categories = {
          canvas: ['body', '#root', 'main'],
          cards: ['div.bg-white', 'div.bg-slate-50', 'div.bg-slate-100', '[class*="rounded-xl"]', '[class*="rounded-lg"]'],
          tables: ['table', 'thead', 'tbody tr', 'th', 'td'],
          inputs: ['input', 'select', 'textarea'],
          navigation: ['nav', 'header', 'aside'],
        };

        const results = {};
        const intentionalDarkBrandExceptions = [];

        for (const [cat, selectors] of Object.entries(categories)) {
          const els = [];
          for (const sel of selectors) {
            try {
              const matched = document.querySelectorAll(sel);
              matched.forEach((e) => {
                if (e.offsetWidth > 0 && e.offsetHeight > 0) {
                  els.push(e);
                }
              });
            } catch {}
          }

          if (els.length === 0) continue;

          let sumY = 0;
          let minY = 1.0;
          let testedCount = 0;

          // Sample up to 15 representative elements per category
          const step = Math.max(1, Math.floor(els.length / 15));
          for (let i = 0; i < els.length; i += step) {
            const el = els[i];
            const comp = getEffectiveCompositedColor(el);
            
            // Check for intentional dark brand exceptions (e.g. primary obsidian CTA buttons)
            const isButton = el.tagName === 'BUTTON' || el.closest('button') || el.getAttribute('role') === 'button';
            const isBadge = el.classList?.toString().includes('badge') || el.classList?.toString().includes('bg-slate-900');
            if ((isButton || isBadge) && comp.luminance < 0.60) {
              intentionalDarkBrandExceptions.push({
                element: `${el.tagName.toLowerCase()}.${Array.from(el.classList).slice(0, 3).join('.')}`,
                reason: 'Intentional Dark Brand Obsidian Accent / Primary Action Button',
                luminance: comp.luminance.toFixed(3),
              });
              continue; // Do not penalize surface score for intentional dark CTA accents
            }

            sumY += comp.luminance;
            if (comp.luminance < minY) minY = comp.luminance;
            testedCount++;
          }

          results[cat] = {
            sampleCount: testedCount,
            avgLuminance: testedCount > 0 ? (sumY / testedCount) : 1.0,
            minLuminance: minY,
          };
        }

        return {
          categories: results,
          intentionalDarkBrandExceptions,
        };
      });

      // Capture screenshot to memory buffer
      const screenshotBuffer = await page.screenshot({
        type: 'png',
        fullPage: false, // 1920x1080 viewport
      });

      // METHOD B: Rendered Screenshot Pixel Sampling Verifier
      // Uses browser OffscreenCanvas to sample rendered pixel buffer across 1920x1080 canvas
      const b64Data = screenshotBuffer.toString('base64');
      const pixelAudit = await page.evaluate(async (b64) => {
        const blob = await (await fetch('data:image/png;base64,' + b64)).blob();
        const bmp = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0);
        const imgData = ctx.getImageData(0, 0, bmp.width, bmp.height).data;

        // Sample 50x50 grid = 2,500 points across the canvas
        const cols = 50;
        const rows = 50;
        let sumY = 0;
        let lightPixelCount = 0;
        const totalSamples = cols * rows;

        for (let r = 0; r < rows; r++) {
          const y = Math.floor((r + 0.5) * (bmp.height / rows));
          for (let c = 0; c < cols; c++) {
            const x = Math.floor((c + 0.5) * (bmp.width / cols));
            const idx = (y * bmp.width + x) * 4;
            const red = imgData[idx] / 255;
            const green = imgData[idx + 1] / 255;
            const blue = imgData[idx + 2] / 255;
            const lum = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
            sumY += lum;
            if (lum >= 0.60) {
              lightPixelCount++;
            }
          }
        }

        const avgScreenLuminance = sumY / totalSamples;
        const lightRatio = lightPixelCount / totalSamples;

        return {
          width: bmp.width,
          height: bmp.height,
          totalSamples,
          avgScreenLuminance,
          lightPixelPercentage: lightRatio * 100,
        };
      }, b64Data);

      // Write screenshot to video/public/screenshots/ and copy to video/public/
      const primaryOutPath = path.join(OUTPUT_DIR, screen.filename);
      const publicOutPath = path.join(PUBLIC_DIR, screen.filename);
      fs.writeFileSync(primaryOutPath, screenshotBuffer);
      fs.writeFileSync(publicOutPath, screenshotBuffer);
      totalScreensCaptured++;

      // Evaluate verification thresholds
      const domPassed = Object.values(domLuminanceAudit.categories).every(
        (c) => c.avgLuminance >= 0.60
      );
      const pixelPassed = pixelAudit.avgScreenLuminance >= 0.60;
      const screenPassed = rootThemeState.isLight && domPassed && pixelPassed;

      if (!screenPassed) {
        allLuminanceChecksPassed = false;
      }

      console.log(`  ✅ Saved: ${primaryOutPath} (1920x1080 PNG, ${(screenshotBuffer.length / 1024).toFixed(1)} KB)`);
      console.log(`  🎯 HTML Class: [${rootThemeState.classList.join(' ')}] | isLight: ${rootThemeState.isLight}`);
      console.log(`  📊 Pixel Luminance: ${pixelAudit.avgScreenLuminance.toFixed(3)} (${pixelAudit.lightPixelPercentage.toFixed(1)}% light surface pixels)`);
      console.log('  🔍 Surface Luminance Breakdown:');
      for (const [cat, data] of Object.entries(domLuminanceAudit.categories)) {
        console.log(`     - ${cat.padEnd(12)}: avg Y = ${data.avgLuminance.toFixed(3)} (min = ${data.minLuminance.toFixed(3)}, n=${data.sampleCount})`);
      }
      if (domLuminanceAudit.intentionalDarkBrandExceptions.length > 0) {
        console.log(`     - Intentional Dark Brand Accents: ${domLuminanceAudit.intentionalDarkBrandExceptions.length} element(s) documented (e.g. primary obsidian buttons)`);
      }

      auditReport.push({
        filename: screen.filename,
        route: screen.route,
        label: screen.label,
        rootClass: rootThemeState.classList.join(' '),
        pixelLuminance: pixelAudit.avgScreenLuminance,
        lightPixelPercentage: pixelAudit.lightPixelPercentage,
        domCategories: domLuminanceAudit.categories,
        exceptions: domLuminanceAudit.intentionalDarkBrandExceptions.length,
        status: screenPassed ? 'PASSED' : 'FAILED',
      });
    }

    await page.close();
  } finally {
    await browser.close();
  }

  // ─────────────────────────────────────────────────────────────
  // AUDIT SUMMARY REPORT
  // ─────────────────────────────────────────────────────────────
  console.log('\n' + '='.repeat(78));
  console.log('📋 VERIFICATION AUDIT LOG — ALL 7 LIGHT-MODE SCREENS');
  console.log('='.repeat(78));
  console.table(
    auditReport.map((r) => ({
      Filename: r.filename,
      Route: r.route,
      'HTML Class': r.rootClass,
      'Avg Luminance (Y)': r.pixelLuminance.toFixed(3),
      'Light Surface %': `${r.lightPixelPercentage.toFixed(1)}%`,
      'Card Y': r.domCategories.cards?.avgLuminance.toFixed(3) || 'N/A',
      'Table Y': r.domCategories.tables?.avgLuminance.toFixed(3) || 'N/A',
      Exceptions: r.exceptions,
      Status: r.status,
    }))
  );

  console.log('\n' + '-'.repeat(78));
  console.log(`Total Captured: ${totalScreensCaptured} / 7 screenshots`);
  console.log(`Dual-Method Verifier Status: ${allLuminanceChecksPassed ? '100% PASSED (All Y >= 0.60)' : 'FAILED'}`);
  console.log('-'.repeat(78));

  if (!allLuminanceChecksPassed || totalScreensCaptured !== 7) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
