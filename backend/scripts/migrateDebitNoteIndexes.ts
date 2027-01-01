/**
 * Production-Safe Index Verification & Creation Script for Purchase Debit Notes & Scale ESR Indexes
 *
 * Ensures all named unique, partial, & ESR compound indexes exist on:
 * - DebitNote (`uniq_dn_tenant_number`, `uniq_dn_tenant_create_req_id`, ESR date/status/purchase/supplier/reason)
 * - DocumentSequence (`uniq_doc_seq_tenant_type_fy`)
 * - StockMovement (partial lineage indexes `idx_sm_tenant_source_mov_partial`, `idx_sm_tenant_debit_note_partial`)
 * - Purchase (ESR date/status/supplier/createdAt)
 * - Batch (partial FEFO `idx_batch_fefo_active_partial`, restoration `idx_batch_restore_identity`)
 * - ProductInventoryMigration (ESR generation sort indexes)
 *
 * Usage:
 *   npx tsx scripts/migrateDebitNoteIndexes.ts --confirm
 */

require('dotenv').config();
import mongoose from 'mongoose';
import DebitNote from '../models/DebitNote';
import DocumentSequence from '../models/DocumentSequence';
import StockMovement from '../models/StockMovement';
import Purchase from '../models/Purchase';
import Batch from '../models/Batch';
import ProductInventoryMigration from '../models/ProductInventoryMigration';

async function main() {
  if (!process.argv.slice(2).includes('--confirm')) {
    console.error('❌ Refusing to run migrateDebitNoteIndexes.ts without --confirm flag.');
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
    const targets: Array<{ label: string; model: any; legacyDropNames?: string[] }> = [
      { label: 'DebitNote', model: DebitNote },
      { label: 'DocumentSequence', model: DocumentSequence },
      {
        label: 'StockMovement',
        model: StockMovement,
        // Drop legacy sparse:true indexes with identical key patterns before creating partialFilterExpression indexes (avoids MongoDB code 85 IndexOptionsConflict)
        legacyDropNames: ['tenantId_1_sourceMovementId_1', 'tenantId_1_debitNoteId_1']
      },
      { label: 'Purchase', model: Purchase },
      {
        label: 'Batch',
        model: Batch,
        // Drop legacy broken range-before-sort FEFO & redundant prefix indexes superseded by idx_batch_fefo_active_partial
        legacyDropNames: ['tenantId_1_productId_1_remainingQty_1_expiryDate_1', 'tenantId_1_productId_1']
      },
      {
        label: 'ProductInventoryMigration',
        model: ProductInventoryMigration,
        // Drop legacy non-ESR / un-tenanted status indexes superseded by generation-sorted ESR indexes
        legacyDropNames: ['tenantId_1_productId_1_status_1', 'status_1']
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
          // NamespaceNotFound (code 26) is expected on brand-new collections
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

    console.log('\n🎉 All Debit Note & scale ESR indexes verified and ready.\n');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Index migration failed:', err);
  process.exit(1);
});
