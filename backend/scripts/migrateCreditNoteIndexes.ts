/**
 * Production-Safe Index Migration & Legacy Backfill Script for Credit Notes v2.3 & StockMovements
 *
 * 1. Backfills missing `creditNoteDate` (= `createdAt`) and `status` (= `'ISSUED'`) on legacy CreditNote docs
 *    so ESR compound sorts `{ creditNoteDate: -1, _id: -1 }` run as pure IXSCAN with zero blocking SORT.
 * 2. Drops obsolete / superseded legacy indexes before ensuring clean ESR + partial unique indexes on:
 *    - CreditNote (`uniq_cn_tenant_number`, `uniq_cn_tenant_create_req_id`, ESR date/status/invoice/customer)
 *    - Invoice (`tenantId_1_invoiceDate_-1__id_-1`, fixed `$in` partial ledger index)
 *    - StockMovement (ESR `_id: -1` compound indexes + partial `creditNoteId`/`debitNoteId`/`sourceMovementId`)
 *    - DocumentSequence (`uniq_doc_seq_tenant_type_fy`)
 *
 * Usage:
 *   npx tsx scripts/migrateCreditNoteIndexes.ts --confirm
 */

require('dotenv').config();
import mongoose from 'mongoose';
import DocumentSequence from '../models/DocumentSequence';
import StockMovement from '../models/StockMovement';

const CreditNote = require('../models/CreditNote');
const Invoice = require('../models/Invoice');

async function main() {
  if (!process.argv.slice(2).includes('--confirm')) {
    console.error('❌ Refusing to run migrateCreditNoteIndexes.ts without --confirm flag.');
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('❌ MONGODB_URI is not defined in backend/.env');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('✅ Connected to MongoDB');

  try {
    // 1. Idempotent backfill for legacy CreditNote docs lacking creditNoteDate or status
    const dateBackfill = await CreditNote.updateMany(
      { $or: [{ creditNoteDate: { $exists: false } }, { creditNoteDate: null }] },
      [{ $set: { creditNoteDate: { $ifNull: ['$createdAt', '$$NOW'] } } }],
      { updatePipeline: true }
    );
    const statusBackfill = await CreditNote.updateMany(
      { $or: [{ status: { $exists: false } }, { status: null }] },
      { $set: { status: 'ISSUED' } }
    );
    console.log(
      `🔄 Legacy CreditNote backfill complete: creditNoteDate=${dateBackfill.modifiedCount}, status=${statusBackfill.modifiedCount}`
    );

    const targets: Array<{ label: string; model: any; legacyDropNames?: string[] }> = [
      {
        label: 'CreditNote',
        model: CreditNote,
        legacyDropNames: [
          'creditNoteNumber_1',
          'invoiceId_1',
          'customer._id_1',
          'createdAt_-1',
          'tenantId_1',
          'tenantId_1_customer_1',
          'customer._id_1_createdAt_1',
          'customer._id_1_createdAt_-1',
          'tenantId_1_creditNoteNumber_1',
          'tenantId_1_invoiceId_1',
          'tenantId_1_customer._id_1_createdAt_-1'
        ]
      },
      {
        label: 'Invoice',
        model: Invoice,
        legacyDropNames: ['tenantId_1_customer._id_1_invoiceDate_-1']
      },
      { label: 'DocumentSequence', model: DocumentSequence },
      {
        label: 'StockMovement',
        model: StockMovement,
        legacyDropNames: [
          'tenantId_1_creditNoteId_1',
          'tenantId_1_createdAt_-1',
          'tenantId_1_productId_1_createdAt_-1',
          'tenantId_1_batchId_1_createdAt_-1',
          'tenantId_1_type_1_createdAt_-1'
        ]
      }
    ];

    for (const { label, model, legacyDropNames } of targets) {
      console.log(`\n📋 Ensuring ${label} indexes...`);

      if (legacyDropNames && legacyDropNames.length > 0) {
        let existingNames = new Set<string>();
        try {
          const existing = await model.collection.indexes();
          existingNames = new Set(existing.map((i: any) => String(i.name)));
        } catch (err: any) {
          if (err?.code !== 26) throw err;
        }

        for (const dropName of legacyDropNames) {
          if (existingNames.has(dropName)) {
            console.log(`   🧹 Dropping superseded/conflicting legacy index on ${label}: ${dropName}`);
            await model.collection.dropIndex(dropName);
          }
        }
      }

      await model.createIndexes();
      const idx = await model.collection.indexes();
      console.log(`   ${label} indexes:`, idx.map((i: any) => i.name).join(', '));
    }

    console.log('\n🎉 All Credit Note v2.3, Invoice & StockMovement ESR indexes verified and ready.\n');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Credit Note index migration failed:', err);
  process.exit(1);
});
