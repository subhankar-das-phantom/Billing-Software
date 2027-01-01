/**
 * Bharat Enterprise — Demo Mock Axios Adapter
 * Intercepts 100% of network requests client-side in Demo Mode.
 * Guarantees zero HTTP calls to the backend server.
 */
import {
  DEMO_ADMIN,
  DEMO_PLANS,
  DEMO_SUBSCRIPTION,
  DEMO_CREDIT_STATS,
  DEMO_PRODUCTS,
  DEMO_CUSTOMERS,
  DEMO_INVOICES,
  DEMO_SUPPLIERS,
  DEMO_PURCHASES,
  DEMO_CREDIT_NOTES,
  DEMO_DEBIT_NOTES,
  DEMO_EMPLOYEES,
  DEMO_COLLECTIONS,
  DEMO_DASHBOARD_STATS,
  DEMO_SALES_ANALYTICS,
  DEMO_MANUAL_ENTRIES,
  DEMO_PURCHASE_REPORTS,
  DEMO_INVENTORY_INTELLIGENCE,
  DEMO_EMPLOYEE_ANALYTICS,
  DEMO_STOCK_MOVEMENTS,
} from './demoData';
import { getDemoSessionId } from './demoState';
import { fromPaiseBigInt, toPaiseBigInt, toISTDateYMD } from '../utils/paiseMath';

const DEMO_VALID_PDF_BYTES =
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000053 00000 n\n0000000102 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF';

// Session-isolated in-memory Demo Debit Notes & Credit Notes stores (zero cross-session leakage)
const demoDebitNoteStores = new Map();
const demoCreditNoteStores = new Map();

function getSessionDebitNotes() {
  const sid = getDemoSessionId();
  if (!demoDebitNoteStores.has(sid)) {
    // Keep only current session to avoid unbounded memory across session resets
    demoDebitNoteStores.clear();
    demoDebitNoteStores.set(sid, JSON.parse(JSON.stringify(DEMO_DEBIT_NOTES)));
  }
  return demoDebitNoteStores.get(sid);
}

function getSessionCreditNotes() {
  const sid = getDemoSessionId();
  if (!demoCreditNoteStores.has(sid)) {
    demoCreditNoteStores.clear();
    demoCreditNoteStores.set(sid, JSON.parse(JSON.stringify(DEMO_CREDIT_NOTES)));
  }
  return demoCreditNoteStores.get(sid);
}

function getDemoSupplierFinancials(supplierId) {
  const supplier = DEMO_SUPPLIERS.find((s) => s._id === supplierId) || DEMO_SUPPLIERS[0];
  const supId = supplier._id;
  const completedPurchases = DEMO_PURCHASES.filter(
    (p) => (p.supplierId?._id || p.supplierId) === supId && p.status === 'COMPLETED'
  );
  const issuedDNs = getSessionDebitNotes().filter(
    (dn) => dn.supplierId === supId && dn.status === 'ISSUED'
  );

  let purchPaise = 0n;
  for (const p of completedPurchases) purchPaise += toPaiseBigInt(p.totals?.grandTotal || 0);

  let dnPaise = 0n;
  for (const dn of issuedDNs) dnPaise += toPaiseBigInt(dn.totals?.netTotal || 0);

  const openingPaise = toPaiseBigInt(supplier.openingBalance || 0);
  const netPurchPaise = purchPaise - dnPaise;
  const balancePaise = openingPaise + netPurchPaise;

  return {
    supplier,
    completedPurchases,
    issuedDNs,
    summary: {
      purchaseCount: completedPurchases.length,
      totalPurchases: fromPaiseBigInt(purchPaise),
      debitNoteCount: issuedDNs.length,
      totalDebitNotes: fromPaiseBigInt(dnPaise),
      netPurchases: fromPaiseBigInt(netPurchPaise),
      openingBalance: fromPaiseBigInt(openingPaise),
      balance: fromPaiseBigInt(balancePaise),
      balanceBasis: 'COMMERCIAL_ADJUSTED'
    }
  };
}

// Simulated realistic micro-delay for smooth UI transitions (30-50ms)
const simulateLatency = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

