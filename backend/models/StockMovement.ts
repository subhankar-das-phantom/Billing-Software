import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IStockMovement extends Document {
  tenantId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  batchId: mongoose.Types.ObjectId | null;
  storeId?: string | null;
  branchId?: string | null;
  warehouseLocation?: string | null;
  type: 'PURCHASE' | 'OPENING_STOCK' | 'MANUAL_ADJUSTMENT_IN' | 'MANUAL_ADJUSTMENT_OUT' | 'SALE' | 'SALE_REVERSAL' | 'SALE_RETURN' | 'SALE_RETURN_REVERSAL' | 'PURCHASE_RETURN' | 'PURCHASE_RETURN_REVERSAL' | 'PURCHASE_CANCELLATION' | 'PURCHASE_EDIT_REVERSAL';
  quantity: number;
  rate: number;
  totalValue: number;
  referenceType: string | null;
  referenceId: string | null;
  sourceMovementId?: mongoose.Types.ObjectId | null;
  debitNoteId?: mongoose.Types.ObjectId | null;
  creditNoteId?: mongoose.Types.ObjectId | null;
  substitutionReason?: string | null;
  createdBy: {
    user: mongoose.Types.ObjectId;
    userModel: 'Admin' | 'Employee';
  };
  createdAt: Date;
  updatedAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    tenantId: {
      type: Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
      index: true
    },
    storeId: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    branchId: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    warehouseLocation: {
      type: String,
      trim: true,
      default: null,
      index: true
    },
    type: {
      type: String,
      enum: [
        'PURCHASE',
        'OPENING_STOCK',
        'MANUAL_ADJUSTMENT_IN',
        'MANUAL_ADJUSTMENT_OUT',
        'SALE',
        'SALE_REVERSAL',
        'SALE_RETURN',
        'SALE_RETURN_REVERSAL',
        'PURCHASE_RETURN',
        'PURCHASE_RETURN_REVERSAL',
        'PURCHASE_CANCELLATION',
        'PURCHASE_EDIT_REVERSAL'
      ],
      required: true
    },
    quantity: {
      type: Number,
      required: true
    },
    rate: {
      type: Number,
      default: 0
    },
    totalValue: {
      type: Number,
      default: 0
    },
    referenceType: {
      type: String,
      default: null
    },
    referenceId: {
      type: String,
      default: null
    },
    sourceMovementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      default: null
    },
    debitNoteId: {
      type: Schema.Types.ObjectId,
      ref: 'DebitNote',
      default: null
    },
    creditNoteId: {
      type: Schema.Types.ObjectId,
      ref: 'CreditNote',
      default: null
    },
    substitutionReason: {
      type: String,
      trim: true,
      default: null
    },
    createdBy: {
      user: {
        type: Schema.Types.ObjectId,
        refPath: 'createdBy.userModel'
      },
      userModel: {
        type: String,
        enum: ['Admin', 'Employee']
      }
    }
  },
  {
    timestamps: true
  }
);

// ESR compound indexes ending with (createdAt: -1, _id: -1) so paginated sorts use IXSCAN without blocking SORT
stockMovementSchema.index({ tenantId: 1, productId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ tenantId: 1, batchId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ tenantId: 1, type: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ tenantId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ tenantId: 1, referenceType: 1, referenceId: 1 });
stockMovementSchema.index({ tenantId: 1, storeId: 1, createdAt: -1 });
stockMovementSchema.index({ tenantId: 1, branchId: 1, createdAt: -1 });
stockMovementSchema.index({ tenantId: 1, warehouseLocation: 1 });
stockMovementSchema.index(
  { tenantId: 1, sourceMovementId: 1 },
  {
    name: 'idx_sm_tenant_source_mov_partial',
    partialFilterExpression: { sourceMovementId: { $type: 'objectId' } }
  }
);
stockMovementSchema.index(
  { tenantId: 1, debitNoteId: 1 },
  {
    name: 'idx_sm_tenant_debit_note_partial',
    partialFilterExpression: { debitNoteId: { $type: 'objectId' } }
  }
);
stockMovementSchema.index(
  { tenantId: 1, creditNoteId: 1 },
  {
    name: 'idx_sm_tenant_credit_note_partial',
    partialFilterExpression: { creditNoteId: { $type: 'objectId' } }
  }
);

const StockMovement: Model<IStockMovement> = mongoose.model<IStockMovement>('StockMovement', stockMovementSchema);
export default StockMovement;
