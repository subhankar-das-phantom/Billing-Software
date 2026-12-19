/**
 * Automated Verification Script for Invoice Sharing Infrastructure
 * Tests:
 * 1. Cryptographic token generation (256-bit entropy)
 * 2. SHA-256 token hashing for fast lookup
 * 3. AES-256-GCM authenticated encryption & authTag validation
 * 4. Safe key rotation and corrupted payload recovery
 * 5. Public invoice serializer data minimization (verifying 0 internal fields/IDs leaked)
 * 6. Conditional distributor payment information (only when enabled)
 * 7. Concurrency protection schema validation (partial unique index on { tenantId, resourceType, resourceId } where revokedAt is null)
 */

import path from 'path';
require('dotenv').config({ path: path.join(__dirname, '../.env') });
import mongoose from 'mongoose';
import { generateRawToken, hashToken, encryptToken, decryptToken } from '../utils/shareCrypto';
import { serializePublicInvoice, adaptPublicDTOToPDFInvoice } from '../utils/serializers/publicInvoiceSerializer';
import Share from '../models/Share';

async function runTests() {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🧪 RUNNING INVOICE SHARING AUTOMATED VERIFICATION SUITE');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      if (detail) console.error(`     Detail: ${detail}`);
      failed++;
    }
  }

  // ─── Test 1: Crypto Token Generation ──────────────────────────────────────
  console.log('🔹 1. Cryptographic Token Generation & Entropy');
  const token1 = generateRawToken();
  const token2 = generateRawToken();
  assert(token1.length >= 40, 'Raw token has sufficient length (> 40 chars base64url)');
  assert(token1 !== token2, 'Consecutive tokens are uniquely random');
  assert(/^[a-zA-Z0-9_-]+$/.test(token1), 'Token is URL-safe base64url without % encoding');

  // ─── Test 2: SHA-256 Hash Generation ───────────────────────────────────────
  console.log('\n🔹 2. SHA-256 Token Lookup Hashing');
  const hash1 = hashToken(token1);
  const hash1Repeat = hashToken(token1);
  const hash2 = hashToken(token2);
  assert(hash1.length === 64, 'SHA-256 hash produces 64-character hex string');
  assert(hash1 === hash1Repeat, 'Hash is deterministic for identical raw token');
  assert(hash1 !== hash2, 'Different tokens produce distinct hashes');

  // ─── Test 3: AES-256-GCM Authenticated Encryption & Decryption ────────────
  console.log('\n🔹 3. AES-256-GCM Encryption, AuthTag & Decryption');
  const encryptedPayload = encryptToken(token1);
  assert(encryptedPayload !== token1, 'Encrypted token does not contain plaintext raw token');
  const parts = encryptedPayload.split(':');
  assert(parts.length === 3, 'Payload contains iv:authTag:ciphertext format');
  assert(parts[0].length === 24, 'IV is 12 bytes (24 hex characters)');
  assert(parts[1].length === 32, 'AuthTag is 16 bytes (32 hex characters)');

  const decrypted = decryptToken(encryptedPayload);
  assert(decrypted === token1, 'Decrypted token matches original raw token exactly');

  // ─── Test 4: Decryption Failure & Key Rotation Safe Fallback ───────────────
  console.log('\n🔹 4. Key Rotation & Corrupted Payload Safe Recovery');
  // Corrupt the ciphertext
  const corruptedPayload = `${parts[0]}:${parts[1]}:bad0000000deadbeef`;
  const safeDecryptionAttempt = decryptToken(corruptedPayload);
  assert(safeDecryptionAttempt === null, 'Corrupted payload fails safely by returning null without crashing');

  // Corrupt the auth tag
  const tamperedAuthTagPayload = `${parts[0]}:00000000000000000000000000000000:${parts[2]}`;
  const tamperedDecryptionAttempt = decryptToken(tamperedAuthTagPayload);
  assert(tamperedDecryptionAttempt === null, 'Tampered authentication tag fails safely by returning null');

  // Invalid payload format
  assert(decryptToken('not-a-valid-payload') === null, 'Malformed payload returns null safely');

  // ─── Test 5: Public Invoice Serializer (Data Minimization) ─────────────────
  console.log('\n🔹 5. Public Invoice Serializer & Data Sanitization');
  const mockInternalInvoice = {
    _id: new mongoose.Types.ObjectId(),
    tenantId: new mongoose.Types.ObjectId(),
    invoiceNumber: 'INV-2026-9999',
    invoiceDate: new Date('2026-09-26T10:00:00Z'),
    paymentType: 'Credit',
    status: 'Created',
    internalSecretKey: 'SECRET_TENANT_LEAK_TEST',
    purchaseMargin: 35.5,
    customer: {
      _id: new mongoose.Types.ObjectId(),
      customerName: 'Metro Pharmacy Ltd',
      address: '77 Healthcare Ave, Mumbai',
      phone: '9876543210',
      gstin: '27AAAAA1234A1Z5',
      dlNo: 'DL-2026-001',
      creditLimit: 500000,
      internalNotes: 'VIP Customer'
    },
    items: [
      {
        _id: new mongoose.Types.ObjectId(),
        product: {
          _id: new mongoose.Types.ObjectId(),
          productName: 'Paracetamol 650mg',
          hsnCode: '300490',
          pack: '10x10',
          batchNo: 'B-2026-A',
          expiryDate: new Date('2027-12-31'),
          newMRP: 35.0,
          purchaseRate: 15.0 // Internal confidential cost
        },
        quantitySold: 20,
        freeQuantity: 2,
        batchAllocations: [
          {
            batchId: new mongoose.Types.ObjectId(),
            batchNo: 'B-2026-A',
            quantity: 15,
            expiryDate: new Date('2027-12-31'),
            internalCost: 12.0
          },
          {
            batchId: new mongoose.Types.ObjectId(),
            batchNo: 'B-2026-B',
            quantity: 5,
            expiryDate: new Date('2028-06-30'),
            internalCost: 12.5
          }
        ],
        ratePerUnit: 25.0,
        schemeDiscount: 5.0,
        taxableAmount: 475.0,
        cgstAmount: 28.5,
        sgstAmount: 28.5,
        totalAmount: 532.0
      }
    ],
    totals: {
      baseAmount: 500.0,
      totalDiscount: 25.0,
      totalTaxable: 475.0,
      totalCGST: 28.5,
      totalSGST: 28.5,
      roundOff: 0.0,
      netTotal: 532.0,
      amountInWords: 'Rupees Five Hundred Thirty Two Only'
    },
    paidAmount: 200.0
  };

  const mockDistributorWithoutPayment = {
    firmName: 'BHARAT ENTERPRISES',
    firmAddress: '123 Market Street, Mumbai',
    firmPhone: '9876543210',
    firmGSTIN: '27BBBBB1234B1Z5',
    firmDL: 'DL-DIST-001',
    paymentInformation: {
      enabled: false,
      upiId: 'distributor@upi',
      accountNumber: '1234567890'
    }
  };

  const serialized1 = serializePublicInvoice(mockInternalInvoice, mockDistributorWithoutPayment, token1);

  // Assertions on public DTO
  assert((serialized1 as any)._id === undefined, 'Internal invoice _id is strictly omitted from public DTO');
  assert((serialized1 as any).tenantId === undefined, 'tenantId is strictly omitted from public DTO');
  assert((serialized1 as any).internalSecretKey === undefined, 'Internal document attributes are stripped');
  assert((serialized1 as any).purchaseMargin === undefined, 'Purchase margins are stripped');
  assert((serialized1.customer as any)._id === undefined, 'Customer _id is strictly omitted');
  assert((serialized1.customer as any).creditLimit === undefined, 'Internal customer credit limits are stripped');
  assert((serialized1.items[0] as any)._id === undefined, 'Item _id is strictly omitted');
  assert((serialized1.items[0] as any).purchaseRate === undefined, 'Item internal purchase costs are stripped');
  assert(serialized1.invoiceNumber === 'INV-2026-9999', 'Customer-visible invoice number is present');
  assert(serialized1.customer.customerName === 'Metro Pharmacy Ltd', 'Customer name is present');
  assert(serialized1.items[0].productName === 'Paracetamol 650mg', 'Item product name is present');
  assert(serialized1.items[0].batchAllocations?.length === 2, 'Batch allocations are sanitized and included');
  assert((serialized1.items[0].batchAllocations?.[0] as any)?.batchId === undefined, 'Internal batchId is strictly omitted');
  assert((serialized1.items[0].batchAllocations?.[0] as any)?.internalCost === undefined, 'Internal batch costs are strictly omitted');
  assert(serialized1.items[0].batchAllocations?.[0]?.batchNo === 'B-2026-A', 'Customer-visible batch number is present');
  assert(serialized1.items[0].batchAllocations?.[0]?.quantity === 15, 'Batch allocation quantity is accurate');
  assert(serialized1.items[0].netRate > 0, 'Item net rate is calculated');
  assert(serialized1.paidAmount === 200.0, 'Paid amount is accurate');
  assert(serialized1.dueAmount === 332.0, 'Due amount is accurately calculated (532 - 200 = 332)');
  assert(serialized1.downloadPdfUrl === `/api/public/shares/${token1}/pdf`, 'Download PDF route uses token');
  assert(serialized1.distributor.paymentInformation === undefined, 'Payment info is omitted when enabled is false');

  // ─── Test 6: Conditional Distributor Payment Information ──────────────────
  console.log('\n🔹 6. Conditional Payment Information Exposure');
  const mockDistributorWithPayment = {
    ...mockDistributorWithoutPayment,
    paymentInformation: {
      enabled: true,
      upiId: 'distributor@okhdfcbank',
      accountNumber: '998877665544',
      ifscCode: 'HDFC0001234',
      bankName: 'HDFC Bank'
    }
  };

  const serialized2 = serializePublicInvoice(mockInternalInvoice, mockDistributorWithPayment, token1);
  assert(serialized2.distributor.paymentInformation !== undefined, 'Payment information is included when enabled is true');
  assert(serialized2.distributor.paymentInformation?.upiId === 'distributor@okhdfcbank', 'UPI ID matches');
  assert(serialized2.distributor.paymentInformation?.accountNumber === '998877665544', 'Bank account matches');

  // ─── Test 7: Model Index & Concurrency Guard Validation ────────────────────
  console.log('\n🔹 7. Share Model Indexes & Concurrency Guard');
  const indexes = Share.schema.indexes();
  const tokenHashIndex = indexes.find((idx: any) => idx[0].tokenHash !== undefined);
  assert(tokenHashIndex !== undefined, 'tokenHash index is defined on Share schema');
  assert(tokenHashIndex?.[1]?.unique === true, 'tokenHash has unique: true constraint');

  const concurrencyPartialIndex = indexes.find(
    (idx: any) =>
      idx[0].tenantId === 1 &&
      idx[0].resourceType === 1 &&
      idx[0].resourceId === 1 &&
      idx[1]?.partialFilterExpression?.revokedAt === null
  );
  assert(concurrencyPartialIndex !== undefined, 'Partial unique index on { tenantId, resourceType, resourceId } exists for revokedAt: null');
  assert(concurrencyPartialIndex?.[1]?.unique === true, 'Partial index has unique: true constraint (atomic concurrency guard)');

  // ─── Test 8: Public Invoice Rounding & Financial Parity Invariants ────────
  console.log('\n🔹 8. Public Invoice Rounding & Financial Parity Invariants');

  const baseDistributor = {
    firmName: 'TEST PHARMA DISTRIBUTOR',
    firmAddress: '123 Market Street'
  };

  // Case 8.1: Exact integer (1000.00 -> final = 1000, roundOff = 0)
  const invExact = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-1',
      status: 'Created',
      paidAmount: 0,
      totals: { netTotal: 1000.0 }
    },
    baseDistributor,
    token1
  );
  assert(invExact.totals.netTotal === 1000.0, 'Case 8.1: netTotal preserves raw 1000.00');
  assert(invExact.totals.finalTotal === 1000.0, 'Case 8.1: finalTotal is 1000.00');
  assert(invExact.totals.roundOff === 0.0, 'Case 8.1: roundOff is 0.00 for integer net');
  assert(invExact.dueAmount === 1000.0, 'Case 8.1: dueAmount equals finalTotal (1000.00)');

  // Case 8.2: Positive round-off (999.52 -> final = 1000, roundOff = +0.48)
  const invPositive = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-2',
      status: 'Created',
      paidAmount: 0,
      totals: { netTotal: 999.52 }
    },
    baseDistributor,
    token1
  );
  assert(invPositive.totals.netTotal === 999.52, 'Case 8.2: netTotal preserves raw 999.52');
  assert(invPositive.totals.finalTotal === 1000.0, 'Case 8.2: finalTotal rounded to 1000.00 (Math.round)');
  assert(invPositive.totals.roundOff === 0.48, 'Case 8.2: roundOff is +0.48 (1000 - 999.52)');
  assert(invPositive.dueAmount === 1000.0, 'Case 8.2: dueAmount equals rounded finalTotal (1000.00)');

  // Case 8.3: Negative round-off (999.47 -> final = 999, roundOff = -0.47)
  const invNegative = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-3',
      status: 'Created',
      paidAmount: 0,
      totals: { netTotal: 999.47 }
    },
    baseDistributor,
    token1
  );
  assert(invNegative.totals.netTotal === 999.47, 'Case 8.3: netTotal preserves raw 999.47');
  assert(invNegative.totals.finalTotal === 999.0, 'Case 8.3: finalTotal rounded to 999.00 (Math.round)');
  assert(invNegative.totals.roundOff === -0.47, 'Case 8.3: roundOff is -0.47 (999 - 999.47)');
  assert(invNegative.dueAmount === 999.0, 'Case 8.3: dueAmount equals rounded finalTotal (999.00)');

  // Case 8.4: Paid invoice with rounding (999.47, paid = 200 -> final = 999, due = 799)
  const invPaid = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-4',
      status: 'Created',
      paidAmount: 200.0,
      totals: { netTotal: 999.47 }
    },
    baseDistributor,
    token1
  );
  assert(invPaid.totals.finalTotal === 999.0, 'Case 8.4: finalTotal is 999.00');
  assert(invPaid.dueAmount === 799.0, 'Case 8.4: dueAmount is accurately computed from finalTotal (999 - 200 = 799)');

  // Case 8.5: Cancelled invoice (due = 0)
  const invCancelled = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-5',
      status: 'Cancelled',
      paidAmount: 0,
      totals: { netTotal: 999.47 }
    },
    baseDistributor,
    token1
  );
  assert(invCancelled.dueAmount === 0, 'Case 8.5: Cancelled invoice dueAmount is strictly 0');

  // Case 8.6: DTO and PDF Adapter agreement on finalTotal and roundOff
  const { invoice: pdfAdaptedInv } = adaptPublicDTOToPDFInvoice(invNegative);
  assert(pdfAdaptedInv.totals.netTotal === 999.0, 'Case 8.6: PDF adapter maps netTotal to finalTotal (999.00)');
  assert(pdfAdaptedInv.totals.roundOff === -0.47, 'Case 8.6: PDF adapter preserves roundOff (-0.47)');
  assert(Boolean(invNegative.totals.amountInWords && invNegative.totals.amountInWords.length > 0), 'Case 8.6: Amount in words is populated for finalTotal');

  // Case 8.7: Stored amountInWords is preserved verbatim
  const invStoredWords = serializePublicInvoice(
    {
      invoiceNumber: 'INV-ROUND-7',
      status: 'Created',
      paidAmount: 0,
      totals: { netTotal: 999.47, amountInWords: 'Custom Stored Words Only' }
    },
    baseDistributor,
    token1
  );
  assert(invStoredWords.totals.amountInWords === 'Custom Stored Words Only', 'Case 8.7: Stored amountInWords is preserved verbatim');

  // Case 8.8: Inter-state IGST invoice public serializer + PDF adapter parity
  const invIGST = serializePublicInvoice(
    {
      invoiceNumber: 'INV-IGST-1',
      status: 'Created',
      isIGST: true,
      paidAmount: 100,
      items: [
        {
          product: { productName: 'IGST Test Item', gstPercentage: 5 },
          quantitySold: 2,
          ratePerUnit: 100,
          taxableAmount: 200,
          gstAmount: 10,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 10,
          totalAmount: 210
        }
      ],
      totals: {
        baseAmount: 200,
        totalDiscount: 0,
        totalTaxable: 200,
        totalGST: 10,
        totalCGST: 0,
        totalSGST: 0,
        totalIGST: 10,
        netTotal: 210
      }
    },
    baseDistributor,
    token1
  );
  assert(invIGST.isIGST === true, 'Case 8.8: Public DTO preserves isIGST: true');
  assert(invIGST.totals.totalCGST === 0 && invIGST.totals.totalSGST === 0, 'Case 8.8: IGST invoice sets totalCGST and totalSGST to 0');
  assert(invIGST.totals.totalIGST === 10, 'Case 8.8: IGST invoice preserves full 5% tax (10.00) on totalIGST');
  assert(invIGST.items[0].igstAmount === 10 && invIGST.items[0].cgstAmount === 0 && invIGST.items[0].sgstAmount === 0, 'Case 8.8: Item igstAmount is 10 and CGST/SGST are 0');
  assert(invIGST.dueAmount === 110, 'Case 8.8: IGST invoice dueAmount computed cleanly (210 - 100 = 110)');

  const { invoice: pdfIGSTInv } = adaptPublicDTOToPDFInvoice(invIGST);
  assert(pdfIGSTInv.isIGST === true && pdfIGSTInv.totals.totalIGST === 10, 'Case 8.8: PDF adapter propagates isIGST and totalIGST');

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📊 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