export const demoMockAdapter = async (config) => {
  await simulateLatency(40);

  const method = (config.method || 'get').toLowerCase();
  const rawUrl = config.url || '';
  // Normalize URL: remove query string and leading host/api prefixes
  const path = rawUrl
    .replace(/^(?:https?:\/\/[^/]+)?(?:\/api)?/, '')
    .split('?')[0]
    .replace(/\/$/, '') || '/';

  // Read-only conversion guard for all mutating HTTP methods
  if (['post', 'put', 'delete', 'patch'].includes(method)) {
    // Exception: Allow login, logout and heartbeat to succeed seamlessly in demo mode
    if (path === '/auth/login') {
      return {
        data: {
          success: true,
          role: 'admin',
          token: 'demo_client_jwt_token_secure_isolated',
          admin: DEMO_ADMIN,
          message: 'Authenticated in Demo Mode',
        },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config,
      };
    }
    if (path === '/auth/logout' || path === '/auth/heartbeat') {
      return {
        data: { success: true, message: 'OK' },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config,
      };
    }
    if (path === '/shares') {
      const demoToken = 'demo-preview-share-token-secure';
      return {
        data: {
          success: true,
          rawToken: demoToken,
          shareUrl: `/share/${demoToken}`,
          isNew: false,
          expiresAt: null
        },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config
      };
    }
    if (path === '/saas/offers/validate' || path === '/saas/offers/validate-promo') {
      let body = {};
      try {
        body = typeof config.data === 'string' ? JSON.parse(config.data || '{}') : (config.data || {});
      } catch {
        body = {};
      }
      const code = (body.promoCode || '').trim().toUpperCase();
      if (code === 'DIWALI50') {
        return {
          data: {
            success: true,
            valid: true,
            campaign: {
              title: 'Festive Launch Discount — 50% OFF',
              promoCode: 'DIWALI50',
              discountType: 'PERCENTAGE',
              discountValue: 50,
              discountDescription: '50% OFF',
              message: 'Apply voucher code DIWALI50 during upgrade or renewal to unlock 50% discount on all plans.',
            },
            message: 'Promo code applied successfully!',
          },
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
          config,
        };
      } else if (code === 'SAVE100') {
        return {
          data: {
            success: true,
            valid: true,
            campaign: {
              title: 'Special Flat Savings',
              promoCode: 'SAVE100',
              discountType: 'FLAT',
              discountValue: 100,
              discountDescription: '₹100 FLAT OFF',
              message: 'Get ₹100 flat discount with voucher code SAVE100.',
            },
            message: 'Promo code applied successfully!',
          },
          status: 200,
          statusText: 'OK',
          headers: { 'content-type': 'application/json' },
          config,
        };
      } else {
        const err = new Error('Invalid or expired promotional voucher code.');
        err.response = {
          data: {
            success: false,
            valid: false,
            message: 'Invalid or expired promotional voucher code.',
          },
          status: 400,
          statusText: 'Bad Request',
          headers: { 'content-type': 'application/json' },
          config,
        };
        err.isAxiosError = true;
        return Promise.reject(err);
      }
    }
    if (path === '/saas/subscription/manual-request') {
      let body = {};
      try {
        body = typeof config.data === 'string' ? JSON.parse(config.data || '{}') : (config.data || {});
      } catch {
        body = {};
      }
      const mockPayment = {
        _id: 'demo_sub_pay_' + Date.now(),
        planId: body.planId || 'plan_professional_003',
        durationMonths: Number(body.durationMonths || 1),
        baseAmount: Number(body.amountPaid || 1499),
        discountAmount: 0,
        finalAmount: Number(body.amountPaid || 1499),
        paymentGateway: 'manual',
        paymentStatus: 'pending',
        billingMode: 'manual',
        gatewayPaymentId: `MANUAL_${(body.utrNumber || 'UPI12345678').toUpperCase()}_${Date.now()}`,
        metadata: {
          paymentMode: String(body.paymentMode || 'UPI').toUpperCase(),
          utrNumber: String(body.utrNumber || 'UPI/DEMO88921134').trim().toUpperCase(),
          paymentDate: body.paymentDate || new Date().toISOString(),
          amountPaid: Number(body.amountPaid || 1499),
          bankName: String(body.bankName || 'HDFC Bank').trim(),
          notes: String(body.notes || '').trim(),
          promoCode: String(body.promoCode || '').trim().toUpperCase(),
          submittedAt: new Date().toISOString(),
        },
        createdAt: new Date().toISOString(),
      };
      try {
        sessionStorage.setItem('demo_pending_payment', JSON.stringify(mockPayment));
      } catch {}
      return {
        data: {
          success: true,
          message: 'Payment request submitted successfully! Your UTR is being verified by admin.',
          payment: mockPayment,
        },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        config,
      };
    }

    const message =
      'Demo Mode is read-only. Sign up for a free 14-day trial to perform live operations!';
    const err = new Error(message);
    err.response = {
      data: {
        success: false,
        message,
        isDemoReadOnly: true,
      },
      status: 403,
      statusText: 'Forbidden (Demo Read-Only)',
      headers: { 'content-type': 'application/json' },
      config,
    };
    err.isAxiosError = true;
    return Promise.reject(err);
  }

  // ─────────────────────────────────────────────────────────────
  // GET Endpoint Dispatcher
  // ─────────────────────────────────────────────────────────────
  let responseData = null;

  // 1. Authentication & Session
  if (path === '/auth/me') {
    responseData = {
      success: true,
      role: 'admin',
      admin: DEMO_ADMIN,
      user: DEMO_ADMIN,
    };
  }

  // 2. Subscription & SaaS Plans
  else if (path === '/saas/subscription' || path === '/subscription/current' || path === '/subscription') {
    let pendingPayment = null;
    try {
      const stored = sessionStorage.getItem('demo_pending_payment');
      if (stored) pendingPayment = JSON.parse(stored);
    } catch {}

    responseData = {
      success: true,
      subscription: {
        ...DEMO_SUBSCRIPTION,
        planId: DEMO_PLANS[2]._id,
      },
      info: DEMO_SUBSCRIPTION,
      pendingPayment,
    };
  } else if (path === '/saas/subscription/pending-request') {
    let pendingRequest = null;
    try {
      const stored = sessionStorage.getItem('demo_pending_payment');
      if (stored) pendingRequest = JSON.parse(stored);
    } catch {}

    responseData = {
      success: true,
      pendingRequest,
    };
  } else if (path === '/saas/subscription/invoices') {
    const demoInvoices = [
      {
        _id: 'sub_inv_003',
        invoiceNumber: 'BE/26-27/00003',
        invoiceDate: '2026-10-15T11:30:00.000Z',
        planName: 'Professional Plan',
        planCode: 'professional',
        description: 'Bharat Enterprise SaaS — Professional Subscription (12 Months)',
        sacCode: '998313',
        sacDescription: 'Information Technology Software as a Service (SaaS)',
        durationMonths: 12,
        taxableAmount: 5693.22,
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 512.39,
        sgstRate: 9,
        sgstAmount: 512.39,
        igstRate: 0,
        igstAmount: 0,
        totalTax: 1024.78,
        totalAmount: 6718.00,
        roundOff: 0.00,
        status: 'ISSUED',
        paymentMode: 'BANK_TRANSFER (NEFT)',
        utrNumber: 'HDFC000892184912',
        paidDate: '2026-10-15T11:28:14.000Z',
        seller: {
          companyName: 'Bharat Enterprise Technologies Pvt. Ltd.',
          address: 'BKC Tech Park, Bandra Kurla Complex, Bandra East, Mumbai - 400051',
          state: 'Maharashtra (27)',
          stateCode: '27',
          gstin: '27AABCB9823Q1Z2',
          pan: 'AABCB9823Q',
          cin: 'U72900MH2024PTC123456',
          supportEmail: 'support.bharatenterprise@gmail.com',
          website: 'www.bharatenterprise.com',
        },
        buyer: {
          firmName: 'Shree Ganesh Medical & Healthcare',
          contactPerson: 'Rajesh Sharma',
          email: 'rajesh.sharma@example.com',
          phone: '+91 98200 12345',
          address: 'Shop 4, Market Yard, Pune - 411037',
          gstin: '27AADCS1234F1Z5',
          placeOfSupply: 'Maharashtra (27)',
        },
      },
      {
        _id: 'sub_inv_002',
        invoiceNumber: 'BE/26-27/00002',
        invoiceDate: '2026-04-12T14:15:00.000Z',
        planName: 'Professional Plan',
        planCode: 'professional',
        description: 'Bharat Enterprise SaaS — Professional Subscription (6 Months)',
        sacCode: '998313',
        sacDescription: 'Information Technology Software as a Service (SaaS)',
        durationMonths: 6,
        taxableAmount: 3198.31,
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 287.85,
        sgstRate: 9,
        sgstAmount: 287.85,
        igstRate: 0,
        igstAmount: 0,
        totalTax: 575.69,
        totalAmount: 3774.00,
        roundOff: 0.00,
        status: 'ISSUED',
        paymentMode: 'UPI',
        utrNumber: 'UPI/260412891234',
        paidDate: '2026-04-12T14:10:00.000Z',
        seller: {
          companyName: 'Bharat Enterprise Technologies Pvt. Ltd.',
          address: 'BKC Tech Park, Bandra Kurla Complex, Bandra East, Mumbai - 400051',
          state: 'Maharashtra (27)',
          stateCode: '27',
          gstin: '27AABCB9823Q1Z2',
          pan: 'AABCB9823Q',
          cin: 'U72900MH2024PTC123456',
          supportEmail: 'support.bharatenterprise@gmail.com',
          website: 'www.bharatenterprise.com',
        },
        buyer: {
          firmName: 'Shree Ganesh Medical & Healthcare',
          contactPerson: 'Rajesh Sharma',
          email: 'rajesh.sharma@example.com',
          phone: '+91 98200 12345',
          address: 'Shop 4, Market Yard, Pune - 411037',
          gstin: '27AADCS1234F1Z5',
          placeOfSupply: 'Maharashtra (27)',
        },
      },
      {
        _id: 'sub_inv_001',
        invoiceNumber: 'BE/25-26/00098',
        invoiceDate: '2025-10-10T10:00:00.000Z',
        planName: 'Business Plan',
        planCode: 'business',
        description: 'Bharat Enterprise SaaS — Business Subscription (6 Months)',
        sacCode: '998313',
        sacDescription: 'Information Technology Software as a Service (SaaS)',
        durationMonths: 6,
        taxableAmount: 2283.05,
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 205.47,
        sgstRate: 9,
        sgstAmount: 205.47,
        igstRate: 0,
        igstAmount: 0,
        totalTax: 410.95,
        totalAmount: 2694.00,
        roundOff: 0.00,
        status: 'ISSUED',
        paymentMode: 'BANK_TRANSFER (IMPS)',
        utrNumber: 'IMPS528912839210',
        paidDate: '2025-10-10T09:55:00.000Z',
        seller: {
          companyName: 'Bharat Enterprise Technologies Pvt. Ltd.',
          address: 'BKC Tech Park, Bandra Kurla Complex, Bandra East, Mumbai - 400051',
          state: 'Maharashtra (27)',
          stateCode: '27',
          gstin: '27AABCB9823Q1Z2',
          pan: 'AABCB9823Q',
          cin: 'U72900MH2024PTC123456',
          supportEmail: 'support.bharatenterprise@gmail.com',
          website: 'www.bharatenterprise.com',
        },
        buyer: {
          firmName: 'Shree Ganesh Medical & Healthcare',
          contactPerson: 'Rajesh Sharma',
          email: 'rajesh.sharma@example.com',
          phone: '+91 98200 12345',
          address: 'Shop 4, Market Yard, Pune - 411037',
          gstin: '27AADCS1234F1Z5',
          placeOfSupply: 'Maharashtra (27)',
        },
      },
    ];

    const totalSpend = demoInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const totalITC = demoInvoices.reduce((sum, inv) => sum + inv.totalTax, 0);

    responseData = {
      success: true,
      invoices: demoInvoices,
      summary: {
        totalInvoices: demoInvoices.length,
        totalSpend,
        totalITC,
      },
    };
  } else if (path.startsWith('/saas/subscription/invoices/')) {
    const invId = path.split('/').pop();
    responseData = {
      success: true,
      invoice: {
        _id: invId || 'sub_inv_003',
        invoiceNumber: 'BE/26-27/00003',
        invoiceDate: '2026-10-15T11:30:00.000Z',
        planName: 'Professional Plan',
        planCode: 'professional',
        description: 'Bharat Enterprise SaaS — Professional Subscription (12 Months)',
        sacCode: '998313',
        sacDescription: 'Information Technology Software as a Service (SaaS)',
        durationMonths: 12,
        taxableAmount: 5693.22,
        gstRate: 18,
        cgstRate: 9,
        cgstAmount: 512.39,
        sgstRate: 9,
        sgstAmount: 512.39,
        igstRate: 0,
        igstAmount: 0,
        totalTax: 1024.78,
        totalAmount: 6718.00,
        roundOff: 0.00,
        status: 'ISSUED',
        paymentMode: 'BANK_TRANSFER (NEFT)',
        utrNumber: 'HDFC000892184912',
        paidDate: '2026-10-15T11:28:14.000Z',
        seller: {
          companyName: 'Bharat Enterprise Technologies Pvt. Ltd.',
          address: 'BKC Tech Park, Bandra Kurla Complex, Bandra East, Mumbai - 400051',
          state: 'Maharashtra (27)',
          stateCode: '27',
          gstin: '27AABCB9823Q1Z2',
          pan: 'AABCB9823Q',
          cin: 'U72900MH2024PTC123456',
          supportEmail: 'support.bharatenterprise@gmail.com',
          website: 'www.bharatenterprise.com',
        },
        buyer: {
          firmName: 'Shree Ganesh Medical & Healthcare',
          contactPerson: 'Rajesh Sharma',
          email: 'rajesh.sharma@example.com',
          phone: '+91 98200 12345',
          address: 'Shop 4, Market Yard, Pune - 411037',
          gstin: '27AADCS1234F1Z5',
          placeOfSupply: 'Maharashtra (27)',
        },
      },
    };
  } else if (path === '/saas/plans' || path === '/subscription/plans') {
    responseData = {
      success: true,
      plans: DEMO_PLANS,
      trialDays: 14,
      minStartingPrice: 299,
    };
  } else if (path === '/saas/offers/active' || path === '/saas/offers') {
    const demoOffers = [
      {
        _id: 'demo_offer_diwali50',
        title: 'Festive Launch Discount — 50% OFF',
        message: 'Apply voucher code DIWALI50 during upgrade or renewal to unlock 50% discount on all plans.',
        type: 'PROMOTIONAL_OFFER',
        promoCode: 'DIWALI50',
        discountType: 'PERCENTAGE',
        discountValue: 50,
        bannerStyle: 'emerald',
        priority: 'HIGH',
        isDismissible: true,
      },
      {
        _id: 'demo_offer_save100',
        title: 'Special Flat Savings',
        message: 'Get ₹100 flat discount with voucher code SAVE100.',
        type: 'DISCOUNT_COUPON',
        promoCode: 'SAVE100',
        discountType: 'FLAT',
        discountValue: 100,
        bannerStyle: 'blue',
        priority: 'NORMAL',
        isDismissible: true,
      },
    ];
    responseData = {
      success: true,
      offers: demoOffers,
      data: demoOffers,
    };
  }

  // 3. Executive Dashboard
  else if (path === '/dashboard/stats') {
    responseData = {
      success: true,
      ...DEMO_DASHBOARD_STATS,
      stats: DEMO_DASHBOARD_STATS,
    };
  } else if (path === '/dashboard/invoice-count') {
    responseData = {
      success: true,
      count: DEMO_INVOICES.length,
    };
  } else if (path === '/dashboard/low-stock') {
    const lowStock = DEMO_PRODUCTS.filter((p) => p.totalStock <= p.reorderLevel);
    responseData = {
      success: true,
      products: lowStock,
      total: lowStock.length,
    };
  } else if (path === '/dashboard/recent-activity') {
    responseData = {
      success: true,
      activities: DEMO_DASHBOARD_STATS.recentActivity,
    };
  }

  // 4. Products & Batches
  else if (path === '/products/low-stock') {
    const lowStock = DEMO_PRODUCTS.filter((p) => p.totalStock <= p.reorderLevel);
    responseData = {
      success: true,
      products: lowStock,
      count: lowStock.length,
    };
  } else if (path === '/products/stats' || path === '/products-stats-global') {
    responseData = {
      success: true,
      stats: {
        totalProducts: DEMO_PRODUCTS.length,
        totalCategories: 5,
        lowStockCount: 2,
        outOfStockCount: 0,
        totalStockUnits: 2000,
      },
    };
  } else if (path.match(/^\/products\/[^/]+\/stock-history/)) {
    const prodId = path.split('/')[2];
    const productMovements = DEMO_STOCK_MOVEMENTS
      .filter((m) => m.productId === prodId)
      .map((m) => ({
        _id: m._id,
        timestamp: m.createdAt,
        type: m.historyType || 'invoice',
        changeQty: m.changeQty,
        previousQty: m.previousQty,
        newQty: m.newQty,
        reference: m.referenceNumber,
        invoiceId: m.invoiceId,
        adjustedBy: m.adjustedBy || { userModel: 'Admin' },
      }));
    responseData = {
      success: true,
      history: productMovements,
      items: productMovements,
      data: productMovements,
      total: productMovements.length,
      pagination: { hasMore: false, page: 1, limit: 20 },
    };
  } else if (path.startsWith('/products/')) {
    const id = path.replace('/products/', '');
    const found = DEMO_PRODUCTS.find((p) => p._id === id) || DEMO_PRODUCTS[0];
    responseData = {
      success: true,
      product: found,
      data: found,
    };
  } else if (path === '/products') {
    const search = config.params?.search?.toLowerCase();
    let list = DEMO_PRODUCTS;
    if (search) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.genericName?.toLowerCase().includes(search)
      );
    }
    responseData = {
      success: true,
      products: list,
      data: list,
      total: list.length,
      page: 1,
      totalPages: 1,
    };
  }

  // 5. Customers & Khata Ledgers
  else if (path.match(/^\/customers\/[^/]+\/ledger/)) {
    const custId = path.split('/')[2];
    const custInvoices = DEMO_INVOICES.filter(
      (inv) => inv.customerId === custId || inv.customer?._id === custId
    );
    const custPayments = DEMO_COLLECTIONS.filter((p) => p.customerId === custId);
    const custCreditNotes = getSessionCreditNotes().filter(
      (cn) => (cn.customer?._id || cn.customer) === custId && cn.status !== 'CANCELLED'
    );

    // Build running-balance ledger chronologically
    const ledgerEntries = [];
    let runningBalance = 0;
    const allEvents = [
      ...custInvoices.map((inv) => ({
        _id: `led_inv_${inv._id}`,
        date: inv.invoiceDate,
        type: 'Invoice',
        ref: inv.invoiceNumber,
        referenceNumber: inv.invoiceNumber,
        mode: inv.paymentType || 'Credit',
        linkId: inv._id,
        linkType: 'invoice',
        invoiceId: inv._id,
        description: `Tax Invoice ${inv.invoiceNumber}`,
        debit: inv.grandTotal ?? inv.totals?.grandTotal ?? 0,
        credit: 0,
        sortKey: new Date(inv.invoiceDate).getTime(),
      })),
      ...custPayments.map((p) => ({
        _id: `led_pay_${p._id}`,
        date: p.paymentDate,
        type: 'Payment',
        ref: p.paymentNumber,
        referenceNumber: p.paymentNumber,
        mode: p.paymentMethod || 'Cash',
        linkId: p._id,
        linkType: 'payment',
        description: `${p.paymentMethod} Payment received (${p.status === 'verified' ? 'Verified' : 'Pending'})`,
        debit: 0,
        credit: p.amount,
        sortKey: new Date(p.paymentDate).getTime(),
      })),
      ...custCreditNotes.map((cn) => ({
        _id: `led_cn_${cn._id}`,
        date: cn.creditNoteDate || cn.createdAt,
        type: 'Credit Note',
        ref: cn.creditNoteNumber,
        referenceNumber: cn.creditNoteNumber,
        mode: '-',
        linkId: cn._id,
        linkType: 'creditNote',
        description: cn.reason || `Sales Return against ${cn.invoiceNumber}`,
        debit: 0,
        credit: cn.totals?.netTotal || 0,
        sortKey: new Date(cn.creditNoteDate || cn.createdAt).getTime(),
      })),
    ].sort((a, b) => a.sortKey - b.sortKey);

    for (const ev of allEvents) {
      runningBalance = runningBalance + ev.debit - ev.credit;
      ledgerEntries.push({ ...ev, balance: parseFloat(runningBalance.toFixed(2)) });
    }

    const totalDebit = ledgerEntries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = ledgerEntries.reduce((s, e) => s + e.credit, 0);
    responseData = {
      success: true,
      ledger: ledgerEntries,
      items: ledgerEntries,
      data: ledgerEntries,
      totalCount: ledgerEntries.length,
      hasMore: false,
      summary: {
        totalDebit: parseFloat(totalDebit.toFixed(2)),
        totalCredit: parseFloat(totalCredit.toFixed(2)),
        closingBalance: parseFloat((totalDebit - totalCredit).toFixed(2)),
        openingBalance: 0,
      },
    };
  } else if (path.startsWith('/customers/')) {
    const id = path.replace('/customers/', '');
    const found = DEMO_CUSTOMERS.find((c) => c._id === id) || DEMO_CUSTOMERS[0];
    // Derive counts from actual demo datasets for the resolved customer
    const custInvoices = DEMO_INVOICES.filter(
      (inv) => inv.customerId === found._id || inv.customer?._id === found._id
    );
    const custPayments = DEMO_COLLECTIONS.filter((p) => p.customerId === found._id);
    const custActiveCNs = getSessionCreditNotes().filter(
      (cn) => (cn.customer?._id || cn.customer) === found._id && cn.status !== 'CANCELLED'
    );
    const totalCnAmount = custActiveCNs.reduce((sum, cn) => sum + (cn.totals?.netTotal || 0), 0);
    const liveOutstanding = Math.max(
      0,
      parseFloat(
        (custInvoices.reduce((sum, inv) => sum + (inv.remainingAmount ?? inv.grandTotal ?? 0), 0) - totalCnAmount).toFixed(2)
      )
    );
    const liveTotalPurchases = parseFloat(
      custInvoices.reduce((sum, inv) => sum + (inv.grandTotal ?? inv.totals?.grandTotal ?? 0), 0).toFixed(2)
    );
    const customerSummary = {
      outstanding: liveOutstanding,
      calculatedOutstanding: liveOutstanding,
      balance: liveOutstanding,
      totalPurchases: liveTotalPurchases,
      invoiceCount: custInvoices.length,
      paymentCount: custPayments.length,
      creditNoteCount: custActiveCNs.length,
      manualEntryCount: 0,
      unpaidInvoicesCount: liveOutstanding > 0 ? custInvoices.filter((inv) => (inv.remainingAmount ?? 0) > 0).length : 0,
    };
    const enrichedCustomer = {
      ...found,
      totalPurchases: liveTotalPurchases,
      totalPurchasesAmount: liveTotalPurchases,
      invoiceCount: custInvoices.length,
      totalInvoicesCount: custInvoices.length,
      outstandingBalance: liveOutstanding,
      totalOutstanding: liveOutstanding,
    };
    responseData = {
      success: true,
      customer: enrichedCustomer,
      data: enrichedCustomer,
      summary: customerSummary,
    };
  } else if (path === '/customers') {
    const search = config.params?.search?.toLowerCase();
    let list = DEMO_CUSTOMERS;
    if (search) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.phone.includes(search) ||
          c.city.toLowerCase().includes(search)
      );
    }
    responseData = {
      success: true,
      customers: list,
      data: list,
      total: list.length,
      page: 1,
      totalPages: 1,
    };
  }

  // 6. Invoices
  else if (path === '/invoices/stats') {
    responseData = {
      success: true,
      stats: {
        total: DEMO_INVOICES.length,
        today: 1,
        thisMonth: DEMO_INVOICES.length,
        totalAmount: 188620.00,
      },
    };
  } else if (path.startsWith('/invoices/customer/')) {
    const custId = path.replace('/invoices/customer/', '').split('?')[0];
    const resultList = DEMO_INVOICES.filter(
      (inv) => inv.customerId === custId || inv.customer?._id === custId
    );
    responseData = {
      success: true,
      invoices: resultList,
      items: resultList,
      data: resultList,
      total: resultList.length,
      totalCount: resultList.length,
      pages: 1,
      pagination: { page: 1, limit: 20, total: resultList.length, hasMore: false },
    };
  } else if (path.match(/^\/invoices\/[^/]+\/pdf$/)) {
    responseData = new Blob([DEMO_VALID_PDF_BYTES], { type: 'application/pdf' });
  } else if (path.startsWith('/invoices/')) {
    const id = path.replace('/invoices/', '');
    const found = DEMO_INVOICES.find((inv) => inv._id === id) || DEMO_INVOICES[0];
    responseData = {
      success: true,
      invoice: found,
      data: found,
    };
  } else if (path.startsWith('/public/shares/')) {
    const firstInvoice = DEMO_INVOICES[0];
    const publicInvoice = {
      invoiceNumber: firstInvoice.invoiceNumber || 'INV-2026-001',
      invoiceDate: firstInvoice.invoiceDate || new Date(),
      paymentType: firstInvoice.paymentType || 'Credit',
      isIGST: Boolean(firstInvoice.isIGST),
      status: firstInvoice.status || 'Created',
      distributor: {
        firmName: DEMO_ADMIN.firmName || 'BHARAT ENTERPRISES',
        firmAddress: DEMO_ADMIN.firmAddress || '123 Market Street, Mumbai, Maharashtra - 400001',
        firmPhone: DEMO_ADMIN.firmPhone || '9876543210',
        firmGSTIN: DEMO_ADMIN.firmGSTIN || '27AAAAA0000A1Z5',
        firmDL: DEMO_ADMIN.firmDL || 'DL-MH-2026-001',
        paymentInformation: DEMO_ADMIN.paymentInformation?.enabled ? DEMO_ADMIN.paymentInformation : undefined
      },
      customer: {
        customerName: firstInvoice.customer?.customerName || firstInvoice.customer?.name || 'Customer',
        address: firstInvoice.customer?.address || '',
        phone: firstInvoice.customer?.phone || '',
        gstin: firstInvoice.customer?.gstin || '',
        dlNo: firstInvoice.customer?.dlNo || ''
      },
      items: (firstInvoice.items || []).map((it) => {
        const rate = it.ratePerUnit ?? it.rate ?? 0;
        const gst = it.product?.gstPercentage ?? it.gstPercentage ?? 0;
        const netRate = Math.round((rate * (1 + gst / 100)) * 100) / 100;
        const batchAllocations = Array.isArray(it.batchAllocations)
          ? it.batchAllocations.map((alloc) => ({
              batchNo: alloc.batchNo && alloc.batchNo !== 'UNNAMED' ? alloc.batchNo : 'No Batch #',
              quantity: Number(alloc.quantity) || 0,
              expiryDate: alloc.expiryDate
                ? (typeof alloc.expiryDate === 'string' && alloc.expiryDate.includes('/')
                    ? alloc.expiryDate
                    : new Date(alloc.expiryDate).toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' }))
                : '-'
            }))
          : [];

        return {
          productName: it.product?.productName ?? it.productName ?? it.name ?? 'Item',
          hsnCode: it.product?.hsnCode ?? it.hsnCode ?? '',
          pack: it.product?.pack ?? it.pack ?? '',
          batchNo: it.product?.batchNo ?? it.batchNo ?? '',
          expiryDate: it.product?.expiryDate ? new Date(it.product.expiryDate).toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' }) : null,
          batchAllocations,
          quantity: it.quantitySold ?? it.quantity ?? 1,
          freeQuantity: it.freeQuantity || 0,
          mrp: it.product?.newMRP ?? it.mrp ?? 0,
          rate,
          netRate,
          discountPercentage: it.schemeDiscount ?? it.discountPercentage ?? 0,
          gstPercentage: gst,
          taxableAmount: it.taxableAmount ?? 0,
          cgstAmount: it.cgstAmount ?? 0,
          sgstAmount: it.sgstAmount ?? 0,
          igstAmount: it.igstAmount ?? 0,
          totalAmount: it.totalAmount ?? 0
        };
      }),
      totals: (() => {
        const rawNet = Number(firstInvoice.totals?.netTotal) || 0;
        const finalTotal = Math.round(rawNet);
        const roundOff = Math.round((finalTotal - rawNet) * 100) / 100;
        return {
          baseAmount: firstInvoice.totals?.baseAmount || 0,
          totalDiscount: firstInvoice.totals?.totalDiscount || 0,
          totalTaxable: firstInvoice.totals?.totalTaxable || 0,
          totalCGST: firstInvoice.totals?.totalCGST || 0,
          totalSGST: firstInvoice.totals?.totalSGST || 0,
          totalIGST: firstInvoice.totals?.totalIGST || 0,
          rawNetTotal: rawNet,
          roundOff,
          finalTotal,
          netTotal: finalTotal,
          amountInWords: firstInvoice.totals?.amountInWords || ''
        };
      })(),
      paidAmount: firstInvoice.paidAmount || 0,
      dueAmount: Math.max(0, Math.round(Number(firstInvoice.totals?.netTotal) || 0) - (Number(firstInvoice.paidAmount) || 0)),
      downloadPdfUrl: `/api/public/shares/demo/pdf`
    };
    responseData = {
      success: true,
      resourceType: 'invoice',
      data: publicInvoice
    };
  } else if (path.endsWith('/pdf')) {
    const dummyPdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000053 00000 n\n0000000102 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF';
    return {
      data: new Blob([dummyPdf], { type: 'application/pdf' }),
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/pdf' },
      config
    };
  } else if (path === '/invoices') {
    responseData = {
      success: true,
      invoices: DEMO_INVOICES,
      data: DEMO_INVOICES,
      total: DEMO_INVOICES.length,
      page: 1,
      totalPages: 1,
    };
  }

  // 7. Suppliers, Purchases & Debit Notes (Session-Isolated, Production-Rule Parity)
  else if (path === '/purchases/stats') {
    const completedPurchases = DEMO_PURCHASES.filter((p) => p.status === 'COMPLETED');
    const issuedDNs = getSessionDebitNotes().filter((dn) => dn.status === 'ISSUED');
    let spendPaise = 0n;
    for (const p of completedPurchases) spendPaise += toPaiseBigInt(p.totals?.grandTotal || 0);
    let dnPaise = 0n;
    for (const dn of issuedDNs) dnPaise += toPaiseBigInt(dn.totals?.netTotal || 0);

    responseData = {
      success: true,
      stats: {
        totalPurchases: completedPurchases.length,
        todayPurchases: 0,
        thisMonthPurchases: completedPurchases.length,
        totalSpend: fromPaiseBigInt(spendPaise),
        totalDebitNotes: fromPaiseBigInt(dnPaise),
        debitNoteCount: issuedDNs.length,
        netSpend: fromPaiseBigInt(spendPaise - dnPaise),
      },
    };
  } else if (path === '/debit-notes/stats') {
    const allDNs = getSessionDebitNotes();
    const issuedDNs = allDNs.filter((dn) => dn.status === 'ISSUED');
    const cancelledDNs = allDNs.filter((dn) => dn.status === 'CANCELLED');
    let totalPaise = 0n;
    let pendingCnCount = 0;
    let disputedCount = 0;
    for (const dn of issuedDNs) {
      totalPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
      if (dn.gstReconciliationStatus === 'PENDING_SUPPLIER_CN') pendingCnCount++;
      if (dn.supplierAcceptanceStatus === 'DISPUTED') disputedCount++;
    }
    responseData = {
      success: true,
      stats: {
        issuedCount: issuedDNs.length,
        cancelledCount: cancelledDNs.length,
        totalCount: allDNs.length,
        todayCount: 0,
        thisMonthCount: issuedDNs.length,
        pendingCnCount,
        disputedCount,
        totalReturnedValue: fromPaiseBigInt(totalPaise),
      },
    };
  } else if (path === '/debit-notes/export') {
    const params = config.params || {};
    const fmt = String(params.format || 'csv').toLowerCase();
    let list = [...getSessionDebitNotes()];
    if (params.status && params.status !== 'all') list = list.filter((dn) => dn.status === params.status);
    if (params.startDate) list = list.filter((dn) => toISTDateYMD(dn.debitNoteDate) >= String(params.startDate));
    if (params.endDate) list = list.filter((dn) => toISTDateYMD(dn.debitNoteDate) <= String(params.endDate));
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (dn) =>
          (dn.debitNoteNumber || '').toLowerCase().includes(q) ||
          (dn.purchaseNumber || '').toLowerCase().includes(q) ||
          (dn.supplier?.name || '').toLowerCase().includes(q)
      );
    }
    if (fmt === 'pdf') {
      responseData = new Blob([DEMO_VALID_PDF_BYTES], { type: 'application/pdf' });
    } else {
      const header = '"Debit Note #","Date","FY","Purchase #","Supplier Name","Taxable Amt","GST Amt","Net Debit Total","Status"';
      const rows = list.map((dn) =>
        [
          dn.debitNoteNumber,
          toISTDateYMD(dn.debitNoteDate),
          dn.financialYear || '2025-26',
          dn.purchaseNumber || '-',
          dn.supplier?.name || 'Supplier',
          (Number(dn.totals?.totalTaxable) || 0).toFixed(2),
          (Number(dn.totals?.totalGST) || 0).toFixed(2),
          (Number(dn.totals?.netTotal) || 0).toFixed(2),
          dn.status
        ]
          .map((c) => `"${String(c).replace(/"/g, '""')}"`)
          .join(',')
      );
      // Emit honest UTF-8 CSV (opens cleanly in Excel & LibreOffice without corrupt .xlsx MIME mismatch)
      responseData = new Blob([`\uFEFF${header}\r\n${rows.join('\r\n')}\r\n`], {
        type: 'text/csv;charset=utf-8'
      });
    }
  } else if (path === '/purchases/export') {
    const params = config.params || {};
    const fmt = String(params.format || 'csv').toLowerCase();
    let list = [...DEMO_PURCHASES];
    if (params.status && params.status !== 'all') list = list.filter((p) => p.status === params.status);
    if (params.startDate) list = list.filter((p) => toISTDateYMD(p.purchaseDate) >= String(params.startDate));
    if (params.endDate) list = list.filter((p) => toISTDateYMD(p.purchaseDate) <= String(params.endDate));
    if (fmt === 'pdf') {
      responseData = new Blob([DEMO_VALID_PDF_BYTES], { type: 'application/pdf' });
    } else {
      const header = '"Purchase #","Date","Supplier Name","Supplier Bill #","Taxable Amt","GST Amt","Grand Total","Status"';
      const rows = list.map((p) =>
        [
          p.purchaseNumber,
          toISTDateYMD(p.purchaseDate),
          p.supplierId?.name || 'Supplier',
          p.supplierInvoiceNumber || '-',
          (Number(p.totals?.totalTaxable) || 0).toFixed(2),
          (Number(p.totals?.totalGST) || 0).toFixed(2),
          (Number(p.totals?.grandTotal) || 0).toFixed(2),
          p.status
        ]
          .map((c) => `"${String(c).replace(/"/g, '""')}"`)
          .join(',')
      );
      responseData = new Blob([`\uFEFF${header}\r\n${rows.join('\r\n')}\r\n`], {
        type: 'text/csv;charset=utf-8'
      });
    }
  } else if (path.startsWith('/debit-notes/purchase/')) {
    const purchaseId = path.replace('/debit-notes/purchase/', '').split('?')[0];
    const purchase = DEMO_PURCHASES.find((p) => p._id === purchaseId);
    const list = getSessionDebitNotes().filter((dn) => dn.purchaseId === purchaseId);
    const returnSummary = {};
    let activeCount = 0;
    let activeTotalPaise = 0n;

    for (const dn of list) {
      if (dn.status !== 'ISSUED') continue;
      activeCount++;
      activeTotalPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
      for (const item of dn.items || []) {
        const key = String(item.purchaseItemId);
        if (!returnSummary[key]) {
          returnSummary[key] = {
            productName: item.productName,
            returnedPaid: 0,
            returnedFree: 0,
            totalReturned: 0,
            returnedSubtotalPaise: '0',
            returnedDiscountPaise: '0',
            returnedTaxablePaise: '0',
            returnedGstPaise: '0',
            returnedCgstPaise: '0',
            returnedSgstPaise: '0',
            returnedIgstPaise: '0',
            returnedTotalPaise: '0',
          };
        }
        returnSummary[key].returnedPaid += Number(item.quantityReturned) || 0;
        returnSummary[key].returnedFree += Number(item.freeQuantityReturned) || 0;
        returnSummary[key].totalReturned += Number(item.physicalQuantityReturned) || 0;
        returnSummary[key].returnedSubtotalPaise = (BigInt(returnSummary[key].returnedSubtotalPaise) + toPaiseBigInt(item.subtotalAmount || 0)).toString();
        returnSummary[key].returnedDiscountPaise = (BigInt(returnSummary[key].returnedDiscountPaise) + toPaiseBigInt(item.discountAmount || 0)).toString();
        returnSummary[key].returnedTaxablePaise = (BigInt(returnSummary[key].returnedTaxablePaise) + toPaiseBigInt(item.taxableAmount || 0)).toString();
        returnSummary[key].returnedGstPaise = (BigInt(returnSummary[key].returnedGstPaise) + toPaiseBigInt(item.gstAmount || 0)).toString();
        returnSummary[key].returnedCgstPaise = (BigInt(returnSummary[key].returnedCgstPaise) + toPaiseBigInt(item.cgstAmount || 0)).toString();
        returnSummary[key].returnedSgstPaise = (BigInt(returnSummary[key].returnedSgstPaise) + toPaiseBigInt(item.sgstAmount || 0)).toString();
        returnSummary[key].returnedIgstPaise = (BigInt(returnSummary[key].returnedIgstPaise) + toPaiseBigInt(item.igstAmount || 0)).toString();
        returnSummary[key].returnedTotalPaise = (BigInt(returnSummary[key].returnedTotalPaise) + toPaiseBigInt(item.totalAmount || 0)).toString();
      }
    }

    const availableStockByItem = {};
    for (const item of purchase?.items || []) {
      const prodId = item.productId?._id || item.productId;
      const prod = DEMO_PRODUCTS.find((pr) => pr._id === prodId);
      availableStockByItem[item._id] = {
        representation: 'FREE',
        totalAvailableStock: prod?.currentStockQty ?? 150,
        originBatchId: null,
        originBatchAvailable: null,
        originBatchActive: false,
        activeBatches: [],
      };
    }

    responseData = {
      success: true,
      count: list.length,
      activeCount,
      activeDebitNoteTotal: fromPaiseBigInt(activeTotalPaise),
      enableBatchTracking: false,
      debitNotes: list,
      returnSummary,
      availableStockByItem,
    };
  } else if (path.startsWith('/debit-notes/supplier/')) {
    const supId = path.replace('/debit-notes/supplier/', '').split('?')[0];
    const list = getSessionDebitNotes().filter((dn) => dn.supplierId === supId);
    responseData = {
      success: true,
      items: list,
      debitNotes: list,
      count: list.length,
      pagination: { page: 1, limit: 20, total: list.length, pages: 1, hasMore: false },
    };
  } else if (path.startsWith('/debit-notes/')) {
    const dnId = path.replace('/debit-notes/', '').split('?')[0];
    const found = getSessionDebitNotes().find((dn) => dn._id === dnId);
    responseData = {
      success: Boolean(found),
      debitNote: found || null,
    };
  } else if (path === '/debit-notes') {
    const params = config.params || {};
    let list = [...getSessionDebitNotes()];
    if (params.status && params.status !== 'all') {
      list = list.filter((dn) => dn.status === params.status);
    }
    if (params.supplierId) {
      list = list.filter((dn) => dn.supplierId === params.supplierId);
    }
    if (params.startDate) {
      list = list.filter((dn) => String(dn.debitNoteDate || '').slice(0, 10) >= String(params.startDate));
    }
    if (params.endDate) {
      list = list.filter((dn) => String(dn.debitNoteDate || '').slice(0, 10) <= String(params.endDate));
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (dn) =>
          (dn.debitNoteNumber || '').toLowerCase().includes(q) ||
          (dn.purchaseNumber || '').toLowerCase().includes(q) ||
          (dn.supplier?.name || '').toLowerCase().includes(q) ||
          (dn.reason || '').toLowerCase().includes(q)
      );
    }
    responseData = {
      success: true,
      debitNotes: list,
      total: list.length,
      page: 1,
      pages: 1,
    };
  } else if (path.endsWith('/ledger') && path.startsWith('/suppliers/')) {
    const params = config.params || {};
    const supId = path.replace('/suppliers/', '').replace('/ledger', '');
    const { supplier, completedPurchases, issuedDNs } = getDemoSupplierFinancials(supId);
    const startStr = params.startDate ? String(params.startDate) : null;
    const endStr = params.endDate ? String(params.endDate) : null;
    const sortOrder = String(params.sortOrder || 'asc');

    let openingPaise = toPaiseBigInt(supplier.openingBalance || 0);
    const inRangePurchases = [];
    for (const p of completedPurchases) {
      const dStr = String(p.purchaseDate || '').slice(0, 10);
      if (startStr && dStr < startStr) {
        openingPaise += toPaiseBigInt(p.totals?.grandTotal || 0);
      } else if (!endStr || dStr <= endStr) {
        inRangePurchases.push(p);
      }
    }
    const inRangeDNs = [];
    for (const dn of issuedDNs) {
      const dStr = toISTDateYMD(dn.debitNoteDate);
      if (startStr && dStr < startStr) {
        openingPaise -= toPaiseBigInt(dn.totals?.netTotal || 0);
      } else if (!endStr || dStr <= endStr) {
        inRangeDNs.push(dn);
      }
    }

    const events = [
      ...inRangePurchases.map((p) => ({
        date: new Date(p.purchaseDate),
        type: 'Purchase',
        ref: p.purchaseNumber,
        supplierInvoiceNumber: p.supplierInvoiceNumber || '-',
        description: `${p.items?.length || 0} items purchased`,
        debitPaise: 0n,
        creditPaise: toPaiseBigInt(p.totals?.grandTotal || 0),
        linkId: p._id,
        linkType: 'purchase',
      })),
      ...inRangeDNs.map((dn) => ({
        date: new Date(dn.debitNoteDate),
        type: 'Debit Note',
        ref: dn.debitNoteNumber,
        supplierInvoiceNumber: dn.supplierInvoiceNumber || dn.purchaseNumber || '-',
        description: dn.reason || `${dn.items?.length || 0} item(s) returned`,
        debitPaise: toPaiseBigInt(dn.totals?.netTotal || 0),
        creditPaise: 0n,
        linkId: dn._id,
        linkType: 'debitNote',
      })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    let runningPaise = openingPaise;
    let totalDebitPaise = 0n;
    let totalCreditPaise = 0n;
    let ledger = events.map((ev) => {
      totalDebitPaise += ev.debitPaise;
      totalCreditPaise += ev.creditPaise;
      runningPaise = runningPaise + ev.creditPaise - ev.debitPaise;
      return {
        date: ev.date.toISOString(),
        type: ev.type,
        ref: ev.ref,
        supplierInvoiceNumber: ev.supplierInvoiceNumber,
        description: ev.description,
        debit: fromPaiseBigInt(ev.debitPaise),
        credit: fromPaiseBigInt(ev.creditPaise),
        balance: fromPaiseBigInt(runningPaise),
        linkId: ev.linkId,
        linkType: ev.linkType,
      };
    });
    if (sortOrder === 'desc') {
      ledger = [...ledger].reverse();
    }

    responseData = {
      success: true,
      supplier,
      ledger,
      summary: {
        openingBalance: fromPaiseBigInt(openingPaise),
        totalDebit: fromPaiseBigInt(totalDebitPaise),
        totalCredit: fromPaiseBigInt(totalCreditPaise),
        closingBalance: fromPaiseBigInt(runningPaise),
        totalPurchasesCount: inRangePurchases.length,
        totalDebitNotesCount: inRangeDNs.length,
        balanceBasis: 'COMMERCIAL_ADJUSTED',
      },
      totalCount: ledger.length,
    };
  } else if (path.startsWith('/suppliers/')) {
    const id = path.replace('/suppliers/', '');
    const { supplier, summary } = getDemoSupplierFinancials(id);
    responseData = {
      success: true,
      supplier,
      summary,
      data: supplier,
    };
  } else if (path === '/suppliers') {
    responseData = {
      success: true,
      suppliers: DEMO_SUPPLIERS,
      data: DEMO_SUPPLIERS,
      total: DEMO_SUPPLIERS.length,
    };
  } else if (path.startsWith('/purchases/')) {
    const id = path.replace('/purchases/', '');
    const raw = DEMO_PURCHASES.find((p) => p._id === id) || DEMO_PURCHASES[0];
    const issued = getSessionDebitNotes().filter((dn) => dn.purchaseId === raw._id && dn.status === 'ISSUED');
    let dnPaise = 0n;
    for (const dn of issued) dnPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
    const grandPaise = toPaiseBigInt(raw.totals?.grandTotal || 0);
    const found = {
      ...raw,
      activeDebitNoteCount: issued.length,
      debitNoteCount: issued.length,
      debitNoteTotal: fromPaiseBigInt(dnPaise),
      netPurchaseTotal: fromPaiseBigInt(grandPaise > dnPaise ? grandPaise - dnPaise : 0n),
    };
    responseData = {
      success: true,
      purchase: found,
      data: found,
    };
  } else if (path === '/purchases') {
    const params = config.params || {};
    const allDNs = getSessionDebitNotes();
    let list = DEMO_PURCHASES.map((p) => {
      const issued = allDNs.filter((dn) => dn.purchaseId === p._id && dn.status === 'ISSUED');
      let dnPaise = 0n;
      for (const dn of issued) dnPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
      const grandPaise = toPaiseBigInt(p.totals?.grandTotal || 0);
      return {
        ...p,
        activeDebitNoteCount: issued.length,
        debitNoteCount: issued.length,
        debitNoteTotal: fromPaiseBigInt(dnPaise),
        netPurchaseTotal: fromPaiseBigInt(grandPaise > dnPaise ? grandPaise - dnPaise : 0n),
      };
    });
    if (params.supplierId) {
      list = list.filter((p) => (p.supplierId?._id || p.supplierId) === params.supplierId);
    }
    if (params.status && params.status !== 'all') {
      list = list.filter((p) => p.status === params.status);
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (p) =>
          (p.purchaseNumber || '').toLowerCase().includes(q) ||
          (p.supplierInvoiceNumber || '').toLowerCase().includes(q) ||
          (p.supplierId?.name || '').toLowerCase().includes(q)
      );
    }
    responseData = {
      success: true,
      purchases: list,
      data: list,
      total: list.length,
      page: 1,
      pages: 1,
      totalPages: 1,
    };
  }

  // 8. Collections & Payments
  else if (path.startsWith('/payments/customer/')) {
    const custId = path.replace('/payments/customer/', '').split('?')[0];
    const custPayments = DEMO_COLLECTIONS.filter((p) => p.customerId === custId);
    responseData = {
      success: true,
      payments: custPayments,
      items: custPayments,
      data: custPayments,
      total: custPayments.length,
      totalCount: custPayments.length,
      page: 1,
      pages: 1,
      pagination: { page: 1, limit: 20, total: custPayments.length, hasMore: false },
    };
  } else if (
    path === '/payments/collections' ||
    path === '/collections' ||
    path === '/payments'
  ) {
    responseData = {
      success: true,
      summary: {
        totalCollected: 60400.00,
        paymentCount: DEMO_COLLECTIONS.length,
        cashCollected: 0.00,
        cashCount: 0,
        nonCashCollected: 60400.00,
        nonCashCount: DEMO_COLLECTIONS.length,
        byMethod: {
          UPI: { count: 2, total: 39400.00 },
          NEFT: { count: 1, total: 21000.00 },
          Cash: { count: 0, total: 0 },
          Cheque: { count: 0, total: 0 },
          Card: { count: 0, total: 0 },
        },
      },
      count: DEMO_COLLECTIONS.length,
      total: DEMO_COLLECTIONS.length,
      page: 1,
      pages: 1,
      payments: DEMO_COLLECTIONS,
      collections: DEMO_COLLECTIONS,
      data: DEMO_COLLECTIONS,
    };
  }

  // 9. Staff & Employees
  else if (path === '/analytics/employees/comparison') {
    responseData = {
      success: true,
      ...DEMO_EMPLOYEE_ANALYTICS.comparison,
    };
  } else if (path === '/analytics/sessions/summary') {
    responseData = {
      success: true,
      ...DEMO_EMPLOYEE_ANALYTICS.sessionSummary,
    };
  } else if (path === '/analytics/activity-log') {
    responseData = {
      success: true,
      ...DEMO_EMPLOYEE_ANALYTICS.activityLog,
    };
  } else if (path.startsWith('/analytics/employees/')) {
    const id = path.replace('/analytics/employees/', '');
    const found = DEMO_EMPLOYEES.find((e) => e._id === id || e.id === id) || DEMO_EMPLOYEES[0];
    const logEntry = DEMO_EMPLOYEE_ANALYTICS.activityLog.log.find((l) => l.employee?.id === found._id || l.employee?.id === found.id) || DEMO_EMPLOYEE_ANALYTICS.activityLog.log[0];
    responseData = {
      success: true,
      employee: found,
      sessionStats: {
        today: { duration: 465, sessionsCount: 1 },
        thisWeek: { duration: 2340, sessionsCount: 5 },
        thisMonth: { duration: 9800, sessionsCount: 22 }
      },
      recentActivity: {
        invoices: (logEntry?.activities?.invoicesCreated || []).map(inv => ({
          invoiceNumber: inv.invoiceNumber,
          customer: { customerName: inv.customer },
          totals: { netTotal: inv.amount },
          createdAt: inv.time,
          invoiceDate: inv.time
        })),
        payments: (logEntry?.activities?.paymentsRecorded || []).map(p => ({
          amount: p.amount,
          paymentMethod: p.method,
          invoiceSnapshot: { invoiceNumber: p.invoiceNumber },
          createdAt: p.time,
          paymentDate: p.time
        }))
      }
    };
  } else if (path === '/analytics/employees') {
    responseData = {
      success: true,
      employees: DEMO_EMPLOYEES,
      count: DEMO_EMPLOYEES.length,
      sessionStats: DEMO_EMPLOYEE_ANALYTICS.sessionSummary.stats,
    };
  } else if (path.startsWith('/employees/')) {
    const id = path.replace('/employees/', '');
    const found = DEMO_EMPLOYEES.find((e) => e._id === id || e.id === id) || DEMO_EMPLOYEES[0];
    responseData = {
      success: true,
      employee: found,
      data: found,
    };
  } else if (path === '/employees') {
    responseData = {
      success: true,
      employees: DEMO_EMPLOYEES,
      users: DEMO_EMPLOYEES,
      total: DEMO_EMPLOYEES.length,
    };
  }

  // 10. Sales Analytics Suite
  else if (path === '/sales-analytics/overview') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.overview,
    };
  } else if (path === '/sales-analytics/monthly') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.monthly,
    };
  } else if (path === '/sales-analytics/daily') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.daily,
    };
  } else if (path === '/sales-analytics/yearly') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.monthly,
    };
  } else if (path === '/sales-analytics/top-products' || path === '/reports/top-products') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.topProducts,
    };
  } else if (path === '/sales-analytics/top-customers' || path === '/reports/top-customers') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.topCustomers,
    };
  } else if (path === '/sales-analytics/payment-trends') {
    responseData = {
      success: true,
      data: DEMO_SALES_ANALYTICS.paymentTrends,
    };
  }

  // 11. Settings & Profile
  else if (path === '/settings' || path === '/admin/profile') {
    responseData = {
      success: true,
      settings: DEMO_ADMIN,
      admin: DEMO_ADMIN,
      firmName: DEMO_ADMIN.firmName,
    };
  }

  // 12. Manual Entries & Operations (strictly isolated per customer ID)
  else if (path.startsWith('/manual-entries/customer/')) {
    const custId = path.replace('/manual-entries/customer/', '').split('?')[0];
    const entries = DEMO_MANUAL_ENTRIES.filter(
      (e) => e.customerId === custId || e.customer?._id === custId || e.customer === custId
    );
    responseData = {
      success: true,
      manualEntries: entries,
      entries,
      data: entries,
      total: entries.length,
      page: 1,
      pages: 1,
    };
  } else if (path.startsWith('/manual-entries/unpaid/')) {
    const custId = path.replace('/manual-entries/unpaid/', '').split('?')[0];
    const entries = DEMO_MANUAL_ENTRIES.filter(
      (e) =>
        (e.customerId === custId || e.customer?._id === custId || e.customer === custId) &&
        (Number(e.amount) || 0) - (Number(e.paidAmount) || 0) > 0
    );
    responseData = {
      success: true,
      manualEntries: entries,
      entries,
      data: entries,
      total: entries.length,
      page: 1,
      pages: 1,
    };
  } else if (path === '/manual-entries' || path === '/entries') {
    responseData = {
      success: true,
      manualEntries: DEMO_MANUAL_ENTRIES,
      entries: DEMO_MANUAL_ENTRIES,
      data: DEMO_MANUAL_ENTRIES,
      total: DEMO_MANUAL_ENTRIES.length,
      page: 1,
      pages: 1,
    };
  }

  // 13. Reports & Intelligence
  else if (path === '/reports/purchases/summary') {
    const allDNs = getSessionDebitNotes().filter((dn) => dn.status === 'ISSUED');
    let dnPaise = 0n;
    for (const dn of allDNs) dnPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
    const completedPaise = toPaiseBigInt(DEMO_PURCHASE_REPORTS.summary.completed.value || 0);
    responseData = {
      success: true,
      data: {
        ...DEMO_PURCHASE_REPORTS.summary,
        debitNotes: { count: allDNs.length, value: fromPaiseBigInt(dnPaise) },
        netCompletedValue: fromPaiseBigInt(completedPaise - dnPaise),
      },
    };
  } else if (path === '/reports/purchases/supplier-wise') {
    const allDNs = getSessionDebitNotes().filter((dn) => dn.status === 'ISSUED');
    const enriched = DEMO_PURCHASE_REPORTS.supplierWise.map((row) => {
      if (row.status !== 'COMPLETED') return { ...row, returnedCount: 0, returnedValue: 0, netValue: row.totalValue };
      const supDNs = allDNs.filter((dn) => dn.supplierId === row.supplierId);
      let retPaise = 0n;
      for (const dn of supDNs) retPaise += toPaiseBigInt(dn.totals?.netTotal || 0);
      const totalPaise = toPaiseBigInt(row.totalValue || 0);
      return {
        ...row,
        returnedCount: supDNs.length,
        returnedValue: fromPaiseBigInt(retPaise),
        netValue: fromPaiseBigInt(totalPaise - retPaise),
      };
    });
    responseData = {
      success: true,
      data: enriched,
    };
  } else if (path === '/reports/purchases/product-wise') {
    responseData = {
      success: true,
      data: DEMO_PURCHASE_REPORTS.productWise,
    };
  } else if (path === '/reports/purchases/status') {
    responseData = {
      success: true,
      data: DEMO_PURCHASE_REPORTS.statusSummary,
    };
  } else if (path === '/reports/purchases/inventory-flow') {
    responseData = {
      success: true,
      data: DEMO_PURCHASE_REPORTS.inventoryFlow,
    };
  } else if (path === '/analytics/inventory/expiry-horizon') {
    responseData = {
      success: true,
      data: DEMO_INVENTORY_INTELLIGENCE.expiryHorizon,
    };
  } else if (path === '/analytics/inventory/velocity') {
    responseData = {
      success: true,
      data: DEMO_INVENTORY_INTELLIGENCE.velocity,
    };
  } else if (path === '/analytics/inventory/stock-risk') {
    responseData = {
      success: true,
      data: DEMO_INVENTORY_INTELLIGENCE.stockRisk,
    };
  } else if (path === '/analytics/inventory/procurement') {
    responseData = {
      success: true,
      data: DEMO_INVENTORY_INTELLIGENCE.procurement,
    };
  } else if (path === '/inventory/ledger' || path === '/stock-movements' || path.startsWith('/stock-movements')) {
    if (path === '/stock-movements/export') {
      return {
        data: new Blob(['Date,Type,Voucher #,Product,Batch,Quantity,Valuation,Operator\n2026-03-24,Sale Out,INV-2026-001,Dolo 650mg,DL-2026-A1,-50,1425.00,Rajesh Sharma\n'], { type: 'text/csv' }),
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'text/csv' },
        config,
      };
    }
    const params = config.params || {};
    const enriched = DEMO_STOCK_MOVEMENTS.map((m) => {
      let voucher = null;
      if (m.invoiceId) {
        const inv = DEMO_INVOICES.find((i) => i._id === m.invoiceId);
        voucher = {
          kind: 'invoice',
          id: m.invoiceId,
          number: inv?.invoiceNumber || m.referenceNumber || 'INV-2026-001',
          partyName: inv?.customerName || '',
          url: `/invoices/${m.invoiceId}`
        };
      } else if (m.purchaseId) {
        const p = DEMO_PURCHASES.find((x) => x._id === m.purchaseId);
        voucher = {
          kind: 'purchase',
          id: m.purchaseId,
          number: p?.purchaseNumber || m.referenceNumber || 'PO-2026-042',
          partyName: p?.supplierId?.name || '',
          url: `/purchases/${m.purchaseId}`
        };
      } else if (m.debitNoteId) {
        const dn = getSessionDebitNotes().find((x) => x._id === m.debitNoteId);
        voucher = {
          kind: 'debit_note',
          id: m.debitNoteId,
          number: dn?.debitNoteNumber || m.referenceNumber || 'DN-2025-26-0001',
          partyName: dn?.supplier?.name || '',
          url: `/debit-notes/${m.debitNoteId}`
        };
      } else if (m.creditNoteId) {
        const cn = getSessionCreditNotes().find((x) => x._id === m.creditNoteId);
        voucher = {
          kind: 'credit_note',
          id: m.creditNoteId,
          number: cn?.creditNoteNumber || m.referenceNumber || 'CN-2025-26-0001',
          partyName: cn?.customer?.customerName || '',
          url: `/credit-notes/${m.creditNoteId}`
        };
      }
      return { ...m, voucher };
    });

    let list = enriched;
    if (params.type) {
      list = list.filter((m) => m.type === params.type);
    }
    if (params.productId) {
      list = list.filter((m) => m.productId === params.productId);
    }
    if (params.batchId) {
      list = list.filter((m) => m.batchNumber?.toLowerCase().includes(params.batchId.toLowerCase()));
    }

    let finalList = list;
    const totalMovements = list.length;
    if (params.groupBy === 'voucher') {
      const buckets = new Map();
      for (const m of list) {
        const key = m.voucher ? `${m.type}|${m.voucher.kind}|${m.voucher.id}` : `SINGLE|${m._id}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(m);
      }
      finalList = Array.from(buckets.entries()).map(([key, items]) => {
        if (items.length === 1) return { ...items[0], isGroup: false, lineCount: 1 };
        const first = items[0];
        let totalQty = 0;
        let totalValPaise = 0n;
        const preview = [];
        for (const it of items) {
          totalQty += Math.abs(it.quantity || 0);
          totalValPaise += toPaiseBigInt(it.totalValue ?? Math.abs((it.quantity || 0) * (it.rate || 0)));
          const name = it.product?.productName || it.productName;
          if (name && preview.length < 3 && !preview.includes(name)) preview.push(name);
        }
        return {
          ...first,
          _id: `grp_${key}`,
          groupKey: key,
          isGroup: true,
          lineCount: items.length,
          uniqueProductCount: new Set(items.map((x) => x.productId || x.productName)).size,
          productPreview: preview,
          batchedCount: items.filter((x) => x.batch?.batchNo || x.batchNumber).length,
          quantity: totalQty,
          totalValue: fromPaiseBigInt(totalValPaise),
          items
        };
      });
    }

    responseData = {
      success: true,
      groupBy: params.groupBy === 'voucher' ? 'voucher' : 'none',
      movements: finalList,
      data: finalList,
      total: finalList.length,
      pagination: {
        total: finalList.length,
        totalMovements,
        page: 1,
        limit: 20,
        pages: 1,
        hasMore: false,
      },
    };
  }

  // 14. Outstanding & Ageing Khata Reports
  else if (path === '/reports/credit-stats') {
    responseData = {
      success: true,
      stats: DEMO_CREDIT_STATS,
    };
  } else if (path === '/reports/recent-payments') {
    responseData = {
      success: true,
      payments: DEMO_COLLECTIONS.map((c) => ({
        _id: c._id,
        paymentNumber: c.paymentNumber,
        amount: c.amount,
        paymentDate: c.paymentDate,
        paymentMethod: c.paymentMethod,
        customer: { _id: c.customerId, name: c.customerName },
        invoice: { invoiceNumber: c.invoiceNumber },
      })),
    };
  } else if (path === '/reports/outstanding') {
    const outstandingList = DEMO_CUSTOMERS.filter((c) => c.outstandingBalance > 0);
    responseData = {
      success: true,
      summary: {
        totalOutstanding: 148220.00,
        overdueAmount: 38400.00,
        customersWithDues: outstandingList.length,
        totalOverdueCount: 1,
      },
      customers: outstandingList,
      data: outstandingList,
      pagination: {
        page: 1,
        limit: 20,
        total: outstandingList.length,
        pages: 1,
      },
      hasMore: false,
    };
  } else if (path === '/reports/ageing') {
    const overdueInvoices = DEMO_INVOICES.filter((inv) => inv.remainingAmount > 0).map((inv) => ({
      ...inv,
      overdueDays: Math.max(
        0,
        Math.floor((new Date('2026-03-25').getTime() - new Date(inv.dueDate).getTime()) / (1000 * 60 * 60 * 24))
      ),
      bucket: inv.remainingAmount > 35000 ? 'overdue30' : 'current',
    }));

    responseData = {
      success: true,
      summary: {
        totalAmount: 148220.00,
        totalCount: overdueInvoices.length,
        currentAmount: 85200.00,
        overdueAmount: 63020.00,
      },
      buckets: {
        current: { amount: 85200.0, count: 2 },
        overdue30: { amount: 38400.0, count: 1 },
        overdue60: { amount: 24620.0, count: 1 },
        overdue90: { amount: 0, count: 0 },
        days30: { amount: 38400.0, count: 1 },
        days60: { amount: 24620.0, count: 1 },
        days90: { amount: 0, count: 0 },
      },
      invoices: overdueInvoices,
      data: {
        current: 85200.0,
        days30: 38400.0,
        days60: 24620.0,
        days90Plus: 0.0,
        total: 148220.0,
      },
      pagination: {
        page: 1,
        limit: 20,
        total: overdueInvoices.length,
        pages: 1,
      },
      hasMore: false,
    };
  }

  // 15. Miscellaneous
  else if (path === '/notes') {
    responseData = {
      success: true,
      notes: [
        {
          _id: 'note_1',
          title: 'Monthly Stock & Batch Audit',
          content: 'Physical verification of all antibiotic batches scheduled for 31st March.',
          category: 'operations',
          createdAt: '2026-03-20T10:00:00.000Z',
        },
      ],
    };
  } else if (path === '/credit-notes/stats') {
    const allCNs = getSessionCreditNotes();
    const issuedCNs = allCNs.filter((cn) => cn.status !== 'CANCELLED');
    const cancelledCNs = allCNs.filter((cn) => cn.status === 'CANCELLED');
    let totalPaise = 0n;
    let totalTaxablePaise = 0n;
    let totalGstPaise = 0n;
    for (const cn of issuedCNs) {
      totalPaise += toPaiseBigInt(cn.totals?.netTotal || 0);
      totalTaxablePaise += toPaiseBigInt(cn.totals?.totalTaxable || 0);
      totalGstPaise += toPaiseBigInt(cn.totals?.totalGST || 0);
    }
    responseData = {
      success: true,
      stats: {
        issuedCount: issuedCNs.length,
        cancelledCount: cancelledCNs.length,
        totalCount: allCNs.length,
        todayCount: 0,
        thisMonthCount: issuedCNs.length,
        totalCreditedValue: fromPaiseBigInt(totalPaise),
        totalTaxableCredited: fromPaiseBigInt(totalTaxablePaise),
        totalGstCredited: fromPaiseBigInt(totalGstPaise),
        totalGstReversed: fromPaiseBigInt(totalGstPaise),
      },
    };
  } else if (path === '/credit-notes/export') {
    const params = config.params || {};
    const fmt = String(params.format || 'csv').toLowerCase();
    let list = [...getSessionCreditNotes()];
    if (params.status && params.status !== 'all') {
      list = list.filter((cn) => (cn.status || 'ISSUED') === params.status);
    }
    if (params.startDate) {
      list = list.filter((cn) => toISTDateYMD(cn.creditNoteDate || cn.createdAt) >= String(params.startDate));
    }
    if (params.endDate) {
      list = list.filter((cn) => toISTDateYMD(cn.creditNoteDate || cn.createdAt) <= String(params.endDate));
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (cn) =>
          (cn.creditNoteNumber || '').toLowerCase().includes(q) ||
          (cn.invoiceNumber || '').toLowerCase().includes(q) ||
          (cn.customer?.customerName || cn.customer?.name || '').toLowerCase().includes(q)
      );
    }
    if (fmt === 'pdf') {
      responseData = new Blob([DEMO_VALID_PDF_BYTES], { type: 'application/pdf' });
    } else {
      const header = '"Credit Note #","Date","FY","Invoice #","Customer Name","Taxable Amt","GST Amt","Net Credit Total","Status"';
      const rows = list.map((cn) =>
        [
          cn.creditNoteNumber,
          toISTDateYMD(cn.creditNoteDate || cn.createdAt),
          cn.financialYear || '2025-26',
          cn.invoiceNumber || '-',
          cn.customer?.customerName || cn.customer?.name || 'Customer',
          (Number(cn.totals?.totalTaxable) || 0).toFixed(2),
          (Number(cn.totals?.totalGST) || 0).toFixed(2),
          (Number(cn.totals?.netTotal) || 0).toFixed(2),
          cn.status || 'ISSUED'
        ]
          .map((c) => `"${String(c).replace(/"/g, '""')}"`)
          .join(',')
      );
      responseData = new Blob([`\uFEFF${header}\r\n${rows.join('\r\n')}\r\n`], {
        type: 'text/csv;charset=utf-8'
      });
    }
  } else if (path.match(/^\/credit-notes\/[^/]+\/pdf$/)) {
    responseData = new Blob([DEMO_VALID_PDF_BYTES], { type: 'application/pdf' });
  } else if (path.startsWith('/credit-notes/invoice/')) {
    const invoiceId = path.replace('/credit-notes/invoice/', '').split('?')[0];
    const list = getSessionCreditNotes().filter((cn) => (cn.invoiceId || cn.invoice?._id || cn.invoice) === invoiceId);
    const returnSummary = {};
    let activeCount = 0;
    let activeRawNetPaise = 0n;
    let activeRoundedNetPaise = 0n;
    for (const cn of list) {
      if (cn.status === 'CANCELLED') continue;
      activeCount++;
      const cnNetPaise = toPaiseBigInt(cn.totals?.netTotal ?? 0);
      const cnRawPaise =
        cn.totals?.rawNetTotal !== undefined && cn.totals?.rawNetTotal !== null
          ? toPaiseBigInt(cn.totals.rawNetTotal)
          : cnNetPaise;
      activeRoundedNetPaise += cnNetPaise;
      activeRawNetPaise += cnRawPaise;
      for (const item of cn.items || []) {
        const key = item.invoiceItemId ? String(item.invoiceItemId) : String(item.productId || item.product?._id || item.product);
        if (!returnSummary[key]) {
          returnSummary[key] = {
            productName: item.productName,
            totalReturned: 0,
            freeReturned: 0,
            returnedByBatch: {},
            returnedPaise: {
              subtotal: 0,
              discount: 0,
              taxable: 0,
              gst: 0,
              cgst: 0,
              sgst: 0,
              igst: 0,
              total: 0
            }
          };
        }
        const paidQty = Number(item.quantityReturned) || 0;
        const freeQty = Number(item.freeQuantityReturned) || 0;
        returnSummary[key].totalReturned += paidQty;
        returnSummary[key].freeReturned += freeQty;

        const baseAmt =
          item.baseAmount !== undefined && item.baseAmount !== null && Number(item.baseAmount) > 0
            ? Number(item.baseAmount)
            : (Number(item.taxableAmount) || 0) + (Number(item.discountAmount) || 0);
        const rp = returnSummary[key].returnedPaise;
        rp.subtotal = fromPaiseBigInt(toPaiseBigInt(rp.subtotal) + toPaiseBigInt(baseAmt));
        rp.discount = fromPaiseBigInt(toPaiseBigInt(rp.discount) + toPaiseBigInt(item.discountAmount || 0));
        rp.taxable = fromPaiseBigInt(toPaiseBigInt(rp.taxable) + toPaiseBigInt(item.taxableAmount || 0));
        rp.gst = fromPaiseBigInt(toPaiseBigInt(rp.gst) + toPaiseBigInt(item.gstAmount || 0));
        rp.cgst = fromPaiseBigInt(toPaiseBigInt(rp.cgst) + toPaiseBigInt(item.cgstAmount || 0));
        rp.sgst = fromPaiseBigInt(toPaiseBigInt(rp.sgst) + toPaiseBigInt(item.sgstAmount || 0));
        rp.igst = fromPaiseBigInt(toPaiseBigInt(rp.igst) + toPaiseBigInt(item.igstAmount || 0));
        rp.total = fromPaiseBigInt(toPaiseBigInt(rp.total) + toPaiseBigInt(item.totalAmount ?? item.total ?? 0));
      }
    }
    responseData = {
      success: true,
      count: list.length,
      activeCount,
      activeCreditNoteTotal: fromPaiseBigInt(activeRoundedNetPaise),
      invoiceReturnTotals: {
        activeRawNetTotal: fromPaiseBigInt(activeRawNetPaise),
        activeNetTotal: fromPaiseBigInt(activeRoundedNetPaise)
      },
      creditNotes: list,
      returnSummary,
    };
  } else if (path.startsWith('/credit-notes/customer/')) {
    const custId = path.replace('/credit-notes/customer/', '').split('?')[0];
    const list = getSessionCreditNotes().filter((cn) => (cn.customer?._id || cn.customer) === custId);
    responseData = {
      success: true,
      items: list,
      creditNotes: list,
      count: list.length,
      pagination: { page: 1, limit: 20, total: list.length, pages: 1, hasMore: false },
    };
  } else if (path.startsWith('/credit-notes/')) {
    const cnId = path.replace('/credit-notes/', '').split('?')[0];
    const found = getSessionCreditNotes().find((cn) => cn._id === cnId);
    responseData = {
      success: Boolean(found),
      creditNote: found || null,
    };
  } else if (path === '/credits' || path === '/credit-notes') {
    const params = config.params || {};
    let list = [...getSessionCreditNotes()];
    if (params.status && params.status !== 'all') {
      list = list.filter((cn) => (cn.status || 'ISSUED') === params.status);
    }
    if (params.customerId) {
      list = list.filter((cn) => (cn.customer?._id || cn.customer) === params.customerId);
    }
    if (params.startDate) {
      list = list.filter((cn) => toISTDateYMD(cn.creditNoteDate || cn.createdAt) >= String(params.startDate));
    }
    if (params.endDate) {
      list = list.filter((cn) => toISTDateYMD(cn.creditNoteDate || cn.createdAt) <= String(params.endDate));
    }
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (cn) =>
          (cn.creditNoteNumber || '').toLowerCase().includes(q) ||
          (cn.invoiceNumber || '').toLowerCase().includes(q) ||
          (cn.customer?.customerName || cn.customer?.name || '').toLowerCase().includes(q) ||
          (cn.reason || '').toLowerCase().includes(q)
      );
    }
    responseData = {
      success: true,
      creditNotes: list,
      data: list,
      total: list.length,
      page: 1,
      pages: 1,
    };
  } else if (path === '/activity-logs' || path === '/admin/activity-logs') {
    responseData = {
      success: true,
      logs: DEMO_DASHBOARD_STATS.recentActivity,
    };
  } else if (path === '/referrals' || path === '/referral') {
    responseData = {
      success: true,
      stats: { totalReferrals: 3, rewardedCredits: 1500 },
    };
  }

  // Fallback for any other unhandled GET routes: return safe empty structure
  else {
    responseData = {
      success: true,
      data: [],
    };
  }

  return {
    data: responseData,
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    config,
    request: {},
  };
};
