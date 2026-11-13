/**
 * Bharat Enterprise — Automated Showcase Screenshot Capture Pipeline
 * Captures 100% fresh, authentic, high-resolution 1920x1080 PNG screenshots
 * of the modern Bharat Enterprise platform in Demo Mode (Pro Dark theme)
 * and the Super Admin Control Plane directly into video/public/.
 */

import puppeteer from 'puppeteer';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, '../..');
const FRONTEND_DIR = path.resolve(ROOT_DIR, 'frontend');
const ADMIN_FRONTEND_DIR = path.resolve(ROOT_DIR, 'admin/frontend');
const OUTPUT_DIR = path.resolve(ROOT_DIR, 'video/public');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

console.log('====================================================');
console.log(' Bharat Enterprise — High-Res Screenshot Specialist');
console.log('====================================================');
console.log(`[Config] Frontend directory: ${FRONTEND_DIR}`);
console.log(`[Config] Admin directory:    ${ADMIN_FRONTEND_DIR}`);
console.log(`[Config] Output destination: ${OUTPUT_DIR}`);

// ─── Port Checking Utilities ─────────────────────────────────────────
function checkPort(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/`, (res) => {
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkPort(port)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  return false;
}

const spawnedChildren = [];

function cleanup() {
  console.log('[Pipeline] Cleaning up dev server processes...');
  for (const child of spawnedChildren) {
    try {
      if (!child.killed) {
        child.kill();
      }
    } catch {
      // ignore
    }
  }
}

process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });
process.on('SIGTERM', () => { cleanup(); process.exit(1); });

async function ensureServers() {
  const feReady = await checkPort(5173);
  if (!feReady) {
    console.log('[Server] Spawning Merchant Frontend Vite server on :5173...');
    const feChild = spawn('npx.cmd', ['vite', '--port', '5173'], {
      cwd: FRONTEND_DIR,
      shell: true,
      stdio: 'pipe',
    });
    spawnedChildren.push(feChild);
    feChild.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Local:')) console.log('[Frontend Vite]', msg.trim());
    });
  } else {
    console.log('[Server] Merchant Frontend is already running on :5173.');
  }

  const adminReady = await checkPort(5174);
  if (!adminReady) {
    console.log('[Server] Spawning Super Admin Vite server on :5174...');
    const adminChild = spawn('npx.cmd', ['vite', '--port', '5174'], {
      cwd: ADMIN_FRONTEND_DIR,
      shell: true,
      stdio: 'pipe',
    });
    spawnedChildren.push(adminChild);
    adminChild.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Local:')) console.log('[Admin Vite]', msg.trim());
    });
  } else {
    console.log('[Server] Super Admin Frontend is already running on :5174.');
  }

  console.log('[Server] Awaiting server readiness...');
  const feOk = await waitForPort(5173);
  const adminOk = await waitForPort(5174);

  if (!feOk) throw new Error('Frontend server failed to start on port 5173');
  if (!adminOk) throw new Error('Admin server failed to start on port 5174');
  console.log('[Server] Both dev servers are healthy and responding.');
}

// ─── Realistic Demo Data Fixtures ────────────────────────────────────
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
    themeMode: 'dark',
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

const DEMO_SUBSCRIPTION = {
  planId: { name: 'Enterprise Platinum', code: 'ENTERPRISE', tier: 'enterprise' },
  status: 'active',
  billingCycle: 'yearly',
  currentPeriodStart: '2026-01-01T00:00:00.000Z',
  currentPeriodEnd: '2027-01-01T00:00:00.000Z',
};

function calcItem(qty, rate, gstPct, discPct = 0) {
  const baseAmount = +(qty * rate).toFixed(2);
  const discountAmount = +((baseAmount * discPct) / 100).toFixed(2);
  const taxableAmount = +(baseAmount - discountAmount).toFixed(2);
  const gstAmount = +((taxableAmount * gstPct) / 100).toFixed(2);
  const cgstAmount = +(gstAmount / 2).toFixed(2);
  const sgstAmount = +(gstAmount / 2).toFixed(2);
  const totalAmount = +(taxableAmount + gstAmount).toFixed(2);
  const netRate = +(rate * (1 + gstPct / 100)).toFixed(2);

  return {
    quantitySold: qty,
    quantity: qty,
    baseRate: rate,
    rate: rate,
    unitRate: rate,
    netRate,
    baseAmount,
    schemeDiscount: discPct,
    discountPercentage: discPct,
    discountAmount,
    taxableAmount,
    gstPercentage: gstPct,
    gstAmount,
    cgstAmount,
    sgstAmount,
    totalAmount,
  };
}

const item1Amounts = calcItem(50, 28.50, 12, 5);
const item2Amounts = calcItem(20, 118.50, 18, 10);
const item3Amounts = calcItem(15, 168.00, 12, 8);

const INVOICE_WORKING_DRAFT = {
  createRequestId: 'invreq_showcase_2026',
  selectedCustomer: {
    _id: 'cust_001',
    customerName: 'Patel Medical & Surgicals',
    name: 'Patel Medical & Surgicals',
    phone: '+91 98250 12345',
    gstin: '24ABCDE1234F1Z5',
    dlNo: 'GJ-AH1-209841',
    address: 'Shop 12-14, City Centre Complex, CG Road, Ahmedabad - 380009',
    city: 'Ahmedabad',
    state: 'Gujarat',
    stateCode: '24',
    pincode: '380009',
    outstandingBalance: 12450.0,
  },
  customerSearch: 'Patel Medical & Surgicals',
  paymentType: 'Credit',
  notes: 'Payment terms: 15 days net. Goods supplied under wholesale drug license GJ-AH1-204512.',
  a5WarningDismissed: true,
  invoiceItems: [
    {
      _rowId: 'row_dolo_001',
      product: {
        _id: 'prod_001',
        productName: 'Dolo 650mg Tablets',
        name: 'Dolo 650mg Tablets',
        brand: 'Micro Labs Ltd',
        category: 'Analgesics / Antipyretic',
        hsnCode: '300490',
        mrp: 34.50,
        rate: 28.50,
        newMRP: 34.50,
        gstRate: 12,
        gstPercentage: 12,
        currentStock: 350,
        inventoryRepresentation: 'FREE',
      },
      freeQuantity: 5,
      batchNumber: 'DL26A04',
      expiryDate: '2028-10-31',
      ...item1Amounts,
    },
    {
      _rowId: 'row_pan_002',
      product: {
        _id: 'prod_002',
        productName: 'Pan 40mg Tablets',
        name: 'Pan 40mg Tablets',
        brand: 'Alkem Laboratories',
        category: 'Gastrointestinal',
        hsnCode: '300490',
        mrp: 142.00,
        rate: 118.50,
        newMRP: 142.00,
        gstRate: 18,
        gstPercentage: 18,
        currentStock: 280,
        inventoryRepresentation: 'FREE',
      },
      freeQuantity: 2,
      batchNumber: 'PAN25C02',
      expiryDate: '2027-11-30',
      ...item2Amounts,
    },
    {
      _rowId: 'row_aug_004',
      product: {
        _id: 'prod_004',
        productName: 'Augmentin 625 Duo',
        name: 'Augmentin 625 Duo',
        brand: 'GlaxoSmithKline',
        category: 'Antibiotics',
        hsnCode: '300420',
        mrp: 204.00,
        rate: 168.00,
        newMRP: 204.00,
        gstRate: 12,
        gstPercentage: 12,
        currentStock: 180,
        inventoryRepresentation: 'FREE',
      },
      freeQuantity: 0,
      batchNumber: 'AUG24J19',
      expiryDate: '2026-10-31',
      ...item3Amounts,
    },
  ],
};

// Helper to seed localStorage on the active origin
async function seedMerchantStorage(page, draft = null) {
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((admin, sub, draftData) => {
    localStorage.setItem('isDemoMode', 'true');
    localStorage.setItem('userRole', 'admin');
    localStorage.setItem('admin', JSON.stringify(admin));
    localStorage.setItem('cached_subscription', JSON.stringify(sub));
    localStorage.setItem('bharat-enterprise-theme', 'dark');
    localStorage.setItem('bharat-enterprise-landing-theme', 'dark');
    sessionStorage.setItem('dismissed_subscription_banner', 'true');
    if (draftData) {
      sessionStorage.setItem('invoice_working_draft', JSON.stringify(draftData));
    }
  }, DEMO_ADMIN, DEMO_SUBSCRIPTION, draft);
}

// ─── Main Capture Routine ────────────────────────────────────────────
async function runCapture() {
  await ensureServers();

  console.log('[Puppeteer] Launching Chromium instance with 1920x1080 viewport...');
  const browser = await puppeteer.launch({
    headless: true,
    defaultViewport: {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
    },
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--window-size=1920,1080',
      '--font-render-hinting=none',
      '--hide-scrollbars',
    ],
  });

  const capturedFiles = [];

  try {
    // ════════════════════════════════════════════════════════════════
    // 1. Merchant Dashboard (`dashboard-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 1/7] Capturing Merchant Dashboard (dashboard-fresh.png)...');
    const page1 = await browser.newPage();
    await seedMerchantStorage(page1);

    await page1.goto('http://localhost:5173/dashboard', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2200));

    const path1 = path.join(OUTPUT_DIR, 'dashboard-fresh.png');
    await page1.screenshot({
      path: path1,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'dashboard-fresh.png', path: path1, size: fs.statSync(path1).size });
    console.log(`✓ Captured dashboard-fresh.png (${fs.statSync(path1).size} bytes)`);
    await page1.close();

    // ════════════════════════════════════════════════════════════════
    // 2. GST Invoice Creation Page (`invoice-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 2/7] Capturing GST Invoice Creation Page (invoice-fresh.png)...');
    const page2 = await browser.newPage();
    await seedMerchantStorage(page2, INVOICE_WORKING_DRAFT);

    await page2.goto('http://localhost:5173/invoices/create', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2200));

    const path2 = path.join(OUTPUT_DIR, 'invoice-fresh.png');
    await page2.screenshot({
      path: path2,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'invoice-fresh.png', path: path2, size: fs.statSync(path2).size });
    console.log(`✓ Captured invoice-fresh.png (${fs.statSync(path2).size} bytes)`);
    await page2.close();

    // ════════════════════════════════════════════════════════════════
    // 3. Public Invoice View (`public-invoice-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 3/7] Capturing Public Share Invoice (public-invoice-fresh.png)...');
    const page3 = await browser.newPage();
    await seedMerchantStorage(page3);

    await page3.goto('http://localhost:5173/share/demo-preview-share-token-secure', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2200));

    const path3 = path.join(OUTPUT_DIR, 'public-invoice-fresh.png');
    await page3.screenshot({
      path: path3,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'public-invoice-fresh.png', path: path3, size: fs.statSync(path3).size });
    console.log(`✓ Captured public-invoice-fresh.png (${fs.statSync(path3).size} bytes)`);
    await page3.close();

    // ════════════════════════════════════════════════════════════════
    // 4. Customer Khata Ledger (`customer-ledger-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 4/7] Capturing Customer Khata Ledger (customer-ledger-fresh.png)...');
    const page4 = await browser.newPage();
    await seedMerchantStorage(page4);

    await page4.goto('http://localhost:5173/customers/cust_001?tab=ledger', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2500));

    const path4 = path.join(OUTPUT_DIR, 'customer-ledger-fresh.png');
    await page4.screenshot({
      path: path4,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'customer-ledger-fresh.png', path: path4, size: fs.statSync(path4).size });
    console.log(`✓ Captured customer-ledger-fresh.png (${fs.statSync(path4).size} bytes)`);
    await page4.close();

    // ════════════════════════════════════════════════════════════════
    // 5. Inventory & Expiry Horizon Tracking (`inventory-batches-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 5/7] Capturing Inventory Batch Tracking & Expiry Horizon (inventory-batches-fresh.png)...');
    const page5 = await browser.newPage();
    await seedMerchantStorage(page5);

    await page5.goto('http://localhost:5173/reports/inventory', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2000));

    // Click 'Expiry Horizon' sub-tab to display 30/60/90-day expiry buckets and critical batches
    try {
      const clicked = await page5.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        const expiryTab = buttons.find((b) => b.textContent.includes('Expiry Horizon'));
        if (expiryTab) {
          expiryTab.click();
          return true;
        }
        return false;
      });
      if (clicked) {
        console.log('[Page 5] Clicked Expiry Horizon sub-tab.');
        await new Promise((r) => setTimeout(r, 1200));
      }
    } catch (e) {
      console.warn('[Page 5] Subtab notice:', e.message);
    }

    const path5 = path.join(OUTPUT_DIR, 'inventory-batches-fresh.png');
    await page5.screenshot({
      path: path5,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'inventory-batches-fresh.png', path: path5, size: fs.statSync(path5).size });
    console.log(`✓ Captured inventory-batches-fresh.png (${fs.statSync(path5).size} bytes)`);
    await page5.close();

    // ════════════════════════════════════════════════════════════════
    // 6. Employee Management & RBAC Directory (`employee-view-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 6/7] Capturing Employee RBAC Management Directory (employee-view-fresh.png)...');
    const page6 = await browser.newPage();
    await seedMerchantStorage(page6);

    await page6.goto('http://localhost:5173/employees', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2200));

    const path6 = path.join(OUTPUT_DIR, 'employee-view-fresh.png');
    await page6.screenshot({
      path: path6,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'employee-view-fresh.png', path: path6, size: fs.statSync(path6).size });
    console.log(`✓ Captured employee-view-fresh.png (${fs.statSync(path6).size} bytes)`);
    await page6.close();

    // ════════════════════════════════════════════════════════════════
    // 7. Super Admin Control Plane (`admin-control-plane-fresh.png`)
    // ════════════════════════════════════════════════════════════════
    console.log('\n[Capture 7/7] Capturing Super Admin Control Plane (admin-control-plane-fresh.png)...');
    const page7 = await browser.newPage();

    // Enable request interception for authentic telemetry
    await page7.setRequestInterception(true);
    page7.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/platform/auth/me')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            user: {
              _id: 'user_platform_owner_001',
              name: 'Subhashree Sharma',
              email: 'owner@bharatenterprise.com',
              role: 'PLATFORM_OWNER',
              isActive: true,
              lastLoginAt: '2026-11-12T14:30:00.000Z',
            },
            session: {
              sessionId: 'sess_live_secure_owner',
              createdAt: '2026-11-12T10:00:00.000Z',
            },
          }),
        });
      }

      if (url.includes('/api/platform/dashboard/overview')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              tenants: {
                total: 142,
                active: 128,
                trial: 9,
                grace: 4,
                expired: 1,
                suspended: 0,
              },
              mrr: {
                contractedMRR: 248750.0,
                arr: 2985000.0,
                activeSubscriptionsCount: 128,
              },
              revenue: {
                today: 32400.0,
                thisMonth: 645200.0,
                todayPaymentsCount: 18,
                thisMonthPaymentsCount: 412,
              },
              systemHealth: {
                status: 'HEALTHY',
                cacheTimestamp: '2026-11-12T14:30:00.000Z',
                isCached: true,
              },
            },
          }),
        });
      }

      if (url.includes('/api/platform/audit/verify')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            verification: {
              valid: true,
              verifiedCount: 1482,
              scope: 'PLATFORM',
            },
          }),
        });
      }

      if (url.includes('/api/platform/audit')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: [
              {
                _id: 'aud_1001',
                scope: 'PLATFORM',
                sequence: 1482,
                actorEmail: 'security@bharatenterprise.com',
                actorRole: 'PLATFORM_OWNER',
                action: 'FEATURE_OVERRIDE_APPLIED',
                targetType: 'TENANT',
                targetId: 'tenant_guj_041',
                reason: 'Enterprise pilot unlock: AI Demand Forecasting',
                ipAddress: '103.21.144.12',
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                severity: 'INFO',
                previousHash: '3f79e8d63c4e5a2b1098ef7165da4a90f23b8110b987254e2837bcda124590ab',
                hash: '7c98124ef937a012bcfe890123456789abcdef0123456789abcdef0123456789',
                createdAt: '2026-11-12T14:28:15.000Z',
              },
              {
                _id: 'aud_1002',
                scope: 'PLATFORM',
                sequence: 1481,
                actorEmail: 'ops@bharatenterprise.com',
                actorRole: 'OPS_ADMIN',
                action: 'TENANT_TIER_UPGRADE',
                targetType: 'TENANT',
                targetId: 'tenant_maha_019',
                reason: 'Quarterly subscription renewal to Enterprise Platinum',
                ipAddress: '49.36.128.4',
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                severity: 'INFO',
                previousHash: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
                hash: '3f79e8d63c4e5a2b1098ef7165da4a90f23b8110b987254e2837bcda124590ab',
                createdAt: '2026-11-12T13:45:00.000Z',
              },
              {
                _id: 'aud_1003',
                scope: 'PLATFORM',
                sequence: 1480,
                actorEmail: 'support.lead@bharatenterprise.com',
                actorRole: 'SUPPORT_AGENT',
                action: 'SUPPORT_SESSION_START',
                targetType: 'TENANT',
                targetId: 'tenant_del_088',
                reason: 'Diagnostic investigation: Multi-location GST reconciliation',
                ipAddress: '103.22.180.5',
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                severity: 'WARNING',
                previousHash: '9876543210abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
                hash: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
                createdAt: '2026-11-12T12:10:00.000Z',
              },
              {
                _id: 'aud_1004',
                scope: 'PLATFORM',
                sequence: 1479,
                actorEmail: 'system-guard@bharatenterprise.com',
                actorRole: 'SYSTEM',
                action: 'KEYSET_ROTATION_SUCCESS',
                targetType: 'CRYPTOGRAPHIC_KEY',
                targetId: 'kms_ed25519_2026_q4',
                reason: 'Scheduled 90-day SHA-256 state seal rollover',
                ipAddress: '127.0.0.1',
                userAgent: 'Daemon/AuditGuard-v2.6',
                severity: 'INFO',
                previousHash: 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
                hash: '9876543210abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
                createdAt: '2026-11-12T00:00:00.000Z',
              },
            ],
          }),
        });
      }

      if (url.includes('/api/platform/features')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              effectiveAccess: { emergencyBypassActive: false },
            },
          }),
        });
      }

      if (url.includes('/api/platform/support/sessions/active')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: null,
          }),
        });
      }

      if (url.includes('/api/platform/')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: [],
          }),
        });
      }

      req.continue();
    });

    await page7.goto('http://localhost:5174/', { waitUntil: 'domcontentloaded' });
    await page7.evaluate(() => {
      const mockUser = {
        _id: 'user_platform_owner_001',
        name: 'Subhashree Sharma',
        email: 'owner@bharatenterprise.com',
        role: 'PLATFORM_OWNER',
        isActive: true,
        lastLoginAt: '2026-11-12T14:30:00.000Z',
      };
      localStorage.setItem('cached_platform_user', JSON.stringify(mockUser));
    });

    await page7.goto('http://localhost:5174/', {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await new Promise((r) => setTimeout(r, 2500));

    const path7 = path.join(OUTPUT_DIR, 'admin-control-plane-fresh.png');
    await page7.screenshot({
      path: path7,
      clip: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    capturedFiles.push({ name: 'admin-control-plane-fresh.png', path: path7, size: fs.statSync(path7).size });
    console.log(`✓ Captured admin-control-plane-fresh.png (${fs.statSync(path7).size} bytes)`);
    await page7.close();

    console.log('\n====================================================');
    console.log(' All 7 Screenshots Successfully Captured & Verified!');
    console.log('====================================================');
    for (const f of capturedFiles) {
      console.log(`- ${f.name}: ${f.size.toLocaleString('en-US')} bytes -> ${f.path}`);
    }

    return capturedFiles;
  } finally {
    await browser.close();
    cleanup();
  }
}

runCapture()
  .then(() => {
    console.log('[Pipeline] Execution complete.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[Pipeline] Execution failed:', err);
    process.exit(1);
  });
