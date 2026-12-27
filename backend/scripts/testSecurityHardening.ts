/**
 * Offline Security Hardening Regression Suite (Milestone 5)
 * ZERO MongoDB connection required — 100% deterministic unit tests covering:
 *  1. requireSuperAdmin RBAC middleware
 *  2. protect JWT algorithm pinning (HS256) & tokenVersion revocation
 *  3. verifyRequestOrigin CSRF origin protection (explicit untrusted Origin cannot be bypassed)
 *  4. registrationGuard constant-time secret validation, honeypot, disposable email
 *  5. pickSupplierFields mass-assignment allowlist
 */

import jwt from 'jsonwebtoken';
import { pickSupplierFields } from '../controllers/supplierController';

const Admin = require('../models/Admin');
const Employee = require('../models/Employee');
const { protect, requireSuperAdmin } = require('../middleware/auth');
const verifyRequestOrigin = require('../middleware/csrfProtection');
const { registrationGuard } = require('../middleware/registrationGuard');

interface MockRes {
  statusCode: number;
  body: any;
  clearedCookies: string[];
  status(code: number): MockRes;
  json(payload: any): MockRes;
  clearCookie(name: string): MockRes;
}

const createMockRes = (): MockRes => {
  const res: MockRes = {
    statusCode: 200,
    body: null,
    clearedCookies: [],
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
    clearCookie(name: string) {
      this.clearedCookies.push(name);
      return this;
    }
  };
  return res;
};

const base64url = (obj: Record<string, unknown>) =>
  Buffer.from(JSON.stringify(obj), 'utf8')
    .toString('base64')
    .replace(/=+$/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

async function run() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🔐 OFFLINE SECURITY HARDENING REGRESSION SUITE (M5)');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  let passed = 0;
  let failed = 0;

  const assert = (cond: boolean, name: string, detail?: string) => {
    if (cond) {
      console.log(`  ✅ PASS: ${name}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
      failed++;
    }
  };

  // ── 1. requireSuperAdmin ───────────────────────────────────────────────
  console.log('🔹 1. requireSuperAdmin RBAC Gate');
  {
    const res = createMockRes();
    let nextCalled = false;
    requireSuperAdmin({ userRole: 'employee', admin: null }, res, () => { nextCalled = true; });
    assert(!nextCalled && res.statusCode === 403, 'Rejects employee with 403');
  }
  {
    const res = createMockRes();
    let nextCalled = false;
    requireSuperAdmin({ userRole: 'admin', admin: { _id: 'a1' } }, res, () => { nextCalled = true; });
    assert(!nextCalled && res.statusCode === 403, 'Rejects admin with omitted isSuperAdmin (403)');
  }
  {
    const res = createMockRes();
    let nextCalled = false;
    requireSuperAdmin({ userRole: 'admin', admin: { _id: 'a1', isSuperAdmin: false } }, res, () => { nextCalled = true; });
    assert(!nextCalled && res.statusCode === 403, 'Rejects admin with isSuperAdmin: false (403)');
  }
  {
    const res = createMockRes();
    let nextCalled = false;
    requireSuperAdmin({ userRole: 'admin', admin: { _id: 'a1', isSuperAdmin: true } }, res, () => { nextCalled = true; });
    assert(nextCalled && res.statusCode === 200, 'Allows admin with isSuperAdmin: true');
  }

  // ── 2. protect JWT HS256 pinning & tokenVersion revocation ─────────────
  console.log('\n🔹 2. JWT Algorithm Pinning (HS256) & tokenVersion Revocation');
  const origSecret = process.env.JWT_SECRET;
  const origAdminFindById = Admin.findById;
  const origEmployeeFindById = Employee.findById;
  const testSecret = 'unit-test-jwt-secret-key-for-m5-regression-0123456789';
  process.env.JWT_SECRET = testSecret;

  let mockAdminDoc: any = { _id: 'admin-1', isActive: true, tokenVersion: 0, isSuperAdmin: false };
  let mockEmployeeDoc: any = { _id: 'emp-1', isActive: true, tokenVersion: 0 };

  Admin.findById = () => ({ select: async () => mockAdminDoc });
  Employee.findById = () => ({ select: async () => mockEmployeeDoc });

  try {
    // Valid HS256 token matching tokenVersion
    {
      const token = jwt.sign({ id: 'admin-1', role: 'admin', tokenVersion: 0 }, testSecret, { algorithm: 'HS256' });
      const req = { cookies: { token }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(nextCalled && res.statusCode === 200, 'Accepts valid HS256 token matching tokenVersion');
    }

    // Reject HS512 token (algorithm confusion)
    {
      const token = jwt.sign({ id: 'admin-1', role: 'admin', tokenVersion: 0 }, testSecret, { algorithm: 'HS512' });
      const req = { cookies: { token }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(
        !nextCalled && res.statusCode === 401 && res.clearedCookies.includes('token'),
        'Rejects HS512-signed JWT (401) and clears cookie'
      );
    }

    // Reject unsigned alg: "none" forged JWT
    {
      const forged = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ id: 'admin-1', role: 'admin', tokenVersion: 0 })}.`;
      const req = { cookies: { token: forged }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(
        !nextCalled && res.statusCode === 401 && res.clearedCookies.includes('token'),
        'Rejects unsigned alg="none" forged JWT (401) and clears cookie'
      );
    }

    // Legacy admin token without tokenVersion works when DB tokenVersion is 0
    {
      mockAdminDoc = { _id: 'admin-1', isActive: true, tokenVersion: 0 };
      const legacyToken = jwt.sign({ id: 'admin-1', role: 'admin' }, testSecret, { algorithm: 'HS256' });
      const req = { cookies: { token: legacyToken }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(nextCalled && res.statusCode === 200, 'Accepts legacy admin token lacking tokenVersion when DB tokenVersion is 0');
    }

    // Admin token with stale tokenVersion (0 vs DB 1) rejected
    {
      mockAdminDoc = { _id: 'admin-1', isActive: true, tokenVersion: 1 };
      const staleToken = jwt.sign({ id: 'admin-1', role: 'admin', tokenVersion: 0 }, testSecret, { algorithm: 'HS256' });
      const req = { cookies: { token: staleToken }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(
        !nextCalled && res.statusCode === 401 && res.clearedCookies.includes('token'),
        'Rejects admin token with stale tokenVersion (0 vs 1)'
      );
    }

    // Legacy admin token without tokenVersion rejected once DB tokenVersion is 1
    {
      mockAdminDoc = { _id: 'admin-1', isActive: true, tokenVersion: 1 };
      const legacyToken = jwt.sign({ id: 'admin-1', role: 'admin' }, testSecret, { algorithm: 'HS256' });
      const req = { cookies: { token: legacyToken }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(
        !nextCalled && res.statusCode === 401 && res.clearedCookies.includes('token'),
        'Rejects legacy admin token lacking tokenVersion after DB bump to 1'
      );
    }

    // Employee token with stale tokenVersion rejected
    {
      mockEmployeeDoc = { _id: 'emp-1', isActive: true, tokenVersion: 2 };
      const staleEmpToken = jwt.sign({ id: 'emp-1', role: 'employee', tokenVersion: 1 }, testSecret, { algorithm: 'HS256' });
      const req = { cookies: { token: staleEmpToken }, headers: {} };
      const res = createMockRes();
      let nextCalled = false;
      await protect(req, res, () => { nextCalled = true; });
      assert(
        !nextCalled && res.statusCode === 401 && res.clearedCookies.includes('token'),
        'Rejects employee token with stale tokenVersion (1 vs 2)'
      );
    }
  } finally {
    Admin.findById = origAdminFindById;
    Employee.findById = origEmployeeFindById;
    if (origSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = origSecret;
  }

  // ── 3. CSRF Origin Protection ──────────────────────────────────────────
  console.log('\n🔹 3. CSRF verifyRequestOrigin Protection');
  const origFrontendUrl = process.env.FRONTEND_URL;
  const origCorsOrigin = process.env.CORS_ORIGIN;
  const origNodeEnv = process.env.NODE_ENV;
  process.env.FRONTEND_URL = 'https://app.bharat.test/, https://alt.bharat.test';
  process.env.CORS_ORIGIN = 'https://portal.bharat.test/';
  process.env.NODE_ENV = 'production';

  try {
    // Safe methods allowed
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin({ method, originalUrl: '/api/invoices', headers: { origin: 'https://evil.example' } }, res, () => { nextCalled = true; });
      assert(nextCalled, `Allows safe method ${method}`);
    }

    // Razorpay webhook exempt
    {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin({ method: 'POST', originalUrl: '/api/saas/subscription/webhook', headers: {} }, res, () => { nextCalled = true; });
      assert(nextCalled, 'Exempts /api/saas/subscription/webhook');
    }

    // Blocks untrusted explicit Origin even WITH X-Requested-With
    {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin(
        {
          method: 'POST',
          originalUrl: '/api/invoices',
          headers: { origin: 'https://evil.example', 'x-requested-with': 'XMLHttpRequest' }
        },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Blocks untrusted explicit Origin even with X-Requested-With (403)');
    }

    // Blocks untrusted Referer even WITH X-Requested-With
    {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin(
        {
          method: 'POST',
          originalUrl: '/api/invoices',
          headers: { referer: 'https://evil.example/attack', 'x-requested-with': 'XMLHttpRequest' }
        },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Blocks untrusted Referer even with X-Requested-With (403)');
    }

    // Allows trusted comma-separated FRONTEND_URL / CORS_ORIGIN (with trailing slash stripped)
    for (const origin of ['https://app.bharat.test', 'https://alt.bharat.test', 'https://portal.bharat.test']) {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin(
        { method: 'POST', originalUrl: '/api/invoices', headers: { origin } },
        res,
        () => { nextCalled = true; }
      );
      assert(nextCalled, `Allows trusted configured origin ${origin}`);
    }

    // Allows non-browser POST without Origin/Referer when X-Requested-With present
    {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin(
        { method: 'POST', originalUrl: '/api/invoices', headers: { 'x-requested-with': 'XMLHttpRequest' } },
        res,
        () => { nextCalled = true; }
      );
      assert(nextCalled, 'Allows non-browser POST without Origin/Referer when X-Requested-With is set');
    }

    // Blocks POST in production with neither Origin/Referer nor custom header
    {
      const res = createMockRes();
      let nextCalled = false;
      verifyRequestOrigin(
        { method: 'POST', originalUrl: '/api/invoices', headers: {} },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Blocks POST in production missing Origin and custom headers (403)');
    }
  } finally {
    if (origFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = origFrontendUrl;
    if (origCorsOrigin === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = origCorsOrigin;
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
  }

  // ── 4. registrationGuard Timing-Safe Secret & Anti-Abuse ──────────────
  console.log('\n🔹 4. registrationGuard Timing-Safe Secret & Anti-Abuse');
  const origAllowPublic = process.env.ALLOW_PUBLIC_REGISTRATION;
  const origRegSecret = process.env.REGISTRATION_SECRET;
  process.env.ALLOW_PUBLIC_REGISTRATION = 'false';
  process.env.REGISTRATION_SECRET = 'super-secret-key';

  try {
    // Exact header match allowed
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: { 'x-registration-secret': 'super-secret-key' }, body: { email: 'owner@acme.com' } },
        res,
        () => { nextCalled = true; }
      );
      assert(nextCalled, 'Accepts exact REGISTRATION_SECRET via x-registration-secret header');
    }

    // Exact body match allowed
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: {}, body: { email: 'owner@acme.com', registrationSecret: 'super-secret-key' } },
        res,
        () => { nextCalled = true; }
      );
      assert(nextCalled, 'Accepts exact REGISTRATION_SECRET via body.registrationSecret');
    }

    // Same-length wrong secret rejected
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: { 'x-registration-secret': 'super-secret-kez' }, body: { email: 'owner@acme.com' } },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Rejects wrong secret of same length (403)');
    }

    // Different-length wrong secret rejected
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: { 'x-registration-secret': 'short' }, body: { email: 'owner@acme.com' } },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Rejects wrong secret of different length (403)');
    }

    // Missing secret rejected
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: {}, body: { email: 'owner@acme.com' } },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 403, 'Rejects missing secret when public registration disabled (403)');
    }

    // Filled honeypot rejected
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: { 'x-registration-secret': 'super-secret-key' }, body: { email: 'owner@acme.com', website: 'https://spam.bot' } },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 400, 'Rejects filled honeypot (400)');
    }

    // Disposable email rejected
    {
      const res = createMockRes();
      let nextCalled = false;
      registrationGuard(
        { headers: { 'x-registration-secret': 'super-secret-key' }, body: { email: 'bot@mailinator.com' } },
        res,
        () => { nextCalled = true; }
      );
      assert(!nextCalled && res.statusCode === 400, 'Rejects disposable email domain (400)');
    }
  } finally {
    if (origAllowPublic === undefined) delete process.env.ALLOW_PUBLIC_REGISTRATION;
    else process.env.ALLOW_PUBLIC_REGISTRATION = origAllowPublic;
    if (origRegSecret === undefined) delete process.env.REGISTRATION_SECRET;
    else process.env.REGISTRATION_SECRET = origRegSecret;
  }

  // ── 5. pickSupplierFields Allowlist ────────────────────────────────────
  console.log('\n🔹 5. pickSupplierFields Mass-Assignment Allowlist');
  {
    const dirtyInput = {
      name: 'MedLine Distributors',
      contactPerson: 'Arjun',
      phone: '9876543210',
      email: 'arjun@medline.in',
      gstin: '27ABCDE1234F1Z5',
      address: 'Mumbai',
      state: 'Maharashtra',
      paymentTerms: 'Net 30',
      openingBalance: 1500,
      notes: 'Primary vendor',
      isActive: true,
      // Disallowed / dangerous fields
      tenantId: 'attacker-tenant-id',
      createdBy: { user: 'attacker', userModel: 'Admin' },
      _id: 'forced-id',
      __v: 99,
      isSuperAdmin: true,
      $set: { isActive: false },
      arbitraryField: 'should-be-stripped'
    };

    const sanitized = pickSupplierFields(dirtyInput);
    const expectedAllowed = [
      'name',
      'contactPerson',
      'phone',
      'email',
      'gstin',
      'address',
      'state',
      'paymentTerms',
      'openingBalance',
      'notes',
      'isActive'
    ];
    const disallowed = ['tenantId', 'createdBy', '_id', '__v', 'isSuperAdmin', '$set', 'arbitraryField'];

    assert(
      expectedAllowed.every((k) => sanitized[k] === (dirtyInput as any)[k]),
      'Preserves all 11 allowlisted supplier schema fields'
    );
    assert(
      disallowed.every((k) => !Object.prototype.hasOwnProperty.call(sanitized, k)),
      'Strips tenantId, createdBy, _id, __v, isSuperAdmin, $set, and arbitrary keys'
    );
  }

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📊 RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error in testSecurityHardening:', err);
  process.exit(1);
});
